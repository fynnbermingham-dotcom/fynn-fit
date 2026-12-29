import type { Intensity, Modality } from '@/domain/types';
import { formatNumber } from '@/domain/units';

export const MODALITY_SHORT: Record<Modality, string> = {
  erg: 'Erg',
  calisthenics: 'Strength',
  home: 'Home',
  club: 'Club',
  run: 'Run',
  other: 'Other',
};

/** CSS colour variable per modality. */
export const MODALITY_COLOR: Record<Modality, string> = {
  erg: 'var(--erg)',
  calisthenics: 'var(--cal)',
  home: 'var(--home)',
  club: 'var(--club)',
  run: 'var(--run)',
  other: 'var(--other)',
};

export const INTENSITY_LABEL: Record<Intensity, string> = {
  recovery: 'Recovery',
  easy: 'Easy',
  moderate: 'Moderate',
  hard: 'Hard',
  max: 'Max',
};

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function formatKm(meters: number): string {
  return `${formatNumber(meters / 1000, 1)} km`;
}

export function formatMeters(meters: number): string {
  return `${formatNumber(meters)} m`;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}
