import { auditEntrySchema, errorSchema } from "@factorypulse/shared";
import { z } from "zod";
import { requireRole } from "../auth/guards.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { App } from "../types.ts";

export function auditRoutes(app: App, prisma: PrismaClient): void {
  app.get(
    "/audit",
    {
      onRequest: requireRole("ADMIN"),
      schema: {
        tags: ["audit"],
        summary: "Who did what, newest first, last 200 entries (admin)",
        response: { 200: z.array(auditEntrySchema), 403: errorSchema },
      },
    },
    async () => {
      const rows = await prisma.auditLog.findMany({
        orderBy: { id: "desc" },
        take: 200,
        include: { user: { select: { email: true } } },
      });
      return rows.map((r) => ({
        // BigInt has no JSON form.
        id: r.id.toString(),
        user: r.user.email,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        ts: r.ts.getTime(),
      }));
    },
  );
}
