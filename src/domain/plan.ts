/**
 * The training plan chosen in the arena (December 2026): a periodized
 * hard/easy week with built-in strength.
 *
 * - Tuesday: one quality erg session; the main set changes with the season.
 * - Thursday: a 20-minute strength circuit, then 25 minutes of easy erg.
 * - Friday and Sunday: club rowing, as the club sets it.
 * - Weeks 1–3 build, week 4 is light. An erg test every 8–10 weeks resets
 *   the paces.
 *
 * `planDay` applies the plan's rules to one day and says what to do and why.
 */
import { changesSinceTest, findPattern, isHardFeel, paceShift, qualityChange, shortenWorkout, votesFor, type ChangeReason, type QualityChange } from './adapt';
import { addDays, daysBetween, parseISODate, startOfWeek, weekdayName, weekdayOf } from './dates';
import { DEFAULT_TWO_K_SPLIT } from './workout';
import {
  buildTemplate,
  coolDown,
  hardWarmup,
  ladderStep,
  rest,
  row,
  rowDistance,
  rowSeconds,
  timed,
  type BlockDef,
  type TemplateDef,
} from './workout';
import type {
  CompletedSession,
  CycleWeek,
  ISODate,
  Progression,
  Readiness,
  ScheduledWorkout,
  Season,
  TestResult,
  UserFitnessPreferences,
  Weekday,
  WorkoutTemplate,
} from './types';

export const SEASON_LABEL: Record<Season, string> = {
  winter: 'Winter base',
  preseason: 'Pre-season',
  summer: 'Summer',
};

export const SEASON_MONTHS: Record<Season, string> = {
  winter: 'Oct–Feb',
  preseason: 'Mar–Apr',
  summer: 'May–Sep',
};

export const SEASON_FOCUS: Record<Season, string> = {
  winter: 'threshold',
  preseason: 'VO2 intervals',
  summer: 'race pace',
};

export function seasonFor(date: ISODate): Season {
  const month = parseISODate(date).getMonth() + 1;
  if (month >= 3 && month <= 4) return 'preseason';
  if (month >= 5 && month <= 9) return 'summer';
  return 'winter';
}

/** Week 1–4 of the cycle that started on `cycleStart` (a Monday). */
export function cycleWeekFor(date: ISODate, cycleStart: ISODate): CycleWeek {
  const weeks = Math.floor(daysBetween(startOfWeek(cycleStart), startOfWeek(date)) / 7);
  return ((((weeks % 4) + 4) % 4) + 1) as CycleWeek;
}

/** The Monday that makes `week` the cycle week of the week containing `date`. */
export function cycleStartFor(date: ISODate, week: CycleWeek): ISODate {
  return addDays(startOfWeek(date), -7 * (week - 1));
}

/** The latest test, or undefined. Of two on the same day, the one entered last. */
export function latestTest(tests: readonly TestResult[]): TestResult | undefined {
  return [...tests].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0];
}

export function currentTwoKSplit(tests: readonly TestResult[]): number {
  const split = latestTest(tests)?.twoKSplitSec;
  return split && split > 60 && split < 400 ? split : DEFAULT_TWO_K_SPLIT;
}

/** The 2k split the training paces come from: the last test, moved by what the rows since then showed. */
export function trainingSplit(prefs: UserFitnessPreferences, tests: readonly TestResult[]): number {
  return currentTwoKSplit(tests) + paceShift(prefs.adapt, latestTest(tests));
}

export function weeksSinceTest(tests: readonly TestResult[], date: ISODate): number | undefined {
  const last = latestTest(tests);
  return last ? daysBetween(last.date, date) / 7 : undefined;
}

// ---------------------------------------------------------------------------
// Session builders
// ---------------------------------------------------------------------------

interface MainSet {
  summary: string;
  blocks: BlockDef[];
  /** The light-week sessions skip the long warm-up. */
  skipWarmup?: boolean;
}

function mainSet(season: Season, week: CycleWeek): MainSet {
  if (season === 'winter') {
    switch (week) {
      case 1:
        return { summary: '3 × 8′ threshold, 2′ rest', blocks: [{ title: 'Main set', rounds: 3, restBetweenRoundsSec: 120, steps: [row(8, 'threshold', [22, 24], 'Threshold')] }] };
      case 2:
        return { summary: '4 × 8′ threshold, 2′ rest', blocks: [{ title: 'Main set', rounds: 4, restBetweenRoundsSec: 120, steps: [row(8, 'threshold', [22, 24], 'Threshold')] }] };
      case 3:
        return { summary: '3 × 10′ threshold, 2′ rest', blocks: [{ title: 'Main set', rounds: 3, restBetweenRoundsSec: 120, steps: [row(10, 'threshold', [22, 24], 'Threshold')] }] };
      default:
        return {
          summary: '25′ zone 2 + 4 × 1′ threshold',
          skipWarmup: true,
          blocks: [
            { title: 'Steady', steps: [row(25, 'zone2', [18, 20], 'Zone 2 row')] },
            { title: 'Pick-ups', rounds: 4, steps: [row(1, 'threshold', [22, 24], 'Threshold'), rest(60)] },
          ],
        };
    }
  }
  if (season === 'preseason') {
    switch (week) {
      case 1:
        return { summary: '4 × 4′ VO2, 3′ rest', blocks: [{ title: 'Main set', rounds: 4, restBetweenRoundsSec: 180, steps: [row(4, 'vo2', [26, 30], 'VO2')] }] };
      case 2:
        return { summary: '5 × 4′ VO2, 3′ rest', blocks: [{ title: 'Main set', rounds: 5, restBetweenRoundsSec: 180, steps: [row(4, 'vo2', [26, 30], 'VO2')] }] };
      case 3:
        return { summary: '6 × 3′ VO2, 2′30″ rest', blocks: [{ title: 'Main set', rounds: 6, restBetweenRoundsSec: 150, steps: [row(3, 'vo2', [26, 30], 'VO2')] }] };
      default:
        return { summary: '3 × 4′ VO2, 3′ rest', blocks: [{ title: 'Main set', rounds: 3, restBetweenRoundsSec: 180, steps: [row(4, 'vo2', [26, 30], 'VO2')] }] };
    }
  }
  switch (week) {
    case 1:
      return { summary: '8 × 500 m race pace, 2′ rest', blocks: [{ title: 'Main set', rounds: 8, restBetweenRoundsSec: 120, steps: [rowDistance(500, 'race', [30, 34], '500 m')] }] };
    case 2:
      return { summary: '3 × 1000 m at 2k +3 s, 4′ rest', blocks: [{ title: 'Main set', rounds: 3, restBetweenRoundsSec: 240, steps: [rowDistance(1000, 'race', [28, 32], '1000 m at 2k +3 s', 3)] }] };
    case 3:
      return { summary: '6 × 2′ race pace, 2′ rest', blocks: [{ title: 'Main set', rounds: 6, restBetweenRoundsSec: 120, steps: [row(2, 'race', [30, 34], 'Race pace')] }] };
    default:
      return {
        summary: '25′ zone 2 + 5 × 20″ surges',
        skipWarmup: true,
        blocks: [
          { title: 'Steady', steps: [row(25, 'zone2', [18, 20], 'Zone 2 row')] },
          { title: 'Surges', rounds: 5, steps: [rowSeconds(20, 'race', [28, 32], 'Surge'), rowSeconds(100, 'zone2', [18, 20], 'Easy')] },
        ],
      };
  }
}

const SESSION_MINUTES = 45;

function padToLength(blocks: BlockDef[], targetMin: number, split: number): BlockDef[] {
  const probe = buildTemplate({ id: 'probe', title: '', summary: '', modality: 'erg', intensity: 'easy', focus: [], blocks: [...blocks, coolDown(5)] }, split);
  const missing = targetMin - probe.durationMin;
  return [...blocks, coolDown(5 + Math.max(0, missing))];
}

/** Tuesday's quality erg session for a season and cycle week. */
export function qualitySession(season: Season, week: CycleWeek, split = DEFAULT_TWO_K_SPLIT): WorkoutTemplate {
  const set = mainSet(season, week);
  const light = week === 4;
  const core = set.skipWarmup ? set.blocks : [...hardWarmup(), ...set.blocks];
  const blocks = light ? [...core, coolDown(5)] : padToLength(core, SESSION_MINUTES, split);
  const focus: WorkoutTemplate['focus'] =
    season === 'winter' ? ['threshold', 'aerobic'] : season === 'preseason' ? ['vo2', 'aerobic'] : ['race-pace', 'aerobic'];
  const def: TemplateDef = {
    id: `plan-quality-${season}-w${week}`,
    title: light ? 'Light erg' : season === 'winter' ? 'Threshold erg' : season === 'preseason' ? 'VO2 intervals' : 'Race-pace erg',
    summary: set.summary,
    description: light
      ? 'Light week: easy rowing with a little speed to stay sharp.'
      : 'Quality session. Starts with a 12-minute warm-up with three short surges, which helps against exercise-induced asthma.',
    modality: 'erg',
    intensity: light ? 'moderate' : 'hard',
    focus,
    muscleGroups: ['legs', 'back', 'core'],
    blocks,
    source: 'plan',
    plan: { role: 'quality', season, cycleWeek: week, light },
  };
  return buildTemplate(def, split);
}

/** Tuesday's session cut down for a 30-minute slot. */
export function shortQualitySession(season: Season, split = DEFAULT_TWO_K_SPLIT): WorkoutTemplate {
  const main: BlockDef =
    season === 'winter'
      ? { title: 'Main set', rounds: 2, restBetweenRoundsSec: 120, steps: [row(7, 'threshold', [22, 24], 'Threshold')] }
      : season === 'preseason'
        ? { title: 'Main set', rounds: 3, restBetweenRoundsSec: 120, steps: [row(3, 'vo2', [26, 30], 'VO2')] }
        : { title: 'Main set', rounds: 4, restBetweenRoundsSec: 90, steps: [rowDistance(500, 'race', [30, 34], '500 m')] };
  const summary =
    season === 'winter' ? '2 × 7′ threshold, 2′ rest' : season === 'preseason' ? '3 × 3′ VO2, 2′ rest' : '4 × 500 m race pace, 1′30″ rest';
  return buildTemplate(
    {
      id: `plan-quality-short-${season}`,
      title: 'Short quality erg',
      summary,
      description: 'A 30-minute version for a busy day. The warm-up still has its three surges.',
      modality: 'erg',
      intensity: 'hard',
      focus: season === 'winter' ? ['threshold'] : season === 'preseason' ? ['vo2'] : ['race-pace'],
      muscleGroups: ['legs', 'back', 'core'],
      blocks: [...hardWarmup(10), main, coolDown(3)],
      source: 'plan',
      plan: { role: 'short', season },
    },
    split,
  );
}

/** Thursday: strength circuit, then easy erg. */
export function strengthEasySession(
  season: Season,
  week: CycleWeek,
  progression: Progression,
  split = DEFAULT_TWO_K_SPLIT,
  short = false,
): WorkoutTemplate {
  const light = week === 4;
  const rounds = short || light ? 2 : season === 'summer' ? 2 : 3;
  const finisherRounds = short || light ? 1 : 2;
  const easyMinutes = short ? 12 : 25;
  return buildTemplate(
    {
      id: `plan-strength-${season}-w${week}${short ? '-short' : ''}`,
      title: short ? 'Short strength + easy erg' : 'Strength + easy erg',
      summary: `${rounds} rounds of strength, then ${easyMinutes}′ zone 2`,
      description:
        'Stop each set 2 to 3 reps before failure.',
      modality: 'calisthenics',
      modalities: ['calisthenics', 'erg'],
      intensity: 'moderate',
      focus: ['strength', 'aerobic', 'full-body'],
      muscleGroups: ['chest', 'back', 'shoulders', 'legs', 'glutes', 'core'],
      equipment: ['mat', 'bands', 'chair'],
      blocks: [
        {
          title: 'Strength circuit',
          rounds,
          restBetweenRoundsSec: 60,
          steps: [ladderStep('push', progression), ladderStep('row', progression), ladderStep('split-squat', progression), ladderStep('hinge', progression)],
        },
        {
          title: 'Shoulders and core',
          rounds: finisherRounds,
          restBetweenRoundsSec: 30,
          steps: [ladderStep('pull-apart', progression), ladderStep('side-plank', progression)],
        },
        { title: 'Easy erg', steps: [row(easyMinutes, 'zone2', [18, 20], 'Zone 2 row')] },
      ],
      source: 'plan',
      plan: { role: short ? 'short' : 'strength-easy', season, cycleWeek: week, light },
    },
    split,
  );
}

/** The poor-readiness swap: 30 minutes of easy rowing. */
export function readinessEasySession(split = DEFAULT_TWO_K_SPLIT): WorkoutTemplate {
  return buildTemplate(
    {
      id: 'plan-readiness-easy',
      title: 'Easy erg',
      summary: '30′ zone 2, rate 18–20',
      description: 'Swapped in because you are not fully fresh today. The hard set waits for next week.',
      modality: 'erg',
      intensity: 'easy',
      focus: ['aerobic', 'recovery'],
      muscleGroups: ['legs', 'back'],
      blocks: [{ title: 'Easy row', steps: [row(30, 'zone2', [18, 20], 'Zone 2 row')] }],
      source: 'plan',
      plan: { role: 'readiness-easy' },
    },
    split,
  );
}

export function testSession(kind: '2k' | '30min', split = DEFAULT_TWO_K_SPLIT): WorkoutTemplate {
  const testBlock: BlockDef =
    kind === '2k'
      ? {
          title: 'Test',
          steps: [
            {
              kind: 'test',
              label: '2k test',
              distanceM: 2000,
              target: { zone: 'race', rate: [28, 34] },
              cue: 'Even pace for 1500 m, then empty the tank over the last 500 m.',
            },
          ],
        }
      : {
          title: 'Test',
          steps: [
            {
              kind: 'test',
              label: '30-minute test',
              durationSec: 30 * 60,
              target: { zone: 'threshold', rate: [24, 28] },
              cue: 'Steady and even. Note the metres at the end.',
            },
          ],
        };
  return buildTemplate(
    {
      id: `plan-test-${kind}`,
      title: kind === '2k' ? '2k test' : '30-minute test',
      summary: kind === '2k' ? '2000 m all out after a full warm-up' : '30 minutes for maximum distance',
      description: 'Your result resets every training pace. Have your reliever inhaler at hand if it is prescribed.',
      modality: 'erg',
      intensity: 'max',
      focus: ['test', 'race-pace'],
      muscleGroups: ['legs', 'back', 'core'],
      blocks: [...hardWarmup(), { title: 'Settle', steps: [row(3, 'zone2', [18, 20], 'Easy row')] }, testBlock, coolDown(kind === '2k' ? 8 : 5)],
      source: 'plan',
      plan: { role: 'test' },
    },
    split,
  );
}

export function walkSession(): WorkoutTemplate {
  return buildTemplate({
    id: 'plan-walk',
    title: 'Easy walk',
    summary: '20 minutes outside, easy pace',
    modality: 'home',
    intensity: 'recovery',
    focus: ['recovery', 'aerobic'],
    blocks: [{ title: 'Walk', steps: [timed('Walk at an easy pace', 20 * 60, 'work', 'Nose breathing; enjoy it.')] }],
    source: 'plan',
    plan: { role: 'walk' },
  });
}

/** Builds a plan session again from its id, for sessions logged before the plan was stored with them. */
export function planSessionById(id: string, progression: Progression, split: number): WorkoutTemplate | undefined {
  if (id === 'plan-readiness-easy') return readinessEasySession(split);
  const match = /^plan-(quality|strength)-(winter|preseason|summer)-w([1-4])(-short)?$/.exec(id);
  if (match) {
    const season = match[2] as Season;
    const week = Number(match[3]) as CycleWeek;
    return match[1] === 'quality' ? qualitySession(season, week, split) : strengthEasySession(season, week, progression, split, Boolean(match[4]));
  }
  const short = /^plan-quality-short-(winter|preseason|summer)$/.exec(id);
  return short ? shortQualitySession(short[1] as Season, split) : undefined;
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export type DayRole = 'quality' | 'strength-easy' | 'club' | 'walk' | 'rest';

export type RuleId =
  | 'season'
  | 'cycle'
  | 'test-due'
  | 'test-overdue'
  | 'readiness'
  | 'ill'
  | 'missed-quality'
  | 'hard-sunday'
  | 'adapted'
  | 'asthma-warmup'
  | 'evening-meal'
  | 'progression';

export interface PlanNote {
  rule: RuleId;
  tone: 'info' | 'warning' | 'success';
  text: string;
}

export interface DayPlan {
  date: ISODate;
  weekday: Weekday;
  role: DayRole;
  season: Season;
  cycleWeek: CycleWeek;
  lightWeek: boolean;
  /** The session for the day, with the rules applied. */
  template?: WorkoutTemplate;
  /** Something easy that is fine to add (walk on Monday). */
  optional?: WorkoutTemplate;
  notes: PlanNote[];
  /** Rules that changed the session. */
  applied: RuleId[];
  /** The split behind the paces. */
  twoKSplitSec: number;
  /** What recent rows and club sessions do to a hard erg. */
  change?: DayChange;
}

export interface DayChange extends QualityChange {
  /** The person chose the original workout. */
  kept: boolean;
  original: WorkoutTemplate;
  adapted: WorkoutTemplate;
}

export interface PlanInputs {
  prefs: UserFitnessPreferences;
  sessions: readonly CompletedSession[];
  tests: readonly TestResult[];
  readiness: readonly Readiness[];
  progression: Progression;
  /** Club events in the calendar that look like a race, by date. */
  raceDates?: ReadonlySet<ISODate>;
}

export function roleForDay(prefs: UserFitnessPreferences, weekday: Weekday): DayRole {
  if (!prefs.plan.enabled) return 'rest';
  if (weekday === prefs.plan.qualityDay) return 'quality';
  if (weekday === prefs.plan.strengthDay) return 'strength-easy';
  if (prefs.plan.clubDays.includes(weekday)) return 'club';
  if (weekday === 1) return 'walk';
  return 'rest';
}

export function readinessFor(readiness: readonly Readiness[], date: ISODate): Readiness | undefined {
  return readiness.find((entry) => entry.date === date);
}

export function isPoorReadiness(entry: Readiness | undefined): boolean {
  return Boolean(entry && (entry.poorSleep || entry.ill || entry.asthma));
}

const QUALITY_ROLES = new Set(['quality', 'test', 'readiness-easy', 'short']);

/** The quality day of the week that contains `date`. */
export function qualityDateOfWeek(prefs: UserFitnessPreferences, date: ISODate): ISODate {
  return addDays(startOfWeek(date), prefs.plan.qualityDay - 1);
}

/** True when the week's quality session was logged (or swapped) on or after its day. */
export function qualityDone(inputs: PlanInputs, date: ISODate): boolean {
  const qualityDate = qualityDateOfWeek(inputs.prefs, date);
  const weekEnd = addDays(startOfWeek(date), 6);
  return inputs.sessions.some(
    (session) =>
      session.date >= startOfWeek(date) &&
      session.date <= weekEnd &&
      session.date <= date &&
      ((session.planRole !== undefined && QUALITY_ROLES.has(session.planRole)) ||
        (session.modality === 'erg' && (session.intensity === 'hard' || session.intensity === 'max') && session.date >= qualityDate)),
  );
}

/** The Sunday just before `date`, when its rowing was logged as hard or was a race. */
export function hardSundayBefore(inputs: PlanInputs, date: ISODate): ISODate | undefined {
  const weekday = weekdayOf(date);
  const sunday = addDays(date, -(weekday % 7 === 0 ? 7 : weekday));
  if (daysBetween(sunday, date) > 3) return undefined;
  if (inputs.raceDates?.has(sunday)) {
    const logged = inputs.sessions.find((session) => session.date === sunday && session.modality === 'club');
    if (!logged || isHardFeel(logged.feel)) return sunday;
  }
  return inputs.sessions.some((session) => session.date === sunday && isHardFeel(session.feel)) ? sunday : undefined;
}

/** What the plan puts on a quality day before recent rows are looked at. */
function qualityKind(inputs: PlanInputs, date: ISODate): 'test' | 'light' | 'hard' {
  const sinceTest = weeksSinceTest(inputs.tests, date);
  const light = cycleWeekFor(date, inputs.prefs.plan.cycleStart) === 4;
  if (sinceTest !== undefined && ((sinceTest >= 8 && light && !hardSundayBefore(inputs, date)) || sinceTest >= 11)) return 'test';
  return light ? 'light' : 'hard';
}

/** What recent rows and club sessions do to the hard erg on `date`, if there is one. */
export function qualityChangeOn(inputs: PlanInputs, date: ISODate): (QualityChange & { kept: boolean }) | undefined {
  const { prefs, sessions } = inputs;
  if (weekdayOf(date) !== prefs.plan.qualityDay || qualityKind(inputs, date) !== 'hard' || isPoorReadiness(readinessFor(inputs.readiness, date))) return undefined;
  // Every fourth week is light, so this looks back three weeks at most.
  let clubChanges = 0;
  for (let day = addDays(date, -7); clubChanges < 2; day = addDays(day, -7)) {
    const before = qualityChangeOn(inputs, day);
    if (!before || before.kept || !before.clubOnly) break;
    clubChanges += 1;
  }
  const test = latestTest(inputs.tests);
  const patternShorter = changesSinceTest(prefs.adapt, test).some((change) => {
    if (!change.shorter || change.undone || change.date >= date || daysBetween(change.date, date) > 35) return false;
    // It counts for the first hard erg after it only.
    for (let day = addDays(date, -7); day > change.date; day = addDays(day, -7)) if (qualityKind(inputs, day) === 'hard') return false;
    return true;
  });
  // All rows since the test: strong rows stay strong after they made the paces faster.
  const votes = votesFor(sessions, { changes: [], keep: [] }, test, date);
  const change = qualityChange({ date, sessions, hardSunday: hardSundayBefore(inputs, date), votes, patternShorter, clubChanges });
  return change ? { ...change, kept: prefs.adapt.keep.includes(date) } : undefined;
}

const FOLLOWS_PLAN = new Set(['quality', 'readiness-easy']);

/**
 * The workout a planned hard erg should have now, when that differs from the
 * one stored with it. Undefined when it is up to date or not the plan's own.
 */
export function updatedTemplate(inputs: PlanInputs, item: Pick<ScheduledWorkout, 'date' | 'template'>): WorkoutTemplate | undefined {
  const stored = item.template.plan?.role;
  if (!stored || !FOLLOWS_PLAN.has(stored)) return undefined;
  const { role, template } = planDay(inputs, item.date);
  if (role !== 'quality' || !template?.plan || !FOLLOWS_PLAN.has(template.plan.role)) return undefined;
  return template.id === item.template.id ? undefined : template;
}

/** True when the paces have moved as far as they may and the rows still ask for more. */
export function wantsNewTest(inputs: PlanInputs, today: ISODate): boolean {
  const test = latestTest(inputs.tests);
  const pattern = findPattern(votesFor(inputs.sessions, inputs.prefs.adapt, test), today, paceShift(inputs.prefs.adapt, test));
  return pattern?.suggest === 'test';
}

function reasonText(reason: ChangeReason, date: ISODate, today: ISODate): string {
  if (reason.code === 'pattern') return 'your last rows keep coming out easier than planned';
  const name = weekdayName(weekdayOf(reason.date));
  const day = reason.date === today ? 'today' : daysBetween(reason.date, date) === 7 ? `last ${name}` : `on ${name}`;
  switch (reason.code) {
    case 'harder':
      return `you rowed harder than planned ${day}`;
    case 'too-hard':
      return `your row ${day} was too hard`;
    default:
      return `club rowing ${day} was hard`;
  }
}

/** "4 × 8 min threshold" */
export const mainSetText = (template: WorkoutTemplate) => (template.summary.split(',')[0] ?? template.summary).replace(/′/g, ' min').replace(/″/g, ' s');

/** "You rowed harder than planned on Sunday, so Tuesday becomes 4 × 7 min threshold instead of 4 × 8 min threshold." */
export function changeText(change: DayChange, date: ISODate, today: ISODate): string {
  const reason = change.reasons.map((item) => reasonText(item, date, today)).join(' and ');
  const day = date === today ? 'today' : `${daysBetween(today, date) >= 7 ? 'next ' : ''}${weekdayName(weekdayOf(date))}`;
  const becomes = change.kind === 'light' ? `the light version: ${mainSetText(change.adapted)}` : mainSetText(change.adapted);
  return `${reason.charAt(0).toUpperCase()}${reason.slice(1)}, so ${day} becomes ${becomes}${change.kind === 'light' ? ',' : ''} instead of ${mainSetText(change.original)}.`;
}

export function planDay(inputs: PlanInputs, date: ISODate): DayPlan {
  const { prefs } = inputs;
  const weekday = weekdayOf(date);
  const season = seasonFor(date);
  const cycleWeek = cycleWeekFor(date, prefs.plan.cycleStart);
  const split = trainingSplit(prefs, inputs.tests);
  const role = roleForDay(prefs, weekday);
  const notes: PlanNote[] = [];
  const applied: RuleId[] = [];
  const base: DayPlan = {
    date,
    weekday,
    role,
    season,
    cycleWeek,
    lightWeek: cycleWeek === 4,
    notes,
    applied,
    twoKSplitSec: split,
  };
  const ready = readinessFor(inputs.readiness, date);

  if (role === 'quality') {
    const sinceTest = weeksSinceTest(inputs.tests, date);
    if (isPoorReadiness(ready)) {
      base.template = readinessEasySession(split);
      applied.push('readiness');
      notes.push({
        rule: 'readiness',
        tone: 'warning',
        text: 'Not fully fresh today, so the hard session becomes 30 minutes of easy rowing. It does not move to Thursday; the hard set waits for next week.',
      });
      if (ready?.ill) {
        applied.push('ill');
        notes.push({ rule: 'ill', tone: 'warning', text: 'With a fever or chest symptoms, rest instead.' });
      }
      return base;
    }
    if (sinceTest !== undefined && qualityKind(inputs, date) === 'test') {
      base.template = testSession(prefs.plan.testKind, split);
      applied.push(sinceTest >= 11 ? 'test-overdue' : 'test-due');
      notes.push({
        rule: 'test-due',
        tone: 'info',
        text: `It has been ${Math.floor(sinceTest)} weeks since your last test. Today's result resets your paces.`,
      });
    } else {
      const original = qualitySession(season, cycleWeek, split);
      base.template = original;
      applied.push('season', 'cycle');
      const change = qualityChangeOn(inputs, date);
      if (change) {
        const light = qualitySession(season, 4, split);
        const adapted = change.kind === 'shorter' ? shortenWorkout(original, split) : { ...light, plan: { role: 'quality' as const, ...light.plan, change: 'light' as const } };
        base.change = { ...change, original, adapted };
        if (!change.kept) {
          base.template = adapted;
          applied.push(change.reasons.some((reason) => reason.code === 'sunday') ? 'hard-sunday' : 'adapted');
        }
      }
    }
    if (base.template.intensity === 'hard' || base.template.intensity === 'max') {
      applied.push('asthma-warmup');
      if (prefs.athlete.asthma) {
        notes.push({ rule: 'asthma-warmup', tone: 'info', text: 'The warm-up includes 3 short surges. Keep your reliever inhaler at hand if it is prescribed.' });
      }
      notes.push({ rule: 'evening-meal', tone: 'info', text: 'In the evening, leave at least 2 hours after a big meal.' });
    }
    return base;
  }

  if (role === 'strength-easy') {
    if (ready?.ill) {
      base.template = readinessEasySession(split);
      applied.push('ill');
      notes.push({ rule: 'ill', tone: 'warning', text: 'You marked yourself ill: easy rowing only, or rest if you have a fever or chest symptoms.' });
      return base;
    }
    base.template = strengthEasySession(season, cycleWeek, inputs.progression, split);
    applied.push('progression');
    const qualityDate = qualityDateOfWeek(prefs, date);
    if (qualityDate < date && !qualityDone(inputs, date)) {
      applied.push('missed-quality');
      notes.push({
        rule: 'missed-quality',
        tone: 'info',
        text: 'The quality session was missed this week. Today stays easy; the hard set waits for next week.',
      });
    }
    return base;
  }

  if (role === 'walk') {
    base.optional = walkSession();
    return base;
  }
  return base;
}

export function planWeek(inputs: PlanInputs, monday: ISODate): DayPlan[] {
  return Array.from({ length: 7 }, (_, index) => planDay(inputs, addDays(monday, index)));
}

/** Plain-language one-liner for a cycle week. */
export function cycleWeekLabel(week: CycleWeek): string {
  return week === 4 ? 'Week 4 of 4 · light' : `Week ${week} of 4 · build`;
}
