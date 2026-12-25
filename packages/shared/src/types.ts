// Shared by the web app, the API and (later) the MCP server, so all three use identical types.

export const MACHINE_STATES = ["RUNNING", "IDLE", "SETUP", "DOWN"] as const;

export type MachineState = (typeof MACHINE_STATES)[number];

export interface Machine {
  id: string;
  name: string;
  lineId: string;
  /** Units per minute at normal running speed. */
  nominalSpeed: number;
  /** Seconds per unit at the rated top speed. The reference for OEE performance. */
  idealCycleS: number;
}

export interface Telemetry {
  machineId: string;
  /** Epoch milliseconds. */
  ts: number;
  state: MachineState;
  /** Units per minute right now. 0 unless RUNNING. */
  speed: number;
  /** Cumulative good units since start. Never decreases. */
  goodCount: number;
  /** Cumulative rejected units since start. Never decreases. */
  rejectCount: number;
}

export const SPIKE_KINDS = ["speed", "reject"] as const;

/** An anomaly the simulator can produce: much too fast, or far too many rejects. */
export type SpikeKind = (typeof SPIKE_KINDS)[number];
