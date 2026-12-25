// Entry point. The client starts this process and talks to it over stdin and stdout, so nothing but protocol
// messages may be written to stdout: logs go to stderr.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { connectReadOnly } from "./db.ts";
import { createServer } from "./server.ts";

const url = process.env["MCP_DATABASE_URL"];
if (!url) {
  console.error("MCP_DATABASE_URL is not set. Run `npm run mcp:setup`.");
  process.exit(1);
}

const db = await connectReadOnly(url);
const server = createServer({ query: db.query, timeZone: process.env["PLANT_TIME_ZONE"] ?? "UTC" });
server.server.onclose = () => void db.close();
// The client ends the session by closing stdin.
process.stdin.on("end", () => void server.close());
await server.connect(new StdioServerTransport());
