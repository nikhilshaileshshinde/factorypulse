import pg from "pg";
import { afterEach, beforeEach, describe, expect, inject, it, vi } from "vitest";
import { becomeOnlyWriter, claimWriterRole, type WriterRole } from "./writer.ts";

const connectionString = inject("databaseUrl");
const roles: WriterRole[] = [];
let admin: pg.Client;

beforeEach(async () => {
  admin = new pg.Client({ connectionString });
  await admin.connect();
});
afterEach(async () => {
  await Promise.all(roles.splice(0).map((r) => r.release()));
  await admin.end();
});

async function start(stopWriting: () => Promise<void>) {
  const role = await becomeOnlyWriter({ connectionString, stopWriting, onError: () => undefined, retryMs: 50 });
  roles.push(role);
}
const holders = async () => {
  const { rows } = await admin.query("SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())");
  return rows.map((r) => r.pid as number);
};

describe("writer role", () => {
  it("makes the old instance stop writing before the new one starts", async () => {
    const events: string[] = [];
    await start(async () => {
      await new Promise((r) => setTimeout(r, 100)); // the old instance finishes its last write
      events.push("old stopped");
    });
    await start(async () => undefined);
    events.push("new started");
    expect(events).toEqual(["old stopped", "new started"]);
    expect(await holders()).toHaveLength(1);
  });

  it("gives up with an error when the other writer does not react", async () => {
    await admin.query("SELECT pg_advisory_lock(hashtext('factorypulse writer'))");
    const db = new pg.Client({ connectionString });
    await db.connect();
    await expect(claimWriterRole(db, 300)).rejects.toThrow("Another instance");
    await db.end();
  });

  it("takes the role back after a lost connection and keeps writing", async () => {
    const stopWriting = vi.fn(async () => undefined);
    await start(stopWriting);
    const [before] = await holders();
    await admin.query("SELECT pg_terminate_backend($1)", [before]);
    await vi.waitFor(async () => {
      const [after] = await holders();
      expect(after).toBeDefined();
      expect(after).not.toBe(before);
    }, 3000);
    expect(stopWriting).not.toHaveBeenCalled();
  });
});
