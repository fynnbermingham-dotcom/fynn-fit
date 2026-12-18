/**
 * Local calendar arithmetic. Days are `YYYY-MM-DD` strings in the device's
 * time zone; instants are epoch milliseconds. Working through `Date` with
 * local setters keeps daylight-saving changes right.
 */
import type { ISODate, Weekday } from './types';

const pad = (value: number) => String(value).padStart(2, '0');

export function toISODate(date: Date): ISODate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isISODate(value: unknown): value is ISODate {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Local midnight of a day. */
export function parseISODate(value: ISODate): Date {
  const [year = 1970, month = 1, day = 1] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function todayISO(now: number = Date.now()): ISODate {
  return toISODate(new Date(now));
}

export function dateOfMs(ms: number): ISODate {
  return toISODate(new Date(ms));
}

export function addDays(value: ISODate, days: number): ISODate {
  const date = parseISODate(value);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

/** ISO weekday: Monday 1 … Sunday 7. */
export function weekdayOf(value: ISODate): Weekday {
  const day = parseISODate(value).getDay();
  return (day === 0 ? 7 : day) as Weekday;
}

/** Monday of the week the day is in. */
export function startOfWeek(value: ISODate): ISODate {
  return addDays(value, 1 - weekdayOf(value));
}

export function weekDays(monday: ISODate): ISODate[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** Whole calendar days from `a` to `b` (negative if b is earlier). */
export function daysBetween(a: ISODate, b: ISODate): number {
  const [ay = 1970, am = 1, ad = 1] = a.split('-').map(Number);
  const [by = 1970, bm = 1, bd = 1] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** `HH:MM` to minutes after midnight. Invalid input gives 0. */
export function parseHHMM(value: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return 0;
  const hours = Math.min(23, Number(match[1]));
  const minutes = Math.min(59, Number(match[2]));
  return hours * 60 + minutes;
}

export function formatHHMM(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`;
}

/** The instant at a local clock time on a day. */
export function atMinutes(value: ISODate, minutes: number): number {
  const date = parseISODate(value);
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return date.getTime();
}

export function atTime(value: ISODate, hhmm: string): number {
  return atMinutes(value, parseHHMM(hhmm));
}

export function startOfDayMs(value: ISODate): number {
  return parseISODate(value).getTime();
}

export function endOfDayMs(value: ISODate): number {
  return parseISODate(addDays(value, 1)).getTime();
}

/** Minutes after local midnight of an instant. */
export function minutesOfDay(ms: number): number {
  const date = new Date(ms);
  return date.getHours() * 60 + date.getMinutes();
}

export function formatTime(ms: number): string {
  const date = new Date(ms);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatTimeRange(startMs: number, endMs: number): string {
  return `${formatTime(startMs)}–${formatTime(endMs)}`;
}

/** Rounds an instant up to the next multiple of `step` minutes. */
export function ceilToMinutes(ms: number, step = 5): number {
  const stepMs = step * 60_000;
  return Math.ceil(ms / stepMs) * stepMs;
}

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function weekdayName(day: Weekday): string {
  return WEEKDAY_NAMES[day - 1] ?? '';
}

export function weekdayShort(day: Weekday): string {
  return WEEKDAY_SHORT[day - 1] ?? '';
}

export function monthName(month: number): string {
  return MONTHS[month] ?? '';
}

/** "Wednesday, 16 December" (with the year when it is not this year). */
export function formatDayLong(value: ISODate, now: number = Date.now()): string {
  const date = parseISODate(value);
  const year = date.getFullYear() !== new Date(now).getFullYear() ? ` ${date.getFullYear()}` : '';
  return `${weekdayName(weekdayOf(value))}, ${date.getDate()} ${monthName(date.getMonth())}${year}`;
}

/** "Wed 16 Dec". */
export function formatDayShort(value: ISODate): string {
  const date = parseISODate(value);
  return `${weekdayShort(weekdayOf(value))} ${date.getDate()} ${monthName(date.getMonth()).slice(0, 3)}`;
}

/** "16 Dec". */
export function formatDayMonth(value: ISODate): string {
  const date = parseISODate(value);
  return `${date.getDate()} ${monthName(date.getMonth()).slice(0, 3)}`;
}

/** "Today", "Tomorrow", "Yesterday" or the long date. */
export function relativeDayLabel(value: ISODate, now: number = Date.now()): string {
  const diff = daysBetween(todayISO(now), value);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return formatDayLong(value, now);
}

/** "14–20 Dec" or "28 Dec – 3 Jan". */
export function formatWeekRange(monday: ISODate): string {
  const start = parseISODate(monday);
  const end = parseISODate(addDays(monday, 6));
  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} ${monthName(end.getMonth()).slice(0, 3)}`;
  }
  return `${formatDayMonth(monday)} – ${formatDayMonth(addDays(monday, 6))}`;
}

/** ISO 8601 week number. */
export function isoWeekNumber(value: ISODate): number {
  const date = parseISODate(value);
  const thursday = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 4 - (weekdayOf(value) as number));
  const yearStart = new Date(thursday.getFullYear(), 0, 1);
  return Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}
