// The single way telemetry enters the system. The simulator calls it today; a real machine gateway could later.
import type { Machine, Telemetry } from "@factorypulse/shared";
import { createDetector, type Detector } from "../anomaly/detector.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { LiveHub } from "../live/hub.ts";
import { toAlertDto } from "../anomaly/alertDto.ts";
import { createDowntimeTracker } from "./downtime.ts";

export type Ingest = (batch: readonly Telemetry[]) => Promise<void>;

export interface IngestDeps {
  prisma: PrismaClient;
  hub: LiveHub;
  machines: readonly Machine[];
  /** Pass one that has already seen recent readings, or alerts only start after half a minute of running. */
  detect?: Detector;
}

export function createIngest({ prisma, hub, machines, detect = createDetector() }: IngestDeps): Ingest {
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

    const anomalies = batch.flatMap((r) =>
      detect(r).map((a) => ({ ...a, machineId: r.machineId, ts: new Date(r.ts) })),
    );
    if (anomalies.length === 0) return;
    // A unique index allows one open alert per machine and kind, so a repeat is skipped, not stored twice.
    const created = await prisma.alert.createManyAndReturn({ data: anomalies, skipDuplicates: true });
    for (const alert of created) {
      const lineId = lineOf.get(alert.machineId);
      if (lineId) hub.publish({ type: "alert", lineId, alert: toAlertDto({ ...alert, ackedBy: null }) });
    }
  };
}
