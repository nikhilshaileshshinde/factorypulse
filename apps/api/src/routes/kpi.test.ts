import { createMachines, type MachineState } from "@factorypulse/shared";
import { getShiftAt } from "@factorypulse/queries";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prismaQuery } from "../db.ts";
import { closeInterruptedDowntime } from "../ingest/downtime.ts";
import { createIngest } from "../ingest/ingest.ts";
import { createHarness, type Harness } from "../test/harness.ts";

let h: Harness;
let headers: { authorization: string };
const DAY = "2026-01-05";
const MORNING = Date.UTC(2026, 0, 5, 6);

beforeAll(async () => {
  h = await createHarness();
  headers = await h.as("SUPERVISOR");
});
afterAll(() => h.close());
beforeEach(() => h.prisma.$executeRaw`TRUNCATE telemetry, downtime_events`);

const get = async (url: string) => (await h.app.inject({ url, headers })).json();
const oee = (query = "") => get(`/kpi/oee?shiftId=MORNING&date=${DAY}${query}`);

/** One reading a second: `runS` seconds RUNNING, then DOWN until `plannedS`, with evenly growing counters. */
async function record(machineId: string, p: { plannedS: number; runS: number; good: number; rejects: number; from?: number }) {
  const from = new Date(p.from ?? MORNING);
  await h.prisma.$executeRaw`
    INSERT INTO telemetry (machine_id, ts, state, speed, good_count, reject_count)
    SELECT ${machineId}, ${from}::timestamptz + i * interval '1 second',
           (CASE WHEN i < ${p.runS}::int THEN 'RUNNING' ELSE 'DOWN' END)::"MachineState", 0,
           (${p.good}::bigint * i / (${p.plannedS}::int - 1))::int, (${p.rejects}::bigint * i / (${p.plannedS}::int - 1))::int
    FROM generate_series(0, ${p.plannedS}::int - 1) AS i`;
}

describe("GET /kpi/oee", () => {
  it("matches the textbook example: 90% x 95% x 98% = 83.8%", async () => {
    await h.prisma.machine.update({ where: { id: "M-01" }, data: { idealCycleS: 1 } });
    // 9,000 of 10,000 s running; 8,550 units at 1 s each; 8,379 of them good.
    await record("M-01", { plannedS: 10_000, runS: 9000, good: 8379, rejects: 171 });
    const { total, machines } = await oee();
    expect(total.availability).toBeCloseTo(0.9, 6);
    expect(total.performance).toBeCloseTo(0.95, 6);
    expect(total.quality).toBeCloseTo(0.98, 6);
    expect(total.oee).toBeCloseTo(0.8379, 6);
    expect(machines).toEqual([{ machineId: "M-01", ...total }]);
  });

  it("weights the line total by time and output instead of averaging percentages", async () => {
    await h.prisma.machine.updateMany({ data: { idealCycleS: 1 } });
    await record("M-01", { plannedS: 1000, runS: 1000, good: 1000, rejects: 0 });
    await record("M-02", { plannedS: 100, runS: 50, good: 0, rejects: 50 });
    const { total } = await oee("&lineId=L1");
    expect(total.availability).toBeCloseTo(1050 / 1100, 6);
    expect(total.quality).toBeCloseTo(1000 / 1050, 6);
  });

  it("answers 0, not an error, for a machine that never ran or never produced", async () => {
    await record("M-01", { plannedS: 60, runS: 0, good: 0, rejects: 0 });
    await record("M-02", { plannedS: 60, runS: 60, good: 0, rejects: 0 });
    const { machines } = await oee();
    expect(machines[0]).toMatchObject({ availability: 0, performance: 0, quality: 0, oee: 0 });
    expect(machines[1]).toMatchObject({ availability: 1, performance: 0, oee: 0 });
  });

  it("says there is no data when there is none", async () => {
    expect(await oee()).toMatchObject({ total: null, machines: [] });
  });

  it("does not count time without telemetry, and survives a counter reset", async () => {
    await record("M-01", { plannedS: 101, runS: 101, good: 100, rejects: 0 });
    // An hour of silence, then the counter starts again from zero.
    await record("M-01", { plannedS: 101, runS: 101, good: 100, rejects: 0, from: MORNING + 3_600_000 });
    const { total } = await oee();
    expect(total.plannedS).toBeCloseTo(202, 6);
    expect(total.goodCount).toBe(200);
  });

  it("puts the hours after midnight in the night shift of the day before", async () => {
    await record("M-01", { plannedS: 60, runS: 60, good: 60, rejects: 0, from: Date.UTC(2026, 0, 6, 2) });
    expect((await get(`/kpi/oee?shiftId=NIGHT&date=${DAY}`)).total.goodCount).toBe(60);
    expect((await get(`/kpi/oee?shiftId=NIGHT&date=2026-01-06`)).total).toBeNull();
  });

  it("refuses an unknown shift, a bad date and another operator's line", async () => {
    const status = async (url: string, hdrs = headers) => (await h.app.inject({ url, headers: hdrs })).statusCode;
    expect(await status(`/kpi/oee?shiftId=LUNCH&date=${DAY}`)).toBe(404);
    expect(await status("/kpi/oee?shiftId=MORNING&date=5-1-2026")).toBe(400);
    expect(await status(`/kpi/oee?shiftId=MORNING&date=${DAY}&lineId=L2`, await h.as("OPERATOR"))).toBe(403);
  });
});

describe("GET /kpi/oee/trend", () => {
  it("returns 15-minute buckets per line, aligned to the shift start", async () => {
    await record("M-01", { plannedS: 1000, runS: 1000, good: 1000, rejects: 0 });
    await record("M-05", { plannedS: 10, runS: 10, good: 5, rejects: 0 });
    const { points } = await get(`/kpi/oee/trend?shiftId=MORNING&date=${DAY}`);
    expect(points.map((p: { lineId: string; ts: number }) => [p.lineId, p.ts - MORNING])).toEqual([
      ["L1", 0],
      ["L2", 0],
      ["L1", 900_000],
    ]);
  });
});

describe("shifts", () => {
  it("finds the running shift, including a night shift that began yesterday, in the plant's time zone", async () => {
    const at = (iso: string, timeZone = "UTC") => getShiftAt(prismaQuery(h.prisma), { at: new Date(iso), timeZone });
    expect(await at("2026-01-05T06:00:00Z")).toEqual({ shiftId: "MORNING", date: "2026-01-05" });
    expect(await at("2026-01-05T23:30:00Z")).toEqual({ shiftId: "NIGHT", date: "2026-01-05" });
    expect(await at("2026-01-06T05:59:59Z")).toEqual({ shiftId: "NIGHT", date: "2026-01-05" });
    // 02:00 UTC is 07:30 in India.
    expect(await at("2026-01-05T02:00:00Z", "Asia/Kolkata")).toEqual({ shiftId: "MORNING", date: "2026-01-05" });
  });

  it("GET /shifts lists the three shifts", async () => {
    const { shifts, current } = await get("/shifts");
    expect(shifts.map((s: { start: string; end: string }) => `${s.start}-${s.end}`)).toEqual([
      "06:00-14:00",
      "14:00-22:00",
      "22:00-06:00",
    ]);
    expect(current).not.toBeNull();
  });
});

describe("downtime", () => {
  const batch = (state: MachineState, ts: number) => [{ machineId: "M-05", ts, state, speed: 0, goodCount: 0, rejectCount: 0 }];
  const list = (query = "") => get(`/downtime?from=${MORNING}&to=${MORNING + 60_000}${query}`);

  it("records one event per stop, open until the machine leaves DOWN", async () => {
    const ingest = createIngest({ ...h, machines: createMachines() });
    await ingest(batch("RUNNING", MORNING));
    await ingest(batch("DOWN", MORNING + 1000));
    await ingest(batch("DOWN", MORNING + 2000));
    expect(await list()).toMatchObject([{ machineId: "M-05", startTs: MORNING + 1000, endTs: null, reason: null }]);
    await ingest(batch("SETUP", MORNING + 3000));
    expect(await list("&lineId=L2")).toMatchObject([{ endTs: MORNING + 3000 }]);
    expect(await list("&lineId=L1")).toEqual([]);
  });

  it("does not report the time the API was off as downtime", async () => {
    const ingest = createIngest({ ...h, machines: createMachines() });
    await ingest(batch("DOWN", MORNING));
    await ingest(batch("DOWN", MORNING + 4000));
    await closeInterruptedDowntime(h.prisma);
    expect(await list()).toMatchObject([{ startTs: MORNING, endTs: MORNING + 4000 }]);
  });
});

describe("with the report cache on", () => {
  it("answers from the cache, but never gives an operator another line's numbers", async () => {
    const cached = await createHarness({ REPORT_CACHE: "on" });
    try {
      await record("M-01", { plannedS: 60, runS: 60, good: 59, rejects: 0 });
      await record("M-05", { plannedS: 60, runS: 60, good: 59, rejects: 0 });
      const url = `/kpi/oee?shiftId=MORNING&date=${DAY}`;
      const machinesFor = async (role: "SUPERVISOR" | "OPERATOR") => {
        const res = await cached.app.inject({ url, headers: await cached.as(role) });
        return res.json().machines.map((m: { machineId: string }) => m.machineId);
      };
      expect(await machinesFor("SUPERVISOR")).toEqual(["M-01", "M-05"]);
      expect(await machinesFor("OPERATOR")).toEqual(["M-01"]);
      await cached.prisma.telemetry.deleteMany();
      expect(await machinesFor("SUPERVISOR")).toEqual(["M-01", "M-05"]);
    } finally {
      await cached.close();
    }
  });
});
