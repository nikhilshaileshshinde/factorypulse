import type { MachineState, Telemetry } from "@factorypulse/shared";

export interface Segment {
  state: MachineState;
  /** Epoch ms, inclusive. */
  start: number;
  /** Epoch ms, exclusive: the next segment starts here. */
  end: number;
}

/** Readings further apart than this mean nobody was recording, which must not look like a machine state. */
const MAX_GAP_MS = 5000;

/**
 * Run-length encoding: consecutive readings with the same state become one segment.
 * 3,600 readings usually collapse to a few dozen segments, so the timeline draws
 * a handful of blocks instead of 3,600.
 *
 * Each reading covers one tick, so the last segment ends at the last reading + tickMs.
 */
export function toSegments(history: readonly Telemetry[], tickMs = 1000): Segment[] {
  const segments: Segment[] = [];
  for (const r of history) {
    const current = segments[segments.length - 1];
    const contiguous = current !== undefined && r.ts - current.end <= MAX_GAP_MS;
    if (contiguous && current.state === r.state) {
      current.end = r.ts + tickMs;
    } else {
      if (contiguous) current.end = r.ts; // close the previous run exactly where this one starts
      segments.push({ state: r.state, start: r.ts, end: r.ts + tickMs });
    }
  }
  return segments;
}
