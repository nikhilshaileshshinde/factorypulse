// Prisma 7 reads its settings from this file (the schema no longer holds the database URL).
import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma 7 does not load .env by itself. Node's built-in loader does the job without a dotenv dependency.
// The file is optional so `prisma generate` still works in CI, where there is no .env and no database.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // Node 26 runs TypeScript directly, so the seed needs no tsx or build step.
    seed: "node prisma/seed.ts",
  },
  datasource: {
    // Not env("DATABASE_URL"): that helper throws when the variable is missing, which would break
    // `prisma generate` in CI. Commands that do need the database (migrate, seed) fail clearly without it.
    url: process.env["DATABASE_URL"] ?? "",
  },
});
