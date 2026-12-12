// Shared by the web app, the API and (later) the MCP server, so all three use identical types.

export type MachineState = "RUNNING" | "IDLE" | "SETUP" | "DOWN";

export const MACHINE_STATES: readonly MachineState[] = ["RUNNING", "IDLE", "SETUP", "DOWN"];

export interface Machine {
  id: string;
  name: string;
  lineId: string;
  /** Units per minute at normal running speed. */
  nominalSpeed: number;
  /** Seconds per unit at nominal speed (60 / nominalSpeed). Used for OEE performance later. */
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
