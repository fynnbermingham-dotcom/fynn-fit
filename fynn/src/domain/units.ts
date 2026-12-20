import { KJ_PER_KCAL, SALT_PER_SODIUM } from './nutrients';
import type { NutrientUnit } from './types';

// ---------------------------------------------------------------------------
// Energy and salt
// ---------------------------------------------------------------------------

export function kcalToKj(kcal: number): number {
  return kcal * KJ_PER_KCAL;
}

export function kjToKcal(kj: number): number {
  return kj / KJ_PER_KCAL;
}

/** Sodium in mg to salt in g (salt = sodium x 2.5). */
export function sodiumMgToSaltG(sodiumMg: number): number {
  return (sodiumMg * SALT_PER_SODIUM) / 1000;
}

/** Salt in g to sodium in mg. */
export function saltGToSodiumMg(saltG: number): number {
  return (saltG * 1000) / SALT_PER_SODIUM;
}

// ---------------------------------------------------------------------------
// Mass units
// ---------------------------------------------------------------------------

const GRAMS_PER_UNIT: Record<string, number> = {
  kg: 1000,
  g: 1,
  mg: 1e-3,
  'µg': 1e-6, // micro sign
  'μg': 1e-6, // Greek mu
  mcg: 1e-6,
  ug: 1e-6,
};

/** Normalises the many spellings of a unit ("MCG", "μg", "Gram") to one. */
export function normalizeUnit(raw: string): string {
  const unit = raw.trim().toLowerCase().replace(/\.$/, '');
  if (unit === 'μg' || unit === 'µg' || unit === 'mcg' || unit === 'ug' || unit === 'microgram' || unit === 'micrograms') {
    return 'µg';
  }
  if (unit === 'gram' || unit === 'grams' || unit === 'gr' || unit === 'gramm') return 'g';
  if (unit === 'milligram' || unit === 'milligrams') return 'mg';
  if (unit === 'kcal' || unit === 'cal' || unit === 'calories' || unit === 'kilocalories') return 'kcal';
  if (unit === 'kj' || unit === 'kilojoule' || unit === 'kilojoules') return 'kJ';
  if (unit === 'iu' || unit === 'ie' || unit === 'i.e' || unit === 'i.u') return 'IU';
  if (unit === 'milliliter' || unit === 'millilitre' || unit === 'milliliters' || unit === 'millilitres') return 'ml';
  if (unit === 'cl') return 'cl';
  if (unit === 'l' || unit === 'liter' || unit === 'litre') return 'l';
  return unit;
}

export function isMassUnit(unit: string): boolean {
  return normalizeUnit(unit) in GRAMS_PER_UNIT;
}

/** Converts between mass units. Returns undefined for non-mass units. */
export function convertMass(value: number, from: string, to: string): number | undefined {
  const fromFactor = GRAMS_PER_UNIT[normalizeUnit(from)];
  const toFactor = GRAMS_PER_UNIT[normalizeUnit(to)];
  if (fromFactor === undefined || toFactor === undefined) return undefined;
  if (fromFactor === toFactor) return value;
  // Work in integers where possible to avoid 0.30000000000000004-style noise.
  return roundTo((value * fromFactor) / toFactor, 9);
}

/**
 * Converts an amount printed on a label to the canonical unit of a nutrient.
 * Handles mass units and kJ -> kcal. Returns undefined when the units are
 * not convertible (for example "%" or "IU").
 */
export function toCanonical(value: number, fromUnit: string, canonical: NutrientUnit): number | undefined {
  const from = normalizeUnit(fromUnit);
  if (canonical === 'kcal') {
    if (from === 'kcal' || from === '') return value;
    if (from === 'kJ') return kjToKcal(value);
    return undefined;
  }
  if (from === '') return value;
  return convertMass(value, from, canonical);
}

/**
 * International Units to canonical units for the vitamins that are still
 * sometimes labelled in IU. Uses the standard conversion factors:
 * vitamin D 1 IU = 0.025 µg, vitamin A 1 IU = 0.3 µg retinol,
 * vitamin E 1 IU = 0.67 mg d-alpha-tocopherol.
 */
export function iuToCanonical(nutrientId: string, iu: number): number | undefined {
  if (nutrientId === 'vitaminD') return iu * 0.025;
  if (nutrientId === 'vitaminA') return iu * 0.3;
  if (nutrientId === 'vitaminE') return iu * 0.67;
  return undefined;
}

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Parses what a person types into a number field. Accepts a decimal comma
 * ("1,5"), a decimal point ("1.5"), thousands separators ("1.250,5" or
 * "1,250.5") and stray spaces. Returns undefined for empty or invalid text.
 */
export function parseDecimal(input: string | number | null | undefined): number | undefined {
  if (typeof input === 'number') return Number.isFinite(input) ? input : undefined;
  if (input === null || input === undefined) return undefined;
  let text = input.replace(/[\s\u00a0\u202f']/g, '');
  if (!text) return undefined;
  text = text.replace(/^[<>≤≥~]=?/, '');
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    // Both present: whichever comes last is the decimal separator.
    if (lastComma > lastDot) text = text.replace(/\./g, '').replace(',', '.');
    else text = text.replace(/,/g, '');
  } else if (lastComma !== -1) {
    // Only commas: more than one means thousands separators ("1,250,000").
    if (text.indexOf(',') !== lastComma) text = text.replace(/,/g, '');
    else text = text.replace(',', '.');
  } else if (lastDot !== -1 && text.indexOf('.') !== lastDot) {
    // Several points: thousands separators ("1.250.000").
    text = text.replace(/\./g, '');
  }
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(text)) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

let appLocale: string | undefined;

/** Sets the locale used for all number, currency and date formatting. */
export function setAppLocale(locale: string | undefined): void {
  appLocale = locale;
  formatterCache.clear();
}

export function getAppLocale(): string | undefined {
  return appLocale;
}

const formatterCache = new Map<string, Intl.NumberFormat>();

function numberFormatter(maxDecimals: number, minDecimals = 0, grouping = true): Intl.NumberFormat {
  const cacheKey = `${maxDecimals}|${minDecimals}|${grouping}`;
  let formatter = formatterCache.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.NumberFormat(appLocale, {
      maximumFractionDigits: maxDecimals,
      minimumFractionDigits: minDecimals,
      useGrouping: grouping,
    });
    formatterCache.set(cacheKey, formatter);
  }
  return formatter;
}

export function formatNumber(value: number, maxDecimals = 1, minDecimals = 0): string {
  if (!Number.isFinite(value)) return '–';
  return numberFormatter(maxDecimals, minDecimals).format(value);
}

/** Decimals that keep a nutrient amount readable at any magnitude. */
export function decimalsFor(value: number, unit?: string): number {
  if (unit === 'kcal' || unit === 'kJ') return 0;
  const magnitude = Math.abs(value);
  if (magnitude >= 100) return 0;
  if (magnitude >= 10) return 1;
  if (magnitude >= 1) return 1;
  if (magnitude >= 0.1) return 2;
  return 3;
}

/** "12.5", "0.03", "1,240": a nutrient amount without its unit. */
export function formatAmount(value: number | undefined, unit?: string): string {
  if (value === undefined || !Number.isFinite(value)) return '–';
  return numberFormatter(decimalsFor(value, unit)).format(roundTo(value, 3));
}

/** "12.5 g", "1,240 kcal". */
export function formatWithUnit(value: number | undefined, unit: string): string {
  const text = formatAmount(value, unit);
  if (text === '–' || !unit) return text;
  return `${text}\u00A0${unit}`;
}

/** Text for a number input: no thousands separators, locale decimal mark. */
export function formatForInput(value: number | undefined, maxDecimals = 3, minDecimals = 0): string {
  if (value === undefined || !Number.isFinite(value)) return '';
  return numberFormatter(maxDecimals, Math.min(minDecimals, maxDecimals), false).format(roundTo(value, maxDecimals));
}

const currencyCache = new Map<string, Intl.NumberFormat>();

export function formatMoney(value: number | undefined, currency: string): string {
  if (value === undefined || !Number.isFinite(value)) return '–';
  const cacheKey = `${appLocale ?? ''}|${currency}`;
  let formatter = currencyCache.get(cacheKey);
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat(appLocale, { style: 'currency', currency });
    } catch {
      formatter = new Intl.NumberFormat(appLocale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    currencyCache.set(cacheKey, formatter);
  }
  return formatter.format(value);
}

/** The currency symbol on its own, for input adornments. */
export function currencySymbol(currency: string): string {
  try {
    const parts = new Intl.NumberFormat(appLocale, { style: 'currency', currency }).formatToParts(0);
    return parts.find((part) => part.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}

export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return '–';
  return `${numberFormatter(0).format(Math.round(ratio * 100))}%`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
