import { describe, expect, it } from "vitest";
import { mulberry32 } from "./random.ts";
import { createMachines, initialTelemetry, nextState, tick } from "./simulator.ts";
import { MACHINE_STATES, type Machine, type Telemetry } from "./types.ts";

const START = Date.UTC(2026, 11, 11, 6, 0, 0);

/** Run every machine for `ticks` ticks with one seeded generator; return each machine's readings. */
function run(seed: number, ticks: number): Map<string, Telemetry[]> {
  const rand = mulberry32(seed);
  const machines = createMachines();
  const out = new Map<string, Telemetry[]>(machines.map((m) => [m.id, [initialTelemetry(m, START)]]));
  for (let i = 0; i < ticks; i++) {
    for (const m of machines) {
      const history = out.get(m.id)!;
      history.push(tick(m, history[history.length - 1]!, rand));
    }
  }
  return out;
}

describe("mulberry32", () => {
  it("gives the same sequence for the same seed, and values in [0, 1)", () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe("simulator", () => {
  const runs = run(42, 10_000);

  it("only ever produces valid states", () => {
    // One assertion on the collected states: 80,000 separate ones took seconds and timed out on a busy computer.
    const seen = new Set([...runs.values()].flat().map((t) => t.state));
    expect([...seen].sort()).toEqual([...MACHINE_STATES].sort());
  });

  it("never decreases good or reject counts", () => {
    for (const history of runs.values()) {
      const drops = history.filter((t, i) => {
        const before = history[i - 1];
        return before && (t.goodCount < before.goodCount || t.rejectCount < before.rejectCount);
      });
      expect(drops).toEqual([]);
    }
  });

  it("keeps the reject share between 1% and 4% over 10,000 ticks", () => {
    let good = 0;
    let rejects = 0;
    for (const history of runs.values()) {
      const last = history[history.length - 1]!;
      good += last.goodCount;
      rejects += last.rejectCount;
    }
    const share = rejects / (good + rejects);
    expect(share).toBeGreaterThan(0.01);
    expect(share).toBeLessThan(0.04);
  });

  it("produces the same first 100 readings for the same seed", () => {
    const a = run(123, 100);
    const b = run(123, 100);
    expect(a).toEqual(b);
    expect(run(124, 100)).not.toEqual(a);
  });

  it("reports speed 0 whenever a machine is not running", () => {
    for (const history of runs.values()) {
      for (const t of history) if (t.state !== "RUNNING") expect(t.speed).toBe(0);
    }
  });

  it("advances time by exactly one second per tick", () => {
    const history = runs.get("M-01")!;
    expect(history[10]!.ts - history[9]!.ts).toBe(1000);
  });
});

describe("nextState", () => {
  it("never goes straight from DOWN to RUNNING (it must go through SETUP)", () => {
    const rand = mulberry32(1);
    for (let i = 0; i < 10_000; i++) expect(nextState("DOWN", rand)).not.toBe("RUNNING");
  });

  it("picks the transition by cumulative probability", () => {
    expect(nextState("RUNNING", () => 0)).toBe("RUNNING");
    expect(nextState("RUNNING", () => 0.975)).toBe("IDLE");
    expect(nextState("RUNNING", () => 0.995)).toBe("DOWN");
  });
});

describe("createMachines", () => {
  it("creates 8 machines split across 2 lines with consistent ideal cycle times", () => {
    const machines: Machine[] = createMachines();
    expect(machines).toHaveLength(8);
    expect(new Set(machines.map((m) => m.lineId))).toEqual(new Set(["L1", "L2"]));
    for (const m of machines) expect(m.idealCycleS).toBeCloseTo(60 / (m.nominalSpeed * 1.05), 3);
  });
});
