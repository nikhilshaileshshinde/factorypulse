import { describe, expect, it } from "vitest";
import type { MachineState, Telemetry } from "@factorypulse/shared";
import { toSegments } from "./toSegments";

/** Build one reading per second from a list of states, starting at ts = 0. */
function historyOf(states: MachineState[]): Telemetry[] {
  return states.map((state, i) => ({ machineId: "M-01", ts: i * 1000, state, speed: 0, goodCount: 0, rejectCount: 0 }));
}

describe("toSegments", () => {
  it("returns no segments for an empty history", () => {
    expect(toSegments([])).toEqual([]);
  });

  it("returns one segment when the state never changes", () => {
    expect(toSegments(historyOf(["RUNNING", "RUNNING", "RUNNING"]))).toEqual([
      { state: "RUNNING", start: 0, end: 3000 },
    ]);
  });

  it("returns one segment per reading when states alternate", () => {
    expect(toSegments(historyOf(["RUNNING", "IDLE", "RUNNING", "IDLE"]))).toEqual([
      { state: "RUNNING", start: 0, end: 1000 },
      { state: "IDLE", start: 1000, end: 2000 },
      { state: "RUNNING", start: 2000, end: 3000 },
      { state: "IDLE", start: 3000, end: 4000 },
    ]);
  });

  it("leaves a hole where no data was recorded", () => {
    const [first] = historyOf(["RUNNING"]);
    expect(toSegments([first!, { ...first!, ts: 60_000 }])).toEqual([
      { state: "RUNNING", start: 0, end: 1000 },
      { state: "RUNNING", start: 60_000, end: 61_000 },
    ]);
  });

  it("merges runs and leaves no gaps between segments", () => {
    const segments = toSegments(historyOf(["RUNNING", "RUNNING", "DOWN", "DOWN", "DOWN", "SETUP", "RUNNING"]));
    expect(segments.map((s) => s.state)).toEqual(["RUNNING", "DOWN", "SETUP", "RUNNING"]);
    for (let i = 1; i < segments.length; i++) expect(segments[i]!.start).toBe(segments[i - 1]!.end);
  });
});
