// SQL for the tools that have no counterpart in packages/queries.
import type { Query } from "@factorypulse/queries";

export interface Range {
  from: Date;
  to: Date;
}
export interface Scope {
  lineId?: string | undefined;
  machineId?: string | undefined;
}

export function listMachines(query: Query, lineId?: string) {
  return query(
    `SELECT m.id, m.name, m.line_id AS "lineId", l.name AS "lineName", m.nominal_speed AS "nominalSpeedPerMin",
            t.state AS "lastState", t.speed AS "lastSpeedPerMin", t.ts AS "lastReadingAt"
     FROM machines m
     JOIN lines l ON l.id = m.line_id
     LEFT JOIN LATERAL (
       SELECT state, speed, ts FROM telemetry WHERE machine_id = m.id ORDER BY ts DESC LIMIT 1
     ) t ON true
     WHERE $1::text IS NULL OR m.line_id = $1
     ORDER BY m.id`,
    [lineId ?? null],
  );
}

export type DowntimeGrouping = "reason" | "machine" | "line";
// The caller picks a key; the SQL behind it is fixed, so no text from outside reaches the query.
const GROUP_KEY: Record<DowntimeGrouping, string> = {
  reason: "coalesce(d.reason::text, 'NOT_LOGGED')",
  machine: "m.id || ' ' || m.name",
  line: "m.line_id",
};

/** Stops that overlap the range. Only the part inside the range counts, and a running stop counts until now. */
export function getDowntime(query: Query, { from, to, lineId, machineId }: Range & Scope, groupBy: DowntimeGrouping) {
  return query<{ key: string; stops: number; minutes: number }>(
    `SELECT ${GROUP_KEY[groupBy]} AS key,
            count(*)::int AS stops,
            round((sum(extract(epoch FROM
              least(coalesce(d.end_ts, now()), $2::timestamptz) - greatest(d.start_ts, $1::timestamptz)
            )) / 60)::numeric, 1)::float8 AS minutes
     FROM downtime_events d
     JOIN machines m ON m.id = d.machine_id
     WHERE d.start_ts < $2 AND coalesce(d.end_ts, now()) > $1
       AND ($3::text IS NULL OR m.line_id = $3) AND ($4::text IS NULL OR m.id = $4)
     GROUP BY 1
     ORDER BY minutes DESC, key`,
    [from, to, lineId ?? null, machineId ?? null],
  );
}

export function listAlerts(
  query: Query,
  { from, to, lineId, machineId, status, limit }: Range & Scope & { status?: string | undefined; limit: number },
) {
  return query(
    `SELECT a.machine_id AS "machineId", m.name AS "machineName", m.line_id AS "lineId",
            a.kind, a.value, a.status, a.ts AS "raisedAt", a.acked_at AS "acknowledgedAt",
            floor(extract(epoch FROM now() - a.ts) / 60)::int AS "ageMinutes"
     FROM alerts a
     JOIN machines m ON m.id = a.machine_id
     WHERE a.ts >= $1 AND a.ts <= $2
       AND ($3::text IS NULL OR m.line_id = $3) AND ($4::text IS NULL OR m.id = $4)
       AND ($5::text IS NULL OR a.status::text = $5)
     ORDER BY a.ts DESC
     LIMIT $6`,
    [from, to, lineId ?? null, machineId ?? null, status ?? null, limit],
  );
}
