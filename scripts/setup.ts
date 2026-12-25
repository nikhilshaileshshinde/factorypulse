// `npm run setup`: everything between `npm install` and `npm run dev`. Safe to run again: it keeps an existing
// .env and existing telemetry. Needs Docker Desktop to be running.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

const run = (command: string) => {
  console.log(`\n> ${command}`);
  execSync(command, { stdio: "inherit" });
};

if (!existsSync("apps/api/.env")) {
  // The throwaway password from compose.yaml; the database only listens on this computer.
  const url = "postgresql://fp:fp_local_only@localhost:5432/factorypulse";
  writeFileSync("apps/api/.env", `DATABASE_URL=${url}\nJWT_SECRET=${randomBytes(32).toString("hex")}\n`, { mode: 0o600 });
  console.log("Wrote apps/api/.env");
}
run("npm run db:up");
run("npm run db:deploy -w apps/api");
run("npm run db:seed");
run("npm run db:seed:history -- --if-empty");
run("npm run mcp:setup");
console.log("\nReady. Start it with `npm run dev` and open http://localhost:5173");
