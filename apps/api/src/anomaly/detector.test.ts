import { createMachines, initialTelemetry, mulberry32, tick, type SpikeKind, type Telemetry } from "@factorypulse/shared";
import { describe, expect, it } from "vitest";
import { createDetector, rejectZ, speedZ } from "./detector.ts";

const machines = createMachines();

/** Runs one machine for `ticks` seconds. `spikeAt` plants a spike of `length` readings. */
function run(machineIndex: number, ticks: number, spike?: { at: number; length: number; kind: SpikeKind }) {
  const machine = machines[machineIndex]!;
  const rand = mulberry32(machineIndex + 1);
  const detect = createDetector();
  let r: Telemetry = initialTelemetry(machine, 0);
  const alerts: Array<{ i: number; kind: string; speed: number }> = [];
  for (let i = 0; i < ticks; i++) {
    const planted = spike && i >= spike.at && i < spike.at + spike.length ? spike.kind : undefined;
    r = tick(machine, r, rand, planted);
    for (const a of detect(r)) alerts.push({ i, kind: a.kind, speed: r.speed });
  }
  return { alerts, nominal: machine.nominalSpeed };
}

const running = (speed: number, ts: number): Telemetry => ({
  machineId: "M-01",
  ts,
  state: "RUNNING",
  speed,
  goodCount: 0,
  rejectCount: 0,
});

describe("createDetector", () => {
  it.each(machines.map((m, i) => [m.name, i] as const))("finds planted speed and reject spikes on %s", (_, i) => {
    const speed = run(i, 230, { at: 200, length: 5, kind: "speed" });
    expect(speed.alerts.filter((a) => a.i >= 200 && a.kind === "SPEED_ANOMALY")).toHaveLength(1);
    const reject = run(i, 240, { at: 200, length: 30, kind: "reject" });
    expect(reject.alerts.filter((a) => a.i >= 200 && a.kind === "REJECT_ANOMALY")).toHaveLength(1);
  });

  it("over a simulated day, reports real speed spikes and nothing else", () => {
    const { alerts, nominal } = run(2, 86_400);
    const speed = alerts.filter((a) => a.kind === "SPEED_ANOMALY");
    expect(speed.length).toBeGreaterThan(50); // the simulator injects one every few minutes
    expect(speed.every((a) => a.speed > nominal * 1.3)).toBe(true);
    // Reject alerts from bad luck alone: a handful a day at most.
    expect(alerts.length - speed.length).toBeLessThan(8);
  });

  it("notices a second spike shortly after the first", () => {
    const detect = createDetector();
    const speeds = [...Array.from({ length: 60 }, (_, i) => 100 + (i % 5)), 140, ...Array<number>(10).fill(102), 140];
    const found = speeds.flatMap((speed, i) => detect(running(speed, i)).map(() => i));
    expect(found).toEqual([60, 71]);
  });

  it("accepts a lasting change of speed as the new normal", () => {
    const detect = createDetector();
    const speeds = [...Array.from({ length: 60 }, (_, i) => 100 + (i % 5)), ...Array.from({ length: 100 }, (_, i) => 140 + (i % 5)), 102];
    const found = speeds.flatMap((speed, i) => detect(running(speed, i)).map(() => i));
    expect(found).toEqual([60, 160]); // the change itself, then the old speed, which is now unusual
  });

  it("stays quiet until it has seen enough readings", () => {
    expect(run(0, 25, { at: 10, length: 5, kind: "speed" }).alerts).toEqual([]);
  });
});

describe("z-scores", () => {
  it("speed: counts standard deviations in both directions", () => {
    const window = [90, 100, 110]; // mean 100, standard deviation 10
    expect(speedZ(window, 130)).toBeCloseTo(3);
    expect(speedZ(window, 70)).toBeCloseTo(3);
    expect(speedZ([100, 100, 100], 102)).toBeCloseTo(2); // no spread at all: falls back to 1%
  });

  it("rejects: compares with the expected count, and only upwards", () => {
    expect(rejectZ(100, 2)).toBeCloseTo(0);
    expect(rejectZ(100, 9)).toBeCloseTo(5);
    expect(rejectZ(1000, 0)).toBeLessThan(0);
    expect(rejectZ(0, 0)).toBe(0);
  });
});
