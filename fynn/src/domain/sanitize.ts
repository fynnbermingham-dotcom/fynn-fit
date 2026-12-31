/**
 * Runtime validation for everything that enters the app from outside the
 * type system: stored records, imported backups, CSV rows, API responses.
 *
 * Each function takes `unknown` and returns a clean, fully typed value (or
 * undefined when the input cannot be salvaged). Unknown fields are dropped,
 * numbers are checked to be finite and non-negative, and strings are clipped.
 */
import { cleanAdditives } from './additives';
import { isISODate } from './dates';
import { defaultSettings } from './defaults';
import { defaultGoals, isCustomKey, isNutrientId, isStoredNutrientId } from './nutrients';
import {
  MEAL_TYPES,
  type CustomNutrientAmount,
  type CustomNutrientDefinition,
  type DailyGoals,
  type EntrySource,
  type EntryUnit,
  type FoodProduct,
  type LoggedEntry,
  type MealType,
  type MeasureUnit,
  type NutrientAmounts,
  type NutrientBasis,
  type NutrientGoal,
  type NutrientKey,
  type NutrientProfile,
  type ProductPrice,
  type ProductSource,
  type ServingInfo,
  type Settings,
  type Recipe,
  type RecipeItem,
} from './types';
import { newId } from './ids';
import { MAX_RECIPE_ITEMS } from './recipe';

const MAX_AMOUNT = 1e7;
/** Thumbnails are small; anything far larger is not something we wrote. */
const MAX_IMAGE_LENGTH = 400_000;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asString(value: unknown, maxLength = 300): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

/** A finite, non-negative number within a sane range. */
export function asAmount(value: unknown): number | undefined {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number)) return undefined;
  if (number < 0 || number > MAX_AMOUNT) return undefined;
  return number;
}

function asBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1 || value === '1' || value === 'yes') return true;
  if (value === 'false' || value === 0 || value === '0' || value === 'no') return false;
  return fallback;
}

function asTimestamp(value: unknown, fallback: string): string {
  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) return value;
  return fallback;
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): T | undefined {
  return typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : undefined;
}

function stringList(value: unknown, maxItems = 60, maxLength = 80): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    const text = asString(item, maxLength);
    if (text && !result.includes(text)) result.push(text);
    if (result.length >= maxItems) break;
  }
  return result;
}

function sanitizeImage(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_IMAGE_LENGTH) return undefined;
  if (/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(value)) return value;
  if (/^https:\/\/[^\s"'<>]+$/i.test(value)) return value;
  return undefined;
}

// ---------------------------------------------------------------------------
// Nutrients
// ---------------------------------------------------------------------------

function sanitizeCustomAmounts(value: unknown): CustomNutrientAmount[] {
  if (!Array.isArray(value)) return [];
  const result: CustomNutrientAmount[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = asString(item.id, 60);
    const name = asString(item.name, 60);
    const amount = asAmount(item.amount);
    if (!id || !name || amount === undefined) continue;
    if (result.some((existing) => existing.id === id)) continue;
    result.push({ id, name, amount, unit: asString(item.unit, 12) ?? '' });
  }
  return result;
}

const BASES: readonly NutrientBasis[] = ['per100g', 'per100ml', 'perServing'];

export function sanitizeProfile(value: unknown): NutrientProfile {
  const source = isRecord(value) ? value : {};
  const values: NutrientProfile['values'] = {};
  if (isRecord(source.values)) {
    for (const [key, raw] of Object.entries(source.values)) {
      if (!isStoredNutrientId(key)) continue;
      const amount = asAmount(raw);
      if (amount !== undefined) values[key] = amount;
    }
  }
  return {
    basis: oneOf(source.basis, BASES) ?? 'per100g',
    values,
    custom: sanitizeCustomAmounts(source.custom),
  };
}

export function sanitizeAmounts(value: unknown): NutrientAmounts {
  const source = isRecord(value) ? value : {};
  const values: NutrientAmounts['values'] = {};
  if (isRecord(source.values)) {
    for (const [key, raw] of Object.entries(source.values)) {
      if (!isNutrientId(key)) continue;
      const amount = asAmount(raw);
      if (amount !== undefined) values[key] = amount;
    }
  }
  return { values, custom: sanitizeCustomAmounts(source.custom) };
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

const MEASURE_UNITS: readonly MeasureUnit[] = ['g', 'ml'];
const PRODUCT_SOURCES: readonly ProductSource[] = ['sample', 'custom', 'barcode', 'label-scan', 'meal-scan', 'import'];

function sanitizeServing(value: unknown, basis: NutrientBasis): ServingInfo {
  const source = isRecord(value) ? value : {};
  const serving: ServingInfo = {
    size: asAmount(source.size) ?? 0,
    unit: oneOf(source.unit, MEASURE_UNITS) ?? (basis === 'per100ml' ? 'ml' : 'g'),
  };
  const label = asString(source.label, 60);
  if (label) serving.label = label;
  const perContainer = asAmount(source.servingsPerContainer);
  if (perContainer !== undefined && perContainer > 0) serving.servingsPerContainer = perContainer;
  return serving;
}

export function sanitizePrice(value: unknown, now: string): ProductPrice | undefined {
  if (!isRecord(value)) return undefined;
  const amount = asAmount(value.amount);
  const packageSize = asAmount(value.packageSize);
  if (amount === undefined || packageSize === undefined || packageSize <= 0) return undefined;
  const price: ProductPrice = {
    amount,
    packageSize,
    packageUnit: oneOf(value.packageUnit, ['g', 'ml', 'serving'] as const) ?? 'g',
    updatedAt: asTimestamp(value.updatedAt, now),
  };
  const store = asString(value.store, 60);
  if (store) price.store = store;
  return price;
}

/** Digits of an EAN-8, UPC-A, EAN-13 or GTIN-14 barcode, or undefined. */
export function sanitizeBarcode(value: unknown): string | undefined {
  const text = asString(value, 40);
  if (!text) return undefined;
  const digits = text.replace(/[\s-]/g, '');
  return /^\d{6,14}$/.test(digits) ? digits : undefined;
}

export function sanitizeProduct(value: unknown, now: string = new Date().toISOString()): FoodProduct | undefined {
  if (!isRecord(value)) return undefined;
  const name = asString(value.name, 160);
  if (!name) return undefined;
  const nutrients = sanitizeProfile(value.nutrients);
  const product: FoodProduct = {
    id: asString(value.id, 80) ?? newId(),
    name,
    source: oneOf(value.source, PRODUCT_SOURCES) ?? 'custom',
    nutrients,
    serving: sanitizeServing(value.serving, nutrients.basis),
    carbsIncludeFiber: asBoolean(value.carbsIncludeFiber),
    additives: cleanAdditives(Array.isArray(value.additives) ? value.additives : undefined),
    allergens: stringList(value.allergens, 30, 40),
    favorite: asBoolean(value.favorite),
    createdAt: asTimestamp(value.createdAt, now),
    updatedAt: asTimestamp(value.updatedAt, now),
    logCount: Math.round(asAmount(value.logCount) ?? 0),
  };
  const brand = asString(value.brand, 120);
  if (brand) product.brand = brand;
  const barcode = sanitizeBarcode(value.barcode);
  if (barcode) product.barcode = barcode;
  const category = asString(value.category, 80);
  if (category) product.category = category;
  const emoji = asString(value.emoji, 16);
  if (emoji) product.emoji = emoji;
  const ingredients = asString(value.ingredients, 4000);
  if (ingredients) product.ingredients = ingredients;
  const price = sanitizePrice(value.price, now);
  if (price) product.price = price;
  const image = sanitizeImage(value.image);
  if (image) product.image = image;
  const notes = asString(value.notes, 1000);
  if (notes) product.notes = notes;
  if (typeof value.lastLoggedAt === 'string' && !Number.isNaN(Date.parse(value.lastLoggedAt))) {
    product.lastLoggedAt = value.lastLoggedAt;
  }
  const recipe = sanitizeRecipe(value.recipe, now);
  if (recipe) product.recipe = recipe;
  return product;
}

/** The foods in a standard meal. Undefined unless every part can be read. */
function sanitizeRecipe(value: unknown, now: string): Recipe | undefined {
  if (!isRecord(value) || !Array.isArray(value.items)) return undefined;
  if (value.items.length === 0 || value.items.length > MAX_RECIPE_ITEMS) return undefined;
  const items: RecipeItem[] = [];
  for (const raw of value.items) {
    if (!isRecord(raw) || !isRecord(raw.food)) return undefined;
    // A food in a meal is never a meal with parts itself.
    const food = sanitizeProduct({ ...raw.food, recipe: undefined }, now);
    const quantity = asAmount(raw.quantity);
    const unit = oneOf(raw.unit, ENTRY_UNITS);
    if (!food || !quantity || !unit) return undefined;
    items.push({ food, quantity, unit });
  }
  return { meal: sanitizeMeal(value.meal) ?? 'snacks', items };
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

const ENTRY_UNITS: readonly EntryUnit[] = ['g', 'ml', 'serving'];
const ENTRY_SOURCES: readonly EntrySource[] = ['manual', 'barcode', 'label-scan', 'meal-scan', 'quick-add', 'import', 'demo'];

export function sanitizeMeal(value: unknown): MealType | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim().toLowerCase();
  if ((MEAL_TYPES as readonly string[]).includes(text)) return text as MealType;
  if (text === 'snack' || text === 'tussendoor' || text === 'tussendoortje') return 'snacks';
  if (text === 'ontbijt') return 'breakfast';
  if (text === 'middageten' || text === 'lunchtime') return 'lunch';
  if (text === 'avondeten' || text === 'diner' || text === 'supper') return 'dinner';
  return undefined;
}

export function sanitizeEntry(value: unknown, now: string = new Date().toISOString()): LoggedEntry | undefined {
  if (!isRecord(value)) return undefined;
  const name = asString(value.name, 160);
  const meal = sanitizeMeal(value.meal);
  if (!name || !meal || !isISODate(value.date)) return undefined;
  const unit = oneOf(value.unit, ENTRY_UNITS) ?? 'serving';
  const entry: LoggedEntry = {
    id: asString(value.id, 80) ?? newId(),
    date: value.date,
    meal,
    loggedAt: asTimestamp(value.loggedAt, now),
    name,
    quantity: asAmount(value.quantity) ?? 1,
    unit,
    amount: asAmount(value.amount) ?? 0,
    amountUnit: oneOf(value.amountUnit, MEASURE_UNITS) ?? (unit === 'ml' ? 'ml' : 'g'),
    nutrients: sanitizeAmounts(value.nutrients),
    source: oneOf(value.source, ENTRY_SOURCES) ?? 'manual',
  };
  const productId = asString(value.productId, 80);
  if (productId) entry.productId = productId;
  const brand = asString(value.brand, 120);
  if (brand) entry.brand = brand;
  const emoji = asString(value.emoji, 16);
  if (emoji) entry.emoji = emoji;
  const additives = cleanAdditives(Array.isArray(value.additives) ? value.additives : undefined);
  if (additives.length > 0) entry.additives = additives;
  const cost = asAmount(value.cost);
  if (cost !== undefined) entry.cost = cost;
  const note = asString(value.note, 500);
  if (note) entry.note = note;
  if (asBoolean(value.demo)) entry.demo = true;
  return entry;
}

// ---------------------------------------------------------------------------
// Goals, settings, custom nutrients
// ---------------------------------------------------------------------------

function isNutrientKey(key: string): key is NutrientKey {
  return isNutrientId(key) || (isCustomKey(key) && key.length > 'custom:'.length);
}

export function sanitizeGoal(value: unknown): NutrientGoal | undefined {
  if (!isRecord(value)) return undefined;
  const amount = asAmount(value.amount);
  const kind = oneOf(value.kind, ['target', 'limit'] as const);
  if (amount === undefined || amount <= 0 || !kind) return undefined;
  return { amount, kind };
}

export function sanitizeGoals(value: unknown, now: string = new Date().toISOString()): DailyGoals {
  if (!isRecord(value) || !isRecord(value.nutrients)) return defaultGoals(now);
  const nutrients: DailyGoals['nutrients'] = {};
  for (const [key, raw] of Object.entries(value.nutrients)) {
    if (!isNutrientKey(key)) continue;
    const goal = sanitizeGoal(raw);
    if (goal) nutrients[key] = goal;
  }
  const budgetSource = isRecord(value.budget) ? value.budget : {};
  const budget: DailyGoals['budget'] = {};
  const daily = asAmount(budgetSource.daily);
  if (daily !== undefined && daily > 0) budget.daily = daily;
  const weekly = asAmount(budgetSource.weekly);
  if (weekly !== undefined && weekly > 0) budget.weekly = weekly;
  return { nutrients, budget, updatedAt: asTimestamp(value.updatedAt, now) };
}

export function sanitizeSettings(value: unknown, locale?: string): Settings {
  const defaults = defaultSettings(locale);
  if (!isRecord(value)) return defaults;
  const ai = isRecord(value.ai) ? value.ai : {};
  const off = isRecord(value.openFoodFacts) ? value.openFoodFacts : {};
  const dashboard = Array.isArray(value.dashboardNutrients)
    ? value.dashboardNutrients.filter((key): key is NutrientKey => typeof key === 'string' && isNutrientKey(key))
    : defaults.dashboardNutrients;
  const currency = asString(value.currency, 3)?.toUpperCase();
  return {
    energyUnit: oneOf(value.energyUnit, ['kcal', 'kJ'] as const) ?? defaults.energyUnit,
    sodiumDisplay: oneOf(value.sodiumDisplay, ['salt', 'sodium'] as const) ?? defaults.sodiumDisplay,
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : defaults.currency,
    theme: oneOf(value.theme, ['system', 'light', 'dark'] as const) ?? defaults.theme,
    weekStartsOn: value.weekStartsOn === 0 ? 0 : value.weekStartsOn === 1 ? 1 : defaults.weekStartsOn,
    dashboardNutrients: [...new Set(dashboard)].slice(0, 12),
    labelRegion: oneOf(value.labelRegion, ['eu', 'us'] as const) ?? defaults.labelRegion,
    haptics: asBoolean(value.haptics, defaults.haptics),
    ai: {
      mode: oneOf(ai.mode, ['auto', 'demo'] as const) ?? defaults.ai.mode,
      model: asString(ai.model, 80) ?? defaults.ai.model,
    },
    openFoodFacts: {
      country: /^[a-z]{2,5}$/.test(String(off.country ?? '')) ? String(off.country) : defaults.openFoodFacts.country,
    },
    csvStyle: oneOf(value.csvStyle, ['auto', 'comma', 'semicolon'] as const) ?? defaults.csvStyle,
    onboarded: asBoolean(value.onboarded, defaults.onboarded),
  };
}

export function sanitizeCustomDefinitions(
  value: unknown,
  now: string = new Date().toISOString(),
): CustomNutrientDefinition[] {
  if (!Array.isArray(value)) return [];
  const result: CustomNutrientDefinition[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = asString(item.id, 60);
    const name = asString(item.name, 60);
    if (!id || !name || result.some((existing) => existing.id === id)) continue;
    result.push({ id, name, unit: asString(item.unit, 12) ?? '', createdAt: asTimestamp(item.createdAt, now) });
  }
  return result;
}
