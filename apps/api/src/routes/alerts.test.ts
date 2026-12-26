import { createMachines, type ServerMessage, type SpikeKind } from "@factorypulse/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createIngest } from "../ingest/ingest.ts";
import { createSimulator } from "../simulator/runner.ts";
import { createHarness, demoEmail, type Harness } from "../test/harness.ts";

let h: Harness;
let supervisor: { authorization: string };
let operator: { authorization: string };
beforeAll(async () => {
  h = await createHarness({ SIMULATOR: "on" });
  supervisor = await h.as("SUPERVISOR");
  operator = await h.as("OPERATOR");
});
afterAll(() => h.close());
beforeEach(() => h.prisma.$executeRaw`TRUNCATE telemetry, downtime_events, alerts, audit_log`);

const plant = (machineId: string, kind: SpikeKind, headers = supervisor) =>
  h.app.inject({ method: "POST", url: "/simulator/spike", headers, payload: { machineId, kind } });
const list = async (query: string, headers = supervisor) => (await h.app.inject({ url: `/alerts${query}`, headers })).json();

describe("from planted spike to acknowledged alert", () => {
  it("raises one alert, pushes it, lets a supervisor acknowledge it, and logs who did", async () => {
    const pushed: ServerMessage[] = [];
    vi.spyOn(h.hub, "publish").mockImplementation((m) => void (m.type === "alert" && pushed.push(m)));
    const machines = createMachines().filter((m) => m.id === "M-05");
    const sim = createSimulator({
      machines,
      resumeFrom: new Map(),
      seed: 5,
      ingest: createIngest({ ...h, machines }),
      spikes: h.spikes,
      onError: (e) => expect.fail(String(e)),
    });
    for (let i = 0; i < 70; i++) await sim.tickOnce();
    await h.prisma.alert.deleteMany(); // the simulator may have produced a random one meanwhile
    pushed.length = 0;

    expect((await plant("M-05", "speed")).statusCode).toBe(202);
    for (let i = 0; i < 5; i++) await sim.tickOnce();

    const open = await list("?status=OPEN");
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ machineId: "M-05", kind: "SPEED_ANOMALY", value: 63 });
    expect(pushed).toEqual([{ type: "alert", lineId: "L2", alert: open[0] }]);

    await h.app.inject({ method: "POST", url: `/alerts/${open[0].id}/ack`, headers: supervisor });
    expect(await list("?status=OPEN")).toEqual([]);
    expect(await list("?status=ACKNOWLEDGED")).toMatchObject([{ ackedBy: demoEmail("SUPERVISOR") }]);
    expect(pushed.at(-1)).toMatchObject({ alert: { status: "ACKNOWLEDGED" } });

    const audit = await h.app.inject({ url: "/audit", headers: await h.as("ADMIN") });
    expect(audit.json()).toMatchObject([{ user: demoEmail("SUPERVISOR"), action: "ALERT_ACK", entityId: open[0].id }]);
    vi.restoreAllMocks();
  });

  it("the database refuses a second open alert of the same kind, but allows one after acknowledging", async () => {
    const data = { machineId: "M-01", ts: new Date(), kind: "SPEED_ANOMALY" as const, value: 1 };
    const add = () => h.prisma.alert.createMany({ data, skipDuplicates: true });
    expect([(await add()).count, (await add()).count]).toEqual([1, 0]);
    await h.prisma.alert.updateMany({ data: { status: "ACKNOWLEDGED" } });
    expect((await add()).count).toBe(1);
  });
});

describe("permissions", () => {
  it("operators only see alerts of their own line, and may not plant spikes or read the audit log", async () => {
    const ts = new Date();
    await h.prisma.alert.createMany({
      data: ["M-01", "M-05"].map((machineId) => ({ machineId, ts, kind: "SPEED_ANOMALY" as const, value: 1 })),
    });
    expect((await list("", operator)).map((a: { machineId: string }) => a.machineId)).toEqual(["M-01"]);
    expect((await plant("M-01", "speed", operator)).statusCode).toBe(403);
    expect((await h.app.inject({ url: "/audit", headers: supervisor })).statusCode).toBe(403);
  });
});

describe("POST /downtime/:id/reason", () => {
  const stop = (machineId: string) => h.prisma.downtimeEvent.create({ data: { machineId, startTs: new Date() } });
  const log = (id: string, reason: string) =>
    h.app.inject({ method: "POST", url: `/downtime/${id}/reason`, headers: operator, payload: { reason } });

  it("lets an operator explain a stop on their own line, with an audit entry", async () => {
    const { id } = await stop("M-01");
    expect((await log(id, "MECHANICAL")).json()).toMatchObject({ id, reason: "MECHANICAL" });
    expect(await h.prisma.auditLog.findFirst()).toMatchObject({ action: "DOWNTIME_REASON:MECHANICAL", entityId: id });
  });

  it("refuses another line and an unknown reason", async () => {
    expect((await log((await stop("M-05")).id, "MECHANICAL")).statusCode).toBe(403);
    expect((await log((await stop("M-01")).id, "GREMLINS")).statusCode).toBe(400);
  });

  it("does not log the same reason twice", async () => {
    const { id } = await stop("M-01");
    await log(id, "MECHANICAL");
    expect((await log(id, "MECHANICAL")).json()).toMatchObject({ id, reason: "MECHANICAL" });
    expect(await h.prisma.auditLog.count()).toBe(1);
  });

  it("limits how often one user can write, without blocking the others", async () => {
    const { id } = await stop("M-01");
    const write = async (headers: { authorization: string }) =>
      (await h.app.inject({ method: "POST", url: `/downtime/${id}/reason`, headers, payload: { reason: "OTHER" } })).statusCode;
    const statuses = [];
    for (let i = 0; i < 11; i++) statuses.push(await write(supervisor));
    expect(statuses.slice(-2)).toEqual([200, 429]);
    expect(await write(await h.as("ADMIN"))).toBe(200);
  });
});

it("keeps the live data flowing when a stop it is tracking was deleted", async () => {
  const machines = createMachines().filter((m) => m.id === "M-01");
  const ingest = createIngest({ prisma: h.prisma, hub: h.hub, machines });
  const reading = { machineId: "M-01", speed: 0, goodCount: 1, rejectCount: 0 };
  await ingest([{ ...reading, ts: Date.now(), state: "DOWN" }]);
  await h.prisma.downtimeEvent.deleteMany(); // what the reset of the hosted demo does
  await expect(ingest([{ ...reading, ts: Date.now() + 1000, state: "RUNNING" }])).resolves.toBeUndefined();
});
