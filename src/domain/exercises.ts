/**
 * Strength progression ladders for the Thursday circuit. When every round of
 * an exercise reaches the top of its rep range, the next session shows the
 * next harder variation.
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
}

export const LADDERS: Record<string, ExerciseLadder> = {
  push: {
    id: 'push',
    name: 'Push-ups',
    muscles: ['chest', 'shoulders', 'arms', 'core'],
    startLevel: 0,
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
    levels: [
      { name: 'Side plank', holdSec: 30, perSide: true, cue: 'Elbow under the shoulder; hips high.' },
      { name: 'Side plank', holdSec: 40, perSide: true, cue: 'Elbow under the shoulder; hips high.' },
      { name: 'Side plank', holdSec: 45, perSide: true, cue: 'Elbow under the shoulder; hips high.' },
      { name: 'Side plank with leg raise', holdSec: 30, perSide: true, cue: 'Lift the top leg and hold it.' },
    ],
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

/** The lower end of a rep range: "15-20" → 15. */
export function bottomOfRange(reps: string | undefined): number {
  if (!reps) return 0;
  const numbers = reps.match(/\d+/g)?.map(Number) ?? [];
  return numbers.length ? Math.min(...numbers) : 0;
}

/** True when every round reached the top of the range (or the full hold). */
export function reachedTop(rounds: readonly number[], target: { reps?: string; holdSec?: number }): boolean {
  if (rounds.length === 0) return false;
  const goal = target.holdSec ?? topOfRange(target.reps);
  return goal > 0 && rounds.every((value) => value >= goal);
}

export function nextLevel(ladderId: string, current: number): number {
  const ladder = LADDERS[ladderId];
  if (!ladder) return current;
  return Math.min(ladder.levels.length - 1, current + 1);
}
