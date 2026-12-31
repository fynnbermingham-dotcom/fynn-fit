import { describe, expect, it } from 'vitest';
import { plannedWork } from '@/domain/adapt';
import { defaultPreferences } from '@/domain/defaults';
import { LADDERS, nextSet, STRENGTH_DAY, todaysSet, type StrengthKind } from '@/domain/exercises';
import { longEveningSession, planDay, planSessionById, strengthEasySession, type PlanInputs } from '@/domain/plan';
import { LOADS } from '@/domain/readiness';
import { templateDurationSec } from '@/domain/workout';
import type { CompletedSession, Readiness } from '@/domain/types';

const all = (kind: StrengthKind) => [...STRENGTH_DAY[kind].parts.flatMap((part) => part.exercises), ...STRENGTH_DAY[kind].finisher];
const KINDS = Object.keys(STRENGTH_DAY) as StrengthKind[];
const ids = (template: ReturnType<typeof strengthEasySession>) => template.blocks.flatMap((block) => block.steps.flatMap((step) => step.exerciseId ?? []));

describe('strength exercises', () => {
  it('only uses exercises that exist, and every one loads a part of the body', () => {
    const loaded = new Set(Object.values(LOADS).flat());
    for (const kind of KINDS) {
      for (const id of all(kind)) {
        expect(LADDERS[id], id).toBeDefined();
        expect(loaded.has(id), id).toBe(true);
        if (kind !== 'db') expect(LADDERS[id]?.weight, id).toBeUndefined();
      }
    }
    expect(all('legs').some((id) => LOADS.arms.includes(id))).toBe(false);
  });

  it('fits the 45-minute slot in every version', () => {
    for (const kind of KINDS) {
      const template = strengthEasySession('winter', 1, {}, undefined, false, { kind });
      expect(template.durationMin).toBeGreaterThanOrEqual(42);
      expect(template.durationMin).toBeLessThanOrEqual(48);
      expect(planSessionById(template.id, {}, 117.75)?.id).toBe(template.id);
    }
  });

  it('leaves out what loads a very sore part, also with dumbbells', () => {
    expect(ids(strengthEasySession('winter', 1, {}, undefined, false, { kind: 'db', sore: ['back'] }))).toEqual(['push', 'split-squat', 'side-plank']);
  });

  it('does the deadlift in two rounds and the split squat in three', () => {
    const rounds = (week: 1 | 4) => strengthEasySession('winter', week, {}, undefined, false, { kind: 'db' }).blocks.slice(1, 3).map((block) => [block.steps[0]?.exerciseId, block.rounds]);
    expect(rounds(1)).toEqual([['rdl', 2], ['db-split-squat', 3]]);
    expect(rounds(4)).toEqual([['rdl', 2], ['db-split-squat', 2]]);
  });

  it('gives an easy row when almost nothing is left, and no test while the shoulders wait', () => {
    const prefs = defaultPreferences('2026-12-14');
    const day = (date: string, sore = {}) => planDay({ prefs, sessions: [], tests: [{ id: 't', date: '2026-09-01', kind: '2k', timeSec: 471, meters: 2000, twoKSplitSec: 117.75 }], readiness: [{ date, poorSleep: false, ill: false, asthma: false, updatedAt: '', sore }], progression: {} }, date).template;
    expect(day('2026-12-24', { legs: 2 })?.id).toBe('plan-readiness-easy');
    expect(day('2026-12-22')?.plan?.role).toBe('quality');
  });

  it('makes Thursday two hours when asked, but never on a day that should be lighter', () => {
    const long = longEveningSession();
    expect(templateDurationSec(long)).toBe(120 * 60);
    expect(planSessionById(long.id, {}, 117.75)).toEqual(long);
    expect(plannedWork(long, 117.75)).toMatchObject({ type: 'easy', pieces: 1, pieceSec: 88 * 60, counts: false });
    const prefs = defaultPreferences('2026-12-14');
    const thursday = (extra: Partial<Readiness> = {}, date = '2026-12-24', inputs: Partial<PlanInputs> = {}) => {
      const day = planDay({ prefs, sessions: [], tests: [], readiness: [{ date, poorSleep: false, ill: false, asthma: false, updatedAt: '', longEvening: true, ...extra }], progression: {}, ...inputs }, date);
      return [day.long, day.template?.title];
    };
    expect(thursday()).toEqual(['chosen', 'Two-hour evening']);
    expect(thursday({ longEvening: false })).toEqual(['offered', 'Strength + easy erg']);
    expect(thursday({ tags: ['tired'], poorSleep: true })).toEqual([undefined, 'Strength + easy erg']);
    expect(thursday({ sore: { legs: 2 } })[0]).toBeUndefined();
    expect(thursday({ ill: true })[0]).toBeUndefined();
    // A light week, a race on Sunday and a hard Friday.
    expect(thursday({}, '2027-01-07')[0]).toBeUndefined();
    expect(thursday({}, '2026-12-24', { raceDates: new Set(['2026-12-27']) })[0]).toBeUndefined();
    const friday = { date: '2026-12-18', startedAtMs: 0, modality: 'club', feel: 'hard', durationMin: 90 } as CompletedSession;
    expect(thursday({}, '2026-12-24', { sessions: [friday] })).toEqual([undefined, 'Easy erg']);
  });

  it('reads the stored set, and it never changes the exercise', () => {
    expect(todaysSet('rdl', {})).toEqual({ reps: '8', weight: '10 kg in each hand' });
    expect(todaysSet('rdl', { rdl: 12.5, 'rdl-reps': 10 })).toEqual({ reps: '10', weight: '12,5 kg in each hand' });
    expect(todaysSet('push', { push: 2 })).toBeUndefined();
    expect(strengthEasySession('winter', 1, { rdl: 24 }, undefined, false, { kind: 'db' }).blocks[1]?.steps[0]?.label).toBe('Romanian deadlifts');
  });

  it('adds reps first, then one step of weight', () => {
    const next = (kg: number, reps: number, left: '0-1' | '2-3' | '4+' | undefined, hold = false) => {
      const set = nextSet({ kg, reps }, left, hold);
      return [set.kg, set.reps];
    };
    expect(next(10, 8, '2-3')).toEqual([10, 10]);
    expect(next(10, 12, '2-3')).toEqual([12, 8]);
    // 2 kg more is a big jump at 10 kg, not at 20 kg.
    expect(next(10, 8, '4+')).toEqual([10, 12]);
    expect(next(20, 8, '4+')).toEqual([22, 8]);
    expect(next(12, 10, '0-1')).toEqual([12, 8]);
    expect(next(12, 8, '0-1')).toEqual([10, 8]);
    expect(next(1, 8, '0-1')).toEqual([1, 8]);
    expect(next(12, 10, undefined)).toEqual([12, 10]);
    expect(next(12, 12, '4+', true)).toEqual([12, 12]);
    expect(next(12, 8, '4+', true)).toEqual([12, 10]);
    expect(next(12, 12, '0-1', true)).toEqual([12, 10]);
  });

  it('leaves the shoulders alone until that is switched on, then starts easy', () => {
    const base = defaultPreferences('2026-12-28');
    const on = { ...base, plan: { ...base.plan, shoulderWork: true } };
    const kind = (prefs: typeof base, done: string[] = []) => {
      const sessions = done.map((name, index) => ({ date: `2026-12-${10 + index}`, startedAtMs: index, modality: 'calisthenics', templateId: `plan-strength-winter-w1-${name}` }) as CompletedSession);
      return /w1-([a-z-]+)/.exec(planDay({ prefs, sessions, tests: [], readiness: [], progression: {} }, '2026-12-31').template?.id ?? '')?.[1];
    };
    const dumbbells = (prefs: typeof base) => ({ ...prefs, equipment: [...prefs.equipment, 'dumbbells' as const] });
    expect(kind(base)).toBe('legs');
    expect(kind(dumbbells(base), ['body'])).toBe('legs');
    expect(kind(on)).toBe('return');
    expect(kind(on, ['return'])).toBe('floor');
    expect(kind(on, ['return', 'floor'])).toBe('body');
    expect(kind(on, ['return', 'legs'])).toBe('return');
    expect(kind(dumbbells(on), ['return', 'floor'])).toBe('db-first');
    expect(kind(dumbbells(on), ['return', 'floor', 'db-first'])).toBe('db');
  });
});
