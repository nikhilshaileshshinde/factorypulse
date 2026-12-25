import { DOWNTIME_REASONS, type Downtime } from "@factorypulse/shared";
import { useDowntime, useMachineList, useSetDowntimeReason } from "../api/queries";
import { dateTime, duration, sentence } from "../format";

const HOURS = 8;

export function DowntimePage() {
  const { data: events, error } = useDowntime(HOURS);
  const { data: machines } = useMachineList();
  const setReason = useSetDowntimeReason();
  if (error && !events) return <p role="alert">Could not load downtime: {error.message}</p>;
  if (!events) return <p className="text-zinc-500">Loading downtime…</p>;
  const nameOf = new Map(machines?.map((m) => [m.id, m.name]));

  return (
    <section aria-label="Downtime" className="overflow-x-auto">
      <h2 className="mb-3 font-semibold">Stops in the last {HOURS} hours</h2>
      {setReason.error && (
        <p role="alert" className="mb-3 text-red-600 dark:text-red-400">
          The reason was not saved: {setReason.error.message}
        </p>
      )}
      {events.length === 0 ? (
        <p>No machine has been down.</p>
      ) : (
        <table className="w-full text-left tabular-nums">
          <thead className="text-sm text-zinc-500">
            <tr>
              {["Machine", "Started", "Lasted", "Reason"].map((h) => (
                <th key={h} className="py-2 pr-4 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className="border-t border-zinc-500/20">
                <td className="py-2 pr-4">
                  {nameOf.get(e.machineId) ?? ""} <span className="text-sm text-zinc-500">{e.machineId}</span>
                </td>
                <td className="pr-4">{dateTime(e.startTs)}</td>
                <td className="pr-4">{e.endTs === null ? "Still down" : duration(e.endTs - e.startTs)}</td>
                <td>
                  <select
                    aria-label={`Reason for the stop of ${e.machineId} at ${dateTime(e.startTs)}`}
                    className="rounded-md border border-zinc-500/40 bg-transparent px-2 py-1 dark:bg-zinc-950"
                    value={e.reason ?? ""}
                    onChange={(ev) => setReason.mutate({ id: e.id, reason: ev.target.value as NonNullable<Downtime["reason"]> })}
                  >
                    <option value="" disabled>
                      Choose a reason
                    </option>
                    {DOWNTIME_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {sentence(r)}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
