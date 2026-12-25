// `npm run mcp:setup`: creates the read-only database role and writes its connection string to apps/mcp/.env.
// Running it again gives the role a new password and rewrites that line; other lines in the file are kept.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createReadOnlyRole } from "./readOnlyRole.ts";

if (!process.env["DATABASE_URL"] && existsSync("../api/.env")) process.loadEnvFile("../api/.env");
const adminUrl = process.env["DATABASE_URL"];
if (!adminUrl) throw new Error("DATABASE_URL is not set. Set up apps/api/.env first (see README).");

const url = await createReadOnlyRole(adminUrl, "factorypulse_mcp", randomBytes(24).toString("hex"));

const others = existsSync(".env") ? readFileSync(".env", "utf8").split(/\r?\n/) : [];
const kept = others.filter((line) => line && !line.startsWith("MCP_DATABASE_URL="));
writeFileSync(".env", [`MCP_DATABASE_URL=${url}`, ...kept, ""].join("\n"), { mode: 0o600 });
console.log("Created the read-only role factorypulse_mcp and wrote apps/mcp/.env");
