/**
 * Charts for the progress view, drawn as plain SVG. Colours come from the
 * modality tokens (validated for colour-vision deficiencies in light and dark
 * mode); identity never relies on colour alone: there is always a legend
 * with values, a tap tooltip and a table for screen readers.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

export interface StackedDatum {
  key: string;
  /** Short axis label. */
  label: string;
  /** Long label for the tooltip and table. */
  title: string;
  values: Record<string, number>;
}

function useElementWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const next = Math.round(element.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)));
  const scaled = raw / power;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10;
  return nice * power;
}

/** A segment with rounded top corners (only the top segment of a column is rounded). */
function segmentPath(x: number, y: number, width: number, height: number, rounded: boolean): string {
  if (!rounded) return `M${x},${y}H${x + width}V${y + height}H${x}Z`;
  const r = Math.min(4, width / 2, height);
  const base = y + height;
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${base}Z`;
}

export interface StackedColumnsProps {
  data: readonly StackedDatum[];
  series: readonly ChartSeries[];
  format(value: number): string;
  /** Accessible name of the chart. */
  label: string;
  height?: number;
  /** A reference line, such as a weekly target. */
  goal?: { value: number; label: string };
}

export function StackedColumns({ data, series, format, label, height = 180, goal }: StackedColumnsProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>(320);
  const [active, setActive] = useState<number | undefined>(undefined);
  const padding = { top: 18, right: 4, bottom: 22, left: 34 };
  const plotWidth = Math.max(10, width - padding.left - padding.right);
  const plotHeight = height - padding.top - padding.bottom;
  const totals = data.map((datum) => series.reduce((sum, item) => sum + (datum.values[item.key] ?? 0), 0));
  const peak = Math.max(...totals, goal?.value ?? 0, 0);
  const step = niceStep(peak / 3 || 1);
  const yMax = Math.max(step, Math.ceil((peak * 1.04) / step) * step);
  const ticks: number[] = [];
  for (let tick = 0; tick <= yMax + step / 2; tick += step) ticks.push(tick);
  const band = plotWidth / Math.max(1, data.length);
  const barWidth = Math.min(26, Math.max(6, band * 0.58));
  const y = (value: number) => padding.top + plotHeight - (value / yMax) * plotHeight;
  const baseline = padding.top + plotHeight;
  const activeDatum = active !== undefined ? data[active] : undefined;
  const activeX = active !== undefined ? padding.left + band * active + band / 2 : 0;
  const tooltipLeft = Math.min(Math.max(activeX, 80), width - 80);

  return (
    <div
      ref={ref}
      className={`chart${activeDatum ? ' chart--active' : ''}`}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setActive(undefined);
      }}
    >
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line className={tick === 0 ? 'chart__axis' : 'chart__grid'} x1={padding.left} x2={width - padding.right} y1={y(tick)} y2={y(tick)} />
            <text className="chart__tick" x={padding.left - 6} y={y(tick)} dy="0.32em" textAnchor="end">
              {tick}
            </text>
          </g>
        ))}
        {data.map((datum, index) => {
          const x = padding.left + band * index + (band - barWidth) / 2;
          let top = baseline;
          const visible = series.filter((item) => (datum.values[item.key] ?? 0) > 0);
          return (
            <g key={datum.key} style={{ opacity: active !== undefined && active !== index ? 0.45 : 1 }}>
              {visible.map((item, position) => {
                const value = datum.values[item.key] ?? 0;
                const segmentHeight = Math.max(1, baseline - y(value));
                top -= segmentHeight;
                const isTop = position === visible.length - 1;
                // A 2 px gap of card surface separates the segments.
                const gap = isTop ? 0 : Math.min(2, segmentHeight / 2);
                return <path key={item.key} d={segmentPath(x, top + gap, barWidth, segmentHeight - gap, isTop)} fill={item.color} />;
              })}
              <text className="chart__tick" x={padding.left + band * index + band / 2} y={height - 6} textAnchor="middle">
                {datum.label}
              </text>
            </g>
          );
        })}
        {goal && goal.value > 0 ? (
          <g>
            <line className="chart__goal" x1={padding.left} x2={width - padding.right} y1={y(goal.value)} y2={y(goal.value)} />
            <text className="chart__goal-label" x={width - padding.right} y={y(goal.value) - 5} textAnchor="end">
              {goal.label}
            </text>
          </g>
        ) : null}
        {data.map((datum, index) => (
          <rect
            key={`hit-${datum.key}`}
            className="chart__hit"
            x={padding.left + band * index}
            y={padding.top}
            width={band}
            height={plotHeight + padding.bottom}
            tabIndex={0}
            role="button"
            aria-label={`${datum.title}: ${format(totals[index] ?? 0)}`}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setActive(index);
            }}
            onClick={() => setActive((current) => (current === index ? undefined : index))}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(undefined)}
          />
        ))}
      </svg>
      {activeDatum && active !== undefined ? (
        <div className="chart__tooltip" style={{ left: tooltipLeft, top: 0 }} aria-hidden="true">
          <strong>{format(totals[active] ?? 0)}</strong>
          {activeDatum.title}
          {series
            .filter((item) => (activeDatum.values[item.key] ?? 0) > 0)
            .map((item) => (
              <span key={item.key} className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="swatch" style={{ '--swatch': item.color } as CSSProperties} />
                {item.label} {format(activeDatum.values[item.key] ?? 0)}
              </span>
            ))}
        </div>
      ) : null}
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Week</th>
            {series.map((item) => (
              <th key={item.key} scope="col">
                {item.label}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {data.map((datum, index) => (
            <tr key={datum.key}>
              <th scope="row">{datum.title}</th>
              {series.map((item) => (
                <td key={item.key}>{format(datum.values[item.key] ?? 0)}</td>
              ))}
              <td>{format(totals[index] ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Legend({ items }: { items: readonly { key: string; label: string; color: string; value?: string }[] }) {
  return (
    <div className="legend">
      {items.map((item) => (
        <span key={item.key} className="legend__item">
          <span className="swatch" style={{ '--swatch': item.color } as CSSProperties} />
          <span>
            {item.label}
            {item.value !== undefined ? <span className="legend__value"> {item.value}</span> : null}
          </span>
        </span>
      ))}
    </div>
  );
}

/** A horizontal bar split into parts, with a 2 px gap between them. */
export function SplitBar({ parts, label }: { parts: readonly { key: string; value: number; color: string }[]; label: string }) {
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
  return (
    <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={label}>
      {total > 0 ? (
        parts
          .filter((part) => part.value > 0)
          .map((part) => <span key={part.key} className="h-full" style={{ flexGrow: part.value, flexBasis: 0, background: part.color }} />)
      ) : (
        <span className="h-full flex-1 bg-fill" />
      )}
    </div>
  );
}

/** A thin progress meter toward a target. */
export function Meter({ ratio, color = 'var(--tint)' }: { ratio: number; color?: string }) {
  const safe = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-fill" aria-hidden="true">
      <div className="h-full rounded-full transition-[width]" style={{ width: `${safe * 100}%`, background: color }} />
    </div>
  );
}
