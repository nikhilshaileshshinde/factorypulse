// Placeholder entry point until Fastify arrives on 13 Dec. It proves the shared simulator
// runs unchanged on the server: same seed, same machines, same readings as in the browser.
import { createMachines, initialTelemetry, mulberry32, tick } from "@factorypulse/shared";

const rand = mulberry32(42);
const machines = createMachines();
const start = Date.now();
const readings = machines.map((m) => tick(m, initialTelemetry(m, start), rand));

console.log(`FactoryPulse API placeholder: simulated ${readings.length} machines on the server.`);
for (const r of readings) {
  console.log(`  ${r.machineId}  ${r.state.padEnd(7)}  ${r.speed.toFixed(1)} u/min`);
}
