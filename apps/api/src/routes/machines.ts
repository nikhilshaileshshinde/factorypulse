import { errorSchema, machineSchema } from "@factorypulse/shared";
import { z } from "zod";
import { lineScope } from "../auth/guards.ts";
import { HttpError } from "../errors.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { App } from "../types.ts";

export function machineRoutes(app: App, prisma: PrismaClient): void {
  app.get(
    "/machines",
    {
      schema: {
        tags: ["machines"],
        summary: "List machines, optionally for one line",
        querystring: z.object({ lineId: z.string().optional() }),
        response: { 200: z.array(machineSchema), 403: errorSchema },
      },
    },
    async (req) => {
      const lineId = lineScope(req.user, req.query.lineId);
      return prisma.machine.findMany({ where: lineId ? { lineId } : {}, orderBy: { id: "asc" } });
    },
  );

  app.get(
    "/machines/:id",
    {
      schema: {
        tags: ["machines"],
        summary: "Get one machine",
        params: z.object({ id: z.string() }),
        response: { 200: machineSchema, 403: errorSchema, 404: errorSchema },
      },
    },
    async (req) => {
      const machine = await prisma.machine.findUnique({ where: { id: req.params.id } });
      if (!machine) throw new HttpError(404, `No machine ${req.params.id}`);
      lineScope(req.user, machine.lineId);
      return machine;
    },
  );
}
