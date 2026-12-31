import { describe, expect, it } from 'vitest';
import { classifyEvent, classifyEvents } from '@/domain/classify';
import { addDays, atTime, daysBetween, formatDayLong, isoWeekNumber, startOfWeek, weekdayOf } from '@/domain/dates';
import { defaultPreferences, normalizePreferences } from '@/domain/defaults';
import { topOfRange } from '@/domain/exercises';
import {
  formatClock,
  formatPaceRange,
  formatSplit,
  parseClock,
  twoKSplitFromTest,
  wattsFromSplit,
  zonePace,
} from '@/domain/paces';
import { currentTwoKSplit, cycleWeekFor, planDay, qualitySession, seasonFor, strengthEasySession, type PlanInputs } from '@/domain/plan';
import { recommendDay, weekToSchedule, type RecommendInputs } from '@/domain/recommend';
import { findFreeSlots, mergeIntervals, placeInSlot, subtractIntervals } from '@/domain/slots';
import { homeStreak, summarizeWeek } from '@/domain/stats';
import type { CalendarEvent, CompletedSession, TestResult } from '@/domain/types';
import { boardLines, flattenTimeline, mainPace, templateToText } from '@/domain/workout';
import { demoEventsBetween } from '@/data/demoCalendar';

const base = defaultPreferences('2026-12-16');
const prefs = { ...base, plan: { ...base.plan, shoulderWork: true } };
const baseline: TestResult = { id: 't0', date: '2026-12-16', kind: '2k', timeSec: 471, meters: 2000, twoKSplitSec: 117.75 };

function inputs(overrides: Partial<PlanInputs> = {}): PlanInputs {
  return { prefs, sessions: [], tests: [baseline], readiness: [], progression: {}, ...overrides };
}

function event(id: string, title: string, date: string, start: string, end: string, extra: Partial<CalendarEvent> = {}): CalendarEvent {
  return { id, calendarId: 'c', source: 'demo', title, startMs: atTime(date, start), endMs: atTime(date, end), allDay: false, busy: true, ...extra };
}

describe('dates', () => {
  it('finds weekdays and weeks', () => {
    expect(weekdayOf('2026-12-16')).toBe(3);
    expect(startOfWeek('2026-12-16')).toBe('2026-12-14');
    expect(startOfWeek('2026-12-20')).toBe('2026-12-14');
    expect(isoWeekNumber('2026-12-16')).toBe(51);
    expect(formatDayLong('2026-12-16', atTime('2026-12-16', '10:00'))).toBe('Wednesday, 16 December');
  });

  it('counts days across daylight saving changes', () => {
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(atTime('2027-03-28', '06:25') - atTime('2027-03-27', '06:25')).toBe(23 * 3600_000);
  });
});

describe('paces', () => {
  it('matches the plan for a 7:51 2k', () => {
    const split = 471 / 4;
    expect(formatSplit(split)).toBe('1:57.8');
    expect(Math.round(wattsFromSplit(split))).toBe(214);
    expect(formatPaceRange(zonePace(split, 'zone2'))).toBe('2:18–2:25');
    expect(formatPaceRange(zonePace(split, 'threshold'))).toBe('2:08–2:11');
    expect(formatPaceRange(zonePace(split, 'vo2'))).toBe('2:02–2:05');
    expect(formatPaceRange(zonePace(split, 'race'))).toBe('1:56–1:59');
  });

  it('parses and formats clock times', () => {
    expect(parseClock('7:51')).toBe(471);
    expect(parseClock('1:57.8')).toBeCloseTo(117.8);
    expect(parseClock('0:30:00')).toBe(1800);
    expect(parseClock('7:75')).toBeUndefined();
    expect(parseClock('fast')).toBeUndefined();
    expect(formatClock(471)).toBe('7:51');
    expect(formatClock(3725)).toBe('1:02:05');
  });

  it('turns a 30-minute test into a 2k split with Paul’s law', () => {
    expect(twoKSplitFromTest('30min', 1800, 7000)).toBeCloseTo(119.5, 0);
    expect(twoKSplitFromTest('2k', 471, 2000)).toBeCloseTo(117.75);
  });
});

describe('plan', () => {
  it('knows the season and cycle week', () => {
    expect(seasonFor('2026-12-16')).toBe('winter');
    expect(seasonFor('2027-03-02')).toBe('preseason');
    expect(seasonFor('2027-06-01')).toBe('summer');
    expect(cycleWeekFor('2026-12-16', '2026-12-14')).toBe(1);
    expect(cycleWeekFor('2027-01-05', '2026-12-14')).toBe(4);
    expect(cycleWeekFor('2027-01-12', '2026-12-14')).toBe(1);
    expect(cycleWeekFor('2026-12-08', '2026-12-14')).toBe(4);
  });

  it('builds the Tuesday sessions from the plan table', () => {
    const w1 = qualitySession('winter', 1);
    expect(w1.summary).toBe('3 × 8′ threshold, 2′ rest');
    expect(w1.durationMin).toBe(45);
    expect(w1.intensity).toBe('hard');
    expect(w1.blocks[0]?.title).toBe('Warm-up');
    expect(w1.blocks[1]?.rounds).toBe(3);
    expect(qualitySession('winter', 2).durationMin).toBe(55);
    expect(qualitySession('winter', 4).intensity).toBe('moderate');
    expect(qualitySession('summer', 1).summary).toContain('8 × 500 m');
    expect(qualitySession('preseason', 3).summary).toContain('6 × 3′');
  });

  it('builds Thursday with strength levels and fewer rounds in summer and light weeks', () => {
    const winter = strengthEasySession('winter', 1, {});
    expect(winter.blocks[1]?.rounds).toBe(3);
    expect(winter.blocks[1]?.steps[0]?.label).toBe('Feet-raised push-ups');
    expect(winter.durationMin).toBeGreaterThanOrEqual(42);
    expect(winter.durationMin).toBeLessThanOrEqual(48);
    expect(strengthEasySession('summer', 1, {}).blocks[1]?.rounds).toBe(2);
    expect(strengthEasySession('winter', 4, {}).blocks[1]?.rounds).toBe(2);
    expect(strengthEasySession('winter', 1, { push: 2 }).blocks[1]?.steps[0]?.label).toBe('Archer push-ups');
  });

  it('applies the readiness, hard-Sunday, test and missed-session rules', () => {
    expect(planDay(inputs(), '2026-12-22').template?.summary).toBe('4 × 8′ threshold, 2′ rest');

    const tired = planDay(inputs({ readiness: [{ date: '2026-12-22', poorSleep: true, ill: false, asthma: false, updatedAt: '' }] }), '2026-12-22');
    expect(tired.template?.plan?.role).toBe('readiness-easy');
    expect(tired.applied).toContain('readiness');

    const sunday: CompletedSession = {
      id: 's1', date: '2026-12-20', startedAtMs: 0, durationMin: 120, title: 'Outing', modality: 'club', modalities: ['club'],
      intensity: 'hard', feel: 'hard', kcal: 0, source: 'check-in', createdAt: '',
    };
    const afterHard = planDay(inputs({ sessions: [sunday] }), '2026-12-22');
    expect(afterHard.applied).toContain('hard-sunday');
    expect(afterHard.template?.plan?.light).toBe(true);

    const old: TestResult = { ...baseline, date: '2026-11-01' };
    const due = planDay(inputs({ tests: [old] }), '2027-01-05');
    expect(due.template?.plan?.role).toBe('test');

    const thursday = planDay(inputs(), '2026-12-24');
    expect(thursday.applied).toContain('missed-quality');
    expect(thursday.template?.intensity).toBe('moderate');
  });
});

describe('classify', () => {
  const p = { fitnessKeywords: ['zumba'], eventOverrides: { y: 'appointment' as const } };
  it('recognises workouts, club rowing and meals in English and Dutch', () => {
    expect(classifyEvent(event('a', 'Rowing club outing', '2026-12-20', '09:30', '11:30'), p).kind).toBe('club');
    expect(classifyEvent(event('b', 'Erg session', '2026-12-22', '06:25', '07:10'), p).fitness?.modality).toBe('erg');
    expect(classifyEvent(event('c', 'Erg belangrijk overleg', '2026-12-22', '10:00', '11:00'), p).kind).toBe('appointment');
    expect(classifyEvent(event('d', 'Hardlopen met Sam', '2026-12-22', '10:00', '11:00'), p).kind).toBe('fitness');
    expect(classifyEvent(event('e', 'Krachttraining', '2026-12-22', '10:00', '11:00'), p).fitness?.modality).toBe('calisthenics');
    expect(classifyEvent(event('f', 'Regatta: Head of the River', '2026-12-22', '10:00', '11:00'), p).fitness?.intensity).toBe('hard');
    expect(classifyEvent(event('g', 'Dinner with family', '2026-12-22', '18:30', '19:15'), p).kind).toBe('meal');
    expect(classifyEvent(event('h', 'Dry run demo', '2026-12-22', '10:00', '11:00'), p).kind).toBe('appointment');
    expect(classifyEvent(event('i', 'Zumba', '2026-12-22', '10:00', '11:00'), p).kind).toBe('fitness');
    expect(classifyEvent(event('y', 'Yoga', '2026-12-22', '10:00', '11:00'), p).kind).toBe('appointment');
  });
});

describe('slots', () => {
  it('merges and subtracts intervals', () => {
    expect(mergeIntervals([{ start: 0, end: 5 }, { start: 4, end: 8 }, { start: 10, end: 12 }])).toEqual([{ start: 0, end: 8 }, { start: 10, end: 12 }]);
    expect(subtractIntervals({ start: 0, end: 20 }, [{ start: 5, end: 8 }, { start: 15, end: 30 }])).toEqual([{ start: 0, end: 5 }, { start: 8, end: 15 }]);
  });

  it('finds the training windows around a demo Tuesday and Thursday', () => {
    const events = classifyEvents(demoEventsBetween(atTime('2026-12-21', '00:00'), atTime('2026-12-28', '00:00')), prefs);
    const tuesday = findFreeSlots(events, '2026-12-22', prefs);
    expect(tuesday.map((slot) => [slot.minutes, slot.part])).toEqual([[60, 'morning'], [120, 'evening']]);
    const thursday = findFreeSlots(events, '2026-12-24', prefs);
    expect(thursday[0]?.minutes).toBe(30);
    expect(thursday[0]?.bucket).toBe(30);
    expect(findFreeSlots(events, '2026-12-24', prefs, atTime('2026-12-24', '06:40')).every((slot) => slot.part !== 'morning')).toBe(true);
  });

  it('places a session at the preferred time or as close as the slot allows', () => {
    const [slot] = findFreeSlots([], '2026-12-22', prefs);
    expect(slot).toBeDefined();
    const at45 = placeInSlot(slot!, 45, 6 * 60 + 25)!;
    expect(new Date(at45.start).getHours() * 60 + new Date(at45.start).getMinutes()).toBe(6 * 60 + 25);
    const at55 = placeInSlot(slot!, 55, 6 * 60 + 25)!;
    expect(new Date(at55.end).getHours() * 60 + new Date(at55.end).getMinutes()).toBeLessThanOrEqual(7 * 60 + 15);
    expect(placeInSlot(slot!, 70, 6 * 60 + 25)).toBeUndefined();
  });
});

describe('recommendations', () => {
  const events = classifyEvents(demoEventsBetween(atTime('2026-12-14', '00:00'), atTime('2027-01-04', '00:00')), prefs);
  const rec = (overrides: Partial<RecommendInputs> = {}): RecommendInputs => ({
    ...inputs(),
    events,
    scheduled: [],
    nowMs: atTime('2026-12-16', '10:00'),
    ...overrides,
  });

  it('puts the quality session in the morning window', () => {
    const day = recommendDay(rec(), '2026-12-22');
    expect(day.status).toBe('todo');
    expect(day.primary?.template.plan?.role).toBe('quality');
    expect(day.primary?.slot.part).toBe('morning');
    expect(new Date(day.primary!.endMs).getHours() * 60 + new Date(day.primary!.endMs).getMinutes()).toBeLessThanOrEqual(7 * 60 + 15);
  });

  it('moves Thursday to the evening when an early meeting shortens the morning, and offers the short version', () => {
    const day = recommendDay(rec(), '2026-12-24');
    expect(day.primary?.slot.part).toBe('evening');
    expect(day.alternatives.some((option) => option.template.plan?.role === 'short' && option.slot.part === 'morning')).toBe(true);
  });

  it('leaves a rest day alone', () => {
    const day = recommendDay(rec(), '2026-12-23');
    expect(day.status).toBe('rest');
    expect(day.primary).toBeUndefined();
  });

  it('reports a day without time', () => {
    const blocked = [...events, ...['06:00', '18:00'].map((start, index) => classifyEvent(event(`x${index}`, 'Busy', '2026-12-22', start, index ? '23:00' : '08:00'), prefs))];
    const day = recommendDay(rec({ events: blocked }), '2026-12-22');
    expect(day.status).toBe('no-time');
    expect(day.message).toContain('hard set waits');
  });

  it('recognises a session already planned or done', () => {
    const done: CompletedSession = {
      id: 'd', date: '2026-12-22', startedAtMs: atTime('2026-12-22', '06:25'), durationMin: 50, title: 'Threshold erg', modality: 'erg',
      modalities: ['erg'], intensity: 'hard', planRole: 'quality', kcal: 400, source: 'timer', createdAt: '',
    };
    expect(recommendDay(rec({ sessions: [done], nowMs: atTime('2026-12-22', '08:00') }), '2026-12-22').status).toBe('done');
    const own = classifyEvent(event('own', 'Erg session', '2026-12-22', '19:30', '20:15'), prefs);
    expect(recommendDay(rec({ events: [...events, own] }), '2026-12-22').status).toBe('planned');
  });

  it('lists the plan sessions still to schedule this week', () => {
    const list = weekToSchedule(rec(), '2026-12-21');
    expect(list.map((item) => item.date)).toEqual(['2026-12-22', '2026-12-24']);
  });
});

describe('workouts', () => {
  it('unrolls rounds for the player and writes calendar text', () => {
    const timeline = flattenTimeline(qualitySession('winter', 1), 117.75);
    expect(timeline.filter((step) => step.label === 'Threshold')).toHaveLength(3);
    expect(timeline.filter((step) => step.roundRest)).toHaveLength(2 + 0);
    const text = templateToText(qualitySession('winter', 1), 117.75);
    expect(text).toContain('2:08–2:11 /500 m');
    expect(text).toContain('rate 22–24');
  });

  it('knows the top of a rep range', () => {
    expect(topOfRange('15-20')).toBe(20);
    expect(topOfRange(undefined)).toBe(0);
  });

  it('sums a session up in a few lines for the board', () => {
    expect(boardLines(qualitySession('winter', 1))).toEqual([
      { label: 'Warm-up', amount: '12 min' },
      { label: '3 × 8 min threshold', amount: '2 min rest' },
      { label: 'Cool-down', amount: '5 min' },
    ]);
    expect(boardLines(strengthEasySession('winter', 1, {})).map((line) => line.amount)).toEqual(['5 min', '3 rounds', '1 round', '20 min']);
    expect(mainPace(qualitySession('winter', 1), 117.75)).toBe('2:08 to 2:11');
  });
});

describe('stats and preferences', () => {
  it('summarises weeks and counts the home-session streak', () => {
    const make = (date: string, modality: CompletedSession['modality']): CompletedSession => ({
      id: date + modality, date, startedAtMs: 0, durationMin: 45, title: '', modality, modalities: [modality], intensity: 'easy', kcal: 300, source: 'manual', createdAt: '',
    });
    const sessions = [make('2026-12-01', 'erg'), make('2026-12-03', 'calisthenics'), make('2026-12-08', 'erg'), make('2026-12-10', 'erg'), make('2026-12-11', 'club')];
    expect(summarizeWeek(sessions, '2026-12-07').homeSessions).toBe(2);
    expect(summarizeWeek(sessions, '2026-12-07').sessions).toBe(3);
    expect(homeStreak(sessions, '2026-12-16')).toBe(2);
  });

  it('repairs stored preferences', () => {
    const fixed = normalizePreferences({ athlete: { weightKg: 'x' }, windows: { weekdayMorning: { start: '6:15' } }, calendar: { reminderMin: null } }, '2026-12-16');
    expect(fixed.athlete.weightKg).toBe(62);
    expect(fixed.windows.weekdayMorning.start).toBe('06:15');
    expect(fixed.calendar.reminderMin).toBeNull();
    expect(fixed.plan.cycleStart).toBe('2026-12-14');
  });
});

describe('the current 2k', () => {
  it('uses the result entered last when two are from the same day', () => {
    const base = { date: '2026-12-29', kind: '2k' as const, meters: 2000 };
    const start = { ...base, id: 'a', timeSec: 471, twoKSplitSec: 471 / 4 };
    const first = { ...base, id: 'c', timeSec: 468, twoKSplitSec: 117, createdAt: '2026-12-29T07:00:00.000Z' };
    const second = { ...base, id: 'b', timeSec: 464, twoKSplitSec: 116, createdAt: '2026-12-29T18:00:00.000Z' };
    expect(currentTwoKSplit([start, first, second])).toBe(116);
    expect(currentTwoKSplit([second, start, first])).toBe(116);
  });
});
