import { getAppLocale } from './units';
import type { MealType } from './types';

/** A local calendar day formatted as `YYYY-MM-DD`. */
export type ISODate = string;

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** The local calendar day of a Date (not the UTC day). */
export function toISODate(date: Date): ISODate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local noon of an ISO day; noon keeps day arithmetic safe across DST. */
export function fromISODate(iso: ISODate): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12, 0, 0, 0);
}

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toISODate(fromISODate(value)) === value;
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const date = fromISODate(iso);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((fromISODate(a).getTime() - fromISODate(b).getTime()) / 86_400_000);
}

/** First day of the week that contains `iso`. */
export function startOfWeek(iso: ISODate, weekStartsOn: 0 | 1 = 1): ISODate {
  const date = fromISODate(iso);
  const offset = (date.getDay() - weekStartsOn + 7) % 7;
  return addDays(iso, -offset);
}

/** All days from `from` to `to`, both included. */
export function rangeDays(from: ISODate, to: ISODate): ISODate[] {
  const days: ISODate[] = [];
  const total = diffDays(to, from);
  for (let index = 0; index <= total; index += 1) days.push(addDays(from, index));
  return days;
}

/** The `count` days that end on `end` (inclusive), oldest first. */
export function lastNDays(end: ISODate, count: number): ISODate[] {
  return rangeDays(addDays(end, -(count - 1)), end);
}

export function weekDays(iso: ISODate, weekStartsOn: 0 | 1 = 1): ISODate[] {
  const start = startOfWeek(iso, weekStartsOn);
  return rangeDays(start, addDays(start, 6));
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
let dateLocaleCache: { source: string | undefined; value: string | undefined } | undefined;

/**
 * The locale for day and month names. The app's words are English, so dates
 * are too, but in the device region's style: "Wednesday, 16 December" on a
 * Dutch iPhone rather than "woensdag 16 december" or "December 16".
 */
export function dateLocaleFor(source: string | undefined): string | undefined {
  if (!source) return undefined;
  try {
    const locale = new Intl.Locale(source);
    if (locale.language === 'en') return source;
    const region = locale.maximize().region;
    const candidate = region ? `en-${region}` : 'en-GB';
    return new Intl.DateTimeFormat(candidate).resolvedOptions().locale === candidate ? candidate : 'en-GB';
  } catch {
    return undefined;
  }
}

function dateLocale(): string | undefined {
  const source = getAppLocale();
  if (dateLocaleCache && dateLocaleCache.source === source) return dateLocaleCache.value;
  const value = dateLocaleFor(source);
  dateLocaleCache = { source, value };
  return value;
}

function dateFormatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const locale = dateLocale();
  const cacheKey = `${locale ?? ''}|${JSON.stringify(options)}`;
  let formatter = dateFormatters.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    dateFormatters.set(cacheKey, formatter);
  }
  return formatter;
}

/** "Today", "Yesterday", "Tomorrow" or "Sun 13 Dec". */
export function formatDayLabel(iso: ISODate, today: ISODate = todayISO()): string {
  const delta = diffDays(iso, today);
  if (delta === 0) return 'Today';
  if (delta === -1) return 'Yesterday';
  if (delta === 1) return 'Tomorrow';
  return formatShortDate(iso);
}

/** "Sun 13 Dec" */
export function formatShortDate(iso: ISODate): string {
  return dateFormatter({ weekday: 'short', day: 'numeric', month: 'short' }).format(fromISODate(iso));
}

/** "Sunday 13 December" */
export function formatLongDate(iso: ISODate): string {
  return dateFormatter({ weekday: 'long', day: 'numeric', month: 'long' }).format(fromISODate(iso));
}

/** "13 Dec" */
export function formatDayMonth(iso: ISODate): string {
  return dateFormatter({ day: 'numeric', month: 'short' }).format(fromISODate(iso));
}

/** "S", "M", "T" ... a one-letter weekday for compact chart axes. */
export function formatWeekdayNarrow(iso: ISODate): string {
  return dateFormatter({ weekday: 'narrow' }).format(fromISODate(iso));
}

/** "Sun", "Mon" ... */
export function formatWeekdayShort(iso: ISODate): string {
  return dateFormatter({ weekday: 'short' }).format(fromISODate(iso));
}

/** "7 – 13 Dec" or "30 Nov – 6 Dec". */
export function formatRange(from: ISODate, to: ISODate): string {
  const start = fromISODate(from);
  const end = fromISODate(to);
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()} – ${formatDayMonth(to)}`;
  }
  return `${formatDayMonth(from)} – ${formatDayMonth(to)}`;
}

/** "15:42" from an ISO timestamp, in local time. */
export function formatTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '';
  return dateFormatter({ hour: '2-digit', minute: '2-digit' }).format(date);
}

/** The meal someone is most likely logging at a given time of day. */
export function mealForTime(now: Date = new Date()): MealType {
  const hour = now.getHours() + now.getMinutes() / 60;
  if (hour >= 4 && hour < 10.5) return 'breakfast';
  if (hour >= 11.5 && hour < 14.5) return 'lunch';
  if (hour >= 17 && hour < 21) return 'dinner';
  return 'snacks';
}

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snacks: 'Snacks',
};
