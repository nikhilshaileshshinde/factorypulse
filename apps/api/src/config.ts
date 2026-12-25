// All environment variables are read and validated here, once, at startup. A missing or malformed value stops
// the process with a readable message instead of failing later in the middle of a request.
import { z } from "zod";

const onOff = z.enum(["on", "off"]).transform((v) => v === "on");

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is not set. See apps/api/.env.example"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** Signs the access tokens. Anyone who knows it can impersonate any user. */
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters. See apps/api/.env.example"),
  /** Login attempts allowed per minute and IP address. */
  LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  /** How many reverse proxies stand in front of the API, so rate limits see the real client address. */
  TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  /** Zone the shift times are meant in, e.g. "Asia/Kolkata". */
  PLANT_TIME_ZONE: z.string().default("UTC").refine(isTimeZone, "Not a known time zone"),
  /** Tests turn this off, because they rewrite shifts that are already over. */
  REPORT_CACHE: onOff.default(true),
  /** Telemetry older than this is deleted every hour. Not set: keep everything. */
  TELEMETRY_RETENTION_HOURS: z.coerce.number().int().min(24).optional(),
  /** Turn off to run the API without generating telemetry. */
  SIMULATOR: onOff.default(true),
  SIMULATOR_SEED: z.coerce.number().int().default(42),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
