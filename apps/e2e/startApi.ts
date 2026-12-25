// Starts the real API on its own database. Run by Playwright with apps/api as the working directory.
import { execFileSync } from "node:child_process";
import { createPrismaClient } from "../api/src/db.ts";
import { seedDatabase } from "../api/src/seed/seedDatabase.ts";
import { prepareTestDatabase, testDatabaseUrl } from "../api/src/test/testDatabase.ts";

const url = testDatabaseUrl("_e2e_test");
await prepareTestDatabase(url);
process.env["DATABASE_URL"] = url;

const prisma = createPrismaClient(url);
await seedDatabase(prisma);
// An hour of history: the detector needs recent readings before it can call anything unusual.
execFileSync(process.execPath, ["prisma/seedHistory.ts", "--hours", "1", "--reset"], { stdio: "inherit" });
await prisma.alert.deleteMany(); // start without open alerts, so that a new one is really new
await prisma.$disconnect();

await import("../api/src/index.ts");
