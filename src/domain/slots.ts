/**
 * Smart slot detection: busy blocks from the calendar (with buffers), the
 * training windows from the preferences, and the free stretches in between.
 */
import { atTime, ceilToMinutes, dateOfMs, endOfDayMs, minutesOfDay, startOfDayMs, weekdayOf } from './dates';
import type { ClassifiedEvent, DayPart, ISODate, SlotBucket, TimeSlot, UserFitnessPreferences } from './types';

export interface Interval {
  start: number;
  end: number;
}

const MINUTE = 60_000;

export function mergeIntervals(intervals: readonly Interval[]): Interval[] {
  const sorted = intervals.filter((item) => item.end > item.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const item of sorted) {
    const last = out.at(-1);
    if (last && item.start <= last.end) last.end = Math.max(last.end, item.end);
    else out.push({ ...item });
  }
  return out;
}

export function subtractIntervals(base: Interval, busy: readonly Interval[]): Interval[] {
  const out: Interval[] = [];
  let cursor = base.start;
  for (const block of mergeIntervals(busy)) {
    if (block.end <= cursor) continue;
    if (block.start >= base.end) break;
    if (block.start > cursor) out.push({ start: cursor, end: Math.min(block.start, base.end) });
    cursor = Math.max(cursor, block.end);
    if (cursor >= base.end) break;
  }
  if (cursor < base.end) out.push({ start: cursor, end: base.end });
  return out;
}

export type SlotPreferences = Pick<UserFitnessPreferences, 'windows' | 'bufferBeforeMin' | 'bufferAfterMin' | 'minSlotMin'>;

export interface TrainingWindow extends Interval {
  part: DayPart;
}

export function partOfDay(ms: number): DayPart {
  const minutes = minutesOfDay(ms);
  if (minutes < 12 * 60) return 'morning';
  if (minutes < 17 * 60) return 'midday';
  return 'evening';
}

/** The training windows that apply on a day. */
export function windowsForDate(prefs: Pick<UserFitnessPreferences, 'windows'>, date: ISODate): TrainingWindow[] {
  const weekday = weekdayOf(date);
  const weekend = weekday >= 6;
  const list = weekend ? [prefs.windows.weekend] : [prefs.windows.weekdayMorning, prefs.windows.weekdayEvening];
  return list
    .filter((span) => span.enabled)
    .map((span) => {
      const start = atTime(date, span.start);
      const end = atTime(date, span.end);
      return { start, end, part: partOfDay(start) };
    })
    .filter((span) => span.end > span.start);
}

/** Busy time on a day: timed, busy events plus the buffers around them. */
export function busyIntervals(events: readonly ClassifiedEvent[], prefs: SlotPreferences, extra: readonly Interval[] = []): Interval[] {
  const before = prefs.bufferBeforeMin * MINUTE;
  const after = prefs.bufferAfterMin * MINUTE;
  const blocks = events
    .filter((event) => !event.allDay && event.busy)
    .map((event) => ({ start: event.startMs - before, end: event.endMs + after }));
  return mergeIntervals([...blocks, ...extra.map((item) => ({ start: item.start - before, end: item.end + after }))]);
}

export function bucketFor(minutes: number): SlotBucket {
  if (minutes >= 60) return 60;
  if (minutes >= 45) return 45;
  if (minutes >= 30) return 30;
  return 20;
}

/**
 * Free slots on a day inside the training windows. Past time is skipped
 * when `nowMs` falls on the day.
 */
export function findFreeSlots(
  events: readonly ClassifiedEvent[],
  date: ISODate,
  prefs: SlotPreferences,
  nowMs?: number,
  extraBusy: readonly Interval[] = [],
): TimeSlot[] {
  const dayStart = startOfDayMs(date);
  const dayEnd = endOfDayMs(date);
  const relevant = events.filter((event) => event.endMs > dayStart - 2 * 60 * MINUTE && event.startMs < dayEnd + 2 * 60 * MINUTE);
  const busy = busyIntervals(relevant, prefs, extraBusy);
  const slots: TimeSlot[] = [];
  for (const span of windowsForDate(prefs, date)) {
    let start = span.start;
    if (nowMs !== undefined && nowMs > start) start = ceilToMinutes(nowMs, 5);
    if (start >= span.end) continue;
    for (const free of subtractIntervals({ start, end: span.end }, busy)) {
      const minutes = Math.floor((free.end - free.start) / MINUTE);
      if (minutes < prefs.minSlotMin) continue;
      slots.push({
        id: `${date}@${free.start}`,
        date,
        startMs: free.start,
        endMs: free.end,
        minutes,
        part: partOfDay(free.start),
        bucket: bucketFor(minutes),
      });
    }
  }
  return slots;
}

/**
 * Where a session of `minutes` goes inside a slot: at the preferred clock
 * time when it fits, otherwise as close to it as the slot allows, on a
 * 5-minute grid.
 */
export function placeInSlot(slot: TimeSlot, minutes: number, preferredMinutes?: number): Interval | undefined {
  const length = minutes * MINUTE;
  if (slot.endMs - slot.startMs < length) return undefined;
  const latest = slot.endMs - length;
  let start = slot.startMs;
  if (preferredMinutes !== undefined) {
    const preferred = atTime(slot.date, `${Math.floor(preferredMinutes / 60)}:${String(preferredMinutes % 60).padStart(2, '0')}`);
    start = Math.min(Math.max(preferred, slot.startMs), latest);
  }
  const grid = 5 * MINUTE;
  const snapped = Math.floor(start / grid) * grid;
  if (snapped >= slot.startMs) start = snapped;
  else if (Math.ceil(start / grid) * grid <= latest) start = Math.ceil(start / grid) * grid;
  return { start, end: start + length };
}

/** Events that overlap an interval, ignoring free and all-day events. */
export function conflictsWith(events: readonly ClassifiedEvent[], interval: Interval, ignoreIds: readonly string[] = []): ClassifiedEvent[] {
  return events.filter(
    (event) => !event.allDay && event.busy && !ignoreIds.includes(event.id) && event.startMs < interval.end && event.endMs > interval.start,
  );
}

/** Busy events that end shortly before an interval (for buffers). */
export function tightNeighbours(
  events: readonly ClassifiedEvent[],
  interval: Interval,
  prefs: SlotPreferences,
  ignoreIds: readonly string[] = [],
): ClassifiedEvent[] {
  const before = prefs.bufferBeforeMin * MINUTE;
  const after = prefs.bufferAfterMin * MINUTE;
  return events.filter(
    (event) =>
      !event.allDay &&
      event.busy &&
      !ignoreIds.includes(event.id) &&
      !(event.startMs < interval.end && event.endMs > interval.start) &&
      event.startMs < interval.end + before &&
      event.endMs > interval.start - after,
  );
}

/** A meal that ends less than `gapMin` minutes before `startMs`. */
export function mealTooClose(events: readonly ClassifiedEvent[], startMs: number, gapMin: number): ClassifiedEvent | undefined {
  return events.find(
    (event) => event.kind === 'meal' && !event.allDay && event.endMs <= startMs && startMs - event.endMs < gapMin * MINUTE && dateOfMs(event.endMs) === dateOfMs(startMs),
  );
}

export function freeMinutes(slots: readonly TimeSlot[]): number {
  return slots.reduce((sum, slot) => sum + slot.minutes, 0);
}
