import type { MachineState } from "../sim/types";

/** Colour AND text, so the state is readable without colour (colour-blind users, greyscale prints). */
export function StatusBadge({ state }: { state: MachineState }) {
  return <span className={`state state-${state.toLowerCase()}`}>{state}</span>;
}
