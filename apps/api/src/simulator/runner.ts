// Runs the shared simulator on the server: one tick a second for every machine, handed to ingest as one batch.
import { initialTelemetry, mulberry32, tick, TICK_MS, type Machine, type Telemetry } from "@factorypulse/shared";
import type { Ingest } from "../ingest/ingest.ts";
import type { SpikeQueue } from "./spikes.ts";

export interface SimulatorOptions {
  machines: readonly Machine[];
  /** Last stored reading per machine, so counters continue after a restart instead of dropping to zero. */
  resumeFrom: ReadonlyMap<string, Telemetry>;
  seed: number;
  ingest: Ingest;
  spikes?: SpikeQueue;
  onError: (err: unknown) => void;
  now?: () => number;
}

export interface Simulator {
  start(): void;
  stop(): Promise<void>;
  /** Runs one tick right away. `start` calls it every second; tests call it directly. */
  tickOnce(): Promise<void>;
}

export function createSimulator(options: SimulatorOptions): Simulator {
  const { machines, resumeFrom, seed, ingest, spikes, onError, now = Date.now } = options;
  const rand = mulberry32(seed);
  let latest = machines.map((m) => resumeFrom.get(m.id) ?? initialTelemetry(m, now()));
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;

  async function tickOnce(): Promise<void> {
    // Stamp every reading with the real clock. Adding 1 s to the previous one would drift, and after a
    // restart it would replay the time the server was down.
    const previousTs = now() - TICK_MS;
    latest = machines.map((m, i) => tick(m, { ...latest[i]!, ts: previousTs }, rand, spikes?.take(m.id)));
    try {
      await ingest(latest);
    } catch (err) {
      // A short database outage loses those seconds but must not stop the simulator.
      onError(err);
    }
  }

  return {
    tickOnce,
    start() {
      timer ??= setInterval(() => {
        // Skip a beat instead of piling up writes when the database is slower than the tick.
        running ??= tickOnce().finally(() => (running = undefined));
      }, TICK_MS);
    },
    async stop() {
      clearInterval(timer);
      timer = undefined;
      await running;
    },
  };
}
