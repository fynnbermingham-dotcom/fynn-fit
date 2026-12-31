/**
 * The strength exercises of the Thursday circuit. Exercises without weights
 * have easier and harder variations, and the app uses the variation stored on
 * the device, or the start level. Exercises with dumbbells have one variation
 * and a weight, stored in the same place in kilograms.
 */
import type { Equipment, MuscleGroup, Progression } from './types';

export interface ExerciseLevel {
  name: string;
  /** Rep range such as "15-20"; absent for holds. */
  reps?: string;
  /** Hold time in seconds. */
  holdSec?: number;
  perSide?: boolean;
  cue: string;
  equipment?: Equipment[];
}

export interface ExerciseLadder {
  id: string;
  name: string;
  muscles: MuscleGroup[];
  levels: ExerciseLevel[];
  /** Level used before anything is logged. */
  startLevel: number;
  /** The mistakes to watch for. */
  avoid: string;
  /** What to do when it is too hard today. */
  easier: string;
  /** Only for exercises with dumbbells. */
  weight?: { startKg: number; perHand?: boolean };
}

export const LADDERS: Record<string, ExerciseLadder> = {
  push: {
    id: 'push',
    name: 'Push-ups',
    muscles: ['chest', 'shoulders', 'arms', 'core'],
    startLevel: 1,
    avoid: 'Elbows wide or a sagging back. Stop if your shoulder hurts.',
    easier: 'Hands on a table or against the wall.',
    levels: [
      { name: 'Push-ups', reps: '15-20', cue: 'Body in one straight line; chest to a fist above the floor.' },
      { name: 'Feet-raised push-ups', reps: '12-15', cue: 'Feet on a chair, hips level, elbows at about 45°.', equipment: ['chair'] },
      { name: 'Archer push-ups', reps: '6-8', perSide: true, cue: 'Wide hands; lower towards one hand while the other arm stays long.' },
      { name: 'Feet-raised archer push-ups', reps: '6-8', perSide: true, cue: 'Feet on a chair; slow and controlled.', equipment: ['chair'] },
    ],
  },
  row: {
    id: 'row',
    name: 'Rows',
    muscles: ['back', 'arms', 'shoulders'],
    startLevel: 2,
    avoid: 'Shoulders up to your ears, or jerking yourself up.',
    easier: 'Bend your knees, or pull a band instead.',
    levels: [
      { name: 'Band rows', reps: '10-12', cue: 'Anchor the band at chest height; squeeze the shoulder blades and hold 1 s.', equipment: ['bands'] },
      { name: 'Table rows, knees bent', reps: '10-12', cue: 'Under a sturdy table, pull your chest to the edge.', equipment: ['table'] },
      { name: 'Table rows, legs straight', reps: '10-12', cue: 'A heavy table that can’t tip; test it first. Body straight, pause at the top.', equipment: ['table'] },
      { name: 'Feet-raised table rows', reps: '8-12', cue: 'Heels on a chair; 2 s down.', equipment: ['table', 'chair'] },
    ],
  },
  'split-squat': {
    id: 'split-squat',
    name: 'Split squats',
    muscles: ['legs', 'glutes'],
    startLevel: 1,
    avoid: 'The front knee falling inwards, or going deeper than you can control.',
    easier: 'Reverse lunges with small steps and a hand on the wall.',
    levels: [
      { name: 'Split squats', reps: '10-12', perSide: true, cue: 'Long stance; back knee lightly to the floor.' },
      { name: 'Rear-foot-elevated split squats', reps: '8-12', perSide: true, cue: 'Chair against the wall. Front foot flat, knee over your toes.', equipment: ['chair'] },
      { name: 'Rear-foot-elevated split squats with band', reps: '8-12', perSide: true, cue: 'Stand on the band, handles at the shoulders.', equipment: ['chair', 'bands'] },
      { name: 'Slow rear-foot-elevated split squats with band', reps: '8-10', perSide: true, cue: '3 seconds down, 1 second pause.', equipment: ['chair', 'bands'] },
    ],
  },
  hinge: {
    id: 'hinge',
    name: 'Hip hinge',
    muscles: ['glutes', 'legs', 'back'],
    startLevel: 1,
    avoid: 'A round back, or reaching for the floor.',
    easier: 'The toes of your back foot on the floor.',
    levels: [
      { name: 'Band good-mornings', reps: '10-12', cue: 'Band under the feet and behind the neck; push the hips back, flat back.', equipment: ['bands'] },
      { name: 'Single-leg Romanian deadlifts', reps: '10', perSide: true, cue: 'Fingertips on the wall, hips level, back long.' },
      { name: 'Single-leg Romanian deadlifts with band', reps: '10', perSide: true, cue: 'Stand on the band with the working foot.', equipment: ['bands'] },
    ],
  },
  'pull-apart': {
    id: 'pull-apart',
    name: 'Band pull-aparts',
    muscles: ['shoulders', 'back'],
    startLevel: 0,
    avoid: 'Shoulders up to your ears, or leaning back.',
    easier: 'Hands wider apart on the band.',
    levels: [
      { name: 'Band pull-aparts', reps: '15', cue: 'Arms straight; pull the band to your chest.', equipment: ['bands'] },
      { name: 'Band pull-aparts, lighter grip', reps: '15-20', cue: 'Hands closer together on the band for more tension.', equipment: ['bands'] },
    ],
  },
  'side-plank': {
    id: 'side-plank',
    name: 'Side plank',
    muscles: ['core'],
    startLevel: 0,
    avoid: 'Hips dropping, or holding your breath.',
    easier: 'Knees on the floor.',
    levels: [
      { name: 'Side plank', holdSec: 30, perSide: true, cue: 'Elbow under the shoulder; hips high.' },
      { name: 'Side plank', holdSec: 40, perSide: true, cue: 'Elbow under the shoulder; hips high.' },
      { name: 'Side plank', holdSec: 45, perSide: true, cue: 'Elbow under the shoulder; hips high.' },
      { name: 'Side plank with leg raise', holdSec: 30, perSide: true, cue: 'Lift the top leg and hold it.' },
    ],
  },
  'calf-raise': {
    id: 'calf-raise',
    name: 'Calf raises',
    muscles: ['legs'],
    startLevel: 0,
    avoid: 'Bouncing, or rolling onto the outside of your foot.',
    easier: 'On both legs.',
    levels: [{ name: 'Calf raises on one leg', reps: '12-15', perSide: true, cue: 'Hand on the wall; pause at the top, lower slowly.' }],
  },
  'push-easy': {
    id: 'push-easy',
    name: 'Easy push-ups',
    muscles: ['chest', 'shoulders', 'arms', 'core'],
    startLevel: 0,
    avoid: 'Going on when your shoulder feels it.',
    easier: 'Hands against the wall.',
    levels: [{ name: 'Push-ups, hands on a table', reps: '10-12', cue: 'One straight line, elbows not wide. Stop with at least 4 reps left.', equipment: ['table'] }],
  },
  'push-floor': {
    id: 'push-floor',
    name: 'Push-ups',
    muscles: ['chest', 'shoulders', 'arms', 'core'],
    startLevel: 0,
    avoid: 'Going on when your shoulder feels it.',
    easier: 'Hands on a table.',
    levels: [{ name: 'Push-ups', reps: '15-20', cue: 'One straight line, elbows not wide.' }],
  },
  'row-easy': {
    id: 'row-easy',
    name: 'Easy rows',
    muscles: ['back', 'arms', 'shoulders'],
    startLevel: 0,
    avoid: 'Going on when your shoulder feels it, or shoulders up to your ears.',
    easier: 'Pull a band instead.',
    levels: [{ name: 'Table rows, knees bent', reps: '8-10', cue: 'A heavy table that can’t tip; test it first. Stop with at least 4 reps left.', equipment: ['table'] }],
  },
  'dead-bug': {
    id: 'dead-bug',
    name: 'Dead bug',
    muscles: ['core'],
    startLevel: 0,
    avoid: 'Your lower back coming off the floor, or holding your breath.',
    easier: 'Slide your heel over the floor.',
    levels: [{ name: 'Dead bug, arms on the floor', reps: '8', perSide: true, cue: 'On your back, knees above your hips; lower one heel to the floor and bring it back.' }],
  },
  'db-split-squat': {
    id: 'db-split-squat',
    name: 'Split squats with a dumbbell',
    muscles: ['legs', 'glutes'],
    startLevel: 0,
    avoid: 'The front knee falling inwards, the front heel coming up or forcing the depth.',
    easier: 'The same without a dumbbell, or reverse lunges.',
    weight: { startKg: 8 },
    levels: [{ name: 'Split squats with a dumbbell', reps: '8-12', perSide: true, cue: 'Hold one dumbbell. Rear foot on a chair against the wall, front foot flat, knee over your toes.', equipment: ['dumbbells', 'chair'] }],
  },
  rdl: {
    id: 'rdl',
    name: 'Romanian deadlifts',
    muscles: ['glutes', 'legs', 'back'],
    startLevel: 0,
    avoid: 'A round back, squatting, or reaching for the floor.',
    easier: 'The same movement without dumbbells, and less far down.',
    weight: { startKg: 10, perHand: true },
    levels: [{ name: 'Romanian deadlifts', reps: '8-12', cue: 'Hips back, weights close to your legs, back long. Stop the set when you can’t keep that shape.', equipment: ['dumbbells'] }],
  },
  'db-row': {
    id: 'db-row',
    name: 'One-arm rows',
    muscles: ['back', 'arms', 'shoulders'],
    startLevel: 0,
    avoid: 'Twisting your body, shoulders up to your ears or jerking the weight.',
    easier: 'A lighter dumbbell and a shorter movement.',
    weight: { startKg: 8 },
    levels: [{ name: 'One-arm dumbbell rows', reps: '8-12', perSide: true, cue: 'One hand on a sturdy table; pull to your lower ribs, lower slowly.', equipment: ['dumbbells', 'table'] }],
  },
};

/**
 * The versions of a strength day. 'legs' leaves the shoulders alone: nothing to
 * push, pull, lean on or hold, so no dumbbells either. After it, 'return' and
 * 'floor' build pushing and pulling up again in two steps.
 */
export type StrengthKind = 'legs' | 'return' | 'floor' | 'body' | 'db';

interface StrengthDay {
  /** The parts of the circuit; `rounds` when that is fixed. */
  parts: readonly { title: string; exercises: readonly string[]; rounds?: number }[];
  finisher: readonly string[];
  finisherRounds: 1 | 2;
  /** All easy rowing, with the warm-up. */
  ergMin: number;
}

export const STRENGTH_DAY: Record<StrengthKind, StrengthDay> = {
  legs: { parts: [{ title: 'Strength circuit', exercises: ['split-squat', 'hinge'] }], finisher: ['dead-bug', 'calf-raise'], finisherRounds: 2, ergMin: 30 },
  return: { parts: [{ title: 'Strength circuit', exercises: ['push-easy', 'row-easy', 'split-squat', 'hinge'], rounds: 2 }], finisher: ['dead-bug', 'calf-raise'], finisherRounds: 1, ergMin: 30 },
  floor: { parts: [{ title: 'Strength circuit', exercises: ['push-floor', 'row', 'split-squat', 'hinge'] }], finisher: ['side-plank', 'pull-apart'], finisherRounds: 1, ergMin: 25 },
  body: { parts: [{ title: 'Strength circuit', exercises: ['push', 'row', 'split-squat', 'hinge'] }], finisher: ['side-plank', 'pull-apart'], finisherRounds: 1, ergMin: 25 },
  // Two parts, so the weights on the dumbbells change once.
  db: {
    parts: [
      { title: 'Strength, part 1', exercises: ['rdl', 'push'], rounds: 2 },
      { title: 'Strength, part 2', exercises: ['db-split-squat', 'db-row'] },
    ],
    finisher: ['side-plank', 'pull-apart'],
    finisherRounds: 1,
    ergMin: 25,
  },
};

export function ladderLevel(ladderId: string, progression: Progression): { level: number; info: ExerciseLevel } | undefined {
  const ladder = LADDERS[ladderId];
  if (!ladder) return undefined;
  const raw = progression[ladderId] ?? ladder.startLevel;
  const level = Math.max(0, Math.min(ladder.levels.length - 1, Math.round(raw)));
  const info = ladder.levels[level];
  return info ? { level, info } : undefined;
}

/** The upper end of a rep range: "15-20" → 20, "10" → 10. */
export function topOfRange(reps: string | undefined): number {
  if (!reps) return 0;
  const numbers = reps.match(/\d+/g)?.map(Number) ?? [];
  return numbers.length ? Math.max(...numbers) : 0;
}

// --- Weights ----------------------------------------------------------------

/** How many more reps were possible at the end of the last set. */
export type RepsLeft = '0-1' | '2-3' | '4+';

/** A set with dumbbells: the weight and the reps to aim for. */
export interface WeightedSet {
  kg: number;
  reps: number;
}

const MIN_REPS = 8;
const MAX_REPS = 12;
const REPS_STEP = 2;
const MIN_WEIGHT_KG = 1;
const MAX_WEIGHT_KG = 60;
/** A bigger jump in weight waits until the reps are at their highest. */
const BIG_JUMP = 0.15;

const repsKey = (id: string) => `${id}-reps`;

/** What to lift now, or undefined for an exercise without dumbbells. */
export function weightedSet(id: string | undefined, progression: Progression): WeightedSet | undefined {
  const weight = id ? LADDERS[id]?.weight : undefined;
  return weight && id ? { kg: progression[id] ?? weight.startKg, reps: progression[repsKey(id)] ?? MIN_REPS } : undefined;
}

/** The stored form of the sets for next time. */
export function storedSets(sets: Record<string, WeightedSet>): Progression {
  return Object.fromEntries(Object.entries(sets).flatMap(([id, set]) => [[id, clampWeight(set.kg)], [repsKey(id), set.reps]]));
}

function clampWeight(kg: number): number {
  return Math.max(MIN_WEIGHT_KG, Math.min(MAX_WEIGHT_KG, kg));
}

const weightStep = (kg: number) => (kg < 10 ? 1 : 2);

/**
 * The set for next time, aiming for 2 or 3 reps left: first more reps, then one
 * step more weight. After a shortened training (`hold`) the weight never rises.
 */
export function nextSet({ kg, reps }: WeightedSet, left: RepsLeft | undefined, hold = false): WeightedSet {
  if (!left) return { kg, reps };
  if (left === '0-1') return reps > MIN_REPS ? { kg, reps: Math.max(MIN_REPS, reps - REPS_STEP) } : { kg: clampWeight(kg - (kg <= 10 ? 1 : 2)), reps: MIN_REPS };
  if (reps < MAX_REPS && (left === '2-3' || hold)) return { kg, reps: Math.min(MAX_REPS, reps + REPS_STEP) };
  if (hold) return { kg, reps };
  if (reps < MAX_REPS && weightStep(kg) / kg > BIG_JUMP) return { kg, reps: MAX_REPS };
  return { kg: clampWeight(kg + weightStep(kg)), reps: MIN_REPS };
}

export function kgText(id: string, kg: number): string {
  return `${kg.toLocaleString('nl-NL')} kg${LADDERS[id]?.weight?.perHand ? ' in each hand' : ''}`;
}

/** What an exercise with dumbbells asks for today: "10" reps with "10 kg in each hand". */
export function todaysSet(id: string | undefined, progression: Progression): { reps: string; weight: string } | undefined {
  const set = weightedSet(id, progression);
  return set && id ? { reps: String(set.reps), weight: kgText(id, set.kg) } : undefined;
}
