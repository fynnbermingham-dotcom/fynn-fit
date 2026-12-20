import {
  addDays,
  formatDayLabel,
  formatDayMonth,
  formatRange,
  formatWeekdayNarrow,
  formatShortDate,
  fromISODate,
  lastNDays,
  weekDays,
  type ISODate,
} from '@/domain/dates';

export type RangeKind = 'day' | 'week' | 'month';

export const RANGE_OPTIONS: { value: RangeKind; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: '30 days' },
];

export function rangeDates(kind: RangeKind, anchor: ISODate, weekStartsOn: 0 | 1): ISODate[] {
  if (kind === 'day') return [anchor];
  if (kind === 'week') return weekDays(anchor, weekStartsOn);
  return lastNDays(anchor, 30);
}

export function shiftAnchor(kind: RangeKind, anchor: ISODate, direction: 1 | -1): ISODate {
  const step = kind === 'day' ? 1 : kind === 'week' ? 7 : 30;
  return addDays(anchor, step * direction);
}

export function rangeTitle(kind: RangeKind, dates: readonly ISODate[], today: ISODate): string {
  const first = dates[0] ?? today;
  const last = dates[dates.length - 1] ?? today;
  if (kind === 'day') return formatDayLabel(first, today);
  if (kind === 'week') {
    if (first <= today && today <= last) return 'This week';
    if (addDays(first, 7) <= today && today <= addDays(last, 7)) return 'Last week';
    return `Week of ${formatDayMonth(first)}`;
  }
  return last === today ? 'Last 30 days' : `30 days to ${formatShortDate(last)}`;
}

export function rangeSubtitle(kind: RangeKind, dates: readonly ISODate[]): string {
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (!first || !last) return '';
  if (kind === 'day') return formatShortDate(first);
  return formatRange(first, last);
}

/** Axis label for a day in a chart of the given range. */
export function axisLabel(kind: RangeKind, date: ISODate): string {
  if (kind === 'week') return formatWeekdayNarrow(date);
  return String(fromISODate(date).getDate());
}
