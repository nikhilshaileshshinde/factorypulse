import { memo, useMemo, type ReactNode } from "react";
import type { Machine, Telemetry } from "@factorypulse/shared";
import { useMachines } from "../store/machines";
import { Sparkline } from "./Sparkline";
import { StatusBadge } from "./StatusBadge";

const SPARKLINE_POINTS = 60;

export function rejectPct(t: Pick<Telemetry, "goodCount" | "rejectCount">): string {
  const total = t.goodCount + t.rejectCount;
  return total === 0 ? "0.0" : ((t.rejectCount / total) * 100).toFixed(1);
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[0.7rem] tracking-wide text-zinc-500 uppercase">{label}</dt>
      {/* nowrap keeps "121.1 u/min" on one line */}
      <dd className="font-semibold whitespace-nowrap">{children}</dd>
    </div>
  );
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
    <article
      className="rounded-xl border border-zinc-500/25 bg-zinc-500/5 p-4"
      aria-label={`${machine.name} (${machine.id})`}
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold">{machine.name}</div>
          <div className="text-sm text-zinc-500">
            {machine.id} · Line {machine.lineId.slice(1)}
          </div>
        </div>
        {latest ? <StatusBadge state={latest.state} /> : <span className="text-sm text-zinc-500">waiting…</span>}
      </header>

      {/* Speed gets the widest column: it has the longest value. */}
      <dl className="my-3 grid grid-cols-[1.6fr_1fr_1fr_1fr] gap-2 tabular-nums">
        <Stat label="Speed">
          {latest ? latest.speed.toFixed(1) : "–"} <small className="font-normal text-zinc-500">u/min</small>
        </Stat>
        <Stat label="Good">{latest?.goodCount ?? "–"}</Stat>
        <Stat label="Rejects">{latest?.rejectCount ?? "–"}</Stat>
        <Stat label="Reject %">{latest ? rejectPct(latest) : "–"}</Stat>
      </dl>

      <Sparkline
        values={speeds}
        max={machine.nominalSpeed * 1.5}
        label={`Speed over the last ${SPARKLINE_POINTS} seconds`}
      />
    </article>
  );
});
