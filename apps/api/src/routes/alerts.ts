import { ALERT_STATUSES, alertSchema, errorSchema } from "@factorypulse/shared";
import { z } from "zod";
import { toAlertDto, withAcker } from "../anomaly/alertDto.ts";
import { lineScope, requireRole } from "../auth/guards.ts";
import { HttpError } from "../errors.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { LiveHub } from "../live/hub.ts";
import type { App } from "../types.ts";

const MAX_ROWS = 200;

export function alertRoutes(app: App, prisma: PrismaClient, hub: LiveHub): void {
  app.get(
    "/alerts",
    {
      schema: {
        tags: ["alerts"],
        summary: `Alerts, newest first, at most ${MAX_ROWS}`,
        querystring: z.object({ status: z.enum(ALERT_STATUSES).optional(), lineId: z.string().optional() }),
        response: { 200: z.array(alertSchema), 403: errorSchema },
      },
    },
    async (req) => {
      const lineId = lineScope(req.user, req.query.lineId);
      const { status } = req.query;
      const alerts = await prisma.alert.findMany({
        where: { ...(status && { status }), ...(lineId && { machine: { lineId } }) },
        orderBy: { ts: "desc" },
        take: MAX_ROWS,
        include: withAcker,
      });
      return alerts.map(toAlertDto);
    },
  );

  app.post(
    "/alerts/:id/ack",
    {
      onRequest: requireRole("SUPERVISOR", "ADMIN"),
      schema: {
        tags: ["alerts"],
        summary: "Acknowledge an open alert (supervisor, admin)",
        params: z.object({ id: z.uuid() }),
        response: { 200: alertSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema },
      },
    },
    async (req) => {
      const { id } = req.params;
      const userId = req.user.sub;
      // One transaction: an acknowledgement without its audit row (or the reverse) can never be stored.
      const alert = await prisma.$transaction(async (tx) => {
        const { count } = await tx.alert.updateMany({
          where: { id, status: "OPEN" },
          data: { status: "ACKNOWLEDGED", ackedById: userId, ackedAt: new Date() },
        });
        if (count === 0) {
          const exists = await tx.alert.findUnique({ where: { id }, select: { id: true } });
          throw exists ? new HttpError(409, "Alert was already acknowledged") : new HttpError(404, "No such alert");
        }
        await tx.auditLog.create({ data: { userId, action: "ALERT_ACK", entity: "alert", entityId: id } });
        return tx.alert.findUniqueOrThrow({
          where: { id },
          include: { ...withAcker, machine: { select: { lineId: true } } },
        });
      });
      const dto = toAlertDto(alert);
      // So the alert also disappears from everyone else's list of open alerts.
      hub.publish({ type: "alert", lineId: alert.machine.lineId, alert: dto });
      return dto;
    },
  );
}
