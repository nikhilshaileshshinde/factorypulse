// The single way telemetry enters the system. The simulator calls it today; a real machine gateway could later.
import type { Telemetry } from "@factorypulse/shared";
import type { PrismaClient } from "../generated/prisma/client.ts";

export type Ingest = (batch: readonly Telemetry[]) => Promise<void>;

export function createIngest(prisma: PrismaClient): Ingest {
  return async (batch) => {
    // One INSERT with many rows per tick, not one INSERT per machine.
    await prisma.telemetry.createMany({ data: batch.map((r) => ({ ...r, ts: new Date(r.ts) })) });
  };
}
