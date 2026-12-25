import type { Alert } from "@factorypulse/shared";
import { useState } from "react";
import { AlertRow } from "../alerts/AlertRow";
import { PlantSpike } from "../alerts/PlantSpike";
import { useAcknowledge, useAlerts, useMachineList } from "../api/queries";
import { useSession } from "../auth/session";

const FILTERS = [
  { status: "OPEN", label: "Open" },
  { status: "ACKNOWLEDGED", label: "Acknowledged" },
] as const;

export function AlertsPage() {
  const [status, setStatus] = useState<Alert["status"]>("OPEN");
  const { data: alerts, error } = useAlerts(status);
  const { data: machines } = useMachineList();
  const acknowledge = useAcknowledge();
  const mayAcknowledge = useSession((s) => s.user !== null && s.user.role !== "OPERATOR");
  const nameOf = new Map(machines?.map((m) => [m.id, m.name]));

  return (
    <>
      <div className="mb-4 flex gap-2" role="group" aria-label="Filter alerts">
        {FILTERS.map((f) => (
          <button
            key={f.status}
            type="button"
            aria-pressed={status === f.status}
            onClick={() => setStatus(f.status)}
            className="cursor-pointer rounded-full border border-zinc-500/25 px-3.5 py-1.5 aria-pressed:bg-zinc-900 aria-pressed:text-white dark:aria-pressed:bg-zinc-100 dark:aria-pressed:text-zinc-900"
          >
            {f.label}
          </button>
        ))}
      </div>

      {(error ?? acknowledge.error) && (
        <p role="alert" className="mb-3 text-red-600 dark:text-red-400">
          {(error ?? acknowledge.error)?.message}
        </p>
      )}
      {alerts?.length === 0 && <p>{status === "OPEN" ? "No open alerts. All machines behave normally." : "Nothing acknowledged yet."}</p>}
      <ul aria-label="Alerts">
        {alerts?.map((a) => (
          <AlertRow
            key={a.id}
            alert={a}
            machineName={nameOf.get(a.machineId) ?? ""}
            onAcknowledge={mayAcknowledge ? acknowledge.mutate : undefined}
            busy={acknowledge.isPending && acknowledge.variables === a.id}
          />
        ))}
      </ul>

      {mayAcknowledge && machines && <PlantSpike machines={machines} />}
    </>
  );
}
