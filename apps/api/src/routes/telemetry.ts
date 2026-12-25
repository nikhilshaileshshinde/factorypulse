import { errorSchema, telemetrySchema } from "@factorypulse/shared";
import { z } from "zod";
import { lineScope } from "../auth/guards.ts";
import { HttpError } from "../errors.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { App } from "../types.ts";

/** One hour is what the dashboard shows. The cap stops a single request from reading millions of rows. */
export const MAX_RANGE_MS = 60 * 60 * 1000;

const epochMs = z.coerce.number().int().nonnegative().describe("Epoch milliseconds");

export function telemetryRoutes(app: App, prisma: PrismaClient): void {
  app.get(
    "/telemetry",
    {
      schema: {
        tags: ["telemetry"],
        summary: "Raw readings in a time range (at most one hour), oldest first",
        querystring: z.object({
          machineId: z.string().optional(),
          lineId: z.string().optional(),
          from: epochMs,
          to: epochMs.optional(),
        }),
        response: { 200: z.array(telemetrySchema), 400: errorSchema, 403: errorSchema },
      },
    },
    async (req) => {
      const { machineId, from, to = Date.now() } = req.query;
      const lineId = lineScope(req.user, req.query.lineId);
      if (to < from) throw new HttpError(400, "`to` must not be before `from`");
      if (to - from > MAX_RANGE_MS) throw new HttpError(400, "Range too large: at most one hour");

      const machines = await prisma.machine.findMany({
        where: { ...(machineId && { id: machineId }), ...(lineId && { lineId }) },
        select: { id: true },
      });
      const rows = await prisma.telemetry.findMany({
        // An explicit ID list lets Postgres use the (machine_id, ts) index.
        where: { machineId: { in: machines.map((m) => m.id) }, ts: { gte: new Date(from), lte: new Date(to) } },
        orderBy: { ts: "asc" },
        omit: { id: true },
      });
      return rows.map((r) => ({ ...r, ts: r.ts.getTime() }));
    },
  );
}
