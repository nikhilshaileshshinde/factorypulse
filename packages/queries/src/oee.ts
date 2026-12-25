// OEE = availability x performance x quality, computed in Postgres so that hundreds of thousands of readings
// never leave the database.
//
//   availability = run time / planned time
//   performance  = (ideal cycle time x units made) / run time
//   quality      = good units / units made
//
// Planned time is the time the machine was monitored. Seconds without telemetry (API restarting, network down)
// count neither for nor against it: we do not know what the machine did.
import type { Query } from "./query.ts";
import type { ShiftWindow } from "./shifts.ts";

export interface OeeArgs extends ShiftWindow {
  lineId?: string | undefined;
  machineId?: string | undefined;
}

export interface OeeFigures {
  plannedS: number;
  runS: number;
  goodCount: number;
  rejectCount: number;
  availability: number;
  performance: number;
  quality: number;
  oee: number;
}

/** Readings further apart than this many seconds mean the data stopped, not that the state lasted that long. */
const MAX_GAP_S = 5;

/**
 * $1 from, $2 to (epoch ms), $3 line or null, $4 machine or null.
 *
 * The time range arrives as plain parameters, not as a join with the shifts table: Postgres then knows how small
 * the range is and uses the (machine_id, ts) index. LATERAL reads one machine at a time, which matches the index
 * and keeps each sort small enough for memory. Measured in docs/oee-query-plan.md.
 */
const FACTS_CTE = `
readings AS (
  SELECT m.id AS machine_id, m.line_id, m.ideal_cycle_s, r.*
  FROM machines m
  CROSS JOIN LATERAL (
    SELECT t.ts, t.state, t.good_count, t.reject_count,
           extract(epoch FROM lead(t.ts) OVER w - t.ts)::float8 AS gap_s,
           t.good_count - lag(t.good_count) OVER w AS good_delta,
           t.reject_count - lag(t.reject_count) OVER w AS reject_delta
    FROM telemetry t
    WHERE t.machine_id = m.id
      AND t.ts >= to_timestamp($1::float8 / 1000) AND t.ts < to_timestamp($2::float8 / 1000)
    WINDOW w AS (ORDER BY t.ts)
  ) r
  WHERE ($3::text IS NULL OR m.line_id = $3::text) AND ($4::text IS NULL OR m.id = $4::text)
),
facts AS (
  SELECT machine_id, line_id, ideal_cycle_s, ts,
         -- How long this reading speaks for. The last one, or one before a gap, counts as one tick.
         CASE WHEN gap_s <= ${MAX_GAP_S} THEN gap_s ELSE 1 END AS duration_s,
         state = 'RUNNING' AS running,
         -- Counters are cumulative, so output is the difference. A counter that went down was reset to zero.
         CASE WHEN good_delta < 0 THEN good_count ELSE coalesce(good_delta, 0) END AS good,
         CASE WHEN reject_delta < 0 THEN reject_count ELSE coalesce(reject_delta, 0) END AS rejects
  FROM readings
)`;

/** Turns grouped sums into ratios. nullif() guards the divisions: a machine that never ran has OEE 0, not an error. */
const RATIOS = `
  planned_s AS "plannedS", run_s AS "runS", good AS "goodCount", rejects AS "rejectCount",
  a AS "availability", p AS "performance", q AS "quality", a * p * q AS "oee"
FROM sums
CROSS JOIN LATERAL (
  SELECT coalesce(run_s / nullif(planned_s, 0), 0) AS a,
         coalesce(ideal_s / nullif(run_s, 0), 0) AS p,
         coalesce(good::float8 / nullif(good + rejects, 0), 0) AS q
) ratios`;

const SUMS = `
  sum(duration_s)::float8 AS planned_s,
  coalesce(sum(duration_s) FILTER (WHERE running), 0)::float8 AS run_s,
  sum(good)::int AS good,
  sum(rejects)::int AS rejects,
  sum(ideal_cycle_s * (good + rejects))::float8 AS ideal_s
FROM facts`;

const params = (a: OeeArgs) => [a.from, a.to, a.lineId ?? null, a.machineId ?? null];

/** One row per machine, plus the total over all of them. A machine without telemetry in the shift has no row. */
export async function getOee(
  query: Query,
  args: OeeArgs,
): Promise<{ total: OeeFigures | null; machines: Array<OeeFigures & { machineId: string }> }> {
  // GROUPING SETS gives the machine rows and the grand total in a single pass over the telemetry.
  const rows = await query<OeeFigures & { machineId: string | null }>(OEE_SQL, params(args));
  const machines: Array<OeeFigures & { machineId: string }> = [];
  let total: OeeFigures | null = null;
  for (const { machineId, ...figures } of rows) {
    if (machineId === null) total = figures;
    else machines.push({ machineId, ...figures });
  }
  // The grand total exists even over zero rows; without any machine it means "no data", not "0%".
  return { total: machines.length > 0 ? total : null, machines };
}

export const OEE_SQL = `
WITH ${FACTS_CTE},
sums AS (
  SELECT machine_id, ${SUMS}
  GROUP BY GROUPING SETS ((machine_id), ())
)
SELECT machine_id AS "machineId", ${RATIOS}
ORDER BY machine_id`;

export interface OeeTrendPoint extends OeeFigures {
  lineId: string;
  /** Start of the bucket, epoch milliseconds. */
  ts: number;
}

/** OEE per line in buckets of a few minutes, aligned to `from`. */
export function getOeeTrend(query: Query, args: OeeArgs & { bucketMinutes: number }): Promise<OeeTrendPoint[]> {
  return query<OeeTrendPoint>(
    `WITH ${FACTS_CTE},
     sums AS (
       SELECT line_id,
              date_bin($5::int * interval '1 minute', ts, to_timestamp($1::float8 / 1000)) AS bucket,
              ${SUMS}
       GROUP BY line_id, bucket
     )
     SELECT line_id AS "lineId", (extract(epoch FROM bucket) * 1000)::float8 AS "ts", ${RATIOS}
     ORDER BY bucket, line_id`,
    [...params(args), args.bucketMinutes],
  );
}
