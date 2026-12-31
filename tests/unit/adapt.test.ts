import { beforeEach, describe, expect, it } from 'vitest';
import { findPattern, judge, plannedWork, shortenWorkout, type Vote } from '@/domain/adapt';
import { estimateRowingKcal, sessionKcal } from '@/domain/calories';
import { addDays, atTime, startOfWeek, todayISO } from '@/domain/dates';
import { defaultPreferences, normalizePreferences } from '@/domain/defaults';
import { changeText, planDay, qualitySession, readinessEasySession, strengthEasySession, trainingSplit, updatedTemplate, type PlanInputs } from '@/domain/plan';
import type { CompletedSession, ErgResult, Feel, PlannedWork, TestResult } from '@/domain/types';
import { MemoryStore } from '@/services/storage';
import { useApp, useStoreBackend } from '@/state/store';

const SPLIT = 117.75;
const easy: PlannedWork = { type: 'easy', fast: 137.75, slow: 144.75, pieces: 1, pieceSec: 1800, counts: true };
const threshold: PlannedWork = { type: 'threshold', fast: 127.75, slow: 130.75, pieces: 4, pieceSec: 480, counts: true };
const race: PlannedWork = { type: 'race', fast: 115.75, slow: 118.75, pieces: 8, pieceMeters: 500, counts: true };

/** An easy row at a split, for a part of the planned half hour. */
const rowAt = (split: number, ratio = 1): ErgResult => ({ timeSec: 1800 * ratio, meters: (1800 * ratio * 500) / split });
const verdict = (plan: PlannedWork, erg: ErgResult | undefined, feel?: Feel) => {
  const result = judge(plan, erg, feel);
  return [result.verdict, result.vote];
};

describe('judging a row against the plan', () => {
  const real: ErgResult = { meters: 6665, timeSec: 1803 };

  it('sees that 6665 m in 30:03 was harder than an easy row at 2:18 to 2:25', () => {
    const result = judge(easy, real, 'easy');
    expect(result.splitSec).toBeCloseTo(135.3, 1);
    expect(Math.round(result.watts ?? 0)).toBe(141);
    expect([result.verdict, result.vote]).toEqual(['harder', 1]);
    expect(verdict(easy, real, 'moderate')).toEqual(['harder', 0]);
    expect(verdict(easy, real, 'hard')).toEqual(['too-hard', 0]);
    expect(verdict({ ...easy, counts: false }, real, 'easy')).toEqual(['harder', 0]);
  });

  it('judges easy rows on pace, length and feel', () => {
    expect(verdict(easy, undefined)).toEqual(['not-judged', 0]);
    expect(verdict(easy, rowAt(141), 'moderate')).toEqual(['as-planned', 0]);
    expect(verdict(easy, rowAt(136.5), 'easy')).toEqual(['as-planned', 0]);
    expect(verdict(easy, rowAt(141), 'hard')).toEqual(['too-hard', -1]);
    expect(verdict(easy, rowAt(149), 'easy')).toEqual(['easier', -1]);
    expect(verdict(easy, rowAt(149, 1.3), 'easy')).toEqual(['easier', -1]);
    expect(verdict(easy, rowAt(141, 1.3), 'easy')).toEqual(['harder', 0]);
    expect(verdict(easy, { ...rowAt(141, 0.6), stop: 'time' }, 'easy')).toEqual(['as-planned', 0]);
    expect(verdict(easy, rowAt(141, 0.6), 'easy')).toEqual(['easier', -1]);
  });

  it('judges hard workouts on the hard pieces only, with the reason for stopping', () => {
    expect(verdict(threshold, { meters: 9000, timeSec: 2700 })).toEqual(['not-judged', 0]);
    expect(verdict(threshold, { hardSplitSec: 129, piecesDone: 2, stop: 'time' }, 'hard')).toEqual(['as-planned', 0]);
    expect(verdict(threshold, { hardSplitSec: 135, piecesDone: 2, stop: 'time' }, 'hard')).toEqual(['easier', -1]);
    expect(verdict(threshold, { hardSplitSec: 129, piecesDone: 2 }, 'hard')).toEqual(['easier', -1]);
    expect(verdict(threshold, { hardSplitSec: 124, piecesDone: 2 }, 'hard')).toEqual(['harder', 0]);
    expect(verdict(threshold, { hardSplitSec: 129, piecesDone: 2, stop: 'hard' }, 'race')).toEqual(['too-hard', -1]);
    expect(verdict(threshold, { hardSplitSec: 140, piecesDone: 1, stop: 'unwell' }, 'race')).toEqual(['unwell', 0]);
    expect(verdict(race, { hardSplitSec: 117 }, 'race')).toEqual(['as-planned', 0]);
    expect(verdict(race, { hardSplitSec: 113 }, 'race')).toEqual(['harder', 1]);
    expect(verdict({ ...threshold, shortened: true }, { hardSplitSec: 125 }, 'hard')).toEqual(['as-planned', 1]);
  });

  it('ignores a split that must be a typing mistake', () => {
    expect(verdict(easy, { meters: 66650, timeSec: 1803 }, 'easy')).toEqual(['as-planned', 0]);
  });

  it('knows which part of a workout to compare', () => {
    expect(plannedWork(readinessEasySession(), SPLIT)).toMatchObject({ type: 'easy', pieceSec: 1800, counts: false });
    expect(plannedWork(strengthEasySession('winter', 1, {}), SPLIT)).toMatchObject({ type: 'easy', pieceSec: 1200, counts: true });
    expect(plannedWork(qualitySession('winter', 2), SPLIT)).toMatchObject({ type: 'threshold', pieces: 4, pieceSec: 480, fast: 127.75, counts: true });
    expect(plannedWork(qualitySession('winter', 4), SPLIT)).toMatchObject({ type: 'easy', pieceSec: 1500, counts: false });
    expect(plannedWork(qualitySession('summer', 2), SPLIT)).toMatchObject({ type: 'race', pieces: 3, pieceMeters: 1000, fast: 118.75 });
  });

  it('uses the real pace for energy', () => {
    expect(estimateRowingKcal(141.4, 1803, 62)).toBe(360);
    const base = { modality: 'erg' as const, intensity: 'easy' as const, durationMin: 30 };
    expect(sessionKcal({ ...base, erg: real }, 62)).toBe(360);
    expect(sessionKcal(base, 62)).toBe(186);
    expect(sessionKcal({ ...base, erg: { meters: 6665 } }, 62)).toBe(186);
  });
});

describe('patterns', () => {
  const votes = (list: [Vote['vote'], 1?][]): Vote[] => list.map(([vote, hard], index) => ({ vote, hard: Boolean(hard), date: addDays('2027-01-05', index * 3) }));
  const at = (day: number) => addDays('2027-01-05', day);

  it('makes the paces faster only when it keeps happening', () => {
    expect(findPattern(votes([[1, 1], [1]]), at(6), 0)).toBeUndefined();
    expect(findPattern(votes([[1, 1], [1], [0], [1, 1]]), at(10), 0)).toEqual({ pace: -1, shorter: false });
    expect(findPattern(votes([[1], [1], [1]]), at(9), 0)).toBeUndefined();
    expect(findPattern(votes([[1, 1], [1], [-1], [1]]), at(10), 0)).toBeUndefined();
    expect(findPattern(votes([[1, 1], [1], [1]]), at(9), -3)).toEqual({ suggest: 'test' });
    expect(findPattern(votes([[1, 1], [1], [1]]), at(40), 0)).toBeUndefined();
  });

  it('works the other way too', () => {
    expect(findPattern(votes([[-1, 1], [-1], [0], [-1]]), at(10), 0)).toEqual({ pace: 1, shorter: true });
    expect(findPattern(votes([[-1], [-1], [-1]]), at(9), 0)).toEqual({ pace: 0, shorter: true });
    expect(findPattern(votes([[-1, 1], [-1], [-1]]), at(9), 3)).toEqual({ pace: 0, shorter: false, suggest: 'easy-week' });
  });
});

describe('shorter workouts', () => {
  it('takes a little off every hard workout', () => {
    const short = (season: 'winter' | 'preseason' | 'summer', week: 1 | 2 | 3) => shortenWorkout(qualitySession(season, week), SPLIT);
    expect((['winter', 'preseason', 'summer'] as const).flatMap((season) => ([1, 2, 3] as const).map((week) => short(season, week).summary))).toEqual([
      '3 × 7′ threshold, 2′ rest',
      '4 × 7′ threshold, 2′ rest',
      '3 × 9′ threshold, 2′ rest',
      '3 × 4′ VO2, 3′ rest',
      '4 × 4′ VO2, 3′ rest',
      '5 × 3′ VO2, 2′30″ rest',
      '7 × 500 m race pace, 2′ rest',
      '3 × 800 m at 2k +3 s, 4′ rest',
      '5 × 2′ race pace, 2′ rest',
    ]);
    expect(short('winter', 2).durationMin).toBe(51);
    expect(short('winter', 2).blocks[0]).toEqual(qualitySession('winter', 2).blocks[0]);
    expect(plannedWork(short('winter', 2), SPLIT)).toMatchObject({ pieces: 4, pieceSec: 420, shortened: true });
  });
});

describe('the next Tuesday', () => {
  // Week 1 of the cycle starts on Monday 14 December; Tuesday 22 December is 4 × 8 minutes.
  const base = defaultPreferences('2026-12-14');
  const prefs = { ...base, plan: { ...base.plan, shoulderWork: true } };
  const test: TestResult = { id: 't', date: '2026-12-14', kind: '2k', timeSec: 471, meters: 2000, twoKSplitSec: SPLIT };
  let id = 0;
  const session = (date: string, extra: Partial<CompletedSession>): CompletedSession => ({
    id: `s${(id += 1)}`, date, startedAtMs: atTime(date, '07:00'), durationMin: 30, title: 'Row', modality: 'erg', modalities: ['erg'],
    intensity: 'easy', kcal: 0, source: 'manual', createdAt: new Date(atTime(date, '08:00')).toISOString(), ...extra,
  });
  const club = (date: string, feel: Feel) => session(date, { modality: 'club', feel });
  const harder = (date: string, extra: Partial<CompletedSession> = {}) => session(date, { plan: easy, erg: rowAt(134), feel: 'moderate', ...extra });
  const inputs = (sessions: CompletedSession[], extra: Partial<PlanInputs> = {}): PlanInputs => ({ prefs, sessions, tests: [test], readiness: [], progression: {}, ...extra });
  const summary = (sessions: CompletedSession[], date = '2026-12-22', extra: Partial<PlanInputs> = {}) => planDay(inputs(sessions, extra), date).template?.summary;

  it('gets shorter after one harder row, and says why', () => {
    const plan = planDay(inputs([harder('2026-12-17')]), '2026-12-22');
    expect(plan.template?.summary).toBe('4 × 7′ threshold, 2′ rest');
    expect(plan.change && changeText(plan.change, plan.date, '2026-12-20')).toBe(
      'You rowed harder than planned on Thursday, so Tuesday becomes 4 × 7 min threshold instead of 4 × 8 min threshold.',
    );
    expect(summary([harder('2026-12-15')])).toBe('4 × 7′ threshold, 2′ rest');
    expect(summary([harder('2026-12-14')])).toBe('4 × 8′ threshold, 2′ rest');
    expect(summary([session('2026-12-17', { plan: easy, erg: rowAt(149), feel: 'easy' })])).toBe('4 × 8′ threshold, 2′ rest');
  });

  it('keeps the original when asked', () => {
    const kept = { ...prefs, adapt: { changes: [], keep: ['2026-12-22'] } };
    const plan = planDay(inputs([harder('2026-12-17')], { prefs: kept }), '2026-12-22');
    expect(plan.template?.summary).toBe('4 × 8′ threshold, 2′ rest');
    expect(plan.change?.kept).toBe(true);
  });

  it('counts hard club rowing on Friday and Sunday', () => {
    expect(summary([club('2026-12-18', 'hard')])).toBe('40′ zone 2, rate 18–20');
    expect(summary([club('2026-12-18', 'moderate')])).toBe('4 × 8′ threshold, 2′ rest');
    expect(summary([club('2026-12-20', 'hard')])).toContain('25′ zone 2');
  });

  it('makes Tuesday only shorter when the hard erg before it was light already', () => {
    const sundays = [club('2026-12-13', 'hard'), club('2026-12-20', 'hard'), club('2026-12-27', 'hard')];
    expect(summary(sundays, '2026-12-15')).toContain('25′ zone 2');
    expect(summary(sundays, '2026-12-22')).toBe('4 × 7′ threshold, 2′ rest');
    expect(summary(sundays, '2026-12-29')).toContain('25′ zone 2');
    expect(summary([...sundays, harder('2026-12-24')], '2026-12-29')).toContain('25′ zone 2');
  });

  describe('after a hard row', () => {
    const role = (sessions: CompletedSession[], date: string, extra: Partial<PlanInputs> = {}) => planDay(inputs(sessions, extra), date).template?.plan?.role;
    const days = ['2026-12-22', '2026-12-24', '2026-12-29', '2026-12-31', '2027-01-05', '2027-01-07', '2027-01-12', '2027-01-14'];

    it('makes four home trainings easy after a hard Friday, then keeps one normal week', () => {
      const once = [club('2026-12-18', 'hard')];
      expect(days.map((day) => role(once, day))).toEqual(['easy', 'easy', 'easy', 'easy', 'quality', 'strength-easy', 'quality', 'strength-easy']);
      const always = ['2026-12-18', '2026-12-25', '2027-01-01', '2027-01-08'].map((day) => club(day, 'hard'));
      expect(days.map((day) => role(always, day))).toEqual(['easy', 'easy', 'easy', 'easy', 'quality', 'strength-easy', 'easy', 'easy']);
      expect(planDay(inputs(always), '2027-01-05').change).toBeUndefined();
    });

    it('says which easy training it is, and puts the original back when asked', () => {
      const plan = planDay(inputs([club('2026-12-18', 'hard')]), '2026-12-31');
      expect(plan.change && changeText(plan.change, plan.date, '2026-12-31')).toBe('Club rowing on Friday 18 Dec was hard, so the next 4 home trainings are easy rowing. This is number 4.');
      const kept = { ...prefs, adapt: { changes: [], keep: ['2026-12-31'] } };
      expect(role([club('2026-12-18', 'hard')], '2026-12-31', { prefs: kept })).toBe('strength-easy');
    });

    it('drops the next strength training after any other hard row', () => {
      const threshold: PlannedWork = { type: 'threshold', fast: SPLIT + 10, slow: SPLIT + 13, pieces: 4, pieceSec: 480, counts: true };
      const tuesday = (hardSplitSec: number, feel: Feel) => session('2026-12-22', { plan: threshold, erg: { hardSplitSec, piecesDone: 4 }, feel });
      expect(role([tuesday(SPLIT + 11, 'hard')], '2026-12-24')).toBe('strength-easy');
      expect(role([tuesday(SPLIT + 4, 'hard')], '2026-12-24')).toBe('easy');
      expect(role([tuesday(SPLIT + 11, 'race')], '2026-12-24')).toBe('easy');
      expect(role([club('2026-12-20', 'hard')], '2026-12-24')).toBe('easy');
      expect(role([club('2026-12-20', 'hard')], '2026-12-31')).toBe('strength-easy');
      expect(role([harder('2026-12-17', { feel: 'hard' })], '2026-12-24')).toBe('easy');
      expect(role([harder('2026-12-17')], '2026-12-24')).toBe('strength-easy');
    });

    it('never lets a hard Sunday take the strength out of two weeks in a row', () => {
      const sundays = ['2026-12-20', '2026-12-27', '2027-01-03', '2027-01-10'].map((day) => club(day, 'hard'));
      expect(['2026-12-24', '2026-12-31', '2027-01-07', '2027-01-14'].map((day) => role(sundays, day))).toEqual(['easy', 'strength-easy', 'easy', 'strength-easy']);
    });

    it('keeps the normal week normal', () => {
      const sessions = [club('2026-12-18', 'hard'), club('2027-01-01', 'hard'), club('2027-01-03', 'hard'), harder('2026-12-31', { feel: 'hard' })];
      expect(role(sessions, '2027-01-07')).toBe('strength-easy');
      expect(summary(sessions.filter((item) => item.date !== '2027-01-03'), '2027-01-05')).toBe('3 × 8′ threshold, 2′ rest');
      // The calendar says light week 4 here; after two easy weeks that is skipped.
      expect(planDay(inputs(sessions), '2027-01-05').cycleWeek).toBe(1);
      const strengthAfterHarderTuesday = [...sessions, session('2027-01-05', { plan: { type: 'threshold', fast: SPLIT + 10, slow: SPLIT + 13, pieces: 3, pieceSec: 480, counts: true }, erg: { hardSplitSec: SPLIT + 4, piecesDone: 3 }, feel: 'hard' })];
      expect(role(strengthAfterHarderTuesday, '2027-01-07')).toBe('easy');
    });

    it('moves a normal week on when nothing was done in it', () => {
      const always = ['2026-12-18', '2027-01-08'].map((day) => club(day, 'hard'));
      expect(role(always, '2027-01-12', { today: '2027-01-11' })).toBe('quality');
      expect(role([...always, session('2027-01-07', { planRole: 'strength-easy' })], '2027-01-12', { today: '2027-01-11' })).toBe('easy');
    });

    it('starts strength with fewer rounds after more than three weeks without', () => {
      const old = session('2026-12-01', { modality: 'calisthenics', planRole: 'strength-easy', templateId: 'plan-strength-winter-w3-body' });
      expect(summary([old], '2026-12-24')).toBe('2 rounds of strength and 30′ zone 2');
      expect(summary([{ ...old, date: '2026-12-03' }], '2026-12-24')).toBe('3 rounds of strength and 25′ zone 2');
    });

    it('updates strength that was already planned', () => {
      const item = { date: '2026-12-24', template: strengthEasySession('winter', 2, {}) };
      const easyRow = updatedTemplate(inputs([club('2026-12-18', 'hard')]), item);
      expect(easyRow?.id).toBe('plan-easy-45');
      expect(updatedTemplate(inputs([]), { ...item, template: easyRow ?? item.template })?.plan?.role).toBe('strength-easy');
      // Moved to another day on purpose: left alone.
      expect(updatedTemplate(inputs([]), { date: '2026-12-22', template: item.template })).toBeUndefined();
    });
  });

  it('leaves the light week alone', () => {
    expect(planDay(inputs([harder('2026-12-31')]), '2027-01-05').change).toBeUndefined();
  });

  it('stops cutting after two strong rows', () => {
    const strong = [harder('2026-12-17', { feel: 'easy' }), harder('2026-12-16', { feel: 'easy' })];
    expect(summary(strong)).toBe('4 × 8′ threshold, 2′ rest');
    // Also when those rows just made the paces faster.
    const faster = { ...prefs, adapt: { changes: [{ id: 'c', at: '2026-12-17T09:00:00.000Z', date: '2026-12-17', pace: -1 as const, shorter: false }], keep: [] } };
    expect(summary(strong, '2026-12-22', { prefs: faster })).toBe('4 × 8′ threshold, 2′ rest');
  });

  it('shortens one Tuesday after rows that keep coming out easier, and moves the paces', () => {
    const change = { id: 'c', at: '2026-12-18T10:00:00.000Z', date: '2026-12-18', pace: 1 as const, shorter: true };
    const adapted = { ...prefs, adapt: { changes: [change], keep: [] } };
    expect(summary([], '2026-12-22', { prefs: adapted })).toBe('4 × 7′ threshold, 2′ rest');
    expect(summary([], '2026-12-29', { prefs: adapted })).toBe('3 × 10′ threshold, 2′ rest');
    expect(trainingSplit(adapted, [test])).toBe(SPLIT + 1);
    expect(trainingSplit({ ...adapted, adapt: { changes: [{ ...change, undone: true }], keep: [] } }, [test])).toBe(SPLIT);
    // A new test starts again from its own result.
    expect(trainingSplit(adapted, [test, { ...test, id: 't2', date: '2026-12-20', twoKSplitSec: 116, createdAt: '2026-12-20T10:00:00.000Z' }])).toBe(116);
  });

  it('updates a workout that was already planned, and puts the original back', () => {
    const item = { date: '2026-12-22', template: qualitySession('winter', 2) };
    const changed = updatedTemplate(inputs([harder('2026-12-17')]), item);
    expect(changed?.summary).toBe('4 × 7′ threshold, 2′ rest');
    expect(updatedTemplate(inputs([harder('2026-12-17')]), { ...item, template: changed ?? item.template })).toBeUndefined();
    expect(updatedTemplate(inputs([]), { ...item, template: changed ?? item.template })?.summary).toBe('4 × 8′ threshold, 2′ rest');
  });

  it('keeps the choices in a backup and drops damaged ones', () => {
    const change = { id: 'c', at: '2026-12-18T10:00:00.000Z', date: '2026-12-18', pace: -1, shorter: false, undone: true };
    expect(normalizePreferences({ adapt: { changes: [change, { id: 3 }], keep: ['2026-12-22', 'x'] } }).adapt).toEqual({ changes: [change], keep: ['2026-12-22'] });
    expect(normalizePreferences({}).adapt).toEqual({ changes: [], keep: [] });
  });
});

describe('the store', () => {
  const today = todayISO();
  beforeEach(async () => {
    useStoreBackend(new MemoryStore());
    useApp.setState({ ready: true });
    await useApp.getState().resetAll();
  });

  const log = (plan: PlannedWork, erg: ErgResult, feel: Feel) =>
    useApp.getState().logSession({ title: 'Row', date: today, startedAtMs: Date.now(), durationMin: 30, modality: 'erg', intensity: 'easy', feel, erg, plan, source: 'manual' });

  it('moves the paces after the third strong row, once, and takes it back', async () => {
    // Later than the starting result, which has a date only.
    expect((await log(threshold, { hardSplitSec: 124, piecesDone: 4 }, 'hard')).change).toBeUndefined();
    expect((await log(easy, rowAt(134), 'easy')).change).toBeUndefined();
    const { change } = await log(easy, rowAt(134), 'easy');
    expect(change).toMatchObject({ pace: -1 });
    const { prefs, tests } = useApp.getState();
    expect(trainingSplit(prefs, tests)).toBe(SPLIT - 1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect((await log(easy, rowAt(134), 'easy')).change).toBeUndefined();
    await useApp.getState().undoChange(change?.id ?? '', true);
    expect(trainingSplit(useApp.getState().prefs, tests)).toBe(SPLIT);
  });

  it('gives older sessions a plan and a real energy estimate when a version 2.0 backup is restored', async () => {
    const data = structuredClone(useApp.getState().exportData());
    const { adapt: _adapt, ...oldPrefs } = data.prefs;
    const old: CompletedSession = {
      id: 'old', date: today, startedAtMs: Date.now(), durationMin: 30, title: 'Easy erg', modality: 'erg', modalities: ['erg'], intensity: 'easy', feel: 'easy',
      templateId: 'plan-readiness-easy', planRole: 'readiness-easy', erg: { meters: 6665, timeSec: 1803 }, kcal: 186, source: 'manual', createdAt: new Date().toISOString(),
    };
    await useApp.getState().importData({ ...data, prefs: oldPrefs as typeof data.prefs, sessions: [old] });
    const [restored] = useApp.getState().sessions;
    expect(restored?.kcal).toBe(360);
    expect(restored?.plan && judge(restored.plan, restored.erg, restored.feel).verdict).toBe('harder');
  });

  it('updates the calendar event of a changed workout', async () => {
    const date = addDays(startOfWeek(today), 8);
    const template = qualitySession('winter', 2);
    const startMs = atTime(date, '06:25');
    const item = await useApp.getState().scheduleWorkout({ template, startMs, endMs: startMs + 55 * 60_000, reminderMin: 30 });
    await useApp.getState().replaceTemplate(item.id, shortenWorkout(template, SPLIT));
    const stored = useApp.getState().scheduled.find((entry) => entry.id === item.id);
    expect(stored?.template.summary).toContain('4 × 7′');
    expect(stored?.eventStale).toBeUndefined();
    const event = useApp.getState().demoEvents.find((entry) => entry.id === item.calendar?.eventId);
    expect(event?.title).toContain('4 × 7′');
    expect(event?.startMs).toBe(startMs);
  });
});
