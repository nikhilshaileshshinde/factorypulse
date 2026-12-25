import type { Telemetry } from "@factorypulse/shared";
import { createDetector, type Detector } from "../anomaly/detector.ts";
import type { PrismaClient } from "../generated/prisma/client.ts";

/** The newest stored reading of each machine. One indexed lookup per machine, however large the table is. */
export async function loadLatestReadings(
  prisma: PrismaClient,
  machineIds: readonly string[],
): Promise<Map<string, Telemetry>> {
  const rows = await Promise.all(
    machineIds.map((machineId) =>
      prisma.telemetry.findFirst({ where: { machineId }, orderBy: { ts: "desc" }, omit: { id: true } }),
    ),
  );
  return new Map(rows.filter((r) => r !== null).map((r) => [r.machineId, { ...r, ts: r.ts.getTime() }]));
}

/** Enough for the detector's window of 60 running readings, stops included. */
const WARM_UP_READINGS = 120;

/** A detector that already knows each machine's normal speed, so it can raise alerts right after a restart. */
export async function warmDetector(prisma: PrismaClient, machineIds: readonly string[]): Promise<Detector> {
  const detect = createDetector();
  await Promise.all(
    machineIds.map(async (machineId) => {
      const newestFirst = await prisma.telemetry.findMany({
        where: { machineId },
        orderBy: { ts: "desc" },
        take: WARM_UP_READINGS,
        omit: { id: true },
      });
      // Anomalies found here are ignored: they were reported when they happened.
      for (const r of newestFirst.reverse()) detect({ ...r, ts: r.ts.getTime() });
    }),
  );
  return detect;
}
