// The one place that creates a Prisma client. Prisma 7 talks to Postgres through a driver adapter
// (node-postgres here) instead of its old built-in Rust engine.
import { PrismaPg } from "@prisma/adapter-pg";
import type { Query } from "@factorypulse/queries";
import { PrismaClient } from "./generated/prisma/client.ts";

export function createPrismaClient(connectionString = process.env["DATABASE_URL"]): PrismaClient {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy apps/api/.env.example to apps/api/.env (see README).");
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

/**
 * Runs the shared SQL through Prisma. "Unsafe" in Prisma's name warns about building SQL from user input;
 * here the text is always a constant from @factorypulse/queries and every value is a bound parameter.
 */
export function prismaQuery(prisma: PrismaClient): Query {
  return (sql, params) => prisma.$queryRawUnsafe(sql, ...params);
}
