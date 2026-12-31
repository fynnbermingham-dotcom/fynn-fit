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
import { changesSinceTest, findPattern, isHardFeel, judgeSession, paceShift, qualityChange, shortenWorkout, votesFor, type ChangeReason, type QualityChange } from './adapt';
import { addDays, daysBetween, formatDayMonth, parseISODate, startOfWeek, weekdayName, weekdayOf } from './dates';
import { STRENGTH_DAY, type StrengthKind } from './exercises';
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
import { areaText, dayLoad, healthOn, LOADS, readinessFor, soreAreas, type DayLoad, type Health } from './readiness';
import type {
  CompletedSession,
  CycleWeek,
  ISODate,
  Progression,
  Readiness,
  ScheduledWorkout,
  Season,
  PlanRole,
  SoreArea,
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

/** What the daily check changes on a strength day. */
export interface StrengthToday {
  /** Very sore: the exercises that load these parts are left out. */
  sore?: readonly SoreArea[];
  lighter?: boolean;
  kind?: StrengthKind;
  /** More than three weeks without strength. */
  gap?: boolean;
  /** The first training with dumbbells. */
  first?: boolean;
}

/** Thursday: strength circuit, then easy erg. */
export function strengthEasySession(
  season: Season,
  week: CycleWeek,
  progression: Progression,
  split = DEFAULT_TWO_K_SPLIT,
  short = false,
  { sore = [], lighter = false, gap = false, first = false, kind = 'body' }: StrengthToday = {},
): WorkoutTemplate {
  const day = STRENGTH_DAY[kind];
  const light = week === 4;
  const rounds = short || light || lighter || gap || first || season === 'summer' ? 2 : 3;
  // Fewer rounds leave room for rowing, but not on a day that should be lighter.
  const easyMinutes = short ? 12 : (gap || first || season === 'summer') && !lighter ? 30 : day.ergMin;
  const warmupMinutes = short ? 3 : 5;
  const skip = new Set(sore.flatMap((area) => LOADS[area]));
  // Holding weights is too much for a sore back or arms, but the split squat without them is fine.
  const allowed = (ids: readonly string[]) => ids.map((id) => (id === 'db-split-squat' && skip.has(id) ? 'split-squat' : id)).filter((id) => !skip.has(id));
  const block = (title: string, ids: readonly string[], times: number, pause: number): BlockDef[] => {
    const steps = allowed(ids).map((id) => ladderStep(id, progression));
    return steps.length ? [{ title, rounds: times, restBetweenRoundsSec: pause, steps }] : [];
  };
  return buildTemplate(
    {
      id: `plan-strength-${season}-w${week}-${kind}${first ? '-first' : ''}${gap ? '-gap' : ''}${lighter ? '-lighter' : ''}${sore.map((area) => `-no-${area}`).join('')}${short ? '-short' : ''}`,
      title: short ? 'Short strength + easy erg' : 'Strength + easy erg',
      summary: `${rounds} rounds of strength and ${easyMinutes}′ zone 2`,
      description:
        kind === 'db'
          ? 'Stop each set 2 to 3 reps before failure. Check the locks before every set, breathe out on the way up and put the weights down softly. Something hurts? Stop that exercise for today.'
          : 'Stop each set 2 to 3 reps before failure. Something hurts? Stop that exercise for today.',
      modality: 'calisthenics',
      modalities: ['calisthenics', 'erg'],
      intensity: 'moderate',
      focus: ['strength', 'aerobic', 'full-body'],
      muscleGroups: ['chest', 'back', 'shoulders', 'legs', 'glutes', 'core'],
      equipment: kind === 'legs' ? ['mat', 'chair'] : kind === 'db' ? ['mat', 'bands', 'chair', 'table', 'dumbbells'] : ['mat', 'bands', 'chair', 'table'],
      blocks: [
        { title: 'Warm-up', steps: [row(warmupMinutes, 'zone2', [18, 20], 'Easy row', 'warmup')] },
        ...day.parts.flatMap((part) => block(part.title, part.exercises, part.rounds ?? rounds, 60)),
        ...block('Finisher', day.finisher, short ? 1 : day.finisherRounds, 30),
        { title: 'Easy erg', steps: [row(easyMinutes - warmupMinutes, 'zone2', [18, 20], 'Zone 2 row')] },
      ],
      source: 'plan',
      plan: { role: short ? 'short' : 'strength-easy', season, cycleWeek: week, light },
    },
    split,
  );
}

/** Easy endurance rowing: after hard rows, and at home when there is no club rowing. */
export function easySession(minutes: 30 | 45 | 60, split = DEFAULT_TWO_K_SPLIT): WorkoutTemplate {
  return buildTemplate(
    {
      id: `plan-easy-${minutes}`,
      title: minutes === 60 ? 'Long easy erg' : 'Easy erg',
      summary: `${minutes - 5}′ zone 2, rate 18–20`,
      description: 'Endurance rowing. Keep it so easy that you can speak in full sentences.',
      modality: 'erg',
      intensity: 'easy',
      focus: ['aerobic'],
      muscleGroups: ['legs', 'back'],
      blocks: [{ title: 'Easy row', steps: [row(minutes - 5, 'zone2', [18, 20], 'Zone 2 row')] }, coolDown(5)],
      source: 'plan',
      plan: { role: 'easy' },
    },
    split,
  );
}

/** Thursday evening, when there is time: two hours of easy rowing instead of the normal workout. */
export function longEveningSession(split = DEFAULT_TWO_K_SPLIT): WorkoutTemplate {
  return buildTemplate(
    {
      id: 'plan-easy-120',
      title: 'Two-hour evening',
      summary: '4 × 22′ zone 2, 3′ rest',
      description:
        'Endurance rowing. Eat something and drink enough before you start, and keep water next to the erg. Get off the erg between the parts. Stop when your back or shoulder hurts, or when you are too tired to row well.',
      modality: 'erg',
      intensity: 'easy',
      focus: ['aerobic'],
      muscleGroups: ['legs', 'back'],
      blocks: [
        { title: 'Warm-up', steps: [row(10, 'zone2', [18, 20], 'Easy row', 'warmup')] },
        // In parts, because long rows without a break are hard on the back.
        { title: 'Long easy erg', rounds: 4, restBetweenRoundsSec: 180, steps: [{ ...row(22, 'zone2', [18, 20], 'Zone 2 row'), cue: 'So easy that you can speak in full sentences.' }] },
        { title: 'Cool-down', steps: [row(5, 'zone2', [18, 20], 'Easy row', 'cooldown'), timed('Stretching', 8 * 60, 'cooldown', 'Hips, back of the legs, calves and lower back. Calm, never into pain.')] },
      ],
      source: 'plan',
      plan: { role: 'easy' },
    },
    split,
  );
}

/** At home on a club day with less time: 45 minutes at the fast end of zone 2, or just above it. */
export function briskSession(split = DEFAULT_TWO_K_SPLIT): WorkoutTemplate {
  return buildTemplate(
    {
      id: 'plan-brisk-45',
      title: 'Steady erg',
      summary: '40′ steady, rate 20–22',
      description: 'Shorter than the long easy row and a little faster: the fast end of zone 2. Talking still works, in short sentences.',
      modality: 'erg',
      intensity: 'easy',
      focus: ['aerobic'],
      muscleGroups: ['legs', 'back'],
      blocks: [{ title: 'Steady row', steps: [row(40, 'steady', [20, 22], 'Steady row')] }, coolDown(5)],
      source: 'plan',
      plan: { role: 'easy' },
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
  if (id === 'plan-brisk-45') return briskSession(split);
  if (id === 'plan-easy-120') return longEveningSession(split);
  const easy = /^plan-easy-(30|45|60)$/.exec(id);
  if (easy) return easySession(Number(easy[1]) as 30 | 45 | 60, split);
  const match = /^plan-(quality|strength)-(winter|preseason|summer)-w([1-4])(?:-(legs|return|floor|body|db))?(-short)?$/.exec(id);
  if (match) {
    const season = match[2] as Season;
    const week = Number(match[3]) as CycleWeek;
    return match[1] === 'quality' ? qualitySession(season, week, split) : strengthEasySession(season, week, progression, split, Boolean(match[5]), { kind: match[4] as StrengthKind | undefined });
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
  | 'hard-friday'
  | 'hard-row'
  | 'no-club'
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
  /** The daily check says: no training today. */
  restToday?: boolean;
  notes: PlanNote[];
  /** Rules that changed the session. */
  applied: RuleId[];
  /** The split behind the paces. */
  twoKSplitSec: number;
  /** What recent rows and club sessions do to a hard erg or a strength day. */
  change?: DayChange;
  /** The two-hour evening is possible on this day, or chosen. */
  long?: 'offered' | 'chosen';
}

export interface DayChange extends Omit<QualityChange, 'kind'> {
  kind: QualityChange['kind'] | 'easy';
  /** Which of the easy trainings after a hard Friday this is. */
  easyNumber?: number;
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
  /** Known in the app; without it every week counts as done. */
  today?: ISODate;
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

export { readinessFor };

const QUALITY_ROLES = new Set(['quality', 'test', 'readiness-easy', 'easy', 'short']);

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

// --- After a hard row ---------------------------------------------------------

const FRIDAY = 5;
/** The easy trainings at home after a hard Friday: Tuesday and Thursday, for two weeks. */
export const EASY_TRAININGS = 4;
const EASY_DAYS = 14;

const isHardClub = (session: CompletedSession) => session.modality === 'club' && isHardFeel(session.feel);

export interface FridayBlock {
  friday: ISODate;
  /** In the easy weeks; otherwise `date` is in the normal week after them. */
  easy: boolean;
  /** First day after the easy weeks. */
  normalFrom: ISODate;
}

const NORMAL_ROLES = new Set<PlanRole>(['quality', 'strength-easy', 'test', 'short']);

/**
 * The hard Friday whose two easy weeks, or the normal week after them, hold
 * `date`. Hard Fridays in those three weeks start nothing. A normal week in
 * which nothing was done, for example through illness, moves on a week.
 */
export function fridayBlock(inputs: Pick<PlanInputs, 'sessions' | 'today'>, date: ISODate): FridayBlock | undefined {
  const { sessions, today } = inputs;
  const fridays = [...new Set(sessions.filter((session) => session.date < date && weekdayOf(session.date) === FRIDAY && isHardClub(session)).map((session) => session.date))].sort();
  const doneIn = (from: ISODate) => sessions.some((session) => session.date >= from && session.date < addDays(from, 7) && session.planRole !== undefined && NORMAL_ROLES.has(session.planRole));
  let start: ISODate | undefined;
  let normalFrom = '';
  /** Moves the normal week on until it was used, or until `until`. */
  const settle = (until: ISODate) => {
    while (today && addDays(normalFrom, 7) <= today && addDays(normalFrom, 7) <= until && !doneIn(normalFrom)) normalFrom = addDays(normalFrom, 7);
  };
  for (const friday of fridays) {
    if (start) settle(friday);
    if (start && friday < addDays(normalFrom, 7)) continue;
    start = friday;
    normalFrom = addDays(friday, EASY_DAYS);
  }
  if (!start) return undefined;
  settle(date);
  return date < addDays(normalFrom, 7) ? { friday: start, easy: daysBetween(start, date) < EASY_DAYS, normalFrom } : undefined;
}

/** The build week for a date: by the calendar, but the normal week after two easy ones is never the light week. */
export function cycleWeekOn(inputs: PlanInputs, date: ISODate): CycleWeek {
  const byCalendar = cycleWeekFor(date, inputs.prefs.plan.cycleStart);
  const block = fridayBlock(inputs, date);
  if (!block || block.easy) return byCalendar;
  const last = inputs.sessions
    .filter((session) => session.date < block.normalFrom && session.planRole === 'quality')
    .sort((a, b) => b.startedAtMs - a.startedAtMs)
    .map((session) => Number(/-w([1-3])/.exec(session.templateId ?? '')?.[1]))
    .find((week) => week > 0);
  if (last) return ((last % 3) + 1) as CycleWeek;
  return byCalendar === 4 ? 1 : byCalendar;
}

const isHomeRole = (role: DayRole) => role === 'quality' || role === 'strength-easy';

/** A hard row of one's own: an easy row that felt hard, or a hard erg that came out harder than planned. */
function isHardRow(session: CompletedSession): boolean {
  if (session.demo) return false;
  const verdict = judgeSession(session)?.verdict;
  if (session.plan) return verdict === 'too-hard' || (session.plan.type !== 'easy' && verdict === 'harder');
  // The feel of an unplanned strength session is not about rowing, and a test is planned to be all out.
  return session.modality === 'erg' && !session.test && isHardFeel(session.feel);
}

/** The hard row since the last strength day that turns this strength day into an easy row. */
export function hardRowBefore(inputs: PlanInputs, date: ISODate): ChangeReason | undefined {
  const recent = inputs.sessions.filter((session) => session.date >= addDays(date, -7) && session.date < date).sort((a, b) => b.startedAtMs - a.startedAtMs);
  const reasonFor = (session: CompletedSession): ChangeReason =>
    isHardClub(session) ? { code: 'club', date: session.date } : { code: judgeSession(session)?.verdict === 'harder' ? 'harder' : 'too-hard', date: session.date };
  const tuesday = recent.find((session) => session.date >= startOfWeek(date) && isHardRow(session));
  if (tuesday) return reasonFor(tuesday);
  // The normal week after two easy ones keeps its strength, also after a hard Sunday.
  if (fridayBlock(inputs, date)) return undefined;
  // Fridays have their own two easy weeks.
  const other = recent.find((session) => isHardRow(session) || (isHardClub(session) && weekdayOf(session.date) !== FRIDAY && session.date > addDays(date, -7)));
  // Never two strength trainings in a row.
  return other && !easyChangeOn(inputs, addDays(date, -7)) ? reasonFor(other) : undefined;
}

interface EasyChange {
  reasons: ChangeReason[];
  clubOnly: boolean;
  easyNumber?: number;
}

/** Each day looks back at the weeks before it, so days are worked out once. */
const easyChanges = new WeakMap<PlanInputs, Map<ISODate, EasyChange | undefined>>();

/** Why a planned hard erg or strength day becomes an easy row. */
export function easyChangeOn(inputs: PlanInputs, date: ISODate): EasyChange | undefined {
  const known = easyChanges.get(inputs) ?? new Map<ISODate, EasyChange | undefined>();
  easyChanges.set(inputs, known);
  if (!known.has(date)) known.set(date, findEasyChange(inputs, date));
  return known.get(date);
}

function findEasyChange(inputs: PlanInputs, date: ISODate): EasyChange | undefined {
  const role = roleForDay(inputs.prefs, weekdayOf(date));
  if (!isHomeRole(role)) return undefined;
  const block = fridayBlock(inputs, date);
  if (block?.easy) {
    let easyNumber = 0;
    for (let day = addDays(block.friday, 1); day <= date; day = addDays(day, 1)) if (isHomeRole(roleForDay(inputs.prefs, weekdayOf(day)))) easyNumber += 1;
    return { reasons: [{ code: 'friday', date: block.friday }], clubOnly: true, easyNumber };
  }
  if (role !== 'strength-easy') return undefined;
  const reason = hardRowBefore(inputs, date);
  return reason ? { reasons: [reason], clubOnly: reason.code === 'club' } : undefined;
}

/** What the plan puts on a quality day before recent rows are looked at. */
function qualityKind(inputs: PlanInputs, date: ISODate): 'test' | 'light' | 'hard' {
  const sinceTest = weeksSinceTest(inputs.tests, date);
  const light = cycleWeekOn(inputs, date) === 4;
  // The first normal week after two easy ones is a good moment too.
  const fresh = light || fridayBlock(inputs, date)?.easy === false;
  // An all-out test waits until the shoulders are fine.
  if (inputs.prefs.plan.shoulderWork && sinceTest !== undefined && !hardSundayBefore(inputs, date) && ((sinceTest >= 8 && fresh) || sinceTest >= 11)) return 'test';
  return light ? 'light' : 'hard';
}

/** What recent rows and club sessions do to the hard erg on `date`, if there is one. */
export function qualityChangeOn(inputs: PlanInputs, date: ISODate): (QualityChange & { kept: boolean }) | undefined {
  const { prefs, sessions } = inputs;
  if (weekdayOf(date) !== prefs.plan.qualityDay || qualityKind(inputs, date) !== 'hard' || !['normal', 'lighter'].includes(dayLoad(readinessFor(inputs.readiness, date), 'hard'))) return undefined;
  // The hard erg before this one, past easy and light weeks.
  let earlier = addDays(date, -7);
  while (daysBetween(earlier, date) < 35 && (easyChangeOn(inputs, earlier) || qualityKind(inputs, earlier) !== 'hard')) earlier = addDays(earlier, -7);
  const before = hardSundayBefore(inputs, date) && daysBetween(earlier, date) < 35 ? qualityChangeOn(inputs, earlier) : undefined;
  const lightBefore = before?.kind === 'light' && !before.kept && before.reasons.some((reason) => reason.code === 'sunday');
  const test = latestTest(inputs.tests);
  const patternShorter = changesSinceTest(prefs.adapt, test).some((change) => {
    if (!change.shorter || change.undone || change.date >= date || daysBetween(change.date, date) > 35) return false;
    // It counts for the first hard erg after it only.
    for (let day = addDays(date, -7); day > change.date; day = addDays(day, -7)) if (qualityKind(inputs, day) === 'hard') return false;
    return true;
  });
  // All rows since the test: strong rows stay strong after they made the paces faster.
  const votes = votesFor(sessions, { changes: [], keep: [] }, test, date);
  const change = qualityChange({ date, sessions, hardSunday: hardSundayBefore(inputs, date), votes, patternShorter, lightBefore, since: fridayBlock(inputs, date)?.normalFrom });
  return change ? { ...change, kept: prefs.adapt.keep.includes(date) } : undefined;
}

/** Sessions that may stand on any training day, and take each other's place. */
const EASY_ROLES = new Set<PlanRole>(['easy', 'readiness-easy']);
const ROLE_OF: Partial<Record<PlanRole, DayRole>> = { quality: 'quality', test: 'quality', 'strength-easy': 'strength-easy' };

/**
 * The workout a planned day should have now, when that differs from the one
 * stored with it. Undefined when it is up to date or not the plan's own.
 */
export function updatedTemplate(inputs: PlanInputs, item: Pick<ScheduledWorkout, 'date' | 'template'>): WorkoutTemplate | undefined {
  const stored = item.template.plan?.role;
  if (!stored) return undefined;
  const { role, template } = planDay(inputs, item.date);
  if (!template?.plan || template.id === item.template.id) return undefined;
  const easyNow = EASY_ROLES.has(template.plan.role);
  // A short version or a test only makes way for an easy row.
  if (stored === 'short' || stored === 'test') return easyNow ? template : undefined;
  if (EASY_ROLES.has(stored)) return item.template.id === 'plan-easy-30' && template.plan.role === 'easy' ? undefined : template;
  return ROLE_OF[stored] === role ? template : undefined;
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
  const days = daysBetween(reason.date, date);
  const day = reason.date === today ? 'today' : days > 7 ? `on Friday ${formatDayMonth(reason.date)}` : days === 7 ? `last ${name}` : `on ${name}`;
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
  if (change.easyNumber) return `${reason.charAt(0).toUpperCase()}${reason.slice(1)}, so the next ${EASY_TRAININGS} home trainings are easy rowing. This is number ${change.easyNumber}.`;
  const day = date === today ? 'today' : `${daysBetween(today, date) >= 7 ? 'next ' : ''}${weekdayName(weekdayOf(date))}`;
  if (change.kind === 'easy') return `${reason.charAt(0).toUpperCase()}${reason.slice(1)}, so ${day} is easy rowing without strength.`;
  const becomes = change.kind === 'light' ? `the light version: ${mainSetText(change.adapted)}` : mainSetText(change.adapted);
  return `${reason.charAt(0).toUpperCase()}${reason.slice(1)}, so ${day} becomes ${becomes}${change.kind === 'light' ? ',' : ''} instead of ${mainSetText(change.original)}.`;
}

function originalQuality(inputs: PlanInputs, date: ISODate, split: number): WorkoutTemplate {
  if (qualityKind(inputs, date) === 'test') return testSession(inputs.prefs.plan.testKind, split);
  return qualitySession(seasonFor(date), cycleWeekOn(inputs, date), split);
}

const byCheck = (template: WorkoutTemplate): WorkoutTemplate => (template.plan ? { ...template, plan: { ...template.plan, byCheck: true } } : template);

/** More than three weeks without strength: start again with fewer rounds. */
function strengthLongAgo(inputs: PlanInputs, date: ISODate): boolean {
  // Further ahead, the trainings in between are still to come.
  if (inputs.today && daysBetween(inputs.today, date) > 7) return false;
  const last = inputs.sessions.filter((session) => session.modality === 'calisthenics' && session.date < date).reduce((latest, session) => (session.date > latest ? session.date : latest), '');
  return last !== '' && daysBetween(last, date) > 21;
}

/** An illness that is not over yet says something about the coming week, not about later. */
function healthFor(inputs: PlanInputs, date: ISODate): Health | undefined {
  const health = healthOn(inputs.readiness, inputs.sessions, date);
  const { today } = inputs;
  if (!health || !today || date <= today) return health;
  if (health.phase === 'ill') return daysBetween(today, date) <= 7 ? health : undefined;
  if (health.phase === 'rest') return health;
  // The easy sessions still to come before this day.
  let coming = inputs.sessions.filter((session) => session.date >= (health.trainFrom ?? '') && session.date <= today).length;
  for (let day = addDays(today, 1); day < date; day = addDays(day, 1)) if (day >= (health.trainFrom ?? '') && roleForDay(inputs.prefs, weekdayOf(day)) !== 'rest') coming += 1;
  return coming < health.easySessions ? health : undefined;
}

export function restText(health: Health | undefined): string {
  if (health?.phase === 'rest' && health.trainFrom) return `No training until ${formatDayMonth(health.trainFrom)}. After that you start with ${health.easySessions === 1 ? 'one easy session' : `${health.easySessions} easy sessions`}.`;
  if (health?.illness === 'chestPain') return 'No training until your GP says it is fine.';
  return 'No training today.';
}

const KIND_OF_ID = /^plan-strength-[a-z]+-w\d-(legs|return|floor|body|db)/;

/** Which strength day fits: legs only, the first one with the shoulders again, or the whole circuit. */
function strengthVersion(inputs: PlanInputs, date: ISODate): Pick<StrengthToday, 'kind' | 'first'> {
  const { prefs, sessions } = inputs;
  if (!prefs.plan.shoulderWork) return { kind: 'legs' };
  const kinds = sessions
    .filter((session) => session.date < date)
    // The list is newest first, also for two in the same minute.
    .reverse()
    .sort((a, b) => a.startedAtMs - b.startedAtMs)
    .flatMap((session) => KIND_OF_ID.exec(session.templateId ?? '')?.[1] ?? []);
  if (kinds.length === 0 || kinds.at(-1) === 'legs') return { kind: 'return' };
  if (kinds.at(-1) === 'return') return { kind: 'floor' };
  if (!prefs.equipment.includes('dumbbells')) return { kind: 'body' };
  if (kinds.includes('db')) return { kind: 'db' };
  // New exercises make you sore: not in the week of a race or a test.
  const monday = startOfWeek(date);
  const race = [...(inputs.raceDates ?? [])].some((day) => startOfWeek(day) === monday);
  return race || qualityKind(inputs, qualityDateOfWeek(prefs, date)) === 'test' ? { kind: 'body' } : { kind: 'db', first: true };
}

/** The version for a short free slot, or undefined when the workout is short already. */
export function shortVersion(inputs: PlanInputs, plan: DayPlan): WorkoutTemplate | undefined {
  const { template, twoKSplitSec: split } = plan;
  if (template?.plan?.role === 'easy') return plan.role === 'club' ? undefined : easySession(30, split);
  // Two hours or not at all: the normal Thursday is one tap away.
  if (plan.long === 'chosen') return undefined;
  if (template?.plan?.role === 'strength-easy') {
    const ready = readinessFor(inputs.readiness, plan.date);
    return strengthEasySession(plan.season, plan.cycleWeek, inputs.progression, split, true, { sore: soreAreas(ready, 2), lighter: dayLoad(ready, 'strength') === 'lighter', gap: strengthLongAgo(inputs, plan.date), ...strengthVersion(inputs, plan.date) });
  }
  return template?.intensity === 'hard' || template?.intensity === 'max' ? shortQualitySession(plan.season, split) : undefined;
}

export function planDay(inputs: PlanInputs, date: ISODate): DayPlan {
  const { prefs } = inputs;
  const weekday = weekdayOf(date);
  const season = seasonFor(date);
  const cycleWeek = cycleWeekOn(inputs, date);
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
  const atHome = role === 'club' && ready?.noClub === true;
  const change = easyChangeOn(inputs, date);
  const kept = prefs.adapt.keep.includes(date);
  const easyDay = atHome || (change !== undefined && !kept);
  const load: DayLoad = dayLoad(ready, easyDay ? 'easy' : role === 'strength-easy' ? 'strength' : 'hard');

  const health = healthFor(inputs, date);
  const resting = load === 'rest' || health?.phase === 'ill' || health?.phase === 'rest';

  if (role === 'club' && !atHome) {
    // The app cannot change club rowing, so it says what to do with it.
    if (resting) notes.push({ rule: 'readiness', tone: 'warning', text: 'Skip club rowing. Rest, with no erg at home instead.' });
    else if (load !== 'normal' || health) notes.push({ rule: 'readiness', tone: 'warning', text: 'Tell your coach that you are not fully fresh, and row easy today.' });
    return base;
  }
  if (isHomeRole(role) || atHome) {
    if (resting) {
      base.restToday = true;
      applied.push('ill');
      notes.push({ rule: 'ill', tone: 'warning', text: restText(health) });
      return base;
    }
    if (load === 'easy' || health) {
      base.template = readinessEasySession(split);
      applied.push('readiness');
      const instead = easyDay ? 'keep it to 30 easy minutes' : role === 'quality' ? 'the hard erg becomes 30 minutes of easy rowing' : 'strength becomes 30 minutes of easy rowing';
      const why = health ? 'You are just back from being ill' : 'Not fully fresh today';
      notes.push({ rule: 'readiness', tone: 'warning', text: `${why}, so ${instead}. Stop if it feels worse.` });
      return base;
    }
    if (atHome) {
      base.template = ready.shortErg ? briskSession(split) : easySession(60, split);
      applied.push('no-club');
      return base;
    }
  }

  if (change) {
    const original = role === 'quality' ? originalQuality(inputs, date, split) : strengthEasySession(season, cycleWeek, inputs.progression, split, false, strengthVersion(inputs, date));
    const adapted = easySession(45, split);
    base.change = { ...change, kind: 'easy', kept, original, adapted };
    if (!kept) {
      base.template = adapted;
      applied.push(change.easyNumber ? 'hard-friday' : 'hard-row');
      return base;
    }
  }

  if (role === 'quality') {
    const sinceTest = weeksSinceTest(inputs.tests, date);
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
      const rows = change ? undefined : qualityChangeOn(inputs, date);
      if (rows) {
        const light = qualitySession(season, 4, split);
        const adapted = rows.kind === 'shorter' ? shortenWorkout(original, split) : { ...light, plan: { role: 'quality' as const, ...light.plan, change: 'light' as const } };
        base.change = { ...rows, original, adapted };
        if (!rows.kept) {
          base.template = adapted;
          applied.push(rows.reasons.some((reason) => reason.code === 'sunday') ? 'hard-sunday' : 'adapted');
        }
      }
    }
    if (load === 'lighter' && base.template.plan?.role === 'test') {
      base.template = readinessEasySession(split);
      applied.push('readiness');
      notes.length = 0;
      notes.push({ rule: 'readiness', tone: 'warning', text: 'Not fully fresh today, so the test becomes 30 minutes of easy rowing. A test only says something on a good day.' });
      return base;
    }
    if (load === 'lighter' && base.template.intensity === 'hard') {
      if (!base.template.plan?.change) base.template = shortenWorkout(base.template, split);
      base.template = byCheck(base.template);
      applied.push('readiness');
      notes.push({ rule: 'readiness', tone: 'info', text: 'A few things are off today, so the hard pieces are a little shorter. Stop after the warm-up if it feels wrong.' });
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
    const sore = soreAreas(ready, 2);
    const longAgo = strengthLongAgo(inputs, date);
    const version = strengthVersion(inputs, date);
    // Two hours only on a day without a reason to do less.
    const race = [0, 1, 2, 3].some((offset) => inputs.raceDates?.has(addDays(date, offset)));
    if (load === 'normal' && !sore.length && cycleWeek !== 4 && !race) base.long = ready?.longEvening ? 'chosen' : 'offered';
    else if (ready?.longEvening) notes.push({ rule: 'readiness', tone: 'info', text: 'No two-hour evening today: this day should be lighter, so it is the normal Thursday.' });
    if (base.long === 'chosen') {
      base.template = longEveningSession(split);
      return base;
    }
    base.template = strengthEasySession(season, cycleWeek, inputs.progression, split, false, { sore, lighter: load === 'lighter', gap: longAgo, ...version });
    if (sore.length || load === 'lighter') base.template = byCheck(base.template);
    if (new Set(base.template.blocks.flatMap((block) => block.steps.flatMap((step) => step.exerciseId ?? []))).size < 2) base.template = readinessEasySession(split);
    if (sore.length || load === 'lighter') {
      applied.push('readiness');
      const text = [
        sore.length ? `Very sore ${areaText(sore)}, so those exercises are left out.` : '',
        load === 'lighter' ? 'A few things are off today, so there are fewer rounds.' : '',
      ];
      notes.push({ rule: 'readiness', tone: 'info', text: text.filter(Boolean).join(' ') });
    }
    if (longAgo) notes.push({ rule: 'progression', tone: 'info', text: `Your last strength training was more than three weeks ago, so start with 2 rounds.${version.kind === 'db' ? ' After more than six weeks, take one weight step less.' : ''}` });
    if (version.kind === 'return') notes.push({ rule: 'progression', tone: 'info', text: 'First time with push-ups and rows again: 2 rounds of the easiest version. If your shoulder hurts today or tomorrow, turn shoulder exercises off again in Settings.' });
    if (version.kind === 'floor') notes.push({ rule: 'progression', tone: 'info', text: 'Normal push-ups and table rows today. If your shoulder hurts today or tomorrow, turn shoulder exercises off again in Settings.' });
    if (version.first) notes.push({ rule: 'progression', tone: 'info', text: 'First time with dumbbells: 2 rounds, and stop with at least 4 reps left. Could you have done 6 or more extra? Take one step more in the next round.' });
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
