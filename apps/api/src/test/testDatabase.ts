// Creates test databases and brings them to the latest migration. Used by the API tests and the end-to-end tests.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import pg from "pg";

// Relative to this file, not to the working directory: tests of other workspaces use it too.
const API_FOLDER = fileURLToPath(new URL("../../", import.meta.url));
const ENV_FILE = `${API_FOLDER}.env`;

/** TEST_DATABASE_URL if set (CI), otherwise the development database's name plus `suffix`. */
export function testDatabaseUrl(suffix = "_test"): string {
  if (!process.env["TEST_DATABASE_URL"] && existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const explicit = process.env["TEST_DATABASE_URL"];
  if (explicit) return explicit;
  const dev = process.env["DATABASE_URL"];
  if (!dev) throw new Error("Tests need PostgreSQL. Set TEST_DATABASE_URL, or DATABASE_URL in apps/api/.env");
  const url = new URL(dev);
  url.pathname += suffix;
  return url.toString();
}

export async function prepareTestDatabase(url: string): Promise<void> {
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
    cwd: API_FOLDER, // where prisma.config.ts is
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
}
