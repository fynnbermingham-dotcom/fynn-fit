/** Derived data for the screens, memoised on the store slices they use. */
import { useMemo } from 'react';
import { classifyEvents, looksLikeRace } from '@/domain/classify';
import { dateOfMs, todayISO } from '@/domain/dates';
import { libraryTemplates } from '@/domain/library';
import { cycleWeekFor, currentTwoKSplit, seasonFor } from '@/domain/plan';
import { withoutRuns } from '@/domain/stats';
import { recommendDay, type DayRecommendations, type RecommendInputs } from '@/domain/recommend';
import type { ClassifiedEvent, ISODate, WorkoutTemplate } from '@/domain/types';
import { useApp } from './store';

export function useClassifiedEvents(): ClassifiedEvent[] {
  const events = useApp((state) => state.calendar.events);
  const keywords = useApp((state) => state.prefs.fitnessKeywords);
  const overrides = useApp((state) => state.prefs.eventOverrides);
  return useMemo(() => classifyEvents(events, { fitnessKeywords: keywords, eventOverrides: overrides }), [events, keywords, overrides]);
}

export function useRecommendInputs(): RecommendInputs {
  const prefs = useApp((state) => state.prefs);
  const allSessions = useApp((state) => state.sessions);
  const sessions = useMemo(() => withoutRuns(allSessions), [allSessions]);
  const tests = useApp((state) => state.tests);
  const readiness = useApp((state) => state.readiness);
  const progression = useApp((state) => state.progression);
  const scheduled = useApp((state) => state.scheduled);
  const customWorkouts = useApp((state) => state.customWorkouts);
  const nowMs = useApp((state) => state.nowMs);
  const events = useClassifiedEvents();
  return useMemo(() => {
    const raceDates = new Set<ISODate>();
    for (const event of events) if (event.kind === 'club' && looksLikeRace(event.title)) raceDates.add(dateOfMs(event.startMs));
    return { prefs, sessions, tests, readiness, progression, scheduled, customWorkouts, nowMs, events, raceDates };
  }, [prefs, sessions, tests, readiness, progression, scheduled, customWorkouts, nowMs, events]);
}

export function useDayRecommendations(date: ISODate): DayRecommendations {
  const inputs = useRecommendInputs();
  return useMemo(() => recommendDay(inputs, date), [inputs, date]);
}

export function useTwoKSplit(): number {
  const tests = useApp((state) => state.tests);
  return useMemo(() => currentTwoKSplit(tests), [tests]);
}

export function useCycle(date: ISODate) {
  const cycleStart = useApp((state) => state.prefs.plan.cycleStart);
  return useMemo(() => ({ season: seasonFor(date), cycleWeek: cycleWeekFor(date, cycleStart) }), [date, cycleStart]);
}

/** Every workout the library shows: your own first, then the plan's and the built-in ones. */
export function useLibraryTemplates(date?: ISODate): WorkoutTemplate[] {
  const nowMs = useApp((state) => state.nowMs);
  const day = date ?? todayISO(nowMs);
  const { cycleWeek } = useCycle(day);
  const progression = useApp((state) => state.progression);
  const custom = useApp((state) => state.customWorkouts);
  const split = useTwoKSplit();
  return useMemo(() => [...custom, ...libraryTemplates(day, cycleWeek, progression, split)], [custom, day, cycleWeek, progression, split]);
}
