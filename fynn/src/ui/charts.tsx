/**
 * Charts and meters. Built to the same rules everywhere: thin marks, a 2px
 * surface gap between touching fills, rounded data ends anchored to the
 * baseline, a dashed goal line with a label, a tooltip on hover, tap and
 * keyboard focus, and a hidden table for screen readers. Status colours are
 * only used together with an icon and a word.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { GoalProgress, GoalStatus } from '@/domain/calc';
import type { GoalKind } from '@/domain/types';
import { formatNumber, formatPercent } from '@/domain/units';
import { Icon, type IconName } from './Icon';
import { meterColor, statusText } from './format';

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

const STATUS_ICON: Partial<Record<GoalStatus, { icon: IconName; className: string }>> = {
  ok: { icon: 'check-circle', className: 'status__icon--ok' },
  near: { icon: 'warning', className: 'status__icon--near' },
  over: { icon: 'alert-circle', className: 'status__icon--over' },
  met: { icon: 'check-circle', className: 'status__icon--ok' },
};

export function StatusBadge({ status, kind, text }: { status: GoalStatus; kind?: GoalKind; text?: string }) {
  const icon = STATUS_ICON[status];
  if (!icon || (status === 'ok' && kind !== 'limit')) {
    return <span className="status">{text ?? statusText(status, kind)}</span>;
  }
  return (
    <span className="status">
      <Icon name={icon.icon} size={15} strokeWidth={2.4} className={icon.className} />
      {text ?? statusText(status, kind)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Calorie ring: a radial meter split into the energy from each macro
// ---------------------------------------------------------------------------

export interface RingSegment {
  key: string;
  label: string;
  /** Any unit; only the shares matter. */
  value: number;
  color: string;
}

export interface CalorieRingProps {
  /** Eaten so far, in the unit shown. */
  consumed: number;
  goal: number | undefined;
  unit: string;
  segments: readonly RingSegment[];
  size?: number;
  stroke?: number;
}

const RING_GAP = 2;

export function CalorieRing({ consumed, goal, unit, segments, size = 172, stroke = 16 }: CalorieRingProps) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const hasGoal = goal !== undefined && goal > 0;
  const fraction = hasGoal ? Math.min(consumed / goal, 1) : consumed > 0 ? 1 : 0;
  const filled = fraction * circumference;
  const over = hasGoal && consumed > goal;

  const visible = segments.filter((segment) => segment.value > 0);
  const total = visible.reduce((sum, segment) => sum + segment.value, 0);
  const parts =
    total > 0
      ? visible.map((segment) => ({ ...segment, length: (segment.value / total) * filled }))
      : consumed > 0
        ? [{ key: 'other', label: 'Other', value: consumed, color: 'var(--neutral-mark)', length: filled }]
        : [];
  const needsGaps = parts.length > 1;
  const fullCircle = fraction >= 1;

  let offset = 0;
  const arcs = parts.map((part, index) => {
    const isLast = index === parts.length - 1;
    // Gaps sit between segments, and after the last one only when the ring
    // closes on itself.
    const gap = needsGaps && (!isLast || fullCircle) ? RING_GAP : 0;
    const length = Math.max(0, part.length - gap);
    const arc = { ...part, start: offset, length };
    offset += part.length;
    return arc;
  });

  const remaining = hasGoal ? Math.max(0, goal - consumed) : 0;
  const hero = hasGoal ? (over ? consumed - goal : remaining) : consumed;
  const caption = hasGoal ? (over ? `${unit} over` : `${unit} left`) : `${unit} eaten`;
  const shares = total > 0 ? visible.map((segment) => `${segment.label} ${formatPercent(segment.value / total)}`).join(', ') : '';
  const label = hasGoal
    ? `${formatNumber(consumed, 0)} of ${formatNumber(goal, 0)} ${unit} eaten, ${over ? `${formatNumber(consumed - goal, 0)} over` : `${formatNumber(remaining, 0)} left`}. ${shares}`
    : `${formatNumber(consumed, 0)} ${unit} eaten. ${shares}`;

  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} />
        {arcs.map((arc) => (
          <circle
            key={arc.key}
            className="ring__segment"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={arc.color}
            strokeWidth={stroke}
            strokeDasharray={`${arc.length} ${circumference}`}
            strokeDashoffset={-arc.start}
          />
        ))}
      </svg>
      <div className="ring__center" aria-hidden="true">
        <span className="ring__value">{formatNumber(hero, 0)}</span>
        <span className="ring__label">
          {over ? <Icon name="alert-circle" size={13} strokeWidth={2.4} className="status__icon--over" /> : null} {caption}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Meters
// ---------------------------------------------------------------------------

export interface MeterProps {
  ratio: number;
  color?: string;
  thin?: boolean;
  tinted?: boolean;
  /** Marks where 100% is once the bar runs past it. */
  showLimit?: boolean;
}

export function Meter({ ratio, color, thin, tinted, showLimit }: MeterProps) {
  const safe = Number.isFinite(ratio) && ratio > 0 ? ratio : 0;
  const scale = Math.max(1, safe);
  const width = (safe / scale) * 100;
  const style = { '--meter-color': color } as CSSProperties;
  return (
    <div className={`meter${thin ? ' meter--thin' : ''}${tinted ? ' meter--tinted' : ''}`} style={style} aria-hidden="true">
      <div className="meter__fill" style={{ width: `${width}%` }} />
      {showLimit && safe > 1 ? <div className="meter__limit" style={{ left: `calc(${100 / scale}% - 1px)` }} /> : null}
    </div>
  );
}

export interface MeterRowProps {
  label: ReactNode;
  /** Identity colour (macros). Limits switch to status colours when near or over. */
  color?: string;
  swatch?: boolean;
  /** "<strong>4.1</strong> / 6 g" style value text. */
  value: ReactNode;
  progress: GoalProgress;
  kind: GoalKind | undefined;
  /** "1.9 g left" */
  note?: string;
  onClick?: () => void;
  /** Accessible summary of the whole row. */
  ariaLabel: string;
}

export function MeterRow({ label, color, swatch, value, progress, kind, note, onClick, ariaLabel }: MeterRowProps) {
  const fill = meterColor(progress.status, kind, color);
  const showStatus = progress.status === 'near' || progress.status === 'over' || progress.status === 'met';
  const content = (
    <>
      <span className="meter-row__top">
        <span className="meter-row__label">
          {swatch ? <span className="swatch" style={{ '--swatch': color } as CSSProperties} /> : null}
          {label}
        </span>
        <span className="meter-row__value">{value}</span>
      </span>
      {progress.status === 'none' ? null : <Meter ratio={progress.ratio} color={fill} showLimit={kind === 'limit'} />}
      {showStatus || note ? (
        <span className="meter-row__foot">
          {showStatus ? <StatusBadge status={progress.status} kind={kind} /> : <span />}
          {note ? <span className="meter-row__note">{note}</span> : null}
        </span>
      ) : null}
    </>
  );
  if (onClick) {
    return (
      <button type="button" className="meter-row meter-row--button" onClick={onClick} aria-label={ariaLabel}>
        {content}
      </button>
    );
  }
  return (
    <div className="meter-row" role="group" aria-label={ariaLabel}>
      {content}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Column chart (days on the x axis)
// ---------------------------------------------------------------------------

export interface ColumnDatum {
  key: string;
  /** Short axis label, e.g. "M". */
  label: string;
  /** Long label for the tooltip and the table, e.g. "Mon 7 Dec". */
  title: string;
  /** Undefined when nothing was logged. */
  value: number | undefined;
}

export interface ColumnChartProps {
  data: readonly ColumnDatum[];
  /** Formats a value with its unit, e.g. "1,840 kcal". */
  format(value: number): string;
  goal?: number;
  goalKind?: GoalKind;
  color?: string;
  height?: number;
  /** Accessible name of the chart. */
  label: string;
  /** Show only every n-th axis label (for 30-day views). */
  labelEvery?: number;
}

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const exponent = Math.floor(Math.log10(raw));
  const base = 10 ** exponent;
  const fraction = raw / base;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * base;
}

function tickText(value: number): string {
  if (value >= 10000) return `${formatNumber(value / 1000, 0)}k`;
  if (value >= 1000) return formatNumber(value, 0);
  return formatNumber(value, value < 10 ? 1 : 0);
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

/** A bar with rounded top corners, standing on the baseline. */
function barPath(x: number, y: number, width: number, height: number): string {
  const r = Math.min(4, width / 2, height);
  const base = y + height;
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${base}Z`;
}

export function ColumnChart({ data, format, goal, goalKind, color, height = 168, label, labelEvery = 1 }: ColumnChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>(320);
  const [active, setActive] = useState<number | undefined>(undefined);

  const padding = { top: 16, right: 4, bottom: 22, left: 36 };
  const plotWidth = Math.max(10, width - padding.left - padding.right);
  const plotHeight = height - padding.top - padding.bottom;
  const values = data.map((datum) => datum.value ?? 0);
  const peak = Math.max(...values, goal ?? 0, 0);
  const step = niceStep(peak / 3 || 1);
  const yMax = Math.max(step, Math.ceil((peak * 1.04) / step) * step);
  const ticks: number[] = [];
  for (let tick = 0; tick <= yMax + step / 2; tick += step) ticks.push(tick);

  const band = plotWidth / Math.max(1, data.length);
  const barWidth = Math.min(24, Math.max(3, band * 0.62));
  const y = (value: number) => padding.top + plotHeight - (value / yMax) * plotHeight;
  const baseline = padding.top + plotHeight;

  const activeDatum = active !== undefined ? data[active] : undefined;
  const activeX = active !== undefined ? padding.left + band * active + band / 2 : 0;
  const tooltipLeft = Math.min(Math.max(activeX, 56), width - 56);
  const activeTop = activeDatum?.value !== undefined ? y(activeDatum.value) : baseline;

  const goalY = goal !== undefined && goal > 0 ? y(goal) : undefined;
  const goalWord = goalKind === 'limit' ? 'Limit' : 'Goal';

  return (
    <div
      ref={ref}
      className={`chart${activeDatum ? ' chart--active' : ''}`}
      style={color ? ({ '--bar-color': color } as CSSProperties) : undefined}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setActive(undefined);
      }}
    >
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              className={tick === 0 ? 'chart__axis' : 'chart__grid'}
              x1={padding.left}
              x2={width - padding.right}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text className="chart__tick" x={padding.left - 6} y={y(tick)} dy="0.32em" textAnchor="end">
              {tickText(tick)}
            </text>
          </g>
        ))}
        {data.map((datum, index) => {
          const x = padding.left + band * index + (band - barWidth) / 2;
          const value = datum.value;
          const showLabel = index % labelEvery === 0 || index === data.length - 1;
          return (
            <g key={datum.key}>
              {value !== undefined && value > 0 ? (
                <path
                  className={`chart__bar${active === index ? ' chart__bar--active' : ''}`}
                  d={barPath(x, y(value), barWidth, Math.max(1, baseline - y(value)))}
                />
              ) : null}
              {showLabel ? (
                <text className="chart__tick" x={padding.left + band * index + band / 2} y={height - 6} textAnchor="middle">
                  {datum.label}
                </text>
              ) : null}
            </g>
          );
        })}
        {goalY !== undefined ? (
          <g>
            <line className="chart__goal" x1={padding.left} x2={width - padding.right} y1={goalY} y2={goalY} />
            <text className="chart__goal-label" x={width - padding.right} y={goalY - 5} textAnchor="end">
              {goalWord} {format(goal ?? 0)}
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
            aria-label={`${datum.title}: ${datum.value !== undefined ? format(datum.value) : 'nothing logged'}`}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setActive(index);
            }}
            onClick={() => setActive((current) => (current === index ? undefined : index))}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(undefined)}
          />
        ))}
      </svg>
      {activeDatum ? (
        <div className="chart__tooltip" style={{ left: tooltipLeft, top: Math.max(0, activeTop - 52) }} aria-hidden="true">
          <strong>{activeDatum.value !== undefined ? format(activeDatum.value) : 'Nothing logged'}</strong>
          {activeDatum.title}
          {goal !== undefined && goal > 0 && activeDatum.value !== undefined ? (
            <span className="chart__tooltip-note"> · {formatPercent(activeDatum.value / goal)} of {goalWord.toLowerCase()}</span>
          ) : null}
        </div>
      ) : null}
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          {data.map((datum) => (
            <tr key={datum.key}>
              <th scope="row">{datum.title}</th>
              <td>{datum.value !== undefined ? format(datum.value) : 'Nothing logged'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ranked bars (top sources) and a stacked share bar
// ---------------------------------------------------------------------------

export interface RankItem {
  id: string;
  label: ReactNode;
  /** Right-hand value text. */
  value: ReactNode;
  /** 0..1, drawn relative to the largest item. */
  share: number;
  onClick?: () => void;
}

export function RankedBars({ items, color }: { items: readonly RankItem[]; color?: string }) {
  const max = Math.max(...items.map((item) => item.share), 0);
  return (
    <div className="rank">
      {items.map((item) => {
        const body = (
          <>
            <span className="rank__top">
              <span className="rank__name">{item.label}</span>
              <span className="rank__value">{item.value}</span>
            </span>
            <Meter ratio={max > 0 ? item.share / max : 0} color={color} thin />
          </>
        );
        return item.onClick ? (
          <button key={item.id} type="button" className="rank__item rank__item--button" onClick={item.onClick}>
            {body}
          </button>
        ) : (
          <div key={item.id} className="rank__item">
            {body}
          </div>
        );
      })}
    </div>
  );
}

export interface StackedPart {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Legend text, e.g. "32%". */
  valueText?: string;
}

export function StackedBar({ parts, label }: { parts: readonly StackedPart[]; label: string }) {
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
  const visible = parts.filter((part) => part.value > 0);
  const description = total > 0 ? visible.map((part) => `${part.label} ${formatPercent(part.value / total)}`).join(', ') : 'No data';
  return (
    <div className="stack--tight stack">
      <div className="stacked" role="img" aria-label={`${label}: ${description}`}>
        {total > 0 ? (
          visible.map((part) => (
            <span
              key={part.key}
              className="stacked__part"
              style={{ flexGrow: part.value, '--part-color': part.color } as CSSProperties}
            />
          ))
        ) : (
          <span className="stacked__part" style={{ flexGrow: 1, '--part-color': 'var(--fill)' } as CSSProperties} />
        )}
      </div>
      <Legend
        items={parts.map((part) => ({
          key: part.key,
          label: part.label,
          color: part.color,
          value: part.valueText ?? (total > 0 ? formatPercent(part.value / total) : '–'),
        }))}
      />
    </div>
  );
}

export function Legend({ items }: { items: readonly { key: string; label: string; color: string; value?: ReactNode }[] }) {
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
