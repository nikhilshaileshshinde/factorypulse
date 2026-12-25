import { errorSchema, spikeSchema } from "@factorypulse/shared";
import { z } from "zod";
import { requireRole } from "../auth/guards.ts";
import type { Config } from "../config.ts";
import { HttpError } from "../errors.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { SpikeQueue } from "../simulator/spikes.ts";
import type { App } from "../types.ts";

export function simulatorRoutes(app: App, prisma: PrismaClient, config: Config, spikes: SpikeQueue): void {
  app.post(
    "/simulator/spike",
    {
      onRequest: requireRole("SUPERVISOR", "ADMIN"),
      schema: {
        tags: ["simulator"],
        summary: "Plant an anomaly on a machine, for demos and tests (supervisor, admin)",
        body: spikeSchema,
        response: { 202: z.object({ planted: z.literal(true) }), 403: errorSchema, 404: errorSchema, 409: errorSchema },
      },
    },
    async (req, reply) => {
      const { machineId, kind } = req.body;
      if (!config.SIMULATOR) throw new HttpError(409, "The simulator is switched off");
      const machine = await prisma.machine.findUnique({ where: { id: machineId }, select: { id: true } });
      if (!machine) throw new HttpError(404, `No machine ${machineId}`);
      spikes.plant(machineId, kind);
      return reply.code(202).send({ planted: true });
    },
  );
}
