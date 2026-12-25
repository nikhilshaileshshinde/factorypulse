import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { App } from "../types.ts";

export function healthRoutes(app: App, prisma: PrismaClient): void {
  app.get(
    "/health",
    {
      schema: {
        tags: ["system"],
        summary: "Is the API up and can it reach the database?",
        response: { 200: z.object({ status: z.literal("ok") }) },
      },
    },
    async () => {
      await prisma.$queryRaw`SELECT 1`;
      return { status: "ok" as const };
    },
  );
}
