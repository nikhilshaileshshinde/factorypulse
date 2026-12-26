// Fills the past with simulated telemetry and downtime, so OEE and shift reports have something to show right away.
// Usage: npm run db:seed:history -- [--hours 24] [--reset] [--if-empty]
import { parseArgs } from "node:util";
import { createMachines, initialTelemetry, mulberry32, tick, TICK_MS, type Telemetry } from "@factorypulse/shared";
import pg from "pg";
import { createDetector } from "../src/anomaly/detector.ts";
import { loadConfig } from "../src/config.ts";
import { claimWriterRole } from "../src/simulator/writer.ts";

const { values } = parseArgs({
  options: { hours: { type: "string", default: "24" }, reset: { type: "boolean", default: false }, "if-empty": { type: "boolean", default: false } },
});
const hours = Number(values.hours);
if (!(hours > 0 && hours <= 72)) throw new Error("--hours must be between 1 and 72");

const db = new pg.Client({ connectionString: loadConfig().DATABASE_URL });
await db.connect();
try {
  // An API that is still running must stop first, or its counters would mix with the new history.
  if (values.reset) await claimWriterRole(db);
  await db.query("BEGIN");
  if (values.reset) await db.query("TRUNCATE telemetry, downtime_events, alerts RESTART IDENTITY");
  const { rowCount } = await db.query("SELECT 1 FROM telemetry LIMIT 1");
  // History must come before everything else: the counters only ever go up.
  if (rowCount && !values["if-empty"]) throw new Error("There is telemetry already. Stop the API and add --reset to replace it.");
  if (rowCount) console.log("There is telemetry already; nothing to do.");
  else await generate(Date.now() - hours * 3_600_000, hours * 3600);
  await db.query("COMMIT");
} catch (err) {
  await db.query("ROLLBACK");
  throw err;
} finally {
  await db.end();
}

interface PastAlert {
  machineId: string;
  kind: string;
  value: number;
  ts: number;
  ackedAt: number;
}

async function generate(startTs: number, ticks: number): Promise<void> {
  const machines = createMachines();
  const rand = mulberry32(7);
  let latest = machines.map((m) => initialTelemetry(m, startTs - TICK_MS));
  let rows: Telemetry[] = [];
  const downSince = new Map<string, number>();
  const stops: Array<{ machineId: string; start: number; end: number }> = [];

  const detect = createDetector();
  const alerts: PastAlert[] = [];
  const openUntil = new Map<string, number>(); // machine and kind -> when someone acknowledged it

  for (let i = 0; i < ticks; i++) {
    latest = machines.map((m, k) => tick(m, latest[k]!, rand));
    for (const r of latest) {
      const since = downSince.get(r.machineId);
      if (r.state === "DOWN" && since === undefined) downSince.set(r.machineId, r.ts);
      if (r.state !== "DOWN" && since !== undefined) {
        stops.push({ machineId: r.machineId, start: since, end: r.ts });
        downSince.delete(r.machineId);
      }
    }
    for (const r of latest) {
      for (const a of detect(r)) {
        const key = `${r.machineId}/${a.kind}`;
        if (r.ts < (openUntil.get(key) ?? 0)) continue; // one open alert per machine and kind
        const ackedAt = r.ts + (5 + rand() * 175) * 60_000; // somebody looks at it within 3 hours
        openUntil.set(key, ackedAt);
        alerts.push({ ...a, machineId: r.machineId, ts: r.ts, ackedAt });
      }
    }
    rows.push(...latest);
    if (rows.length >= 20_000 || i === ticks - 1) {
      await insertTelemetry(rows);
      rows = [];
    }
  }
  await insertStops(stops, rand);
  await insertAlerts(alerts, startTs + ticks * TICK_MS);
  console.log(`Wrote ${ticks * machines.length} readings, ${stops.length} stops and ${alerts.length} alerts covering ${hours} h.`);
}

/** Whole columns as arrays: far fewer parameters, and much faster, than one placeholder per value. */
async function insertTelemetry(rows: readonly Telemetry[]): Promise<void> {
  await db.query(
    `INSERT INTO telemetry (machine_id, ts, state, speed, good_count, reject_count)
     SELECT m, to_timestamp(ts / 1000.0), s::"MachineState", v, g, r
     FROM unnest($1::text[], $2::float8[], $3::text[], $4::float8[], $5::int[], $6::int[]) AS t(m, ts, s, v, g, r)`,
    [
      rows.map((r) => r.machineId),
      rows.map((r) => r.ts),
      rows.map((r) => r.state),
      rows.map((r) => r.speed),
      rows.map((r) => r.goodCount),
      rows.map((r) => r.rejectCount),
    ],
  );
}

async function insertStops(stops: ReadonlyArray<{ machineId: string; start: number; end: number }>, rand: () => number) {
  // Most stops have a reason, some were never explained: as in real life.
  const reasons = ["MECHANICAL", "MECHANICAL", "ELECTRICAL", "MATERIAL_SHORTAGE", "CHANGEOVER", "QUALITY_CHECK", null, null];
  await db.query(
    `INSERT INTO downtime_events (id, machine_id, start_ts, end_ts, reason)
     SELECT gen_random_uuid(), m, to_timestamp(a / 1000.0), to_timestamp(b / 1000.0), r::"DowntimeReason"
     FROM unnest($1::text[], $2::float8[], $3::float8[], $4::text[]) AS t(m, a, b, r)`,
    [
      stops.map((s) => s.machineId),
      stops.map((s) => s.start),
      stops.map((s) => s.end),
      stops.map(() => reasons[Math.floor(rand() * reasons.length)] ?? null),
    ],
  );
}

/** Alerts whose acknowledgement would lie in the future are still open. */
async function insertAlerts(alerts: readonly PastAlert[], now: number) {
  await db.query(
    `INSERT INTO alerts (id, machine_id, ts, kind, value, status, acked_by, acked_at)
     SELECT gen_random_uuid(), m, to_timestamp(t / 1000.0), k::"AlertKind", v,
            (CASE WHEN a < $6 THEN 'ACKNOWLEDGED' ELSE 'OPEN' END)::"AlertStatus",
            CASE WHEN a < $6 THEN (SELECT id FROM users WHERE role = 'SUPERVISOR' LIMIT 1) END,
            CASE WHEN a < $6 THEN to_timestamp(a / 1000.0) END
     FROM unnest($1::text[], $2::float8[], $3::text[], $4::float8[], $5::float8[]) AS x(m, t, k, v, a)`,
    [
      alerts.map((a) => a.machineId),
      alerts.map((a) => a.ts),
      alerts.map((a) => a.kind),
      alerts.map((a) => a.value),
      alerts.map((a) => a.ackedAt),
      now,
    ],
  );
}
