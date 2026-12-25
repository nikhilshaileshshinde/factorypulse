// Deletes what nobody needs any more. One reading takes about 155 bytes with its index, so 8 machines fill
// roughly 100 MB a day; without this job a small hosted database is full within a week.
import type { PrismaClient } from "../generated/prisma/client.ts";

const HOUR_MS = 60 * 60 * 1000;

/** Stops, alerts and the audit log stay: they are small, and they are the history people ask about. */
export async function deleteExpired(prisma: PrismaClient, retentionHours: number, now = new Date()) {
  const cutoff = new Date(now.getTime() - retentionHours * HOUR_MS);
  const machines = await prisma.machine.findMany({ select: { id: true } });
  let readings = 0;
  // Machine by machine, because the index starts with machine_id; it also keeps each delete short.
  for (const { id } of machines) {
    readings += (await prisma.telemetry.deleteMany({ where: { machineId: id, ts: { lt: cutoff } } })).count;
  }
  const { count: refreshTokens } = await prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: now } } });
  return { readings, refreshTokens };
}

/** Runs now and then every hour. Returns a function that stops it. */
export function scheduleRetention(run: () => Promise<unknown>, onError: (err: unknown) => void): () => Promise<void> {
  let current = Promise.resolve();
  const start = () => {
    current = current.then(run).then(() => undefined, onError);
  };
  start();
  const timer = setInterval(start, HOUR_MS);
  return async () => {
    clearInterval(timer);
    await current;
  };
}
