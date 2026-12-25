import { beforeEach, describe, expect, it } from "vitest";
import type { Telemetry } from "@factorypulse/shared";
import { appendCapped, HISTORY_LIMIT, useMachines } from "./machines";

function reading(machineId: string, ts: number): Telemetry {
  return { machineId, ts, state: "RUNNING", speed: 60, goodCount: ts, rejectCount: 0 };
}

describe("appendCapped", () => {
  it("appends without mutating the original array", () => {
    const original = [1, 2];
    const next = appendCapped(original, 3, 5);
    expect(next).toEqual([1, 2, 3]);
    expect(original).toEqual([1, 2]);
  });

  it("drops the oldest items once the limit is reached", () => {
    expect(appendCapped([1, 2, 3], 4, 3)).toEqual([2, 3, 4]);
  });
});

describe("useMachines.applyBatch", () => {
  beforeEach(() => useMachines.setState({ latest: {}, history: {} }));

  it("stores the latest reading and the history per machine", () => {
    const { applyBatch } = useMachines.getState();
    applyBatch([reading("M-01", 1000), reading("M-02", 1000)]);
    applyBatch([reading("M-01", 2000), reading("M-02", 2000)]);

    const { latest, history } = useMachines.getState();
    expect(latest["M-01"]?.ts).toBe(2000);
    expect(history["M-02"]?.map((r) => r.ts)).toEqual([1000, 2000]);
  });

  it("notifies subscribers once per batch, not once per machine", () => {
    let notifications = 0;
    const unsubscribe = useMachines.subscribe(() => notifications++);
    useMachines.getState().applyBatch(Array.from({ length: 8 }, (_, i) => reading(`M-0${i + 1}`, 1000)));
    unsubscribe();
    expect(notifications).toBe(1);
  });

  it("merges a backfill with live readings without duplicates or disorder", () => {
    const { applyBatch, applyBackfill } = useMachines.getState();
    applyBatch([reading("M-01", 1000)]);
    applyBatch([reading("M-01", 5000)]); // arrived live while the backfill was still loading
    applyBackfill([1000, 2000, 3000, 4000, 5000].map((ts) => reading("M-01", ts)));
    const { latest, history } = useMachines.getState();
    expect(history["M-01"]!.map((r) => r.ts)).toEqual([1000, 2000, 3000, 4000, 5000]);
    expect(latest["M-01"]!.ts).toBe(5000);
  });

  it("caps history at one hour per machine", () => {
    const { applyBatch } = useMachines.getState();
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) applyBatch([reading("M-01", i * 1000)]);
    const history = useMachines.getState().history["M-01"]!;
    expect(history).toHaveLength(HISTORY_LIMIT);
    expect(history[0]!.ts).toBe(10_000);
  });
});
