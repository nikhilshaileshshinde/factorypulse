import type { OeeTrend } from "@factorypulse/shared";

/** One chart row per time bucket: `{ ts, L1: 0.81, L2: 0.78 }`. */
export type TrendRow = { ts: number } & Record<string, number | null>;

/**
 * The API returns one point per line and bucket, and only where there is data. The chart wants one row per bucket
 * for the whole shift. Missing values become null, so the line breaks instead of bridging a period nobody measured.
 */
export function pivotTrend({ from, to, bucketMs, points }: OeeTrend, lineIds: readonly string[]): TrendRow[] {
  const values = new Map(points.map((p) => [`${p.lineId}@${p.ts}`, p.oee]));
  const rows: TrendRow[] = [];
  for (let ts = from; ts < to; ts += bucketMs) {
    const row: TrendRow = { ts };
    for (const id of lineIds) row[id] = values.get(`${id}@${ts}`) ?? null;
    rows.push(row);
  }
  return rows;
}
