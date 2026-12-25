// Zod schemas for everything that crosses the network. The API validates with them and generates its OpenAPI
// docs from them; the web app infers its types from them, so the two sides cannot drift apart.
import { z } from "zod";
import { MACHINE_STATES } from "./types.ts";

export const machineStateSchema = z.enum(MACHINE_STATES);

export const machineSchema = z.object({
  id: z.string(),
  name: z.string(),
  lineId: z.string(),
  nominalSpeed: z.number(),
  idealCycleS: z.number(),
});

export const telemetrySchema = z.object({
  machineId: z.string(),
  /** Epoch milliseconds. */
  ts: z.number().int(),
  state: machineStateSchema,
  speed: z.number(),
  goodCount: z.number().int(),
  rejectCount: z.number().int(),
});

/** Shape of every error response. */
export const errorSchema = z.object({
  statusCode: z.number().int(),
  error: z.string(),
  message: z.string(),
});
