import { create } from "zustand";
import type { Telemetry } from "@factorypulse/shared";

/** One hour of 1-second readings per machine. Older readings are dropped so memory stays flat. */
export const HISTORY_LIMIT = 3600;

export interface MachinesState {
  /** Newest reading per machine ID. */
  latest: Record<string, Telemetry>;
  /** Up to HISTORY_LIMIT readings per machine ID, oldest first. */
  history: Record<string, Telemetry[]>;
  /** Apply one tick's batch (all machines) as ONE store update, so subscribers are notified once. */
  applyBatch: (readings: Telemetry[]) => void;
  /** Merge older readings fetched over REST with whatever has already arrived live. */
  applyBackfill: (readings: Telemetry[]) => void;
  reset: () => void;
}

/**
 * Returns a NEW array with `item` appended, keeping at most `limit` items.
 * A new array (not push) matters: Zustand and React compare by reference, so a
 * mutated array would look unchanged and the card would not re-render.
 */
export function appendCapped<T>(items: readonly T[], item: T, limit: number): T[] {
  const start = items.length >= limit ? items.length - limit + 1 : 0;
  const next = items.slice(start);
  next.push(item);
  return next;
}

/** Union of two reading lists, oldest first. Overlap is expected (backfill meets live), so equal times count once. */
export function mergeByTime(a: readonly Telemetry[], b: readonly Telemetry[]): Telemetry[] {
  const byTs = new Map([...a, ...b].map((r) => [r.ts, r]));
  return [...byTs.values()].sort((x, y) => x.ts - y.ts);
}

export const useMachines = create<MachinesState>()((set) => ({
  latest: {},
  history: {},
  applyBatch: (readings) =>
    set((state) => {
      const latest = { ...state.latest };
      const history = { ...state.history };
      for (const r of readings) {
        latest[r.machineId] = r;
        history[r.machineId] = appendCapped(history[r.machineId] ?? [], r, HISTORY_LIMIT);
      }
      return { latest, history };
    }),
  applyBackfill: (readings) =>
    set((state) => {
      const latest = { ...state.latest };
      const history = { ...state.history };
      for (const [id, incoming] of Map.groupBy(readings, (r) => r.machineId)) {
        const merged = mergeByTime(history[id] ?? [], incoming).slice(-HISTORY_LIMIT);
        history[id] = merged;
        latest[id] = merged.at(-1)!;
      }
      return { latest, history };
    }),
  reset: () => set({ latest: {}, history: {} }),
}));
