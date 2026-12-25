// Decides whether a reading is unusual. Pure: no database, no clock, so it can be tested with a simulated day.
//
// A z-score says how many standard deviations a value lies from what is normal. The two measures need different
// ideas of "normal":
//  - Speed is compared with the machine's own last 60 normal running readings. Unusual ones are kept out: a spike in the
//    window would widen the spread and hide the next spike.
//  - Rejects are rare events (one bad unit in 50), so a single reading says nothing. Instead the rejects in the
//    last 60 running readings are compared with the number expected at the target rate, as in a control chart.
import { REJECT_RATE, type ALERT_KINDS, type Telemetry } from "@factorypulse/shared";

export interface Anomaly {
  kind: (typeof ALERT_KINDS)[number];
  /** Speed in units per minute, or reject rate as a fraction. */
  value: number;
}

const WINDOW = 60;
/** Below this many readings the spread is not known well enough to call anything unusual. */
const MIN_READINGS = 30;
const SPEED_Z = 3;
/** Noise smaller than 1% of the speed is never an anomaly, however steady the machine has been. */
const MIN_RELATIVE_SPREAD = 0.01;
/** Higher than 3 because small counts are lopsided: at z = 3, ordinary bad luck would raise alerts all day. */
const REJECT_Z = 5;

interface MachineHistory {
  speeds: number[];
  /** Unusual speeds in a row. If they never end, they are the new normal (a changed set point). */
  unusualSpeeds: number[];
  output: Array<{ units: number; rejects: number }>;
  previous: Telemetry | undefined;
  /** Kinds that are unusual right now, so that one episode is reported once and not every second. */
  active: Set<Anomaly["kind"]>;
}

export type Detector = (reading: Telemetry) => Anomaly[];

export function createDetector(): Detector {
  const machines = new Map<string, MachineHistory>();

  return (reading) => {
    let h = machines.get(reading.machineId);
    if (!h) machines.set(reading.machineId, (h = { speeds: [], unusualSpeeds: [], output: [], previous: undefined, active: new Set() }));
    const { previous } = h;
    h.previous = reading;
    // A stopped machine is downtime, not an anomaly, and its zeros would distort the average.
    if (reading.state !== "RUNNING") return [];

    const found: Anomaly[] = [];
    const report = (kind: Anomaly["kind"], z: number, threshold: number, value: number) => {
      if (z > threshold && !h.active.has(kind)) {
        h.active.add(kind);
        found.push({ kind, value });
      } else if (z < threshold / 2) {
        // Ends only well below the threshold; otherwise a value hovering around it would flicker.
        h.active.delete(kind);
      }
    };

    const z = h.speeds.length >= MIN_READINGS ? speedZ(h.speeds, reading.speed) : 0;
    report("SPEED_ANOMALY", z, SPEED_Z, reading.speed);
    if (z <= SPEED_Z) {
      push(h.speeds, reading.speed);
      h.unusualSpeeds = [];
    } else {
      h.unusualSpeeds.push(reading.speed);
      if (h.unusualSpeeds.length >= WINDOW) {
        h.speeds = h.unusualSpeeds;
        h.unusualSpeeds = [];
      }
    }

    if (previous) {
      const rejects = reading.rejectCount - previous.rejectCount;
      const units = rejects + reading.goodCount - previous.goodCount;
      // Negative means the counter was reset.
      if (rejects >= 0 && units >= 0) push(h.output, { units, rejects });
    }
    if (h.output.length >= MIN_READINGS) {
      const units = sum(h.output.map((o) => o.units));
      const rejects = sum(h.output.map((o) => o.rejects));
      report("REJECT_ANOMALY", rejectZ(units, rejects), REJECT_Z, units === 0 ? 0 : rejects / units);
    }
    return found;
  };
}

/** Distance from the mean in standard deviations. Too slow is as unusual as too fast. */
export function speedZ(window: readonly number[], speed: number): number {
  const mean = sum(window) / window.length;
  const variance = sum(window.map((v) => (v - mean) ** 2)) / (window.length - 1);
  return Math.abs(speed - mean) / Math.max(Math.sqrt(variance), mean * MIN_RELATIVE_SPREAD);
}

/** How far the reject count is above the expected count. Fewer rejects than expected is good news, not an alert. */
export function rejectZ(units: number, rejects: number): number {
  if (units === 0) return 0;
  return (rejects - units * REJECT_RATE) / Math.sqrt(units * REJECT_RATE * (1 - REJECT_RATE));
}

function sum(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

function push<T>(window: T[], value: T): void {
  window.push(value);
  if (window.length > WINDOW) window.shift();
}
