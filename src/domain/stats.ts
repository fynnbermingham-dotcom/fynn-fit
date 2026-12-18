/** Weekly totals, streaks and balance for the planner and progress views. */
import { addDays, startOfWeek } from './dates';
import type { CompletedSession, Intensity, ISODate, Modality } from './types';

export interface WeekSummary {
  monday: ISODate;
  sessions: number;
  homeSessions: number;
  strengthSessions: number;
  minutes: number;
  homeMinutes: number;
  ergMeters: number;
  runs: number;
  runMeters: number;
  kcal: number;
  byModality: Record<Modality, number>;
  /** Minutes per intensity group. */
  easyMinutes: number;
  moderateMinutes: number;
  hardMinutes: number;
}

const EASY: ReadonlySet<Intensity> = new Set(['recovery', 'easy']);
const HARD: ReadonlySet<Intensity> = new Set(['hard', 'max']);

export function isHomeSession(session: CompletedSession): boolean {
  return session.modality === 'erg' || session.modality === 'calisthenics' || (session.modality === 'home' && session.planRole !== 'walk');
}

export function summarizeRange(sessions: readonly CompletedSession[], from: ISODate, to: ISODate): WeekSummary {
  const summary: WeekSummary = {
    monday: from,
    sessions: 0,
    homeSessions: 0,
    strengthSessions: 0,
    minutes: 0,
    homeMinutes: 0,
    ergMeters: 0,
    runs: 0,
    runMeters: 0,
    kcal: 0,
    byModality: { erg: 0, calisthenics: 0, home: 0, club: 0, run: 0, other: 0 },
    easyMinutes: 0,
    moderateMinutes: 0,
    hardMinutes: 0,
  };
  for (const session of sessions) {
    if (session.date < from || session.date > to) continue;
    summary.sessions += 1;
    summary.minutes += session.durationMin;
    summary.kcal += session.kcal;
    summary.byModality[session.modality] += session.durationMin;
    if (isHomeSession(session)) {
      summary.homeSessions += 1;
      summary.homeMinutes += session.durationMin;
    }
    if (session.modalities.includes('calisthenics') || (session.exercises?.length ?? 0) > 0) summary.strengthSessions += 1;
    summary.ergMeters += session.erg?.meters ?? 0;
    if (session.modality === 'run') {
      summary.runs += 1;
      summary.runMeters += session.run?.meters ?? 0;
    }
    if (EASY.has(session.intensity)) summary.easyMinutes += session.durationMin;
    else if (HARD.has(session.intensity)) summary.hardMinutes += session.durationMin;
    else summary.moderateMinutes += session.durationMin;
  }
  return summary;
}

export function summarizeWeek(sessions: readonly CompletedSession[], monday: ISODate): WeekSummary {
  return summarizeRange(sessions, monday, addDays(monday, 6));
}

/** Weeks in a row with at least `target` home sessions. This week counts once reached. */
export function homeStreak(sessions: readonly CompletedSession[], today: ISODate, target = 2): number {
  let monday = startOfWeek(today);
  let streak = summarizeWeek(sessions, monday).homeSessions >= target ? 1 : 0;
  for (let guard = 0; guard < 520; guard += 1) {
    monday = addDays(monday, -7);
    if (summarizeWeek(sessions, monday).homeSessions >= target) streak += 1;
    else break;
  }
  return streak;
}

export function weeklySeries(sessions: readonly CompletedSession[], lastMonday: ISODate, weeks: number): WeekSummary[] {
  return Array.from({ length: weeks }, (_, index) => summarizeWeek(sessions, addDays(lastMonday, -7 * (weeks - 1 - index))));
}

/** Share of minutes that were easy, 0–1, or undefined without data. */
export function easyShare(summary: WeekSummary): number | undefined {
  const total = summary.easyMinutes + summary.moderateMinutes + summary.hardMinutes;
  return total > 0 ? summary.easyMinutes / total : undefined;
}

export function formatKm(meters: number): string {
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

/** Running pace in seconds per km, or undefined without both numbers. */
export function runPaceSecPerKm(meters: number | undefined, timeSec: number | undefined): number | undefined {
  if (!meters || !timeSec || meters <= 0 || timeSec <= 0) return undefined;
  return timeSec / (meters / 1000);
}

/** `4:24 /km`. */
export function formatRunPace(secPerKm: number): string {
  const total = Math.round(secPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} /km`;
}

/** Logged runs are an extra: the plan and the recommendations leave them out. */
export function withoutRuns<T extends { modality: Modality }>(sessions: readonly T[]): T[] {
  return sessions.filter((session) => session.modality !== 'run');
}
