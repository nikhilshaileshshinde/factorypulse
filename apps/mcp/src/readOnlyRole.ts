import pg from "pg";

/** Everything the tools need. Not here: users (password hashes), refresh_tokens and audit_log. */
export const READABLE_TABLES = ["lines", "machines", "shifts", "telemetry", "downtime_events", "alerts"] as const;

/**
 * Creates (or resets) a role that may only read plant data, and returns the connection string for it.
 * `adminUrl` needs the right to create roles, so this runs once from the command line and never in the server.
 */
export async function createReadOnlyRole(adminUrl: string, role: string, password: string): Promise<string> {
  const db = new pg.Client({ connectionString: adminUrl });
  await db.connect();
  try {
    // Names cannot be bound parameters, so they are escaped by the driver instead.
    const name = db.escapeIdentifier(role);
    const secret = db.escapeLiteral(password);
    const { rowCount } = await db.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
    const verb = rowCount ? "ALTER" : "CREATE";
    await db.query(`${verb} ROLE ${name} LOGIN PASSWORD ${secret} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`);
    await db.query(`GRANT USAGE ON SCHEMA public TO ${name}`);
    // Start from nothing, so a table removed from the list above also loses its grant.
    await db.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${name}`);
    await db.query(`GRANT SELECT ON ${READABLE_TABLES.join(", ")} TO ${name}`);
  } finally {
    await db.end();
  }
  const url = new URL(adminUrl);
  url.username = role;
  url.password = password;
  return url.toString();
}
