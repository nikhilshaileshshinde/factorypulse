import { useEffect, useState } from "react";
import { createMachines } from "./sim/simulator";
import type { Telemetry } from "./sim/types";

const machines = createMachines();

function rejectPct(t: Telemetry): string {
  const total = t.goodCount + t.rejectCount;
  return total === 0 ? "0.0" : ((t.rejectCount / total) * 100).toFixed(1);
}

export default function App() {
  const [readings, setReadings] = useState<Telemetry[]>([]);

  useEffect(() => {
    const worker = new Worker(new URL("./sim/simulator.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Telemetry[]>) => setReadings(e.data);
    return () => worker.terminate();
  }, []);

  const byId = new Map(readings.map((r) => [r.machineId, r]));

  return (
    <main>
      <h1>FactoryPulse</h1>
      <p className="subtitle">Synthetic plant · 8 machines · updates every second</p>
      <table>
        <thead>
          <tr>
            <th>Machine</th>
            <th>Line</th>
            <th>State</th>
            <th className="num">Speed (u/min)</th>
            <th className="num">Good</th>
            <th className="num">Rejects</th>
            <th className="num">Reject %</th>
          </tr>
        </thead>
        <tbody>
          {machines.map((m) => {
            const t = byId.get(m.id);
            return (
              <tr key={m.id}>
                <td>
                  <span className="id">{m.id}</span> {m.name}
                </td>
                <td>{m.lineId}</td>
                <td>{t ? <span className={`state state-${t.state.toLowerCase()}`}>{t.state}</span> : "…"}</td>
                <td className="num">{t?.speed.toFixed(1) ?? "…"}</td>
                <td className="num">{t?.goodCount ?? "…"}</td>
                <td className="num">{t?.rejectCount ?? "…"}</td>
                <td className="num">{t ? rejectPct(t) : "…"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </main>
  );
}
