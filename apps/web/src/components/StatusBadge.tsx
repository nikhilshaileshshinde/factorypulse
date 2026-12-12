import type { MachineState } from "@factorypulse/shared";
import { STATE_STYLES } from "./stateStyles";

/** Colour AND text, so the state is readable without colour (colour-blind users, greyscale prints). */
export function StatusBadge({ state }: { state: MachineState }) {
  return (
    <span
      className={`inline-block min-w-22 rounded-full px-2 py-0.5 text-center text-xs font-semibold ${STATE_STYLES[state].badge}`}
    >
      {state}
    </span>
  );
}
