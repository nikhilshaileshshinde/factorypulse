// Turns the stream of machine states into downtime events: one row per stop, with a start and an end.
import type { Telemetry } from "@factorypulse/shared";
import type { PrismaClient } from "../generated/prisma/client.ts";

export type DowntimeTracker = (batch: readonly Telemetry[]) => Promise<void>;

export function createDowntimeTracker(prisma: PrismaClient): DowntimeTracker {
  const openEvents = new Map<string, string>(); // machine ID -> event ID

  return async (batch) => {
    for (const { machineId, state, ts } of batch) {
      const eventId = openEvents.get(machineId);
      if (state === "DOWN" && !eventId) {
        const { id } = await prisma.downtimeEvent.create({ data: { machineId, startTs: new Date(ts) } });
        openEvents.set(machineId, id);
      } else if (state !== "DOWN" && eventId) {
        // updateMany, because a missing row is no error for it: the reset of the hosted demo deletes open stops.
        await prisma.downtimeEvent.updateMany({ where: { id: eventId }, data: { endTs: new Date(ts) } });
        openEvents.delete(machineId);
      }
    }
  };
}

/**
 * Run once at startup. Events still open from the last run end at that machine's last reading; otherwise the
 * hours the API was switched off would be reported as machine downtime.
 */
export async function closeInterruptedDowntime(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRaw`
    UPDATE downtime_events d
    SET end_ts = greatest(d.start_ts, (
      SELECT t.ts FROM telemetry t WHERE t.machine_id = d.machine_id ORDER BY t.ts DESC LIMIT 1
    ))
    WHERE d.end_ts IS NULL`;
}
