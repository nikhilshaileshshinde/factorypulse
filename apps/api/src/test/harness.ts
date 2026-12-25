// Shared by the API test files: a real app on the test database, freshly seeded.
import type { FastifyInstance } from "fastify";
import { inject } from "vitest";
import { buildApp } from "../app.ts";
import { loadConfig } from "../config.ts";
import { createPrismaClient } from "../db.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { seedDatabase } from "../seed/seedDatabase.ts";

export interface Harness {
  app: FastifyInstance;
  prisma: PrismaClient;
  close(): Promise<void>;
}

export async function createHarness(): Promise<Harness> {
  const databaseUrl = inject("databaseUrl");
  const prisma = createPrismaClient(databaseUrl);
  await resetDatabase(prisma);
  const config = loadConfig({ DATABASE_URL: databaseUrl, LOG_LEVEL: "silent", SIMULATOR: "off" });
  const app = await buildApp({ config, prisma });
  await app.ready();
  return {
    app,
    prisma,
    async close() {
      await app.close();
      await prisma.$disconnect();
    },
  };
}

export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  // CASCADE from these three reaches every other table that has rows in tests.
  await prisma.$executeRaw`TRUNCATE plants, users, shifts RESTART IDENTITY CASCADE`;
  await seedDatabase(prisma);
}
