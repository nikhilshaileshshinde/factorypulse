import { errorSchema, oeeSchema, oeeTrendSchema, shiftsSchema } from "@factorypulse/shared";
import { getOee, getOeeTrend, getShiftAt, getShiftWindow } from "@factorypulse/queries";
import { z } from "zod";
import { lineScope } from "../auth/guards.ts";
import { createCache, type Cache } from "../cache.ts";
import type { Config } from "../config.ts";
import { prismaQuery } from "../db.ts";
import { HttpError } from "../errors.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { App } from "../types.ts";

const BUCKET_MINUTES = 15;
/** A finished shift does not change any more; the running one may be a few seconds behind. */
const FINISHED_TTL_MS = 10 * 60_000;
const RUNNING_TTL_MS = 5_000;

const oeeQuery = z.object({
  shiftId: z.string(),
  date: z.iso.date().describe("Date the shift starts on, YYYY-MM-DD"),
  lineId: z.string().optional(),
});

export function kpiRoutes(app: App, prisma: PrismaClient, config: Config): void {
  const query = prismaQuery(prisma);
  const timeZone = config.PLANT_TIME_ZONE;
  const cache: Cache = config.REPORT_CACHE ? createCache() : (_key, _ttlMs, compute) => compute();
  const ttl = (shiftEnd: number) => (shiftEnd < Date.now() ? FINISHED_TTL_MS : RUNNING_TTL_MS);

  async function windowOf(args: { shiftId: string; date: string }) {
    const window = await getShiftWindow(query, { ...args, timeZone });
    if (!window) throw new HttpError(404, `No shift ${args.shiftId}`);
    return window;
  }

  app.get(
    "/shifts",
    { schema: { tags: ["kpi"], summary: "The shifts, and which one is running now", response: { 200: shiftsSchema } } },
    async () => {
      const [rows, current] = await Promise.all([
        prisma.shift.findMany({ orderBy: { startTime: "asc" } }),
        getShiftAt(query, { at: new Date(), timeZone }),
      ]);
      const hhmm = (d: Date) => d.toISOString().slice(11, 16);
      const shifts = rows.map((s) => ({ id: s.id, name: s.name, start: hhmm(s.startTime), end: hhmm(s.endTime) }));
      return { timeZone, current, shifts };
    },
  );

  app.get(
    "/kpi/oee",
    {
      schema: {
        tags: ["kpi"],
        summary: "OEE of one shift: total and per machine",
        querystring: oeeQuery,
        response: { 200: oeeSchema, 403: errorSchema, 404: errorSchema },
      },
    },
    async (req) => {
      const lineId = lineScope(req.user, req.query.lineId);
      const window = await windowOf(req.query);
      // lineId comes from lineScope, so an operator can never be served another line's cached report.
      const oee = await cache(`oee/${window.from}/${window.to}/${lineId}`, ttl(window.to), () =>
        getOee(query, { ...window, lineId }),
      );
      return { ...window, ...oee };
    },
  );

  app.get(
    "/kpi/oee/trend",
    {
      schema: {
        tags: ["kpi"],
        summary: `OEE of one shift per line, in ${BUCKET_MINUTES}-minute buckets`,
        querystring: oeeQuery,
        response: { 200: oeeTrendSchema, 403: errorSchema, 404: errorSchema },
      },
    },
    async (req) => {
      const lineId = lineScope(req.user, req.query.lineId);
      const window = await windowOf(req.query);
      const points = await cache(`trend/${window.from}/${window.to}/${lineId}`, ttl(window.to), () =>
        getOeeTrend(query, { ...window, lineId, bucketMinutes: BUCKET_MINUTES }),
      );
      return { ...window, bucketMs: BUCKET_MINUTES * 60_000, points };
    },
  );
}
