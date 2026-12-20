/**
 * Reads a nutrition table from plain text, as copied with iPhone Live Text
 * (press and hold the label in Camera or Photos, Select All, Copy).
 *
 * Built for EU labels in Dutch, English, German and French: decimal commas,
 * "per 100 g" next to "per portie", kJ and kcal on one line, "waarvan"
 * sub-rows and multilingual packs. The first number on a row is the
 * per-100 g (or ml) column, which EU law puts first. Everything runs on the
 * phone; no text leaves the app.
 */
import type { MeasureUnit, NutrientBasis, StoredNutrientId } from './types';

export type LabelField = 'energy' | 'fat' | 'saturatedFat' | 'monounsaturatedFat' | 'polyunsaturatedFat' | 'carbs' | 'sugars' | 'fiber' | 'protein' | 'salt' | 'sodium';

export interface ParsedLabel {
  basis: Extract<NutrientBasis, 'per100g' | 'per100ml'>;
  /** Canonical units: energy in kcal, sodium in mg, the rest in grams. */
  values: Partial<Record<StoredNutrientId, number>>;
  /** Which label rows were recognised, in label order. */
  found: LabelField[];
  serving?: { size: number; unit: MeasureUnit };
  warnings: string[];
}

const KJ_PER_KCAL = 4.184;

/** Row names per field. Checked in this order, so specific rows win. */
const FIELD_PATTERNS: readonly { field: LabelField; pattern: RegExp }[] = [
  { field: 'energy', pattern: /\b(energie|energy|brennwert|energiewert|[ée]nergie|valeur [ée]nerg[ée]tique|kcal|kj)\b/ },
  { field: 'monounsaturatedFat', pattern: /(enkelvoudig onverzadigd|mono-?unsaturat|einfach unges[äa]ttigt|mono-?insatur)/ },
  { field: 'polyunsaturatedFat', pattern: /(meervoudig onverzadigd|poly-?unsaturat|mehrfach unges[äa]ttigt|poly-?insatur)/ },
  { field: 'saturatedFat', pattern: /((?<!on)verzadigd|(?<!un)saturate|(?<!un)ges[äa]ttigt|(?<!in)satur[ée]s?)/ },
  { field: 'sugars', pattern: /(suiker|sugar|zucker|sucres?\b)/ },
  { field: 'fiber', pattern: /(vezel|fibre|fiber|ballaststoff|fibres)/ },
  { field: 'carbs', pattern: /(koolhydra|carbohydrate|kohlenhydrat|glucides)/ },
  { field: 'protein', pattern: /(eiwit|prote[ií]n|eiwei[ßs]|prot[ée]ines?)/ },
  { field: 'salt', pattern: /\b(zout|salt|salz|sel)\b/ },
  { field: 'sodium', pattern: /\b(natrium|sodium)\b/ },
  { field: 'fat', pattern: /\b(vet|vetten|fat|fats|fett|matières grasses|mati[eè]res grasses|lipides|total fat)\b/ },
];

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;

/** Turns "12,5" or "12.5" into 12.5. "1.530" before kJ means 1530. */
function toNumber(raw: string, thousandsLikely = false): number {
  if (thousandsLikely && /^\d{1,2}[.,]\d{3}$/.test(raw)) return Number(raw.replace(/[.,]/, ''));
  return Number(raw.replace(',', '.'));
}

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/\u00a0/g, ' ')
    .replace(/[|]/g, ' ')
    .replace(/\bkj\b|\bkJ\b/g, 'kj')
    .replace(/(\d)\s+([.,])\s*(\d)/g, '$1$2$3')
    .replace(/[ \t]+/g, ' ');
}

function fieldOf(line: string): LabelField | undefined {
  // Only look at the text before the first number: that is the row name.
  const head = line.split(/\d/)[0] ?? '';
  for (const { field, pattern } of FIELD_PATTERNS) if (pattern.test(head)) return field;
  return undefined;
}

function hasNumber(line: string): boolean {
  return /\d/.test(line);
}

/** Lines that are only numbers and units, for labels copied column by column. */
function isValueOnly(line: string): boolean {
  return hasNumber(line) && /^[\s<~±\d.,/()%a-zµ]*$/.test(line) && !fieldOf(line) && /^(?:[<~]?\s*\d|kcal|kj|\()/.test(line.trim());
}

function readEnergy(text: string): number | undefined {
  const kcal = new RegExp(`${NUMBER}\\s*kcal`).exec(text) ?? new RegExp(`kcal\\D{0,12}?${NUMBER}`).exec(text);
  if (kcal?.[1]) return toNumber(kcal[1]);
  const kj = new RegExp(`${NUMBER}\\s*kj`).exec(text) ?? new RegExp(`kj\\D{0,12}?${NUMBER}`).exec(text);
  if (kj?.[1]) return toNumber(kj[1], true) / KJ_PER_KCAL;
  return undefined;
}

/** The first amount on the row, with its unit when one is printed. */
function readAmount(text: string): { value: number; unit?: 'g' | 'mg' | 'µg' } | undefined {
  if (/\b(sporen|spoor|trace|traces|spuren)\b/.test(text) && !/\d/.test(text)) return { value: 0, unit: 'g' };
  const match = new RegExp(`${NUMBER}\\s*(mg|µg|ug|g)?(?![a-z])`).exec(text);
  if (!match?.[1]) return undefined;
  const unit = match[2] === 'ug' ? 'µg' : (match[2] as 'g' | 'mg' | 'µg' | undefined);
  return { value: toNumber(match[1]), unit };
}

function toGrams(amount: { value: number; unit?: 'g' | 'mg' | 'µg' }): number {
  if (amount.unit === 'mg') return amount.value / 1000;
  if (amount.unit === 'µg') return amount.value / 1_000_000;
  return amount.value;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function readServing(text: string): ParsedLabel['serving'] {
  const match =
    /(?:portie|portion|serving|per stuk|per plak|per glas|portion de|pro portion)[^\d\n]{0,20}(\d+(?:[.,]\d+)?)\s*(g|ml)\b/.exec(text) ??
    /(\d+(?:[.,]\d+)?)\s*(g|ml)\s*(?:portie|portion|serving)/.exec(text);
  if (!match?.[1] || !match[2]) return undefined;
  const size = toNumber(match[1]);
  if (!(size > 0) || size === 100) return undefined;
  return { size, unit: match[2] as MeasureUnit };
}

/**
 * Pairs row names with value lines when Live Text copied the table column
 * by column (all names first, then all numbers).
 */
function pairColumns(lines: string[]): string[] {
  const named = lines.filter((line) => fieldOf(line) && !hasNumber(line));
  const values = lines.filter(isValueOnly);
  if (named.length < 3 || values.length < named.length) return lines;
  // Energy often takes two value lines (kJ and kcal); merge them.
  const merged: string[] = [];
  for (const line of values) {
    const last = merged[merged.length - 1];
    if (last !== undefined && /kj/.test(last) && !/kcal/.test(last) && /kcal/.test(line) && !/\d+[.,]?\d*\s*(g|mg)\b/.test(line)) {
      merged[merged.length - 1] = `${last} ${line}`;
    } else merged.push(line);
  }
  if (merged.length < named.length) return lines;
  return named.map((name, index) => `${name} ${merged[index] ?? ''}`);
}

export function parseLabelText(input: string): ParsedLabel {
  const text = normalise(input);
  let lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  lines = pairColumns(lines);

  const basis: ParsedLabel['basis'] = /100\s*ml/.test(text) && !/100\s*g\b/.test(text) ? 'per100ml' : 'per100g';
  const values: ParsedLabel['values'] = {};
  const found: LabelField[] = [];
  const warnings: string[] = [];
  const seen = new Set<LabelField>();

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const field = fieldOf(line);
    if (!field || seen.has(field)) continue;
    // A row name on its own line takes its numbers from the next line(s).
    let rest = line;
    if (!hasNumber(line) || (field === 'energy' && !/kcal|kj/.test(line))) {
      const next = lines[index + 1];
      const after = lines[index + 2];
      if (next !== undefined && !fieldOf(next)) {
        rest = `${line} ${next}`;
        if (field === 'energy' && after !== undefined && !fieldOf(after) && /kcal|kj/.test(after) && !/kcal/.test(next)) rest += ` ${after}`;
      }
    }
    const afterName = rest.slice((rest.split(/\d/)[0] ?? '').length);

    if (field === 'energy') {
      const kcal = readEnergy(rest);
      if (kcal === undefined) continue;
      values.energy = Math.round(kcal);
    } else {
      const amount = readAmount(afterName);
      if (!amount) continue;
      if (field === 'salt') values.sodium = round((toGrams(amount) / 2.5) * 1000, 1);
      else if (field === 'sodium') {
        if (seen.has('salt')) continue;
        const grams = amount.unit === undefined && amount.value > 10 ? amount.value / 1000 : toGrams(amount);
        values.sodium = round(grams * 1000, 1);
      } else values[field] = round(toGrams(amount), 2);
    }
    seen.add(field);
    if (field === 'sodium' || field === 'salt') {
      if (!found.includes('salt') && !found.includes('sodium')) found.push(field);
    } else found.push(field);
  }

  if (values.sugars !== undefined && values.carbs !== undefined && values.sugars > values.carbs + 0.05) {
    warnings.push('Sugars are higher than carbohydrates. Check both numbers.');
  }
  if (values.saturatedFat !== undefined && values.fat !== undefined && values.saturatedFat > values.fat + 0.05) {
    warnings.push('Saturated fat is higher than total fat. Check both numbers.');
  }
  for (const id of ['fat', 'carbs', 'sugars', 'protein', 'fiber'] as const) {
    const value = values[id];
    if (value !== undefined && value > 100) warnings.push(`A value above 100 g per 100 was read (${id}). Check it.`);
  }
  if (values.energy !== undefined && values.energy > 900) warnings.push('Energy above 900 kcal per 100 is unusual. Check it.');

  return { basis, values, found, serving: readServing(text), warnings };
}

export const LABEL_FIELD_NAMES: Record<LabelField, string> = {
  energy: 'energy',
  fat: 'fat',
  saturatedFat: 'saturated fat',
  monounsaturatedFat: 'monounsaturated fat',
  polyunsaturatedFat: 'polyunsaturated fat',
  carbs: 'carbohydrates',
  sugars: 'sugars',
  fiber: 'fibre',
  protein: 'protein',
  salt: 'salt',
  sodium: 'sodium',
};
