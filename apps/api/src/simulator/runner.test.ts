import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createMachines, type Telemetry } from "@factorypulse/shared";
import { createIngest } from "../ingest/ingest.ts";
import { createHarness, type Harness } from "../test/harness.ts";
import { loadLatestReadings, warmDetector } from "./resume.ts";
import { createSimulator } from "./runner.ts";

const machines = createMachines();
let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());

describe("createSimulator", () => {
  it("writes one row per machine per tick, and carries on counting after a restart", async () => {
    let clock = Date.UTC(2026, 0, 5, 8);
    const start = (resumeFrom: ReadonlyMap<string, Telemetry>) =>
      createSimulator({
        machines,
        resumeFrom,
        seed: 1,
        ingest: createIngest({ ...h, machines }),
        onError: (e) => expect.fail(String(e)),
        now: () => (clock += 1000),
      });

    const first = start(new Map());
    for (let i = 0; i < 20; i++) await first.tickOnce();
    expect(await h.prisma.telemetry.count()).toBe(160);

    const ids = machines.map((m) => m.id);
    const before = await loadLatestReadings(h.prisma, ids);
    clock += 600_000; // ten minutes offline
    await start(before).tickOnce();
    const after = await loadLatestReadings(h.prisma, ids);
    for (const id of ids) {
      expect(after.get(id)!.goodCount).toBeGreaterThanOrEqual(before.get(id)!.goodCount);
      expect(after.get(id)!.ts - before.get(id)!.ts).toBeGreaterThan(600_000);
    }
  });

  it("reports a failed write and keeps ticking", async () => {
    const onError = vi.fn();
    const ingest = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValue(undefined);
    const sim = createSimulator({ machines, resumeFrom: new Map(), seed: 1, ingest, onError });
    await sim.tickOnce();
    await sim.tickOnce();
    expect(onError).toHaveBeenCalledOnce();
    expect(ingest).toHaveBeenCalledTimes(2);
  });

  it("notices a spike in the very first reading after a restart", async () => {
    const start = Date.UTC(2026, 0, 6, 8);
    const at = (i: number, speed: number): Telemetry => ({
      machineId: "M-05",
      ts: start + i * 1000,
      state: "RUNNING",
      speed,
      goodCount: 0,
      rejectCount: 0,
    });
    const normal = Array.from({ length: 60 }, (_, i) => at(i, 44 + (i % 3)));
    await h.prisma.telemetry.createMany({ data: normal.map((r) => ({ ...r, ts: new Date(r.ts) })) });
    const detect = await warmDetector(h.prisma, ["M-05"]);
    expect(detect(at(60, 63))).toEqual([{ kind: "SPEED_ANOMALY", value: 63 }]);
  });
});
