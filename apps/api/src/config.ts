// All environment variables are read and validated here, once, at startup. A missing or malformed value stops
// the process with a readable message instead of failing later in the middle of a request.
import { z } from "zod";

const onOff = z.enum(["on", "off"]).transform((v) => v === "on");

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is not set. See apps/api/.env.example"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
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
