import type { Query } from "@factorypulse/queries";
import pg from "pg";

const STATEMENT_TIMEOUT_MS = 5000;

export interface ReadOnlyDb {
  query: Query;
  close(): Promise<void>;
}

/**
 * Three independent limits: the role has only SELECT on a few tables, every transaction is read-only, and a query
 * that takes too long is cancelled. The role is the one that counts; the other two are a safety net.
 */
export async function connectReadOnly(connectionString: string): Promise<ReadOnlyDb> {
  const pool = new pg.Pool({
    connectionString,
    max: 2,
    options: `-c default_transaction_read_only=on -c statement_timeout=${STATEMENT_TIMEOUT_MS}`,
  });
  // Without a listener, a dropped idle connection would end the process.
  pool.on("error", (err) => console.error("Database connection lost:", err.message));
  try {
    await assertLimitedRole(pool);
  } catch (err) {
    await pool.end();
    throw err;
  }
  return {
    query: async <Row>(sql: string, params: readonly unknown[]) => (await pool.query(sql, [...params])).rows as Row[],
    close: () => pool.end(),
  };
}

/** Catches the easy mistake of pasting the API's connection string here. */
async function assertLimitedRole(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ name: string; tooPowerful: boolean }>(`
    SELECT current_user AS name,
           has_column_privilege('users', 'password_hash', 'SELECT')
             OR has_table_privilege('refresh_tokens', 'SELECT')
             OR has_table_privilege('alerts', 'INSERT, UPDATE, DELETE') AS "tooPowerful"`);
  const role = rows[0]!;
  if (role.tooPowerful) {
    throw new Error(`Database user "${role.name}" can do more than read plant data. Run \`npm run mcp:setup\`.`);
  }
}
