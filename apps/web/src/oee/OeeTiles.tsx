import type { OeeFigures } from "@factorypulse/shared";
import { percent } from "../format";

const TILES = [
  { key: "oee", label: "OEE", hint: "Availability × performance × quality" },
  { key: "availability", label: "Availability", hint: "Run time ÷ planned time" },
  { key: "performance", label: "Performance", hint: "Ideal time for the output ÷ run time" },
  { key: "quality", label: "Quality", hint: "Good units ÷ all units" },
] as const;

export function OeeTiles({ figures }: { figures: OeeFigures }) {
  return (
    <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {TILES.map(({ key, label, hint }) => (
        <div key={key} className="rounded-xl border border-zinc-500/25 bg-zinc-500/5 p-4">
          <dt className="text-sm text-zinc-500">{label}</dt>
          <dd className="my-1 text-3xl font-semibold">{percent(figures[key])}</dd>
          <dd className="text-xs text-zinc-500">{hint}</dd>
        </div>
      ))}
    </dl>
  );
}
