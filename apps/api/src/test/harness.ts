// Shared by the API test files: a real app on the test database, freshly seeded.
import type { Role } from "@factorypulse/shared";
import type { FastifyInstance } from "fastify";
import { inject } from "vitest";
import { buildApp } from "../app.ts";
import { loadConfig } from "../config.ts";
import { createPrismaClient } from "../db.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { LiveHub } from "../live/hub.ts";
import { SpikeQueue } from "../simulator/spikes.ts";
import { DEMO_PASSWORD, seedDatabase } from "../seed/seedDatabase.ts";

export interface Harness {
  app: FastifyInstance;
  prisma: PrismaClient;
  hub: LiveHub;
  spikes: SpikeQueue;
  /** Request headers carrying an access token for the demo user with this role. */
  as(role: Role): Promise<{ authorization: string }>;
  close(): Promise<void>;
}

export async function createHarness(env: Record<string, string> = {}): Promise<Harness> {
  const databaseUrl = inject("databaseUrl");
  const prisma = createPrismaClient(databaseUrl);
  await resetDatabase(prisma);
  const config = loadConfig({
    DATABASE_URL: databaseUrl,
    JWT_SECRET: "test-only-secret-test-only-secret",
    LOG_LEVEL: "silent",
    SIMULATOR: "off",
    LOGIN_RATE_LIMIT: "1000",
    REPORT_CACHE: "off",
    ...env,
  });
  const hub = new LiveHub();
  const spikes = new SpikeQueue();
  const app = await buildApp({ config, prisma, hub, spikes });
  await app.ready();
  return {
    app,
    prisma,
    hub,
    spikes,
    async as(role) {
      const payload = { email: demoEmail(role), password: DEMO_PASSWORD };
      const res = await app.inject({ method: "POST", url: "/auth/login", payload });
      return { authorization: `Bearer ${res.json().accessToken}` };
    },
    async close() {
      await app.close();
      await prisma.$disconnect();
    },
  };
}

export const demoEmail = (role: Role) => `${role.toLowerCase()}@factorypulse.test`;

export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  // CASCADE from these three reaches every other table that has rows in tests.
  await prisma.$executeRaw`TRUNCATE plants, users, shifts RESTART IDENTITY CASCADE`;
  await seedDatabase(prisma);
}
