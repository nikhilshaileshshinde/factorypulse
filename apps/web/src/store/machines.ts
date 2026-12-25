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
  reset: () => set({ latest: {}, history: {} }),
}));
