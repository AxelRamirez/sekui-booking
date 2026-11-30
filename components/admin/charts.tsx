/* Small server-rendered charts for the dashboard: one series, one hue. */

export interface ChartPoint {
  label: string;
  value: number;
  /** Formatted value for the label, tooltip and table. */
  display: string;
}

/**
 * Column chart for a single series over time. Columns are thin with a rounded
 * cap; only the highlighted column is labelled. Every value is also in the
 * hover/focus tooltip and in the table view below.
 */
export function ColumnChart({ title, points, highlight, max }: { title: string; points: ChartPoint[]; highlight: number; max?: number }) {
  const top = Math.max(max ?? 0, ...points.map((point) => point.value), 1);
  return (
    <figure>
      <div className="relative flex h-44 items-end gap-1 border-b border-line pt-7" role="img" aria-label={title}>
        {points.map((point, index) => (
          <div key={point.label} tabIndex={0} className="group relative flex h-full flex-1 items-end justify-center outline-none">
            <span className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full rounded-lg bg-fg px-2.5 py-1.5 text-xs whitespace-nowrap text-bg shadow-lg group-hover:block group-focus-visible:block">
              <strong className="block text-sm">{point.display}</strong>
              {point.label}
            </span>
            <div
              className="relative w-full max-w-6 rounded-t bg-accent transition-opacity group-hover:opacity-80 group-focus-visible:opacity-80"
              style={{ height: `${point.value > 0 ? Math.max(2, (point.value / top) * 100) : 0}%` }}
            >
              {index === highlight && (
                <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-xs font-semibold whitespace-nowrap text-fg">{point.display}</span>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1 text-[11px] text-muted">
        {points.map((point, index) => (
          <span key={point.label} className={`flex-1 text-center first-letter:uppercase ${index === highlight ? "font-semibold text-fg" : ""}`}>
            {point.label}
          </span>
        ))}
      </div>
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-muted select-none">Ver como tabla</summary>
        <table className="mt-2 w-full">
          <tbody className="divide-y divide-line">
            {points.map((point) => (
              <tr key={point.label}>
                <th className="py-1 text-left font-normal text-muted first-letter:uppercase">{point.label}</th>
                <td className="py-1 text-right font-semibold">{point.display}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** A ratio against its limit. The track is a lighter step of the fill's hue. */
export function Meter({ percent, label }: { percent: number; label: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-accent/15" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={label}>
      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  );
}
