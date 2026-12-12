/**
 * Maps values to SVG polyline points: x spreads evenly across `width`,
 * y = 0 at the bottom (SVG y grows downward, hence height - ...).
 */
export function sparklinePoints(values: readonly number[], width: number, height: number, max: number): string {
  if (values.length === 0 || max <= 0) return "";
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values
    .map((v, i) => {
      const y = height - (Math.min(v, max) / max) * height;
      return `${(i * step).toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

interface SparklineProps {
  values: readonly number[];
  max: number;
  width?: number;
  height?: number;
  label: string;
}

export function Sparkline({ values, max, width = 160, height = 32, label }: SparklineProps) {
  return (
    <svg className="block w-full text-setup" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <polyline points={sparklinePoints(values, width, height, max)} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
