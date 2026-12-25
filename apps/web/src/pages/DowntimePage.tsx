import { useDowntime, useMachineList } from "../api/queries";
import { dateTime, duration } from "../format";

const HOURS = 8;

export function DowntimePage() {
  const { data: events, error } = useDowntime(HOURS);
  const { data: machines } = useMachineList();
  if (error && !events) return <p role="alert">Could not load downtime: {error.message}</p>;
  if (!events) return <p className="text-zinc-500">Loading downtime…</p>;
  const nameOf = new Map(machines?.map((m) => [m.id, m.name]));

  return (
    <section aria-label="Downtime" className="overflow-x-auto">
      <h2 className="mb-3 font-semibold">Stops in the last {HOURS} hours</h2>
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
                <td>{e.reason ?? <span className="text-zinc-500">Not logged</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
