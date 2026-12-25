import { useLiveStatus } from "../live/useLiveConnection";

const STYLES = {
  connecting: { label: "Connecting", dot: "bg-idle" },
  live: { label: "Live", dot: "bg-running" },
  reconnecting: { label: "Reconnecting", dot: "bg-down" },
} as const;

export function ConnectionBadge() {
  const { label, dot } = STYLES[useLiveStatus((s) => s.status)];
  return (
    <span role="status" className="inline-flex items-center gap-2 rounded-full border border-zinc-500/25 px-3 py-1 text-sm">
      <span className={`size-2 rounded-full ${dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}
