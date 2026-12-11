// Runs the simulator off the UI thread. Every second it ticks all machines and posts ONE batch,
// so the UI does one update per tick instead of one per machine.

import { mulberry32 } from "./random";
import { createMachines, initialTelemetry, tick, TICK_MS } from "./simulator";
import type { Telemetry } from "./types";

const SEED = 42;

const rand = mulberry32(SEED);
const machines = createMachines();
const start = Date.now(); // the only clock read; everything after is prev.ts + TICK_MS
let latest: Telemetry[] = machines.map((m) => initialTelemetry(m, start));

postMessage(latest);

setInterval(() => {
  latest = machines.map((m, i) => tick(m, latest[i]!, rand));
  postMessage(latest);
}, TICK_MS);
