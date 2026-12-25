import type { Telemetry } from "@factorypulse/shared";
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
