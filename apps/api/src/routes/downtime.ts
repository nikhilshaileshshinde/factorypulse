import { downtimeReasonSchema, downtimeSchema, errorSchema, type Downtime } from "@factorypulse/shared";
import { z } from "zod";
import { lineScope } from "../auth/guards.ts";
import { HttpError } from "../errors.ts";
import type { DowntimeEvent, PrismaClient } from "../generated/prisma/client.ts";
import type { App } from "../types.ts";

const MAX_RANGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ROWS = 500;
/** Every change stores an audit row, so without a limit a script could fill the database. */
const REASONS_PER_MINUTE = 10;

const epochMs = z.coerce.number().int().nonnegative().describe("Epoch milliseconds");

function toDto(e: DowntimeEvent): Downtime {
  return { ...e, startTs: e.startTs.getTime(), endTs: e.endTs?.getTime() ?? null };
}

export function downtimeRoutes(app: App, prisma: PrismaClient): void {
  app.get(
    "/downtime",
    {
      schema: {
        tags: ["downtime"],
        summary: `Stops that overlap a time range (at most 7 days), newest first, at most ${MAX_ROWS}`,
        querystring: z.object({ from: epochMs, to: epochMs.optional(), lineId: z.string().optional() }),
        response: { 200: z.array(downtimeSchema), 400: errorSchema, 403: errorSchema },
      },
    },
    async (req) => {
      const { from, to = Date.now() } = req.query;
      const lineId = lineScope(req.user, req.query.lineId);
      if (to < from || to - from > MAX_RANGE_MS) throw new HttpError(400, "Range must be between 0 and 7 days");
      const events = await prisma.downtimeEvent.findMany({
        where: {
          ...(lineId && { machine: { lineId } }),
          startTs: { lt: new Date(to) },
          OR: [{ endTs: null }, { endTs: { gt: new Date(from) } }],
        },
        orderBy: { startTs: "desc" },
        take: MAX_ROWS,
      });
      return events.map(toDto);
    },
  );

  app.post(
    "/downtime/:id/reason",
    {
      // Counted per user, not per address: behind a proxy many visitors share one address.
      config: { rateLimit: { max: REASONS_PER_MINUTE, timeWindow: "1 minute", keyGenerator: (req) => req.user.sub } },
      schema: {
        tags: ["downtime"],
        summary: "Log why a machine stopped (all roles, operators on their own line)",
        params: z.object({ id: z.uuid() }),
        body: downtimeReasonSchema,
        response: { 200: downtimeSchema, 403: errorSchema, 404: errorSchema, 429: errorSchema },
      },
    },
    async (req) => {
      const { id } = req.params;
      const { reason } = req.body;
      const event = await prisma.downtimeEvent.findUnique({ where: { id }, include: { machine: true } });
      if (!event) throw new HttpError(404, "No such downtime event");
      lineScope(req.user, event.machine.lineId);
      if (event.reason === reason) return toDto(event); // nothing changed, so nothing to audit
      const [updated] = await prisma.$transaction([
        prisma.downtimeEvent.update({ where: { id }, data: { reason } }),
        prisma.auditLog.create({
          data: { userId: req.user.sub, action: `DOWNTIME_REASON:${reason}`, entity: "downtime_event", entityId: id },
        }),
      ]);
      return toDto(updated);
    },
  );
}
