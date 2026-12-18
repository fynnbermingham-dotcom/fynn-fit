/** Number parsing and formatting with the Dutch decimal comma. */
let locale = 'nl-NL';

export function setAppLocale(value: string): void {
  locale = value;
}

export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** Reads "1,5", "1.5", "1.250,5" or "1,250.5". Undefined for empty or invalid text. */
export function parseDecimal(input: string | number | null | undefined): number | undefined {
  if (typeof input === 'number') return Number.isFinite(input) ? input : undefined;
  if (input === null || input === undefined) return undefined;
  let text = input.replace(/[\s\u00a0\u202f']/g, '');
  if (!text) return undefined;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) text = text.replace(/\./g, '').replace(',', '.');
    else text = text.replace(/,/g, '');
  } else if (lastComma !== -1) {
    text = text.replace(',', '.');
  }
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(text)) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

const formatters = new Map<string, Intl.NumberFormat>();
function formatter(max: number, min: number, grouping: boolean): Intl.NumberFormat {
  const key = `${locale}|${max}|${min}|${grouping}`;
  let found = formatters.get(key);
  if (!found) {
    found = new Intl.NumberFormat(locale, { maximumFractionDigits: max, minimumFractionDigits: min, useGrouping: grouping });
    formatters.set(key, found);
  }
  return found;
}

export function formatForInput(value: number | undefined, maxDecimals = 3, minDecimals = 0): string {
  if (value === undefined || !Number.isFinite(value)) return '';
  return formatter(maxDecimals, Math.min(minDecimals, maxDecimals), false).format(roundTo(value, maxDecimals));
}

export function formatNumber(value: number | undefined, decimals = 0): string {
  if (value === undefined || !Number.isFinite(value)) return '–';
  return formatter(decimals, 0, true).format(roundTo(value, decimals));
}
