export function percent(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

/** Wall-clock time in the plant's zone, which may differ from the viewer's. */
export function clock(ts: number, timeZone?: string): string {
  return new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone });
}

export function dateTime(ts: number, timeZone?: string): string {
  return new Date(ts).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "medium", timeZone });
}

export function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${s % 60} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** "MATERIAL_SHORTAGE" -> "Material shortage" */
export function sentence(constant: string): string {
  const words = constant.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "L1" -> "Line 1" */
export function lineName(lineId: string): string {
  return `Line ${lineId.slice(1)}`;
}
