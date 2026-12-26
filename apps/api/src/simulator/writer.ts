// Makes sure that only one API instance simulates at a time. During a deploy the host keeps the old instance
// running while the new one starts. Two simulators would mix two sets of counters in one table, and OEE would
// read every step down from one to the other as a counter reset.
//
// The role is a PostgreSQL advisory lock, held by a connection of its own. PostgreSQL frees it when that connection
// ends, so a crashed instance never blocks the next one.
import pg from "pg";

const CHANNEL = "factorypulse_writer";
const TRY_LOCK = "SELECT pg_try_advisory_lock(hashtext('factorypulse writer')) AS ok";
const POLL_MS = 250;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function tryLock(db: pg.Client): Promise<boolean> {
  return (await db.query<{ ok: boolean }>(TRY_LOCK)).rows[0]!.ok;
}

/** Asks the current writer to stop and waits until it has. `db` then holds the role until it disconnects. */
export async function claimWriterRole(db: pg.Client, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await tryLock(db))) {
    if (Date.now() > deadline) throw new Error("Another instance is still writing telemetry and did not stop");
    await db.query(`NOTIFY ${CHANNEL}`);
    await pause(POLL_MS);
  }
}

export interface WriterRole {
  release(): Promise<void>;
}

export interface WriterOptions {
  connectionString: string;
  /** Called when a newer instance takes over. That instance waits until the promise resolves. */
  stopWriting: () => Promise<void>;
  onError: (err: unknown) => void;
  retryMs?: number;
}

export async function becomeOnlyWriter(options: WriterOptions): Promise<WriterRole> {
  const { connectionString, stopWriting, onError, retryMs = 5000 } = options;
  let db: pg.Client;
  let retryTimer: NodeJS.Timeout | undefined;
  let done = false;

  async function connect(claim: (db: pg.Client) => Promise<void>): Promise<void> {
    const client = new pg.Client({ connectionString, keepAlive: true });
    client.on("error", onError); // without a listener, a lost connection would end the process
    try {
      await client.connect();
      await claim(client);
      await client.query(`LISTEN ${CHANNEL}`);
    } catch (err) {
      await client.end().catch(() => undefined);
      throw err;
    }
    db = client;
    client.on("notification", () => void giveUp());
    client.on("end", () => {
      if (!done) retryTimer = setTimeout(reconnect, retryMs);
    });
  }

  /** After a lost connection, a database restart for example. Nobody is asked to stop: if the role is taken, it is lost. */
  async function reconnect(): Promise<void> {
    let taken = false;
    try {
      await connect(async (client) => {
        taken = !(await tryLock(client));
        if (taken) throw new Error("Another instance has taken over writing telemetry");
      });
      if (done) await db.end(); // released in the meantime
    } catch (err) {
      onError(err);
      if (taken) await giveUp();
      else if (!done) retryTimer = setTimeout(reconnect, retryMs);
    }
  }

  async function giveUp(): Promise<void> {
    if (done) return;
    done = true;
    await stopWriting().catch(onError);
    await db.end().catch(onError);
  }

  await connect(claimWriterRole);
  return {
    async release() {
      clearTimeout(retryTimer);
      if (done) return;
      done = true;
      await db.end().catch(onError);
    },
  };
}
