/** Derived data for the screens, memoised on the store slices they use. */
import { useMemo } from 'react';
import { classifyEvents, looksLikeRace } from '@/domain/classify';
import { dateOfMs } from '@/domain/dates';
import { cycleWeekFor, currentTwoKSplit, seasonFor, trainingSplit } from '@/domain/plan';
import { withoutRuns } from '@/domain/stats';
import { recommendDay, type DayRecommendations, type RecommendInputs } from '@/domain/recommend';
import type { ClassifiedEvent, ISODate } from '@/domain/types';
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
  const nowMs = useApp((state) => state.nowMs);
  const events = useClassifiedEvents();
  return useMemo(() => {
    const raceDates = new Set<ISODate>();
    for (const event of events) if (event.kind === 'club' && looksLikeRace(event.title)) raceDates.add(dateOfMs(event.startMs));
    return { prefs, sessions, tests, readiness, progression, scheduled, nowMs, events, raceDates };
  }, [prefs, sessions, tests, readiness, progression, scheduled, nowMs, events]);
}

export function useDayRecommendations(date: ISODate): DayRecommendations {
  const inputs = useRecommendInputs();
  return useMemo(() => recommendDay(inputs, date), [inputs, date]);
}

/** The 2k split of the last test. */
export function useTwoKSplit(): number {
  const tests = useApp((state) => state.tests);
  return useMemo(() => currentTwoKSplit(tests), [tests]);
}

/** The split the training paces come from: the last test, moved by what your rows showed since. */
export function useTrainingSplit(): number {
  const prefs = useApp((state) => state.prefs);
  const tests = useApp((state) => state.tests);
  return useMemo(() => trainingSplit(prefs, tests), [prefs, tests]);
}

export function useCycle(date: ISODate) {
  const cycleStart = useApp((state) => state.prefs.plan.cycleStart);
  return useMemo(() => ({ season: seasonFor(date), cycleWeek: cycleWeekFor(date, cycleStart) }), [date, cycleStart]);
}
