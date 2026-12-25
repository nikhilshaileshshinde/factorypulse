// The single way telemetry enters the system. The simulator calls it today; a real machine gateway could later.
import type { Machine, Telemetry } from "@factorypulse/shared";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { LiveHub } from "../live/hub.ts";
import { createDowntimeTracker } from "./downtime.ts";

export type Ingest = (batch: readonly Telemetry[]) => Promise<void>;

export interface IngestDeps {
  prisma: PrismaClient;
  hub: LiveHub;
  machines: readonly Machine[];
}

export function createIngest({ prisma, hub, machines }: IngestDeps): Ingest {
  const lineOf = new Map(machines.map((m) => [m.id, m.lineId]));
  const trackDowntime = createDowntimeTracker(prisma);

  return async (batch) => {
    // One INSERT with many rows per tick, not one INSERT per machine.
    await prisma.telemetry.createMany({ data: batch.map((r) => ({ ...r, ts: new Date(r.ts) })) });

    await trackDowntime(batch);

    // Published only after it is stored, so a client that backfills over REST can never miss a pushed reading.
    for (const [lineId, readings] of Map.groupBy(batch, (r) => lineOf.get(r.machineId))) {
      if (lineId) hub.publish({ type: "telemetry", lineId, readings });
    }
  };
}
