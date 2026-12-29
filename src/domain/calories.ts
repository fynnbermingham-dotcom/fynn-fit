/**
 * Rough energy use, so a nutrition tracker can add it to the day later.
 * MET × body weight (kg) × hours. These are estimates.
 */
import { isPlausibleSplit, splitFromTime, wattsFromSplit } from './paces';
import type { CompletedSession, Feel, Intensity, Modality } from './types';

const MET: Record<Modality, Record<Intensity, number>> = {
  erg: { recovery: 4.8, easy: 6, moderate: 7, hard: 8.5, max: 12 },
  calisthenics: { recovery: 2.8, easy: 3.5, moderate: 5, hard: 8, max: 8 },
  home: { recovery: 2.5, easy: 3, moderate: 4.5, hard: 8, max: 9 },
  club: { recovery: 4.5, easy: 5.8, moderate: 7, hard: 9, max: 12 },
  run: { recovery: 6, easy: 8.3, moderate: 9.8, hard: 11.5, max: 13 },
  other: { recovery: 3, easy: 4.5, moderate: 6, hard: 8, max: 10 },
};

export function intensityFromFeel(feel: Feel): Intensity {
  switch (feel) {
    case 'easy':
      return 'easy';
    case 'moderate':
      return 'moderate';
    case 'hard':
      return 'hard';
    default:
      return 'max';
  }
}

/**
 * Running costs about 1 kcal per kg per km, almost regardless of pace, so a
 * run with a distance uses that instead of the MET table.
 */
export function estimateRunKcal(meters: number, weightKg: number): number {
  return Math.max(0, Math.round(1.0 * weightKg * (meters / 1000)));
}

export function estimateKcal(modality: Modality, intensity: Intensity, minutes: number, weightKg: number): number {
  const met = MET[modality][intensity];
  return Math.max(0, Math.round(met * weightKg * (minutes / 60)));
}

/**
 * Rowing with a known power. Concept2's formula (4 × 0.8604 kcal per watt-hour
 * plus a fixed 300 kcal an hour), with the fixed part scaled to body weight.
 */
export function estimateRowingKcal(watts: number, seconds: number, weightKg: number): number {
  return Math.max(0, Math.round(((3.43 * watts + 3.78 * weightKg) * seconds) / 3600));
}

/** Energy for one session: from the real pace when it is known, otherwise from the MET table. */
export function sessionKcal(session: Pick<CompletedSession, 'modality' | 'intensity' | 'durationMin' | 'run' | 'erg'>, weightKg: number): number {
  if (session.modality === 'run' && session.run?.meters) return estimateRunKcal(session.run.meters, weightKg);
  const minutes = Math.max(1, Math.round(session.durationMin));
  const { meters, timeSec } = session.erg ?? {};
  const split = meters && timeSec ? splitFromTime(timeSec, meters) : 0;
  if (!timeSec || !isPlausibleSplit(split)) return estimateKcal(session.modality, session.intensity, minutes, weightKg);
  const rowed = estimateRowingKcal(wattsFromSplit(split), timeSec, weightKg);
  // What is left is strength work, or the easy strokes and breaks around the row.
  const restMin = Math.max(0, minutes - timeSec / 60);
  return rowed + estimateKcal(session.modality, session.modality === 'erg' ? 'easy' : session.intensity, restMin < 1 ? 0 : restMin, weightKg);
}
