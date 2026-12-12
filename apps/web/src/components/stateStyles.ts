import type { MachineState } from "@factorypulse/shared";

/**
 * Full class names written out on purpose: Tailwind finds the classes to generate by
 * scanning source files for complete strings, so `bg-${state}` built at runtime would
 * produce no CSS.
 */
export const STATE_STYLES: Record<MachineState, { badge: string; bar: string }> = {
  RUNNING: { badge: "bg-green-100 text-green-800", bar: "bg-running" },
  IDLE: { badge: "bg-yellow-100 text-yellow-800", bar: "bg-idle" },
  SETUP: { badge: "bg-blue-100 text-blue-800", bar: "bg-setup" },
  DOWN: { badge: "bg-red-100 text-red-800", bar: "bg-down" },
};
