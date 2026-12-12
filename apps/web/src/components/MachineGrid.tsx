import { useState } from "react";
import type { Machine } from "../sim/types";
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
      <div className="mb-4 flex gap-2" role="group" aria-label="Filter by production line">
        {["ALL", ...lineIds].map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={line === id}
            onClick={() => setLine(id)}
            className="cursor-pointer rounded-full border border-zinc-500/25 px-3.5 py-1.5 aria-pressed:bg-zinc-900 aria-pressed:text-white dark:aria-pressed:bg-zinc-100 dark:aria-pressed:text-zinc-900"
          >
            {id === "ALL" ? "All lines" : `Line ${id.slice(1)}`}
          </button>
        ))}
      </div>

      <section className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4" aria-label="Machines">
        {visible.map((m) => (
          <MachineCard key={m.id} machine={m} />
        ))}
      </section>

      <section className="mt-8" aria-label="Status timeline, last 60 minutes">
        <h2 className="mb-2 font-semibold">Last 60 minutes</h2>
        <div className="mb-3 flex gap-2">
          {MACHINE_STATES.map((s) => (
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
