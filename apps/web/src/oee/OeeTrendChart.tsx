import type { OeeTrend } from "@factorypulse/shared";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { clock, lineName, percent } from "../format";
import { pivotTrend } from "./pivotTrend";

/** A colour belongs to a line, not to its position, so filtering never repaints what is left. */
const LINE_COLORS: Record<string, string> = { L1: "var(--series-1)", L2: "var(--series-2)" };

const AXIS = { stroke: "currentColor", tick: { fill: "currentColor", fontSize: 12 }, tickLine: false } as const;

export function OeeTrendChart({ trend, timeZone }: { trend: OeeTrend; timeZone: string }) {
  const lineIds = [...new Set(trend.points.map((p) => p.lineId))].sort();
  const rows = pivotTrend(trend, lineIds);
  const hours = Array.from({ length: Math.round((trend.to - trend.from) / 3_600_000) + 1 }, (_, i) => trend.from + i * 3_600_000);
  const time = (ts: number) => clock(ts, timeZone);

  return (
    <figure>
      <figcaption className="mb-3 font-semibold">
        OEE through the shift{lineIds.length === 1 && `, ${lineName(lineIds[0]!)}`}
      </figcaption>
      <div className="h-72 text-zinc-500">
        <ResponsiveContainer>
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.2} />
            <XAxis {...AXIS} dataKey="ts" type="number" domain={[trend.from, trend.to]} ticks={hours} tickFormatter={time} />
            <YAxis {...AXIS} axisLine={false} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v: number) => `${v * 100}%`} width={48} />
            <Tooltip
              labelFormatter={(ts) => `${time(Number(ts))} to ${time(Number(ts) + trend.bucketMs)}`}
              formatter={(value, id) => [percent(Number(value)), lineName(String(id))]}
              contentStyle={{ background: "Canvas", color: "CanvasText", borderRadius: 8 }}
              itemStyle={{ color: "CanvasText" }}
            />
            {lineIds.length > 1 && <Legend formatter={(id) => <span className="text-zinc-500">{lineName(String(id))}</span>} />}
            {lineIds.map((id) => (
              <Line
                key={id}
                dataKey={id}
                stroke={LINE_COLORS[id] ?? "currentColor"}
                strokeWidth={2}
                dot={{ r: 2, strokeWidth: 0, fill: LINE_COLORS[id] ?? "currentColor" }}
                activeDot={{ r: 5, stroke: "Canvas", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-zinc-500">Show as table</summary>
        <table className="mt-2 tabular-nums">
          <thead>
            <tr className="text-left text-zinc-500">
              <th className="pr-8 font-normal">From</th>
              {lineIds.map((id) => (
                <th key={id} className="pr-8 font-normal">
                  {lineName(id)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows
              .filter((row) => lineIds.some((id) => row[id] != null))
              .map((row) => (
                <tr key={row.ts}>
                  <td className="pr-8">{time(row.ts)}</td>
                  {lineIds.map((id) => (
                    <td key={id} className="pr-8">
                      {row[id] == null ? "–" : percent(row[id])}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
