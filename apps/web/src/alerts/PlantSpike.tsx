import type { Machine, SpikeKind } from "@factorypulse/shared";
import { useState } from "react";
import { usePlantSpike } from "../api/queries";

/** Demo control: makes the simulator misbehave, so an alert appears on request instead of by luck. */
export function PlantSpike({ machines }: { machines: readonly Machine[] }) {
  const [machineId, setMachineId] = useState(machines[0]?.id ?? "");
  const spike = usePlantSpike();
  const plant = (kind: SpikeKind) => spike.mutate({ machineId, kind });
  const button = "cursor-pointer rounded-md border border-zinc-500/40 px-3 py-1.5";

  return (
    <section aria-label="Simulator" className="mt-10 rounded-xl border border-zinc-500/25 bg-zinc-500/5 p-4 text-sm">
      <h2 className="font-semibold">Try it: make a machine misbehave</h2>
      <p className="mt-1 mb-3 text-zinc-500">
        The plant is simulated. A speed spike raises an alert within seconds, a reject spike takes up to half a minute.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Machine"
          className="rounded-md border border-zinc-500/40 bg-transparent px-3 py-1.5 dark:bg-zinc-950"
          value={machineId}
          onChange={(e) => setMachineId(e.target.value)}
        >
          {machines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <button type="button" className={button} onClick={() => plant("speed")}>
          Plant speed spike
        </button>
        <button type="button" className={button} onClick={() => plant("reject")}>
          Plant reject spike
        </button>
        <span role="status" className="text-zinc-500">
          {spike.error?.message ?? (spike.isSuccess && "Spike planted.")}
        </span>
      </div>
    </section>
  );
}
