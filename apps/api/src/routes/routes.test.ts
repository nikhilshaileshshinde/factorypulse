import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMachines } from "@factorypulse/shared";
import { createIngest } from "../ingest/ingest.ts";
import { createHarness, type Harness } from "../test/harness.ts";

let h: Harness;
let headers: { authorization: string };
const get = (url: string) => h.app.inject({ url, headers });
const T0 = Date.UTC(2026, 0, 5, 8);

beforeAll(async () => {
  h = await createHarness();
  headers = await h.as("ADMIN");
  const ingest = createIngest({ ...h, machines: createMachines() });
  for (let i = 0; i < 3; i++) {
    await ingest(
      ["M-01", "M-05"].map((machineId) => ({
        machineId,
        ts: T0 + i * 1000,
        state: "RUNNING" as const,
        speed: 60,
        goodCount: i,
        rejectCount: 0,
      })),
    );
  }
});
afterAll(() => h.close());

describe("GET /health and /docs", () => {
  it("reports ok when the database answers", async () => {
    const res = await h.app.inject("/health");
    expect(res.json()).toEqual({ status: "ok" });
  });

  it("generates OpenAPI docs from the Zod schemas", async () => {
    const doc = (await h.app.inject("/docs/json")).json();
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(["/machines", "/machines/{id}", "/telemetry"]));
  });
});

describe("GET /machines", () => {
  it("returns all 8 machines, or only those of one line", async () => {
    expect((await get("/machines")).json()).toHaveLength(8);
    const line2 = (await get("/machines?lineId=L2")).json();
    expect(line2.map((m: { id: string }) => m.id)).toEqual(["M-05", "M-06", "M-07", "M-08"]);
  });

  it("answers 404 for an unknown machine", async () => {
    const res = await get("/machines/M-99");
    expect(res.statusCode).toBe(404);
    expect(res.json().message).toContain("M-99");
  });
});

describe("GET /telemetry", () => {
  it("returns the range oldest first, with epoch milliseconds", async () => {
    const res = await get(`/telemetry?machineId=M-01&from=${T0 + 1000}&to=${T0 + 5000}`);
    expect(res.json().map((r: { ts: number }) => r.ts)).toEqual([T0 + 1000, T0 + 2000]);
  });

  it("filters by line", async () => {
    const rows = (await get(`/telemetry?lineId=L2&from=${T0}&to=${T0 + 5000}`)).json();
    expect(new Set(rows.map((r: { machineId: string }) => r.machineId))).toEqual(new Set(["M-05"]));
  });

  it.each([
    ["a missing `from`", ""],
    ["a non-numeric `from`", "from=yesterday"],
    ["more than one hour", `from=${T0}&to=${T0 + 3_600_001}`],
    ["`to` before `from`", `from=${T0}&to=${T0 - 1}`],
  ])("rejects %s with 400", async (_, query) => {
    expect((await get(`/telemetry?${query}`)).statusCode).toBe(400);
  });
});
