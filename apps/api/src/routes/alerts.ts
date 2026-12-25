import { alertSchema, errorSchema, type Alert as AlertDto } from "@factorypulse/shared";
import { z } from "zod";
import { requireRole } from "../auth/guards.ts";
import { HttpError } from "../errors.ts";
import type { Alert, PrismaClient } from "../generated/prisma/client.ts";
import type { App } from "../types.ts";

export const withAcker = { ackedBy: { select: { email: true } } } as const;

export function toAlertDto(a: Alert & { ackedBy: { email: string } | null }): AlertDto {
  const { id, machineId, kind, value, status } = a;
  return {
    id,
    machineId,
    kind,
    value,
    status,
    ts: a.ts.getTime(),
    ackedBy: a.ackedBy?.email ?? null,
    ackedAt: a.ackedAt?.getTime() ?? null,
  };
}

export function alertRoutes(app: App, prisma: PrismaClient): void {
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
        return tx.alert.findUniqueOrThrow({ where: { id }, include: withAcker });
      });
      return toAlertDto(alert);
    },
  );
}
