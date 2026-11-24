export type BarChartDatum = {
  /** Shown under the bar (only some bars get a label, so they never overlap). */
  label: string;
  value: number;
  /** The full sentence shown on hover and read by screen readers. */
  tooltip: string;
};

type BarChartProps = {
  data: BarChartDatum[];
  /** Describes the whole chart for screen readers. */
  ariaLabel: string;
  /** How the largest value is written at the top of the chart. */
  formatValue: (value: number) => string;
  className?: string;
};

const WIDTH = 640;
const HEIGHT = 200;
const TOP = 24;
const BOTTOM = 28;

/**
 * A small bar chart drawn in SVG. It scales to its container, labels about six bars, shows a
 * tooltip on hover, and has a hidden table with every value for screen readers.
 */
export function BarChart({ data, ariaLabel, formatValue, className }: BarChartProps) {
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const max = Math.max(0, ...data.map((item) => item.value));
  const slot = WIDTH / Math.max(data.length, 1);
  const barWidth = Math.max(2, slot * 0.7);
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));
  const baseline = TOP + plotHeight;

  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={ariaLabel} className="h-auto w-full">
        <line x1={0} x2={WIDTH} y1={baseline} y2={baseline} className="stroke-line" />
        {max > 0 && (
          <>
            <line x1={0} x2={WIDTH} y1={TOP} y2={TOP} strokeDasharray="4 4" className="stroke-line" />
            <text x={0} y={TOP - 8} className="fill-muted text-[11px]">
              {formatValue(max)}
            </text>
          </>
        )}

        {data.map((item, index) => {
          const height = max > 0 ? (item.value / max) * plotHeight : 0;
          const x = index * slot + (slot - barWidth) / 2;

          return (
            <g key={`${item.label}-${index}`}>
              {item.value > 0 && (
                <rect
                  x={x}
                  y={baseline - height}
                  width={barWidth}
                  height={height}
                  rx={2}
                  className="fill-accent/85 hover:fill-accent"
                >
                  <title>{item.tooltip}</title>
                </rect>
              )}
              {index % labelEvery === 0 && (
                <text x={index * slot + slot / 2} y={HEIGHT - 8} textAnchor="middle" className="fill-muted text-[11px]">
                  {item.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <table className="sr-only">
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Details</th>
          </tr>
        </thead>
        <tbody>
          {data.map((item, index) => (
            <tr key={`${item.label}-${index}`}>
              <th scope="row">{item.label}</th>
              <td>{item.tooltip}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {max === 0 && <figcaption className="mt-2 text-center text-sm text-muted">Nothing to show for this period yet.</figcaption>}
    </figure>
  );
}