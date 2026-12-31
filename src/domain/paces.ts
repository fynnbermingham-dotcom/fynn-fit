/**
 * Erg maths. Every training pace comes from the 2k split (seconds per
 * 500 m) plus a fixed offset per zone, as set out in the training plan.
 */
import type { PaceZone, TestKind } from './types';

/** Seconds per 500 m added to the 2k split, as [fastest, slowest]. */
export const ZONE_OFFSETS: Record<PaceZone, readonly [number, number]> = {
  zone2: [20, 27],
  steady: [17, 20],
  threshold: [10, 13],
  vo2: [4, 7],
  race: [-2, 1],
};

export const ZONE_LABEL: Record<PaceZone, string> = {
  zone2: 'Zone 2',
  steady: 'Steady',
  threshold: 'Threshold',
  vo2: 'VO2',
  race: 'Race pace',
};

export const ZONE_FEEL: Record<PaceZone, string> = {
  zone2: 'Easy: you can speak in full sentences',
  steady: 'Steady: you can still talk, in short sentences',
  threshold: 'Comfortably hard: short phrases only',
  vo2: 'Hard: about 90% of max heart rate',
  race: '2k effort',
};

/** Endurance rowing, not a hard piece. */
export const isEasyZone = (zone: PaceZone): boolean => zone === 'zone2' || zone === 'steady';

export interface PaceRange {
  /** Faster end, seconds per 500 m. */
  fast: number;
  /** Slower end, seconds per 500 m. */
  slow: number;
}

export function splitFromTime(timeSec: number, meters: number): number {
  return meters > 0 ? (timeSec / meters) * 500 : 0;
}

/** Splits outside this range are typing mistakes. */
export const isPlausibleSplit = (splitSec: number): boolean => splitSec >= 75 && splitSec <= 240;

/** Concept2 formula: watts = 2.80 / (seconds per metre)³. */
export function wattsFromSplit(splitSec: number): number {
  if (splitSec <= 0) return 0;
  const pace = splitSec / 500;
  return 2.8 / pace ** 3;
}

export function splitFromWatts(watts: number): number {
  if (watts <= 0) return 0;
  return 500 * (2.8 / watts) ** (1 / 3);
}

/**
 * The 2k split a test result stands for. A 30-minute test is converted with
 * Paul's law: the split slows by about 5 s per 500 m for each doubling of
 * distance, so it is an estimate.
 */
export function twoKSplitFromTest(kind: TestKind, timeSec: number, meters: number): number {
  if (kind === '2k') return splitFromTime(timeSec, 2000);
  const split = splitFromTime(timeSec, meters);
  if (meters <= 0) return 0;
  return split - 5 * Math.log2(meters / 2000);
}

export function zonePace(twoKSplitSec: number, zone: PaceZone, extraOffsetSec = 0): PaceRange {
  const [fast, slow] = ZONE_OFFSETS[zone];
  return { fast: twoKSplitSec + fast + extraOffsetSec, slow: twoKSplitSec + slow + extraOffsetSec };
}

/** "1:57.8" or, with `whole`, "1:58". */
export function formatSplit(seconds: number, whole = false): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '–';
  if (whole) {
    const rounded = Math.round(seconds);
    return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
  }
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  const [whole_, decimal = '0'] = rest.toFixed(1).split('.');
  return `${minutes}:${String(whole_).padStart(2, '0')}.${decimal}`;
}

export function formatPaceRange(range: PaceRange): string {
  return `${formatSplit(range.fast, true)}–${formatSplit(range.slow, true)}`;
}

/** "7:51", "1:02:05" or, with tenths, "7:51.0". */
export function formatClock(totalSeconds: number, tenths = false): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '–';
  const value = tenths ? Math.round(totalSeconds * 10) / 10 : Math.round(totalSeconds);
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const seconds = value % 60;
  const secondsText = tenths ? seconds.toFixed(1).padStart(4, '0') : String(Math.floor(seconds)).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${secondsText}` : `${minutes}:${secondsText}`;
}

/**
 * Reads "7:51", "7:51.4", "1:57.8", "0:30:00" or plain seconds. Returns
 * undefined for anything else.
 */
export function parseClock(text: string): number | undefined {
  const value = text.trim().replace(',', '.');
  if (!value) return undefined;
  if (/^\d+(\.\d+)?$/.test(value)) return Number(value);
  const parts = value.split(':');
  if (parts.length < 2 || parts.length > 3) return undefined;
  if (!parts.every((part, index) => (index === parts.length - 1 ? /^\d{1,2}(\.\d+)?$/ : /^\d+$/).test(part))) {
    return undefined;
  }
  const numbers = parts.map(Number);
  const seconds = numbers.at(-1) ?? 0;
  const minutes = numbers.at(-2) ?? 0;
  const hours = parts.length === 3 ? (numbers[0] ?? 0) : 0;
  if (seconds >= 60 || (parts.length === 3 && minutes >= 60)) return undefined;
  return hours * 3600 + minutes * 60 + seconds;
}

/** Time for a distance at a split. */
export function timeForDistance(meters: number, splitSec: number): number {
  return (meters / 500) * splitSec;
}
