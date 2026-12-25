import type { Alert } from "@factorypulse/shared";
import { dateTime, percent } from "../format";

interface AlertRowProps {
  alert: Alert;
  machineName: string;
  /** Absent when this user may not acknowledge. The API refuses it as well; this only hides the button. */
  onAcknowledge?: ((id: string) => void) | undefined;
  busy?: boolean;
}

export function AlertRow({ alert, machineName, onAcknowledge, busy = false }: AlertRowProps) {
  const speed = alert.kind === "SPEED_ANOMALY";
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-zinc-500/20 py-3">
      <div className="min-w-56">
        <div className="font-semibold">
          {machineName} <span className="text-sm font-normal text-zinc-500">{alert.machineId}</span>
        </div>
        <div className="text-sm text-zinc-500">{dateTime(alert.ts)}</div>
      </div>
      <div className="min-w-64 tabular-nums">
        {speed ? `Unusual speed: ${alert.value.toFixed(1)} u/min` : `Too many rejects: ${percent(alert.value)} of the last units`}
      </div>
      {alert.status === "ACKNOWLEDGED" ? (
        <div className="text-sm text-zinc-500">
          Acknowledged by {alert.ackedBy}
          {alert.ackedAt !== null && `, ${dateTime(alert.ackedAt)}`}
        </div>
      ) : (
        onAcknowledge && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onAcknowledge(alert.id)}
            className="ml-auto cursor-pointer rounded-md border border-zinc-500/40 px-3 py-1.5 disabled:opacity-60"
          >
            Acknowledge
          </button>
        )
      )}
    </li>
  );
}
