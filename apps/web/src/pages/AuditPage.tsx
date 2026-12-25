import { useAuditLog } from "../api/queries";
import { dateTime, sentence } from "../format";

/** "DOWNTIME_REASON:MECHANICAL" -> "Downtime reason: Mechanical" */
const describe = (action: string) => action.split(":").map(sentence).join(": ");

/** Admins only. Anyone else who opens the URL gets the API's 403 message. */
export function AuditPage() {
  const { data: entries, error } = useAuditLog();
  if (error) return <p role="alert">Could not load the audit log: {error.message}</p>;
  if (!entries) return <p className="text-zinc-500">Loading the audit log…</p>;
  if (entries.length === 0) return <p>Nobody has changed anything yet.</p>;
  return (
    <table className="w-full text-left tabular-nums">
      <thead className="text-sm text-zinc-500">
        <tr>
          {["When", "Who", "What", "Record"].map((h) => (
            <th key={h} className="py-2 pr-4 font-normal">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {entries.map((e) => (
          <tr key={e.id} className="border-t border-zinc-500/20">
            <td className="py-2 pr-4">{dateTime(e.ts)}</td>
            <td className="pr-4">{e.user}</td>
            <td className="pr-4">{describe(e.action)}</td>
            <td className="font-mono text-xs text-zinc-500">{e.entityId}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
