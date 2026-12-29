/**
 * Charts and meters. Built to the same rules everywhere: thin marks, a 2px
 * surface gap between touching fills, rounded data ends anchored to the
 * baseline, a dashed goal line with a label, a tooltip on hover, tap and
 * keyboard focus, and a hidden table for screen readers. Status colours are
 * only used together with an icon and a word.
 */
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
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
// Kitchen scale: energy eaten on a half-round dial, with what is left on it
// ---------------------------------------------------------------------------

export interface KitchenScaleProps {
  /** Eaten so far, in the unit shown. */
  consumed: number;
  goal: number | undefined;
  unit: string;
}

const DIAL_STEPS = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
const DIAL_CENTRE = 150;

/** The dial always has five big steps and runs at least 10% past the goal. */
export function dialMax(consumed: number, goal: number | undefined): number {
  const target = goal !== undefined && goal > 0 ? goal * 1.1 : Math.max(2000, consumed * 1.1);
  const step = DIAL_STEPS.find((value) => value * 5 >= target) ?? Math.ceil(target / 5000) * 1000;
  return step * 5;
}

/** A point on the dial: fraction 0 is far left, 1 is far right. */
function dialPoint(radius: number, fraction: number): string {
  const angle = Math.PI * (1 + fraction);
  return `${(DIAL_CENTRE + radius * Math.cos(angle)).toFixed(1)} ${(DIAL_CENTRE + radius * Math.sin(angle)).toFixed(1)}`;
}

export function KitchenScale({ consumed, goal, unit }: KitchenScaleProps) {
  const hasGoal = goal !== undefined && goal > 0;
  const over = hasGoal && consumed > goal;
  const max = dialMax(consumed, goal);
  const hero = formatNumber(hasGoal ? Math.abs(goal - consumed) : consumed, 0);
  const caption = hasGoal ? (over ? `${unit} over` : `${unit} left`) : `${unit} eaten`;
  const label = hasGoal
    ? `${formatNumber(consumed, 0)} of ${formatNumber(goal, 0)} ${unit} eaten, ${hero} ${over ? 'over' : 'left'}.`
    : `${formatNumber(consumed, 0)} ${unit} eaten.`;
  const needle = Math.min(Math.max(consumed / max, 0), 1);
  const goalAt = hasGoal ? goal / max : 1;

  return (
    <div className="scale" role="img" aria-label={label}>
      <svg viewBox="-6 -4 312 164" aria-hidden="true">
        <path className="scale__frame" d="M-2 158A152 152 0 0 1 302 158Z" />
        <path className="scale__plate" d="M8 152A142 142 0 0 1 292 152Z" />
        {hasGoal ? <path className="scale__over" d={`M${dialPoint(137, goalAt)}A137 137 0 0 1 ${dialPoint(137, 1)}`} /> : null}
        {Array.from({ length: 51 }, (_, index) => {
          const big = index % 10 === 0;
          return (
            <path
              key={index}
              className="scale__tick"
              strokeWidth={big ? 3 : 1.5}
              d={`M${dialPoint(130, index / 50)}L${dialPoint(big ? 113 : 121, index / 50)}`}
            />
          );
        })}
        {Array.from({ length: 6 }, (_, index) => {
          const [x = '0', y = '0'] = dialPoint(94, index / 5).split(' ');
          const atEnd = index === 0 || index === 5;
          return (
            <text key={index} x={x} y={Number(y) + (atEnd ? -3 : 5)} fontSize={max >= 10000 ? 11 : 13}>
              {(max / 5) * index}
            </text>
          );
        })}
        <text className="scale__value" x={DIAL_CENTRE} y={143} fontSize={hero.length > 5 ? 42 : 50}>
          {hero}
        </text>
        <text x={DIAL_CENTRE} y={94} fontSize={14}>
          {caption}
        </text>
        <path className="scale__needle" d="M20 150H42" style={{ transform: `rotate(${(needle * 180).toFixed(2)}deg)` }} />
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sauce bottle: one macro, filled up to its goal. Past a limit it drips.
// ---------------------------------------------------------------------------

export function SauceBottle({ ratio, over, color }: { ratio: number; over: boolean; color: string }) {
  const clip = useId();
  const fill = Number.isFinite(ratio) ? Math.min(Math.max(ratio, 0), 1) : 0;
  return (
    <svg
      className="bottle"
      viewBox="0 0 48 100"
      width={42}
      height={88}
      aria-hidden="true"
      style={{ '--sauce': color } as CSSProperties}
    >
      <clipPath id={clip}>
        <path d="M6 40Q6 32 14 32H34Q42 32 42 40V90Q42 97 35 97H13Q6 97 6 90Z" />
      </clipPath>
      <path className="bottle__cap" d="M20 22 22.5 3h3L28 22ZM14 21H34a2 2 0 0 1 2 2V30a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2V23a2 2 0 0 1 2-2Z" />
      <g clipPath={`url(#${clip})`}>
        <rect className="bottle__body" width="48" height="100" />
        <path
          className="bottle__sauce"
          d="M0 34q6-4 12 0t12 0 12 0 12 0V104H0Z"
          style={{ transform: `translateY(${((1 - fill) * 66).toFixed(1)}px)` }}
        />
        <rect className="bottle__shine" x="11" y="38" width="4" height="52" rx="2" />
      </g>
      {over ? <path className="bottle__cap" d="M27 5q10 2 10 14 0 6-3 6t-3-6q0-7-5-9Z" /> : null}
    </svg>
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
  /** For limits: only the part past 100% turns red. */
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
      {showLimit && safe > 1 ? <div className="meter__excess" style={{ left: `${100 / scale}%` }} /> : null}
    </div>
  );
}

export interface MeterRowProps {
  label: ReactNode;
  /** Identity colour (macros). Rows without one use the series colour, or amber near a limit. */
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
