import { memo, useMemo } from "react";
import type { Machine } from "@factorypulse/shared";
import { useMachines } from "../store/machines";
import { toSegments } from "../timeline/toSegments";
import { STATE_STYLES } from "./stateStyles";

const WINDOW_MS = 60 * 60 * 1000; // last 60 minutes

/** One row: what this machine did over the last hour, as coloured blocks. "Now" is the right edge. */
export const StatusTimeline = memo(function StatusTimeline({ machine }: { machine: Machine }) {
  const history = useMachines((s) => s.history[machine.id]);
  const segments = useMemo(() => toSegments(history ?? []), [history]);

  const last = segments[segments.length - 1];
  const windowEnd = last ? last.end : 0;
  const windowStart = windowEnd - WINDOW_MS;
  const pct = (ms: number) => ((ms - windowStart) / WINDOW_MS) * 100;

  return (
    <div className="mb-1.5 grid grid-cols-[3.5rem_1fr] items-center gap-2">
      <span className="font-mono text-xs text-zinc-500">{machine.id}</span>
      <div
        className="relative h-4.5 overflow-hidden rounded bg-zinc-500/10"
        role="img"
        aria-label={`${machine.name}: ${segments.length} state changes in the last hour`}
      >
        {segments
          .filter((seg) => seg.end > windowStart)
          .map((seg) => {
            const left = pct(Math.max(seg.start, windowStart));
            return (
              <div
                key={seg.start}
                className={`absolute inset-y-0 ${STATE_STYLES[seg.state].bar}`}
                // Position and width depend on live data, so they stay inline styles.
                style={{ left: `${left}%`, width: `${pct(seg.end) - left}%` }}
                title={`${seg.state} · ${Math.round((seg.end - seg.start) / 1000)} s`}
              />
            );
          })}
      </div>
    </div>
  );
});
