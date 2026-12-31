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
  weight?: { startKg: number; maxKg: number; perHand?: boolean };
}

export const LADDERS: Record<string, ExerciseLadder> = {
  push: {
    id: 'push',
    name: 'Push-ups',
    muscles: ['chest', 'shoulders', 'arms', 'core'],
    startLevel: 0,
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
      { name: 'Table rows, legs straight', reps: '10-12', cue: 'Body straight from heels to head; pause at the top.', equipment: ['table'] },
      { name: 'Feet-raised table rows', reps: '8-12', cue: 'Heels on a chair; 2 s down.', equipment: ['table', 'chair'] },
    ],
  },
  'split-squat': {
    id: 'split-squat',
    name: 'Split squats',
    muscles: ['legs', 'glutes'],
    startLevel: 1,
    avoid: 'The front knee falling inwards, or going deeper than you can control.',
    easier: 'Both feet on the floor, a hand on the wall and less depth.',
    levels: [
      { name: 'Split squats', reps: '10-12', perSide: true, cue: 'Long stance; back knee lightly to the floor.' },
      { name: 'Rear-foot-elevated split squats', reps: '8-12', perSide: true, cue: 'Rear foot on a chair; front knee tracks over the toes.', equipment: ['chair'] },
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
    easier: 'Both feet on the floor and a smaller movement.',
    levels: [
      { name: 'Band good-mornings', reps: '10-12', cue: 'Band under the feet and behind the neck; push the hips back, flat back.', equipment: ['bands'] },
      { name: 'Single-leg Romanian deadlifts', reps: '10', perSide: true, cue: 'Reach back with the free leg; hips square.' },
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
    avoid: 'Bouncing, or rolling onto the outside of your feet.',
    easier: 'Both hands on the wall, and less high.',
    levels: [{ name: 'Calf raises', reps: '15', cue: 'Up slowly, wait a moment at the top, then down slowly.' }],
  },
  'reverse-lunge': {
    id: 'reverse-lunge',
    name: 'Reverse lunges',
    muscles: ['legs', 'glutes'],
    startLevel: 0,
    avoid: 'The front knee falling inwards, or losing your balance.',
    easier: 'A hand on the wall and smaller steps.',
    levels: [{ name: 'Reverse lunges', reps: '8', perSide: true, cue: 'Step back, lower under control and push up through the front foot.' }],
  },
  'goblet-squat': {
    id: 'goblet-squat',
    name: 'Goblet squats',
    muscles: ['legs', 'glutes', 'core'],
    startLevel: 0,
    avoid: 'Heels coming up, knees falling inwards or forcing the depth.',
    easier: 'Squat to a chair without the dumbbell.',
    weight: { startKg: 10, maxKg: 40 },
    levels: [{ name: 'Goblet squats', reps: '10', cue: 'Hold one dumbbell upright against your chest; sit down between your hips.', equipment: ['dumbbells'] }],
  },
  rdl: {
    id: 'rdl',
    name: 'Romanian deadlifts',
    muscles: ['glutes', 'legs', 'back'],
    startLevel: 0,
    avoid: 'A round back, squatting, or reaching for the floor.',
    easier: 'The same movement without dumbbells, and less far down.',
    weight: { startKg: 10, maxKg: 40, perHand: true },
    levels: [{ name: 'Romanian deadlifts', reps: '10', cue: 'Knees slightly bent; push your hips back until you feel the back of your legs.', equipment: ['dumbbells'] }],
  },
  'db-row': {
    id: 'db-row',
    name: 'One-arm rows',
    muscles: ['back', 'arms', 'shoulders'],
    startLevel: 0,
    avoid: 'Twisting your body, shoulders up to your ears or jerking the weight.',
    easier: 'A lighter dumbbell and a shorter movement.',
    weight: { startKg: 8, maxKg: 40 },
    levels: [{ name: 'One-arm dumbbell rows', reps: '10', perSide: true, cue: 'One hand on a chair; pull the dumbbell to your hip.', equipment: ['dumbbells', 'chair'] }],
  },
  carry: {
    id: 'carry',
    name: 'Farmer’s carry',
    muscles: ['core', 'arms', 'shoulders'],
    startLevel: 0,
    avoid: 'Leaning, shoulders up to your ears or holding your breath.',
    easier: 'Lighter dumbbells, 15 to 20 seconds.',
    weight: { startKg: 10, maxKg: 40, perHand: true },
    levels: [{ name: 'Farmer’s carry', holdSec: 45, cue: 'Walk up and down the room, tall and slow, a dumbbell in each hand.', equipment: ['dumbbells'] }],
  },
};

/** The exercises on a strength day, with and without dumbbells. */
export const STRENGTH_DAY: Record<'body' | 'dumbbells', { circuit: readonly string[]; finisher: readonly string[] }> = {
  body: { circuit: ['push', 'row', 'split-squat', 'hinge'], finisher: ['pull-apart', 'side-plank', 'calf-raise'] },
  dumbbells: { circuit: ['goblet-squat', 'push', 'rdl', 'db-row'], finisher: ['carry', 'side-plank', 'calf-raise'] },
};

// --- Weights ----------------------------------------------------------------

/** How many more reps were possible at the end of the sets. */
export type RepsLeft = '0-1' | '2-3' | '4-5' | '6+';

const WEIGHT_STEP_KG = 2;
const MIN_WEIGHT_KG = 1;
const STEPS: Record<RepsLeft, number> = { '0-1': -1, '2-3': 0, '4-5': 1, '6+': 2 };

/** The weight to use now, or undefined for an exercise without dumbbells. */
export function weightKg(id: string | undefined, progression: Progression): number | undefined {
  const weight = id ? LADDERS[id]?.weight : undefined;
  return weight && id ? (progression[id] ?? weight.startKg) : undefined;
}

export function clampWeight(id: string, kg: number): number {
  return Math.max(MIN_WEIGHT_KG, Math.min(LADDERS[id]?.weight?.maxKg ?? kg, kg));
}

/** The weight for next time. The aim is to stop with 2 or 3 reps left. */
export function nextWeight(id: string, kg: number, left: RepsLeft | undefined): number {
  return left ? clampWeight(id, kg + STEPS[left] * WEIGHT_STEP_KG) : kg;
}

/** "10 kg", or "10 kg in each hand". */
export function weightText(id: string | undefined, progression: Progression): string {
  const kg = weightKg(id, progression);
  if (kg === undefined || !id) return '';
  return `${kg.toLocaleString('nl-NL')} kg${LADDERS[id]?.weight?.perHand ? ' in each hand' : ''}`;
}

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
