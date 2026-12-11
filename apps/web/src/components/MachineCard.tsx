import { memo, useMemo } from "react";
import type { Machine, Telemetry } from "../sim/types";
import { useMachines } from "../store/machines";
import { Sparkline } from "./Sparkline";
import { StatusBadge } from "./StatusBadge";

const SPARKLINE_POINTS = 60;

export function rejectPct(t: Pick<Telemetry, "goodCount" | "rejectCount">): string {
  const total = t.goodCount + t.rejectCount;
  return total === 0 ? "0.0" : ((t.rejectCount / total) * 100).toFixed(1);
}

/**
 * Subscribes to THIS machine's slice of the store only. The selector returns the same
 * object reference until this machine gets a new reading, so other machines' updates
 * do not re-render this card. memo() stops re-renders caused by the parent (e.g. the
 * line filter) when `machine` is unchanged.
 */
export const MachineCard = memo(function MachineCard({ machine }: { machine: Machine }) {
  const latest = useMachines((s) => s.latest[machine.id]);
  const history = useMachines((s) => s.history[machine.id]);

  // Derive in render, not in the selector: a selector that returns a NEW array every call
  // (like .slice()) would look "changed" on every store update and re-render forever.
  const speeds = useMemo(() => (history ?? []).slice(-SPARKLINE_POINTS).map((r) => r.speed), [history]);

  return (
    <article className="card" aria-label={`${machine.name} (${machine.id})`}>
      <header className="card-head">
        <div>
          <div className="card-name">{machine.name}</div>
          <div className="muted">
            {machine.id} · Line {machine.lineId.slice(1)}
          </div>
        </div>
        {latest ? <StatusBadge state={latest.state} /> : <span className="muted">waiting…</span>}
      </header>

      <dl className="stats">
        <div>
          <dt>Speed</dt>
          <dd>{latest ? latest.speed.toFixed(1) : "–"} <small>u/min</small></dd>
        </div>
        <div>
          <dt>Good</dt>
          <dd>{latest?.goodCount ?? "–"}</dd>
        </div>
        <div>
          <dt>Rejects</dt>
          <dd>{latest?.rejectCount ?? "–"}</dd>
        </div>
        <div>
          <dt>Reject %</dt>
          <dd>{latest ? rejectPct(latest) : "–"}</dd>
        </div>
      </dl>

      <Sparkline
        values={speeds}
        max={machine.nominalSpeed * 1.5}
        label={`Speed over the last ${SPARKLINE_POINTS} seconds`}
      />
    </article>
  );
});
