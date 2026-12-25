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

// ---------- Auth ----------

export const ROLES = ["ADMIN", "SUPERVISOR", "OPERATOR"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: roleSchema,
  /** The one line an operator may see. Null for supervisors and admins (all lines). */
  lineId: z.string().nullable(),
});
export type User = z.infer<typeof userSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  // The cap keeps someone from making the server hash megabytes.
  password: z.string().min(1).max(200),
});

export const sessionSchema = z.object({ accessToken: z.string(), user: userSchema });
export type Session = z.infer<typeof sessionSchema>;

// ---------- Alerts ----------

export const ALERT_KINDS = ["SPEED_ANOMALY", "REJECT_ANOMALY"] as const;
export const ALERT_STATUSES = ["OPEN", "ACKNOWLEDGED"] as const;

export const alertSchema = z.object({
  id: z.string(),
  machineId: z.string(),
  /** Epoch milliseconds. */
  ts: z.number().int(),
  kind: z.enum(ALERT_KINDS),
  /** The reading that triggered the alert: speed in units per minute, or reject rate as a fraction. */
  value: z.number(),
  status: z.enum(ALERT_STATUSES),
  /** Email of whoever acknowledged it. */
  ackedBy: z.string().nullable(),
  ackedAt: z.number().int().nullable(),
});
export type Alert = z.infer<typeof alertSchema>;
