import type { Query } from "./query.ts";

export interface ShiftWindow {
  /** Epoch milliseconds. */
  from: number;
  to: number;
}

/**
 * Real start and end of a shift on a given date, or null when there is no such shift. Shift times are wall-clock
 * times in the plant's time zone. A night shift belongs to the date it starts on and ends on the next day.
 */
export async function getShiftWindow(
  query: Query,
  args: { date: string; shiftId: string; timeZone: string },
): Promise<ShiftWindow | null> {
  const rows = await query<ShiftWindow>(
    `SELECT (extract(epoch FROM ($1::date + start_time) AT TIME ZONE $3::text) * 1000)::float8 AS "from",
            (extract(epoch FROM ($1::date + end_time
              + CASE WHEN end_time <= start_time THEN interval '1 day' ELSE interval '0' END
            ) AT TIME ZONE $3::text) * 1000)::float8 AS "to"
     FROM shifts
     WHERE id = $2::text`,
    [args.date, args.shiftId, args.timeZone],
  );
  return rows[0] ?? null;
}

/** The shift running at `at`, with the date it started on. */
export async function getShiftAt(
  query: Query,
  args: { at: Date; timeZone: string },
): Promise<{ shiftId: string; date: string } | null> {
  const rows = await query<{ shiftId: string; date: string }>(
    `WITH local AS (SELECT $1::text::timestamptz AT TIME ZONE $2::text AS ts)
     SELECT s.id AS "shiftId", d.date::text AS "date"
     FROM local
     -- A night shift that is running now may have started yesterday.
     CROSS JOIN LATERAL (VALUES (local.ts::date), (local.ts::date - 1)) AS d(date)
     CROSS JOIN shifts s
     WHERE local.ts >= d.date + s.start_time
       AND local.ts < d.date + s.end_time + CASE WHEN s.end_time <= s.start_time THEN interval '1 day' ELSE interval '0' END
     LIMIT 1`,
    [args.at.toISOString(), args.timeZone],
  );
  return rows[0] ?? null;
}
