import { useState } from "react";
import { useMachineList, useOee, useOeeTrend, useShifts, type ShiftSelection } from "../api/queries";
import { clock, lineName, percent } from "../format";
import { OeeTiles } from "../oee/OeeTiles";
import { OeeTrendChart } from "../oee/OeeTrendChart";

const FIELD = "rounded-md border border-zinc-500/40 bg-transparent px-3 py-1.5 dark:bg-zinc-950";

export default function OeePage() {
  const { data: shifts, error: shiftsError } = useShifts();
  const { data: machines } = useMachineList();
  // Empty until the user picks something: until then the page follows the shift that is running now.
  const [picked, setPicked] = useState<Partial<ShiftSelection>>({});

  const shiftId = picked.shiftId ?? shifts?.current?.shiftId;
  const date = picked.date ?? shifts?.current?.date;
  const selection = shiftId && date ? { shiftId, date, ...(picked.lineId && { lineId: picked.lineId }) } : null;
  const oee = useOee(selection);
  const trend = useOeeTrend(selection);

  const error = shiftsError ?? oee.error ?? trend.error;
  if (error && !oee.data) return <p role="alert">Could not load OEE: {error.message}</p>;
  if (!shifts || !oee.data) return <p className="text-zinc-500">Calculating OEE…</p>;

  const lineIds = [...new Set(machines?.map((m) => m.lineId))];
  const nameOf = new Map(machines?.map((m) => [m.id, m.name]));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end gap-4 text-sm">
        <label>
          <span className="mb-1 block text-zinc-500">Shift starts on</span>
          <input
            type="date"
            className={FIELD}
            value={date ?? ""}
            onChange={(e) => e.target.value && setPicked({ ...picked, date: e.target.value })}
          />
        </label>
        <label>
          <span className="mb-1 block text-zinc-500">Shift</span>
          <select className={FIELD} value={shiftId} onChange={(e) => setPicked({ ...picked, shiftId: e.target.value })}>
            {shifts.shifts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.start} to {s.end})
              </option>
            ))}
          </select>
        </label>
        {lineIds.length > 1 && (
          <label>
            <span className="mb-1 block text-zinc-500">Line</span>
            <select className={FIELD} value={picked.lineId ?? ""} onChange={(e) => setPicked({ ...picked, lineId: e.target.value })}>
              <option value="">All lines</option>
              {lineIds.map((id) => (
                <option key={id} value={id}>
                  {lineName(id)}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="py-1.5 text-zinc-500">
          {clock(oee.data.from, shifts.timeZone)} to {clock(oee.data.to, shifts.timeZone)}, {shifts.timeZone} time
        </p>
      </div>

      {oee.data.total === null ? (
        <p>No telemetry was recorded in this shift.</p>
      ) : (
        <>
          <OeeTiles figures={oee.data.total} />
          {trend.data && <OeeTrendChart trend={trend.data} timeZone={shifts.timeZone} />}
          <section aria-label="OEE per machine" className="overflow-x-auto">
            <h2 className="mb-3 font-semibold">Per machine</h2>
            <table className="w-full text-left tabular-nums">
              <thead className="text-sm text-zinc-500">
                <tr>
                  {["Machine", "OEE", "Availability", "Performance", "Quality", "Good", "Rejects"].map((h) => (
                    <th key={h} className="py-2 pr-4 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {oee.data.machines.map((m) => (
                  <tr key={m.machineId} className="border-t border-zinc-500/20">
                    <td className="py-2 pr-4">
                      {nameOf.get(m.machineId) ?? ""} <span className="text-sm text-zinc-500">{m.machineId}</span>
                    </td>
                    <td className="pr-4 font-semibold">{percent(m.oee)}</td>
                    <td className="pr-4">{percent(m.availability)}</td>
                    <td className="pr-4">{percent(m.performance)}</td>
                    <td className="pr-4">{percent(m.quality)}</td>
                    <td className="pr-4">{m.goodCount.toLocaleString("en")}</td>
                    <td>{m.rejectCount.toLocaleString("en")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
