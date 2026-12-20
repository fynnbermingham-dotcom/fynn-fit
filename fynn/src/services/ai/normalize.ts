/**
 * Turns the model's JSON into app data. Nothing here trusts its input: the
 * JSON is treated as unknown, every number is range-checked, units are
 * converted to the app's canonical ones, and anything that looks wrong is
 * dropped with a warning the review screen shows to the user.
 */
import { cleanAdditives, parseAdditives, sortAdditives } from '@/domain/additives';
import { energyMismatch } from '@/domain/calc';
import { newId, slugify } from '@/domain/ids';
import {
  getNutrient,
  isStoredNutrientId,
  matchNutrientName,
  normalizeName,
  SEED_CUSTOM_ALIASES,
} from '@/domain/nutrients';
import { asAmount, asString, isRecord } from '@/domain/sanitize';
import type {
  CustomNutrientAmount,
  CustomNutrientDefinition,
  FoodProduct,
  MeasureUnit,
  NutrientAmounts,
  NutrientBasis,
  StoredNutrientId,
} from '@/domain/types';
import {
  convertMass,
  iuToCanonical,
  kjToKcal,
  normalizeUnit,
  roundTo,
  saltGToSodiumMg,
  toCanonical,
} from '@/domain/units';

export type Confidence = 'high' | 'medium' | 'low';

export interface NormalizedNutrients {
  values: Partial<Record<StoredNutrientId, number>>;
  custom: CustomNutrientAmount[];
  /** Custom nutrients the scan introduced that do not exist yet. */
  newDefinitions: CustomNutrientDefinition[];
  warnings: string[];
}

function confidenceOf(value: unknown): Confidence {
  return value === 'high' || value === 'low' ? value : 'medium';
}

function findCustom(
  name: string,
  definitions: readonly CustomNutrientDefinition[],
): CustomNutrientDefinition | undefined {
  const normalized = normalizeName(name);
  return definitions.find((definition) => {
    if (normalizeName(definition.name) === normalized || definition.id === slugify(name)) return true;
    return (SEED_CUSTOM_ALIASES[definition.id] ?? []).some((alias) => normalizeName(alias) === normalized);
  });
}

/** Converts the model's nutrient list to canonical units. */
export function normalizeNutrients(
  raw: unknown,
  customDefinitions: readonly CustomNutrientDefinition[],
  now: string,
): NormalizedNutrients {
  const values: Partial<Record<StoredNutrientId, number>> = {};
  const custom: CustomNutrientAmount[] = [];
  const newDefinitions: CustomNutrientDefinition[] = [];
  const warnings: string[] = [];
  let sodiumFromSalt: number | undefined;
  let energyFromKj: number | undefined;
  const skipped: string[] = [];

  const setValue = (id: StoredNutrientId, amount: number, rawUnit: string, label: string) => {
    if (values[id] !== undefined) return;
    const unit = normalizeUnit(rawUnit);
    let canonical: number | undefined;
    if (unit === 'IU') canonical = iuToCanonical(id, amount);
    else if (id === 'energy' && unit === 'kJ') {
      energyFromKj ??= kjToKcal(amount);
      return;
    } else canonical = toCanonical(amount, unit, getNutrient(id).unit);
    if (canonical === undefined) skipped.push(label);
    else values[id] = roundTo(canonical, 4);
  };

  for (const item of Array.isArray(raw) ? raw : []) {
    if (!isRecord(item)) continue;
    const amount = asAmount(item.amount);
    if (amount === undefined) continue;
    const id = asString(item.id, 40) ?? 'other';
    const name = asString(item.name, 60) ?? '';
    const unit = asString(item.unit, 12) ?? '';
    const label = name || id;
    if (unit === 'percent' || unit === '%') {
      skipped.push(label);
      continue;
    }

    if (id === 'salt') {
      const grams = convertMass(amount, unit || 'g', 'g');
      if (grams !== undefined) sodiumFromSalt ??= saltGToSodiumMg(grams);
      continue;
    }
    if (isStoredNutrientId(id)) {
      setValue(id, amount, unit, label);
      continue;
    }

    // "other", or an id outside the list: try the printed name first.
    const match = matchNutrientName(name);
    if (match?.kind === 'nutrient' && isStoredNutrientId(match.id)) {
      setValue(match.id, amount, unit, label);
      continue;
    }
    if (match?.kind === 'salt') {
      const grams = convertMass(amount, unit || 'g', 'g');
      if (grams !== undefined) sodiumFromSalt ??= saltGToSodiumMg(grams);
      continue;
    }
    if (match?.kind === 'energyKj') {
      energyFromKj ??= kjToKcal(amount);
      continue;
    }
    if (!name) continue;

    const displayUnit = normalizeUnit(unit);
    const existing = findCustom(name, customDefinitions) ?? findCustom(name, newDefinitions);
    if (existing) {
      if (custom.some((entry) => entry.id === existing.id)) continue;
      const converted = convertMass(amount, displayUnit, existing.unit) ?? amount;
      custom.push({ id: existing.id, name: existing.name, amount: roundTo(converted, 4), unit: existing.unit });
      continue;
    }
    const definition: CustomNutrientDefinition = {
      id: slugify(name) || newId(),
      name,
      unit: displayUnit,
      createdAt: now,
    };
    newDefinitions.push(definition);
    custom.push({ id: definition.id, name, amount: roundTo(amount, 4), unit: displayUnit });
  }

  if (values.sodium === undefined && sodiumFromSalt !== undefined) values.sodium = roundTo(sodiumFromSalt, 2);
  if (values.energy === undefined && energyFromKj !== undefined) values.energy = roundTo(energyFromKj, 1);
  if (skipped.length > 0) {
    warnings.push(`Left out because the unit could not be converted: ${[...new Set(skipped)].join(', ')}.`);
  }
  return { values, custom, newDefinitions, warnings };
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export interface LabelDraft {
  /** False when the photo did not show a readable food label. */
  recognized: boolean;
  /** A complete product, not yet saved, for the review screen. */
  product: FoodProduct;
  newCustomNutrients: CustomNutrientDefinition[];
  confidence: Confidence;
  notes?: string;
  warnings: string[];
}

/** Nutrients that are a mass and so can never exceed 100 g per 100 g. */
const MASS_PER_100: readonly StoredNutrientId[] = [
  'protein', 'carbs', 'sugars', 'addedSugars', 'fiber', 'fat', 'saturatedFat', 'transFat',
  'monounsaturatedFat', 'polyunsaturatedFat', 'alcohol',
];

export interface NormalizeOptions {
  customNutrients: readonly CustomNutrientDefinition[];
  now?: string;
}

export function normalizeLabelScan(raw: unknown, options: NormalizeOptions): LabelDraft {
  const now = options.now ?? new Date().toISOString();
  const source = isRecord(raw) ? raw : {};
  const basis: NutrientBasis =
    source.basis === 'per_100ml' ? 'per100ml' : source.basis === 'per_serving' ? 'perServing' : 'per100g';
  const { values, custom, newDefinitions, warnings } = normalizeNutrients(source.nutrients, options.customNutrients, now);
  const carbsIncludeFiber = source.carbs_include_fiber === true;

  if (basis !== 'perServing') {
    for (const id of MASS_PER_100) {
      const value = values[id];
      if (value !== undefined && value > 100) {
        delete values[id];
        warnings.push(`${getNutrient(id).name} was read as more than 100 g per 100 g, so it was left out.`);
      }
    }
    if (values.energy !== undefined && values.energy > 900) {
      warnings.push('The energy value is higher than any food can have per 100 g. It may be in kJ: please check it.');
    }
  }
  if (values.sugars !== undefined && values.carbs !== undefined && values.sugars > values.carbs + 0.5) {
    warnings.push('Sugars are higher than carbohydrates. One of the two was probably misread.');
  }
  if (values.saturatedFat !== undefined && values.fat !== undefined && values.saturatedFat > values.fat + 0.5) {
    warnings.push('Saturated fat is higher than total fat. One of the two was probably misread.');
  }
  const mismatch = energyMismatch(values, carbsIncludeFiber);
  if (mismatch) {
    warnings.push(
      `The calories (${Math.round(mismatch.stated)} kcal) do not match the fat, carbohydrates and protein (about ${mismatch.estimated} kcal). Check those values.`,
    );
  }

  const servingSize = asAmount(source.serving_size) ?? 0;
  const servingUnit: MeasureUnit =
    source.serving_unit === 'ml' ? 'ml' : source.serving_unit === 'g' ? 'g' : basis === 'per100ml' ? 'ml' : 'g';
  const servingLabel = asString(source.serving_label, 60);
  const servingsPerContainer = asAmount(source.servings_per_container);

  const ingredients = asString(source.ingredients, 4000);
  const additives = sortAdditives([
    ...cleanAdditives(Array.isArray(source.additives) ? source.additives : undefined),
    ...parseAdditives(ingredients),
  ]);
  const allergens: string[] = [];
  for (const item of Array.isArray(source.allergens) ? source.allergens : []) {
    const text = asString(item, 40)?.toLowerCase();
    if (text && !allergens.includes(text)) allergens.push(text);
  }

  const recognized = source.is_food_label !== false && (Object.keys(values).length > 0 || custom.length > 0 || !!ingredients);
  if (recognized && Object.keys(values).length === 0) {
    warnings.push('No nutrition values could be read. You can type them in below.');
  }

  const product: FoodProduct = {
    id: newId(),
    name: asString(source.product_name, 160) ?? '',
    source: 'label-scan',
    nutrients: { basis, values, custom },
    serving: {
      size: servingSize,
      unit: servingUnit,
      ...(servingLabel ? { label: servingLabel } : {}),
      ...(servingsPerContainer && servingsPerContainer > 0 ? { servingsPerContainer } : {}),
    },
    carbsIncludeFiber,
    additives,
    allergens,
    favorite: false,
    createdAt: now,
    updatedAt: now,
    logCount: 0,
  };
  const brand = asString(source.brand, 120);
  if (brand) product.brand = brand;
  if (ingredients) product.ingredients = ingredients;

  const notes = asString(source.notes, 400);
  return {
    recognized,
    product,
    newCustomNutrients: newDefinitions,
    confidence: confidenceOf(source.confidence),
    ...(notes ? { notes } : {}),
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Meals
// ---------------------------------------------------------------------------

export interface MealItemDraft {
  id: string;
  name: string;
  /** "1 fillet (about 150 g)" */
  portion: string;
  amount: number;
  unit: MeasureUnit;
  /** Absolute amounts for the estimated portion. */
  nutrients: NutrientAmounts;
  confidence: Confidence;
}

export interface MealDraft {
  recognized: boolean;
  mealName: string;
  items: MealItemDraft[];
  newCustomNutrients: CustomNutrientDefinition[];
  notes?: string;
  warnings: string[];
}

export function normalizeMealScan(raw: unknown, options: NormalizeOptions): MealDraft {
  const now = options.now ?? new Date().toISOString();
  const source = isRecord(raw) ? raw : {};
  const items: MealItemDraft[] = [];
  const newCustomNutrients: CustomNutrientDefinition[] = [];
  const warnings: string[] = [];

  for (const rawItem of Array.isArray(source.items) ? source.items.slice(0, 12) : []) {
    if (!isRecord(rawItem)) continue;
    const name = asString(rawItem.name, 120);
    if (!name) continue;
    const known = [...options.customNutrients, ...newCustomNutrients];
    const normalized = normalizeNutrients(rawItem.nutrients, known, now);
    newCustomNutrients.push(...normalized.newDefinitions);
    for (const warning of normalized.warnings) {
      if (!warnings.includes(warning)) warnings.push(warning);
    }
    const values: NutrientAmounts['values'] = { ...normalized.values };
    // Meal estimates use available carbohydrates, as on European labels.
    if (values.carbs !== undefined) values.netCarbs = values.carbs;
    items.push({
      id: newId(),
      name,
      portion: asString(rawItem.portion_description, 80) ?? '',
      amount: roundTo(asAmount(rawItem.amount) ?? 0, 1),
      unit: rawItem.unit === 'ml' ? 'ml' : 'g',
      nutrients: { values, custom: normalized.custom },
      confidence: confidenceOf(rawItem.confidence),
    });
  }

  const notes = asString(source.notes, 400);
  return {
    recognized: source.is_food !== false && items.length > 0,
    mealName: asString(source.meal_name, 120) ?? 'Meal',
    items,
    newCustomNutrients,
    ...(notes ? { notes } : {}),
    warnings,
  };
}
