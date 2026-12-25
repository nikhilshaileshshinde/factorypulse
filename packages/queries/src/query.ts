/**
 * Runs SQL with $1, $2 ... placeholders and returns the rows. The API passes Prisma, the MCP server passes its own
 * read-only connection. The SQL text is always a constant from this package; values only travel as parameters.
 */
export type Query = <Row>(sql: string, params: readonly unknown[]) => Promise<Row[]>;
