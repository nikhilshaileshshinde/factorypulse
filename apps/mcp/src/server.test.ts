import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../api/src/db.ts";
import { seedDatabase } from "../../api/src/seed/seedDatabase.ts";
import { prepareTestDatabase, testDatabaseUrl } from "../../api/src/test/testDatabase.ts";
import { connectReadOnly, type ReadOnlyDb } from "./db.ts";
import { createReadOnlyRole } from "./readOnlyRole.ts";
import { createServer } from "./server.ts";

// Wednesday 7 January 2026, 10:00 UTC. "Last night" is the night shift that started on the 6th.
const NOW = new Date("2026-01-07T10:00:00Z");
let adminUrl: string;
let roleUrl: string;
let admin: pg.Client;
let db: ReadOnlyDb;
let client: Client;

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content as Array<{ text: string }>)[0]!.text;
  return { isError: result.isError === true, text, data: result.isError ? null : JSON.parse(text) };
}

beforeAll(async () => {
  adminUrl = testDatabaseUrl("_mcp_test");
  await prepareTestDatabase(adminUrl);
  admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query("TRUNCATE plants, users, shifts RESTART IDENTITY CASCADE");
  const prisma = createPrismaClient(adminUrl);
  await seedDatabase(prisma);
  await prisma.$disconnect();

  // Night shift: M-05 runs 60 of 100 seconds, M-06 runs all of them.
  await admin.query(`
    INSERT INTO telemetry (machine_id, ts, state, speed, good_count, reject_count)
    SELECT m, '2026-01-06T23:00:00Z'::timestamptz + i * interval '1 second',
           (CASE WHEN m = 'M-05' AND i >= 60 THEN 'DOWN' ELSE 'RUNNING' END)::"MachineState", 45, i, 0
    FROM unnest(ARRAY['M-05', 'M-06']) m, generate_series(0, 99) i`);
  await admin.query(`
    INSERT INTO downtime_events (id, machine_id, start_ts, end_ts, reason) VALUES
      (gen_random_uuid(), 'M-05', '2026-01-06T23:00:00Z', '2026-01-06T23:30:00Z', 'MECHANICAL'),
      (gen_random_uuid(), 'M-06', '2026-01-07T01:00:00Z', '2026-01-07T01:10:00Z', NULL),
      (gen_random_uuid(), 'M-06', '2026-01-07T09:50:00Z', '2026-01-07T10:30:00Z', 'ELECTRICAL'),
      (gen_random_uuid(), 'M-01', '2026-01-07T02:00:00Z', '2026-01-07T03:00:00Z', 'CHANGEOVER')`);
  await admin.query(`
    INSERT INTO alerts (id, machine_id, ts, kind, value, status) VALUES
      (gen_random_uuid(), 'M-05', '2026-01-07T07:00:00Z', 'SPEED_ANOMALY', 63, 'OPEN'),
      (gen_random_uuid(), 'M-06', '2026-01-07T09:45:00Z', 'SPEED_ANOMALY', 63, 'OPEN'),
      (gen_random_uuid(), 'M-01', '2026-01-07T06:00:00Z', 'REJECT_ANOMALY', 0.2, 'ACKNOWLEDGED')`);

  // Its own role name: roles belong to the whole server, and the real one's password must not change.
  roleUrl = await createReadOnlyRole(adminUrl, "factorypulse_mcp_test", "test-only");
  db = await connectReadOnly(roleUrl);
  client = new Client({ name: "test", version: "0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer({ query: db.query, timeZone: "UTC", now: () => NOW }).connect(serverSide);
  await client.connect(clientSide);
}, 30_000);

afterAll(async () => {
  await client?.close();
  await db?.close();
  await admin?.end();
});

describe("the demo questions", () => {
  it("which machine had the worst OEE on the last night shift, and why?", async () => {
    const { data } = await call("get_oee", { shiftId: "NIGHT" });
    expect(data).toMatchObject({ date: "2026-01-06", from: "2026-01-06T22:00:00.000Z", stillRunning: false });
    expect(data.machines[0]).toMatchObject({ machineId: "M-05", availabilityPct: 60 });
    expect(data.machines[1]).toMatchObject({ machineId: "M-06", availabilityPct: 100 });

    const why = await call("get_downtime", { from: data.from, to: data.to, machineId: "M-05" });
    expect(why.data.groups).toEqual([{ key: "MECHANICAL", stops: 1, minutes: 30 }]);
  });

  it("how much downtime did Line 2 have, by reason?", async () => {
    const { data } = await call("get_downtime", { lineId: "L2" });
    expect(data.groups).toEqual([
      { key: "MECHANICAL", stops: 1, minutes: 30 },
      { key: "ELECTRICAL", stops: 1, minutes: 10 }, // only the part before `to`
      { key: "NOT_LOGGED", stops: 1, minutes: 10 },
    ]);
  });

  it("which alerts have been open for more than an hour?", async () => {
    const { data } = await call("list_alerts", { status: "OPEN", to: "2026-01-07T09:00:00Z" });
    expect(data.alerts).toHaveLength(1);
    expect(data.alerts[0]).toMatchObject({ machineId: "M-05", machineName: "CNC Mill 1" });
  });
});

describe("tools", () => {
  it("are four, and all marked read-only", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["get_downtime", "get_oee", "list_alerts", "list_machines"]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
  });

  it("list_machines filters by line and shows the last state", async () => {
    const { data } = await call("list_machines", { lineId: "L2" });
    expect(data.machines).toHaveLength(4);
    expect(data.machines[0]).toMatchObject({ id: "M-05", lineName: "Line 2", lastState: "DOWN" });
  });

  it("get_oee without a shift takes the one running now, and says when there is no data", async () => {
    const { data } = await call("get_oee");
    expect(data).toMatchObject({ shiftId: "MORNING", date: "2026-01-07", stillRunning: true, machines: [] });
    expect(data.note).toMatch(/No telemetry/);
  });

  it.each([
    ["get_downtime", { from: "2025-12-01T00:00:00Z" }, /at most 7 days/],
    ["get_downtime", { from: "2026-01-07T09:00:00Z", to: "2026-01-07T08:00:00Z" }, /before/],
    ["get_downtime", { from: "yesterday" }, /from/],
    ["get_downtime", { lineId: "L9" }, /Unknown line. Lines: L1, L2/],
    ["get_oee", { machineId: "M-99" }, /Unknown machine/],
    ["get_oee", { shiftId: "NIGHT", date: "2026-01-07" }, /not started/],
    ["get_oee", { date: "2026-01-06" }, /shiftId/],
    ["list_alerts", { status: "OPEN'; DROP TABLE alerts" }, /status/],
  ])("%s refuses %o", async (name, args, message) => {
    const result = await call(name, args);
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(message);
  });
});

describe("the database role", () => {
  const attempt = async (sql: string) => {
    // A plain connection, without the read-only session setting: the role alone must be enough.
    const c = new pg.Client({ connectionString: roleUrl });
    await c.connect();
    try {
      return await c.query(sql).then(() => "allowed", (e: Error) => e.message);
    } finally {
      await c.end();
    }
  };

  it.each([
    "SELECT email FROM users",
    "SELECT * FROM refresh_tokens",
    "SELECT * FROM audit_log",
    "UPDATE alerts SET status = 'ACKNOWLEDGED'",
    "DELETE FROM telemetry",
    "INSERT INTO lines VALUES ('L3', 'P1', 'x')",
    "CREATE TABLE x (id int)",
  ])("may not run: %s", async (sql) => {
    expect(await attempt(sql)).toMatch(/permission denied/);
  });

  it("the server refuses to start with the API's own database user", async () => {
    await expect(connectReadOnly(adminUrl)).rejects.toThrow(/mcp:setup/);
  });
});
