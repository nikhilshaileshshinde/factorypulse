// Runs once before the API tests: creates a separate test database and brings it to the latest migration.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import pg from "pg";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

function testDatabaseUrl(): string {
  if (!process.env["TEST_DATABASE_URL"] && existsSync(".env")) process.loadEnvFile(".env");
  const explicit = process.env["TEST_DATABASE_URL"];
  if (explicit) return explicit;
  const dev = process.env["DATABASE_URL"];
  if (!dev) throw new Error("API tests need PostgreSQL. Set TEST_DATABASE_URL, or DATABASE_URL in apps/api/.env");
  const url = new URL(dev);
  url.pathname += "_test";
  return url.toString();
}

export default async function setup(project: TestProject): Promise<void> {
  const url = testDatabaseUrl();
  const name = new URL(url).pathname.slice(1);
  // The tests empty every table, so refuse to touch anything that is not clearly a test database.
  if (!/^\w+_test$/.test(name)) throw new Error(`Refusing to run tests on "${name}": the name must end in _test`);

  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  try {
    await admin.connect();
  } catch (cause) {
    throw new Error("Cannot reach PostgreSQL. Is it running? (`npm run db:up`)", { cause });
  }
  const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
  if (rowCount === 0) await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();

  const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
  execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
  project.provide("databaseUrl", url);
}
