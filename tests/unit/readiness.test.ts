import { describe, expect, it } from 'vitest';
import { atTime } from '@/domain/dates';
import { defaultPreferences } from '@/domain/defaults';
import { planDay, type PlanInputs } from '@/domain/plan';
import { checkSummary, checkTips, withTag } from '@/domain/readiness';
import { recommendDay } from '@/domain/recommend';
import type { CompletedSession, ClassifiedEvent, ISODate, Readiness } from '@/domain/types';

const TUE = '2026-12-22';
const THU = '2026-12-24';
const FRI = '2026-12-25';
const entry = (date: ISODate, extra: Partial<Readiness>): Readiness => ({ date, poorSleep: false, ill: false, asthma: false, updatedAt: '', ...extra });
const base = defaultPreferences('2026-12-14');
const inputs = (extra?: Readiness): PlanInputs => ({
  prefs: { ...base, plan: { ...base.plan, shoulderWork: true } },
  sessions: [{ date: '2026-12-17', startedAtMs: 0, modality: 'calisthenics', templateId: 'plan-strength-winter-w3-body' } as CompletedSession],
  tests: [{ id: 't', date: '2026-12-14', kind: '2k', timeSec: 471, meters: 2000, twoKSplitSec: 117.75 }],
  readiness: extra ? [extra] : [],
  progression: {},
});
const plan = (date: ISODate, extra: Partial<Readiness>) => planDay(inputs(entry(date, extra)), date);
const exercises = (date: ISODate, extra: Partial<Readiness>) =>
  plan(date, extra).template?.blocks.flatMap((block) => block.steps.filter((step) => step.kind === 'exercise').map((step) => step.exerciseId));

describe('the daily check', () => {
  it('leaves the workout alone when all is good, or one small thing is off', () => {
    expect(plan(TUE, { checked: true }).template?.summary).toBe('4 × 8′ threshold, 2′ rest');
    expect(plan(TUE, { tags: ['stress'] }).template?.summary).toBe('4 × 8′ threshold, 2′ rest');
    expect(plan(TUE, { tags: ['lowMood', 'busy', 'noMotivation'] }).template?.summary).toBe('4 × 8′ threshold, 2′ rest');
    expect(plan(THU, { sore: { legs: 1 } }).template?.summary).toBe('3 rounds of strength and 25′ zone 2');
  });

  it('makes the workout a bit lighter when two small things are off', () => {
    expect(plan(TUE, { tags: ['stress', 'hungry'] }).template?.summary).toBe('4 × 7′ threshold, 2′ rest');
    expect(plan(TUE, { tags: ['stress'], sore: { back: 1 } }).template?.summary).toBe('4 × 7′ threshold, 2′ rest');
    expect(plan(THU, { tags: ['tired'], poorSleep: true }).template?.summary).toBe('2 rounds of strength and 25′ zone 2');
  });

  it('takes the hard erg away after a bad night or with very sore legs', () => {
    for (const extra of [{ poorSleep: true }, { asthma: true, asthmaGone: true }, { sore: { legs: 2 } }, { tags: ['cold'] }, { tags: ['veryTired'] }] as Partial<Readiness>[]) expect(plan(TUE, extra).template?.id).toBe('plan-readiness-easy');
    expect(plan(TUE, { sore: { arms: 2 } }).template?.plan?.role).toBe('quality');
  });

  it('leaves out the exercises for a very sore part on a strength day', () => {
    expect(exercises(THU, {})).toEqual(['push', 'row', 'split-squat', 'hinge', 'side-plank', 'pull-apart']);
    expect(exercises(THU, { sore: { legs: 2 } })).toEqual(['push', 'row', 'side-plank', 'pull-apart']);
    expect(exercises(THU, { sore: { arms: 2 } })).toEqual(['split-squat', 'hinge']);
    expect(plan(THU, { sore: { legs: 2, arms: 2, back: 2, core: 2 } }).template?.id).toBe('plan-readiness-easy');
  });

  it('says rest with warning signs, sharp pain, or asthma that is not gone', () => {
    for (const extra of [{ ill: true }, { asthma: true }, { asthma: true, asthmaGone: true, tags: ['cold'] }, { tags: ['pain'] }, { tags: ['chestPain'] }, { tags: ['stomach'] }] as Partial<Readiness>[]) {
      const day = plan(THU, { ...extra, checked: true });
      expect([day.template, day.restToday]).toEqual([undefined, true]);
      const club = plan(FRI, { ...extra, checked: true, noClub: true });
      expect([club.template, club.restToday]).toEqual([undefined, true]);
    }
    expect(plan(FRI, { ill: true, checked: true }).notes[0]?.text).toMatch(/^Skip club rowing/);
  });

  it('stays ill until the symptoms are gone, then rests a week and starts easy', () => {
    const base = inputs();
    const ill = entry('2026-12-21', { ill: true, checked: true });
    const gone = entry('2026-12-23', { recovered: 'gone', checked: true });
    const on = (date: ISODate, readiness: Readiness[], dates: ISODate[] = []) =>
      planDay({ ...base, readiness, today: date, sessions: dates.map((day, index) => ({ id: `${index}`, date: day, startedAtMs: atTime(day, '07:00'), durationMin: 30, title: '', modality: 'erg', modalities: ['erg'], intensity: 'easy', kcal: 0, source: 'manual', createdAt: '' })) }, date);
    expect(on(THU, [ill]).restToday).toBe(true);
    expect(on('2026-12-29', [ill, gone]).restToday).toBe(true);
    expect(on('2026-12-31', [ill, gone]).template?.id).toBe('plan-readiness-easy');
    expect(on('2027-01-05', [ill, gone], ['2026-12-31']).template?.id).toBe('plan-readiness-easy');
    expect(on('2027-01-07', [ill, gone], ['2026-12-31', '2027-01-05']).template?.plan?.role).toBe('strength-easy');
    expect(on(THU, [ill, { ...gone, recovered: 'cleared' }]).template?.id).toBe('plan-readiness-easy');
    // Ill in the morning and gone in the evening still counts.
    expect(on(THU, [{ ...ill, recovered: 'gone' }]).restToday).toBe(true);
    // Answers from before this check were about one day.
    expect(on(THU, [{ ...ill, checked: undefined }]).restToday).toBeUndefined();
  });

  it('sums up the answers and gives a few tips', () => {
    expect(checkSummary(undefined)).toBe('');
    expect(checkSummary(entry(TUE, { checked: true }))).toBe('All good');
    const bad = entry(TUE, { poorSleep: true, tags: ['thirsty', 'stress'], sore: { legs: 2, back: 1 } });
    expect(checkSummary(bad)).toBe('Slept badly, stressed, drank too little, very sore legs, a bit sore back');
    expect(checkTips([bad], TUE)).toEqual(['An easy start often helps.', 'Drink a glass of water first.', 'Warm up five minutes longer.']);
    const asthma = ['2026-12-18', '2026-12-20', TUE].map((day) => entry(day, { asthma: true, checked: true }));
    expect(checkTips(asthma, TUE)[0]).toMatch(/more than twice this week/);
    expect(withTag(bad, 'stress', false)).toEqual({ tags: ['thirsty'] });
    expect(withTag(bad, 'ill', true)).toEqual({ ill: true, recovered: undefined });
  });
});

describe('a club day without club rowing', () => {
  it('gives a long easy erg at home, or a shorter one that is a bit faster', () => {
    expect(planDay(inputs(), FRI).template).toBeUndefined();
    expect(plan(FRI, { noClub: true }).template).toMatchObject({ id: 'plan-easy-60', durationMin: 60, intensity: 'easy' });
    expect(plan(FRI, { noClub: true, shortErg: true }).template).toMatchObject({ id: 'plan-brisk-45', durationMin: 45 });
    expect(plan(FRI, { noClub: true, sore: { back: 2 } }).template?.id).toBe('plan-readiness-easy');
  });

  it('frees the time of the club event', () => {
    const event: ClassifiedEvent = { id: 'c', calendarId: 'x', title: 'Rowing club', startMs: atTime(FRI, '17:30'), endMs: atTime(FRI, '21:30'), allDay: false, kind: 'club' } as ClassifiedEvent;
    const base = { events: [event], scheduled: [], nowMs: atTime(FRI, '12:00') };
    expect(recommendDay({ ...inputs(), ...base }, FRI).status).toBe('club');
    expect(recommendDay({ ...inputs(entry(FRI, { noClub: true })), ...base }, FRI)).toMatchObject({ status: 'todo', primary: { template: { id: 'plan-easy-60' } } });
  });
});
