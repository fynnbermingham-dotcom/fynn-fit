/**
 * Compares what was rowed with what was planned, and says what that means for
 * the next workouts.
 *
 * - One harder row makes the next hard erg a little shorter.
 * - Faster paces come only when it keeps happening; the same rule works the
 *   other way round for rows that keep coming out easier.
 * - Days and types of workout never change, only pace, length and pieces.
 *
 * Pure functions: `plan.ts` applies them to a day, the store keeps the result.
 */
import { addDays, daysBetween, weekdayOf } from './dates';
import { isEasyZone, isPlausibleSplit, splitFromTime, wattsFromSplit, zonePace } from './paces';
import type {
  CompletedSession,
  ErgResult,
  Feel,
  ISODate,
  PlanAdaptation,
  PlanChange,
  PlannedWork,
  TestResult,
  WorkoutStep,
  WorkoutTemplate,
} from './types';
import { templateDurationSec } from './workout';

/** Day-to-day noise: a split counts as different when its power is this far outside the planned range. */
export const POWER_MARGIN = 0.03;
/** Paces move at most this far from the last test, in seconds per 500 m. */
export const MAX_PACE_SHIFT = 3;
/** Votes older than this say little about today. */
const VOTE_DAYS = 28;
const VOTE_COUNT = 6;

const FEEL_LEVEL: Record<Feel, number> = { easy: 1, moderate: 2, hard: 3, race: 4 };

export const isHardFeel = (feel: Feel | undefined): boolean => feel === 'hard' || feel === 'race';

// ---------------------------------------------------------------------------
// What was planned
// ---------------------------------------------------------------------------

/** The part of a workout to compare with: the hard pieces, or the easy row when there are none. */
export function plannedWork(template: WorkoutTemplate, twoKSplitSec: number): PlannedWork | undefined {
  if (template.source !== 'plan' || !template.plan || template.plan.role === 'test' || template.plan.role === 'walk') return undefined;
  const pieces: { step: WorkoutStep; rounds: number }[] = template.blocks.flatMap((block) =>
    block.steps.filter((step) => step.kind === 'work' && step.target?.zone).map((step) => ({ step, rounds: block.rounds })),
  );
  const easy = pieces.find((piece) => piece.step.target?.zone && isEasyZone(piece.step.target.zone) && piece.rounds === 1);
  const main = easy ?? pieces[0];
  const zone = main?.step.target?.zone;
  if (!main || !zone) return undefined;
  const { fast, slow } = zonePace(twoKSplitSec, zone, main.step.target?.paceOffsetSec ?? 0);
  // Easy rowing in parts counts as one long row.
  const parts = isEasyZone(zone) ? main.rounds : 1;
  return {
    type: isEasyZone(zone) ? 'easy' : (zone as PlannedWork['type']),
    fast,
    slow,
    pieces: main.rounds / parts,
    pieceSec: main.step.durationSec && main.step.durationSec * parts,
    pieceMeters: main.step.distanceM,
    // Light weeks, easy weeks and changes by the daily check say nothing about fitness.
    counts: template.plan.role !== 'readiness-easy' && template.plan.role !== 'easy' && !template.plan.light && !template.plan.byCheck,
    shortened: template.plan.change === 'shorter' || undefined,
  };
}

// ---------------------------------------------------------------------------
// Judging one row
// ---------------------------------------------------------------------------

export type Verdict = 'unwell' | 'not-judged' | 'too-hard' | 'harder' | 'easier' | 'as-planned';

export interface Judgement {
  verdict: Verdict;
  /** 1: ready for more. -1: too much. 0: says nothing about the paces. */
  vote: -1 | 0 | 1;
  tooHard: boolean;
  /** The split that was compared, when it was filled in. */
  splitSec?: number;
  watts?: number;
  /** Rowed length as a part of the planned length. */
  ratio?: number;
}

/** Rowed length as a part of the planned length, or undefined when it was not filled in. */
export function lengthRatio(plan: PlannedWork, erg: ErgResult | undefined): number | undefined {
  if (plan.type !== 'easy') return erg?.piecesDone !== undefined ? erg.piecesDone / plan.pieces : undefined;
  if (plan.pieceSec && erg?.timeSec) return erg.timeSec / plan.pieceSec;
  return undefined;
}

/** True when a row stopped well before its planned length, so the reason matters. */
export const isShort = (ratio: number | undefined): boolean => ratio !== undefined && ratio < 0.85;

export function judge(plan: PlannedWork, erg: ErgResult | undefined, feel: Feel | undefined): Judgement {
  const hard = plan.type !== 'easy';
  const typed = hard ? erg?.hardSplitSec : erg?.meters && erg.timeSec ? splitFromTime(erg.timeSec, erg.meters) : undefined;
  const splitSec = typed && isPlausibleSplit(typed) ? typed : undefined;
  const watts = splitSec ? wattsFromSplit(splitSec) : undefined;
  const ratio = lengthRatio(plan, erg);
  const stop = isShort(ratio) ? erg?.stop : undefined;
  const base = { splitSec, watts, ratio };
  if (stop === 'unwell') return { ...base, verdict: 'unwell', vote: 0, tooHard: false };
  if (!splitSec && !feel && ratio === undefined) return { ...base, verdict: 'not-judged', vote: 0, tooHard: false };

  const level = feel ? FEEL_LEVEL[feel] : 0;
  const faster = watts !== undefined && watts > wattsFromSplit(plan.fast) * (1 + POWER_MARGIN);
  const slower = watts !== undefined && watts < wattsFromSplit(plan.slow) * (1 - POWER_MARGIN);
  // Race pace may be all out; other hard pieces may be hard; easy rows may not.
  const feltTooHard = plan.type === 'race' ? false : hard ? level === 4 : level >= 3;
  const tooHard = stop === 'hard' || feltTooHard;
  const short = isShort(ratio);
  const long = !hard && ratio !== undefined && ratio > 1.15;

  let verdict: Verdict = 'as-planned';
  if (tooHard) verdict = 'too-hard';
  else if (faster) verdict = 'harder';
  else if (slower) verdict = 'easier';
  else if (long) verdict = 'harder';
  else if (short && stop !== 'time') verdict = 'easier';

  let vote: Judgement['vote'] = 0;
  if (plan.counts) {
    const comfortable = level > 0 && level <= (plan.type === 'race' ? 4 : hard ? 3 : 1);
    if (faster && !short && !tooHard && comfortable) vote = 1;
    else if (verdict === 'easier' || (verdict === 'too-hard' && !faster)) vote = -1;
  }
  // A shortened workout rowed a bit harder is no reason to shorten the next one too.
  if (plan.shortened && verdict === 'harder') verdict = 'as-planned';
  return { ...base, verdict, vote, tooHard };
}

export function judgeSession(session: CompletedSession): Judgement | undefined {
  return session.plan && !session.demo ? judge(session.plan, session.erg, session.feel) : undefined;
}

// ---------------------------------------------------------------------------
// Patterns: does it keep happening?
// ---------------------------------------------------------------------------

const testStamp = (test: TestResult | undefined): string => test?.createdAt ?? test?.date ?? '';

/** The changes made since the last test; a new test starts again from its result. */
export function changesSinceTest(adapt: PlanAdaptation, test: TestResult | undefined): PlanChange[] {
  const since = testStamp(test);
  return adapt.changes.filter((change) => change.at > since);
}

/** Seconds per 500 m to add to the tested paces. Negative is faster. */
export function paceShift(adapt: PlanAdaptation, test: TestResult | undefined): number {
  const sum = changesSinceTest(adapt, test).reduce((total, change) => total + (change.undone ? 0 : change.pace), 0);
  return Math.max(-MAX_PACE_SHIFT, Math.min(MAX_PACE_SHIFT, sum));
}

export interface Vote {
  vote: -1 | 0 | 1;
  /** A hard erg, not an easy row. */
  hard: boolean;
  date: ISODate;
}

/**
 * The judged rows since the last test or change, oldest first. With `before`,
 * only what was known by that day.
 */
export function votesFor(sessions: readonly CompletedSession[], adapt: PlanAdaptation, test: TestResult | undefined, before?: ISODate): Vote[] {
  const changes = changesSinceTest(adapt, test).filter((change) => !before || change.date < before);
  const since = changes.reduce((latest, change) => (change.at > latest ? change.at : latest), testStamp(test));
  return sessions
    .filter((session) => session.createdAt > since && (!test || session.date >= test.date) && (!before || session.date < before))
    .sort((a, b) => a.startedAtMs - b.startedAtMs)
    .flatMap((session) => {
      const result = judgeSession(session);
      if (!result || !session.plan || result.verdict === 'not-judged') return [];
      return [{ vote: result.vote, hard: session.plan.type !== 'easy', date: session.date }];
    });
}

export type PatternResult = { pace: -1 | 0 | 1; shorter: boolean; suggest?: 'easy-week' } | { suggest: 'test' };

/** Three rows in the same direction, out of the last six, and none the other way. */
export function findPattern(votes: readonly Vote[], today: ISODate, shift: number): PatternResult | undefined {
  const recent = votes.filter((item) => daysBetween(item.date, today) <= VOTE_DAYS).slice(-VOTE_COUNT);
  const up = recent.filter((item) => item.vote > 0);
  const down = recent.filter((item) => item.vote < 0);
  if (up.length >= 3 && down.length === 0 && up.some((item) => item.hard)) {
    return shift <= -MAX_PACE_SHIFT ? { suggest: 'test' } : { pace: -1, shorter: false };
  }
  if (down.length >= 3 && up.length === 0) {
    const pace = down.some((item) => item.hard) ? 1 : 0;
    if (pace && shift >= MAX_PACE_SHIFT) return { pace: 0, shorter: false, suggest: 'easy-week' };
    return { pace, shorter: true };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// The next hard erg
// ---------------------------------------------------------------------------

export type ChangeReason = { code: 'harder' | 'too-hard' | 'friday' | 'sunday' | 'club'; date: ISODate } | { code: 'pattern' };

export interface QualityChange {
  kind: 'shorter' | 'light';
  reasons: ChangeReason[];
  /** Only club sessions caused it. */
  clubOnly: boolean;
}

export interface QualityContext {
  date: ISODate;
  sessions: readonly CompletedSession[];
  hardSunday?: ISODate;
  votes: readonly Vote[];
  patternShorter: boolean;
  /** The hard erg before this one was already light because of a hard Sunday. */
  lightBefore: boolean;
  /** Rows before this day belong to the easy weeks and are left out. */
  since?: ISODate;
}

/** What the last seven days mean for a hard erg on `date`. */
export function qualityChange({ date, sessions, hardSunday, votes, patternShorter, lightBefore, since }: QualityContext): QualityChange | undefined {
  const weekAgo = addDays(date, -7);
  const recent = sessions.filter((session) => session.date >= weekAgo && (!since || session.date >= since) && session.date < date).sort((a, b) => b.startedAtMs - a.startedAtMs);
  const judged = recent.map((session) => ({ date: session.date, verdict: judgeSession(session)?.verdict }));
  const tooHard = judged.find((item) => item.verdict === 'too-hard');
  const harder = judged.find((item) => item.verdict === 'harder');
  const lastTwo = votes.slice(-2);
  // Two strong rows in a row: the body copes, so harder rows alone cut nothing.
  const fitter = lastTwo.length === 2 && lastTwo.every((item) => item.vote > 0);
  const row: ChangeReason | undefined = tooHard ? { code: 'too-hard', date: tooHard.date } : harder && !fitter ? { code: 'harder', date: harder.date } : undefined;
  // Last week's club session on the same weekday as `date` belongs to the week before.
  // A hard Friday has its own rule: two easy weeks, then a normal one (`fridayBlock` in plan.ts).
  const club = recent.find((session) => session.date > weekAgo && weekdayOf(session.date) !== 5 && session.modality === 'club' && isHardFeel(session.feel) && session.date !== hardSunday);

  if (hardSunday && lightBefore && !row) return { kind: 'shorter', reasons: [{ code: 'sunday', date: hardSunday }], clubOnly: true };
  if (hardSunday || (club && row)) {
    const reasons: ChangeReason[] = [];
    if (hardSunday) reasons.push({ code: 'sunday', date: hardSunday });
    else if (club) reasons.push({ code: 'club', date: club.date });
    if (row) reasons.push(row);
    return { kind: 'light', reasons, clubOnly: !row };
  }
  if (row) return { kind: 'shorter', reasons: [row], clubOnly: false };
  if (patternShorter) return { kind: 'shorter', reasons: [{ code: 'pattern' }], clubOnly: false };
  if (club) return { kind: 'shorter', reasons: [{ code: 'club', date: club.date }], clubOnly: true };
  return undefined;
}

/**
 * The same hard workout, a little shorter: one minute off each threshold
 * piece, one interval fewer, or 800 instead of 1000 metres. The pace, the
 * warm-up and the cool-down stay.
 */
export function shortenWorkout(template: WorkoutTemplate, twoKSplitSec: number): WorkoutTemplate {
  let summary = template.summary;
  const blocks = template.blocks.map((block) => {
    const [step] = block.steps;
    if (!step || step.kind !== 'work' || !step.target?.zone || isEasyZone(step.target.zone)) return block;
    if (step.target.zone === 'threshold' && step.durationSec) {
      const minutes = step.durationSec / 60;
      summary = summary.replace(`× ${minutes}′`, `× ${minutes - 1}′`);
      return { ...block, steps: [{ ...step, durationSec: step.durationSec - 60 }] };
    }
    if (step.distanceM === 1000) {
      summary = summary.replace('1000 m', '800 m');
      return { ...block, steps: [{ ...step, distanceM: 800, label: step.label.replace('1000 m', '800 m') }] };
    }
    summary = summary.replace(`${block.rounds} ×`, `${block.rounds - 1} ×`);
    return { ...block, rounds: block.rounds - 1 };
  });
  return {
    ...template,
    id: `${template.id}-shorter`,
    summary,
    blocks,
    durationMin: Math.round(templateDurationSec({ blocks }, twoKSplitSec) / 60),
    plan: template.plan ? { ...template.plan, change: 'shorter' } : undefined,
  };
}
