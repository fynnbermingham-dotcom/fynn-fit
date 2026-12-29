/**
 * The weekly "log your rowing" reminder: a short event in Google Calendar that
 * starts when club rowing ends, so the phone asks for it even when the app is
 * closed (a web app cannot send timed notifications by itself).
 */
import { looksLikeRace } from './classify';
import { atTime, dateOfMs, formatHHMM, minutesOfDay, weekdayOf } from './dates';
import type { ClassifiedEvent, ISODate, Weekday } from './types';

export const LOG_REMINDER_MIN = 10;

export interface LogReminderTarget {
  weekday: Weekday;
  /** The first day the reminder is for. */
  date: ISODate;
  /** When rowing ends, `HH:MM`. */
  time: string;
  startMs: number;
}

/** For each club day, the end of the next club session in the calendar. Days without one are left out. */
export function logReminderTargets(events: readonly ClassifiedEvent[], clubDays: readonly Weekday[], nowMs: number): LogReminderTarget[] {
  const club = events.filter((event) => event.kind === 'club' && !event.allDay && event.endMs > nowMs && !looksLikeRace(event.title));
  const out: LogReminderTarget[] = [];
  for (const weekday of clubDays) {
    const onDay = club.filter((event) => weekdayOf(dateOfMs(event.startMs)) === weekday && dateOfMs(event.endMs) === dateOfMs(event.startMs));
    const first = onDay.sort((a, b) => a.startMs - b.startMs)[0];
    if (!first) continue;
    const date = dateOfMs(first.startMs);
    const endMs = Math.max(...onDay.filter((event) => dateOfMs(event.startMs) === date).map((event) => event.endMs));
    const time = formatHHMM(minutesOfDay(endMs));
    out.push({ weekday, date, time, startMs: atTime(date, time) });
  }
  return out;
}
