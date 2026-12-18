/**
 * Sharing with the other Fynn apps. On an iPhone every Home Screen app keeps
 * its own storage, so apps cannot read each other's data directly. Two
 * bridges are available:
 *
 * 1. A small JSON file of activities (this module), which the Fynn food
 *    tracker can import to add the energy used to a day.
 * 2. Google Calendar: every workout Fynn Fit adds carries its modality,
 *    intensity, done flag and estimated kcal in the event's private
 *    extended properties, so any suite app with calendar access can read them.
 */
import type { CompletedSession, ISODate } from '@/domain/types';

export const SUITE_FORMAT = 'fynn-suite.activities';
export const SUITE_VERSION = 1;

export interface SuiteActivity {
  id: string;
  date: ISODate;
  /** ISO timestamp of the start. */
  start: string;
  title: string;
  minutes: number;
  /** Estimated energy used, kcal. */
  kcal: number;
  modality: CompletedSession['modality'];
  intensity: CompletedSession['intensity'];
}

export interface SuiteActivityFile {
  format: typeof SUITE_FORMAT;
  version: typeof SUITE_VERSION;
  source: 'fynn-fit';
  exportedAt: string;
  activities: SuiteActivity[];
}

/** What another suite app needs to know about each session. */
export function toSuiteActivities(sessions: readonly CompletedSession[], from?: ISODate, to?: ISODate): SuiteActivity[] {
  return sessions
    .filter((session) => !session.demo && (!from || session.date >= from) && (!to || session.date <= to))
    .map((session) => ({
      id: session.id,
      date: session.date,
      start: new Date(session.startedAtMs).toISOString(),
      title: session.title,
      minutes: session.durationMin,
      kcal: session.kcal,
      modality: session.modality,
      intensity: session.intensity,
    }))
    .sort((a, b) => (a.start < b.start ? -1 : 1));
}

export function suiteActivityFile(sessions: readonly CompletedSession[], now = new Date()): SuiteActivityFile {
  return { format: SUITE_FORMAT, version: SUITE_VERSION, source: 'fynn-fit', exportedAt: now.toISOString(), activities: toSuiteActivities(sessions) };
}

/** Workouts as CSV (semicolon-separated with decimal commas, as Dutch Excel expects). */
export function sessionsToCsv(sessions: readonly CompletedSession[]): string {
  const header = ['Date', 'Start', 'Workout', 'Type', 'Intensity', 'Minutes', 'Effort (1-10)', 'Erg metres', 'kcal (estimate)', 'Notes'];
  const escape = (value: string) => (/[;"\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const rows = [...sessions]
    .sort((a, b) => a.startedAtMs - b.startedAtMs)
    .map((session) => {
      const start = new Date(session.startedAtMs);
      const time = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
      return [
        session.date,
        time,
        escape(session.title),
        session.modality,
        session.intensity,
        String(session.durationMin),
        session.rpe ? String(session.rpe) : '',
        session.erg?.meters ? String(session.erg.meters) : '',
        String(session.kcal),
        escape(session.notes ?? ''),
      ].join(';');
    });
  return [header.join(';'), ...rows].join('\n');
}
