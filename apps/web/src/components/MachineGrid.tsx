import { useState } from "react";
import type { Machine, MachineState } from "../sim/types";
import { MACHINE_STATES } from "../sim/types";
import { MachineCard } from "./MachineCard";
import { StatusBadge } from "./StatusBadge";
import { StatusTimeline } from "./StatusTimeline";

type LineFilter = "ALL" | string;

export function MachineGrid({ machines }: { machines: readonly Machine[] }) {
  const [line, setLine] = useState<LineFilter>("ALL");
  const lineIds = [...new Set(machines.map((m) => m.lineId))];
  const visible = line === "ALL" ? machines : machines.filter((m) => m.lineId === line);

  return (
    <>
      <div className="toolbar" role="group" aria-label="Filter by production line">
        {["ALL", ...lineIds].map((id) => (
          <button key={id} type="button" aria-pressed={line === id} onClick={() => setLine(id)}>
            {id === "ALL" ? "All lines" : `Line ${id.slice(1)}`}
          </button>
        ))}
      </div>

      <section className="grid" aria-label="Machines">
        {visible.map((m) => (
          <MachineCard key={m.id} machine={m} />
        ))}
      </section>

      <section className="timeline" aria-label="Status timeline, last 60 minutes">
        <h2>Last 60 minutes</h2>
        <div className="legend">
          {MACHINE_STATES.map((s: MachineState) => (
            <StatusBadge key={s} state={s} />
          ))}
        </div>
        {visible.map((m) => (
          <StatusTimeline key={m.id} machine={m} />
        ))}
      </section>
    </>
  );
}
