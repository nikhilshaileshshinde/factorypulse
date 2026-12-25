// Zod schemas for everything that crosses the network. The API validates with them and generates its OpenAPI
// docs from them; the web app infers its types from them, so the two sides cannot drift apart.
import { z } from "zod";
import { MACHINE_STATES, SPIKE_KINDS } from "./types.ts";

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

// ---------- Live messages over the WebSocket ----------

/** What the browser may send. The first message must be `auth`. */
export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("auth"), token: z.string().max(4096) }),
  z.object({ type: z.literal("subscribe"), lineId: z.string().max(64) }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready") }),
  z.object({ type: z.literal("subscribed"), lineId: z.string() }),
  z.object({ type: z.literal("telemetry"), lineId: z.string(), readings: z.array(telemetrySchema) }),
  /** A new alert, or one that was just acknowledged. */
  z.object({ type: z.literal("alert"), lineId: z.string(), alert: alertSchema }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;

/** Close code for "your token is missing, wrong or expired": get a new one, then reconnect. */
export const WS_UNAUTHORIZED = 4401;

// ---------- Shifts, OEE and downtime ----------

export const shiftsSchema = z.object({
  /** IANA name, e.g. "Asia/Kolkata". Shift times are wall-clock times in this zone. */
  timeZone: z.string(),
  current: z.object({ shiftId: z.string(), date: z.string() }).nullable(),
  shifts: z.array(z.object({ id: z.string(), name: z.string(), start: z.string(), end: z.string() })),
});
export type Shifts = z.infer<typeof shiftsSchema>;

export const oeeFiguresSchema = z.object({
  plannedS: z.number(),
  runS: z.number(),
  goodCount: z.number().int(),
  rejectCount: z.number().int(),
  /** These four are fractions: 0.9 means 90%. */
  availability: z.number(),
  performance: z.number(),
  quality: z.number(),
  oee: z.number(),
});
export type OeeFigures = z.infer<typeof oeeFiguresSchema>;

const shiftWindow = { from: z.number(), to: z.number() };

export const oeeSchema = z.object({
  ...shiftWindow,
  /** Null when there is no telemetry in this shift. */
  total: oeeFiguresSchema.nullable(),
  machines: z.array(oeeFiguresSchema.extend({ machineId: z.string() })),
});

export const oeeTrendSchema = z.object({
  ...shiftWindow,
  bucketMs: z.number().int(),
  points: z.array(z.object({ lineId: z.string(), ts: z.number(), oee: z.number() })),
});
export type OeeTrend = z.infer<typeof oeeTrendSchema>;

export const DOWNTIME_REASONS = [
  "MECHANICAL",
  "ELECTRICAL",
  "MATERIAL_SHORTAGE",
  "CHANGEOVER",
  "QUALITY_CHECK",
  "NO_OPERATOR",
  "OTHER",
] as const;

export const downtimeSchema = z.object({
  id: z.string(),
  machineId: z.string(),
  startTs: z.number().int(),
  /** Null while the machine is still down. */
  endTs: z.number().int().nullable(),
  /** Null until someone logs why it stopped. */
  reason: z.enum(DOWNTIME_REASONS).nullable(),
});
export type Downtime = z.infer<typeof downtimeSchema>;

export const downtimeReasonSchema = z.object({ reason: z.enum(DOWNTIME_REASONS) });

// ---------- Audit and simulator ----------

export const auditEntrySchema = z.object({
  id: z.string(),
  user: z.string(),
  action: z.string(),
  entity: z.string(),
  entityId: z.string(),
  ts: z.number().int(),
});

export const spikeSchema = z.object({ machineId: z.string(), kind: z.enum(SPIKE_KINDS) });
