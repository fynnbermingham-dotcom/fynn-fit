/**
 * Rough energy use, so a nutrition tracker can add it to the day later.
 * MET × body weight (kg) × hours. These are estimates.
 */
import type { Feel, Intensity, Modality } from './types';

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
