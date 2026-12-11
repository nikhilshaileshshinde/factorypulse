import { useEffect } from "react";
import { MachineGrid } from "./components/MachineGrid";
import { createMachines } from "./sim/simulator";
import type { Telemetry } from "./sim/types";
import { useMachines } from "./store/machines";

const machines = createMachines();

export default function App() {
  useEffect(() => {
    const worker = new Worker(new URL("./sim/simulator.worker.ts", import.meta.url), { type: "module" });
    // getState() reads the action without subscribing, so App itself never re-renders on ticks.
    const { applyBatch } = useMachines.getState();
    worker.onmessage = (e: MessageEvent<Telemetry[]>) => applyBatch(e.data);
    return () => worker.terminate();
  }, []);

  return (
    <main>
      <header className="page-head">
        <h1>FactoryPulse</h1>
        <p className="muted">Synthetic plant · 8 machines on 2 lines · live, 1 reading per second</p>
      </header>
      <MachineGrid machines={machines} />
    </main>
  );
}
