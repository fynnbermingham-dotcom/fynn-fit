import { describe, expect, it } from 'vitest';
import { estimateRunKcal } from '@/domain/calories';
import { classifyEvent } from '@/domain/classify';
import { atTime } from '@/domain/dates';
import { defaultPreferences } from '@/domain/defaults';
import { hardSundayBefore, type PlanInputs } from '@/domain/plan';
import { formatRunPace, runPaceSecPerKm, summarizeWeek, withoutRuns } from '@/domain/stats';
import type { CalendarEvent, CompletedSession } from '@/domain/types';

const prefs = defaultPreferences('2026-12-16');

function run(id: string, date: string, meters: number, timeSec: number, feel: CompletedSession['feel'] = 'moderate'): CompletedSession {
  return {
    id,
    date,
    startedAtMs: atTime(date, '10:00'),
    durationMin: Math.round(timeSec / 60),
    title: 'Run',
    modality: 'run',
    modalities: ['run'],
    intensity: feel === 'hard' ? 'hard' : 'moderate',
    feel,
    run: { meters, timeSec },
    kcal: estimateRunKcal(meters, 62),
    source: 'manual',
    createdAt: '2026-12-18T10:00:00Z',
  };
}

describe('running', () => {
  it('derives and formats pace per km', () => {
    expect(runPaceSecPerKm(5000, 22 * 60)).toBe(264);
    expect(formatRunPace(264)).toBe('4:24 /km');
    expect(formatRunPace(299.6)).toBe('5:00 /km');
    expect(runPaceSecPerKm(undefined, 600)).toBeUndefined();
    expect(runPaceSecPerKm(5000, 0)).toBeUndefined();
  });

  it('estimates about 1 kcal per kg per km', () => {
    expect(estimateRunKcal(5000, 62)).toBe(310);
  });

  it('counts runs in the weekly totals', () => {
    const week = summarizeWeek([run('a', '2026-12-15', 5000, 1500), run('b', '2026-12-17', 3200, 1000)], '2026-12-14');
    expect(week.runs).toBe(2);
    expect(week.runMeters).toBe(8200);
    expect(week.byModality.run).toBe(42);
    expect(week.minutes).toBe(42);
  });

  it('keeps runs out of the plan rules', () => {
    const hardRun = run('h', '2026-12-20', 10000, 2700, 'hard');
    const inputs = (sessions: CompletedSession[]): PlanInputs => ({ prefs, sessions, tests: [], readiness: [], progression: {} });
    // A hard Sunday session would make Tuesday light; a hard Sunday run must not.
    expect(hardSundayBefore(inputs([hardRun]), '2026-12-22')).toBe('2026-12-20');
    expect(hardSundayBefore(inputs(withoutRuns([hardRun])), '2026-12-22')).toBeUndefined();
  });

  it('recognises runs in the calendar', () => {
    const event = (title: string): CalendarEvent => ({
      id: title,
      calendarId: 'c',
      source: 'demo',
      title,
      startMs: atTime('2026-12-22', '18:00'),
      endMs: atTime('2026-12-22', '18:45'),
      allDay: false,
      busy: true,
    });
    expect(classifyEvent(event('Hardlopen met Sam'), prefs).fitness?.modality).toBe('run');
    expect(classifyEvent(event('Parkrun'), prefs).fitness?.modality).toBe('run');
    expect(classifyEvent(event('Evening run'), prefs).fitness?.modality).toBe('run');
  });
});
