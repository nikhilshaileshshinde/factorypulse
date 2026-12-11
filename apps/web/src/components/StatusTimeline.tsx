import { memo, useMemo } from "react";
import type { Machine } from "../sim/types";
import { useMachines } from "../store/machines";
import { toSegments } from "../timeline/toSegments";

const WINDOW_MS = 60 * 60 * 1000; // last 60 minutes

/** One row: what this machine did over the last hour, as coloured blocks. */
export const StatusTimeline = memo(function StatusTimeline({ machine }: { machine: Machine }) {
  const history = useMachines((s) => s.history[machine.id]);
  const segments = useMemo(() => toSegments(history ?? []), [history]);

  const last = segments[segments.length - 1];
  const windowEnd = last ? last.end : 0;
  const windowStart = windowEnd - WINDOW_MS;
  const pct = (ms: number) => ((ms - windowStart) / WINDOW_MS) * 100;

  return (
    <div className="timeline-row">
      <span className="timeline-label">{machine.id}</span>
      <div className="timeline-track" role="img" aria-label={`${machine.name}: ${segments.length} state changes in the last hour`}>
        {segments
          .filter((seg) => seg.end > windowStart)
          .map((seg) => {
            const left = pct(Math.max(seg.start, windowStart));
            return (
              <div
                key={seg.start}
                className={`seg seg-${seg.state.toLowerCase()}`}
                style={{ left: `${left}%`, width: `${pct(seg.end) - left}%` }}
                title={`${seg.state} · ${Math.round((seg.end - seg.start) / 1000)} s`}
              />
            );
          })}
      </div>
    </div>
  );
});
