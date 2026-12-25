import type { Alert as AlertDto } from "@factorypulse/shared";
import type { Alert } from "../generated/prisma/client.ts";

/** Prisma include that also loads who acknowledged the alert. */
export const withAcker = { ackedBy: { select: { email: true } } } as const;

export function toAlertDto(a: Alert & { ackedBy: { email: string } | null }): AlertDto {
  const { id, machineId, kind, value, status } = a;
  return {
    id,
    machineId,
    kind,
    value,
    status,
    ts: a.ts.getTime(),
    ackedBy: a.ackedBy?.email ?? null,
    ackedAt: a.ackedAt?.getTime() ?? null,
  };
}
