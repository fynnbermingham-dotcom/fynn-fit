import { customKey } from './nutrients';
import { roundTo } from './units';
import type {
  CustomNutrientAmount,
  EntrySource,
  EntryUnit,
  FoodProduct,
  LoggedEntry,
  MealType,
  MeasureUnit,
  NutrientAmounts,
  NutrientGoal,
  NutrientId,
  NutrientProfile,
  NutrientTotals,
  StoredNutrientId,
} from './types';
import { newId } from './ids';

// ---------------------------------------------------------------------------
// Portions
// ---------------------------------------------------------------------------

export function emptyAmounts(): NutrientAmounts {
  return { values: {}, custom: [] };
}

export function emptyProfile(basis: NutrientProfile['basis'] = 'per100g'): NutrientProfile {
  return { basis, values: {}, custom: [] };
}

/** The weight/volume unit a product's numbers are based on. */
export function basisUnit(product: Pick<FoodProduct, 'nutrients' | 'serving'>): MeasureUnit {
  if (product.nutrients.basis === 'per100ml') return 'ml';
  if (product.nutrients.basis === 'per100g') return 'g';
  return product.serving.unit;
}

/** Units a product can be logged in, the most natural one first. */
export function entryUnitsFor(product: Pick<FoodProduct, 'nutrients' | 'serving'>): EntryUnit[] {
  const hasServing = product.serving.size > 0;
  if (product.nutrients.basis === 'perServing') {
    return hasServing ? ['serving', product.serving.unit] : ['serving'];
  }
  const unit = basisUnit(product);
  return hasServing ? ['serving', unit] : [unit];
}

export interface ResolvedPortion {
  /** The portion in grams or millilitres (0 when it cannot be known). */
  amount: number;
  amountUnit: MeasureUnit;
  /** Multiply the product's nutrient profile by this to get the portion. */
  factor: number;
  /** The portion expressed in servings, when the serving size is known. */
  servings?: number;
}

export function resolvePortion(
  product: Pick<FoodProduct, 'nutrients' | 'serving'>,
  quantity: number,
  unit: EntryUnit,
): ResolvedPortion {
  const { serving, nutrients } = product;
  const safeQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  const hasServing = serving.size > 0;

  let amount: number;
  let amountUnit: MeasureUnit;
  let servings: number | undefined;
  if (unit === 'serving') {
    amount = hasServing ? safeQuantity * serving.size : 0;
    amountUnit = serving.unit;
    servings = safeQuantity;
  } else {
    amount = safeQuantity;
    amountUnit = unit;
    servings = hasServing ? safeQuantity / serving.size : undefined;
  }

  let factor: number;
  if (nutrients.basis === 'perServing') {
    factor = servings ?? 0;
  } else {
    factor = amount / 100;
  }
  return { amount: roundTo(amount, 3), amountUnit, factor, servings };
}

/**
 * Net (available) carbohydrates. EU labels already exclude fibre, so the
 * label value is used as is; US-style labels have fibre subtracted.
 */
export function computeNetCarbs(
  values: Partial<Record<StoredNutrientId, number>>,
  carbsIncludeFiber: boolean,
): number | undefined {
  const carbs = values.carbs;
  if (carbs === undefined) return undefined;
  if (!carbsIncludeFiber) return carbs;
  return Math.max(0, carbs - (values.fiber ?? 0));
}

/** Scales a nutrient profile to an absolute amount and adds net carbs. */
export function scaleProfile(
  profile: NutrientProfile,
  factor: number,
  carbsIncludeFiber: boolean,
): NutrientAmounts {
  const values: NutrientAmounts['values'] = {};
  for (const [id, value] of Object.entries(profile.values) as [StoredNutrientId, number | undefined][]) {
    if (value === undefined || !Number.isFinite(value)) continue;
    values[id] = roundTo(value * factor, 4);
  }
  const netCarbs = computeNetCarbs(profile.values, carbsIncludeFiber);
  if (netCarbs !== undefined) values.netCarbs = roundTo(netCarbs * factor, 4);
  const custom: CustomNutrientAmount[] = profile.custom
    .filter((item) => Number.isFinite(item.amount))
    .map((item) => ({ ...item, amount: roundTo(item.amount * factor, 4) }));
  return { values, custom };
}

export function portionNutrients(product: FoodProduct, quantity: number, unit: EntryUnit): NutrientAmounts {
  const portion = resolvePortion(product, quantity, unit);
  return scaleProfile(product.nutrients, portion.factor, product.carbsIncludeFiber);
}

/** What a portion costs, from the product's price. Undefined when unknown. */
export function portionCost(product: FoodProduct, quantity: number, unit: EntryUnit): number | undefined {
  const price = product.price;
  if (!price || !(price.amount >= 0) || !(price.packageSize > 0)) return undefined;
  const portion = resolvePortion(product, quantity, unit);
  if (price.packageUnit === 'serving') {
    if (portion.servings === undefined) return undefined;
    return roundTo((price.amount * portion.servings) / price.packageSize, 3);
  }
  if (portion.amount <= 0) return undefined;
  return roundTo((price.amount * portion.amount) / price.packageSize, 3);
}

/** Price per 100 g/ml, for comparing products. */
export function pricePer100(product: FoodProduct): number | undefined {
  const price = product.price;
  if (!price || !(price.packageSize > 0)) return undefined;
  if (price.packageUnit === 'serving') {
    if (!(product.serving.size > 0)) return undefined;
    return (price.amount / (price.packageSize * product.serving.size)) * 100;
  }
  return (price.amount / price.packageSize) * 100;
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

export interface LogOptions {
  quantity: number;
  unit: EntryUnit;
  meal: MealType;
  date: string;
  source?: EntrySource;
  /** Overrides the cost calculated from the product's price. */
  cost?: number;
  note?: string;
  demo?: boolean;
  id?: string;
  loggedAt?: string;
}

/** Creates a diary entry with a nutrient and cost snapshot of the portion. */
export function buildEntry(product: FoodProduct, options: LogOptions): LoggedEntry {
  const portion = resolvePortion(product, options.quantity, options.unit);
  const nutrients = scaleProfile(product.nutrients, portion.factor, product.carbsIncludeFiber);
  const cost = options.cost ?? portionCost(product, options.quantity, options.unit);
  const entry: LoggedEntry = {
    id: options.id ?? newId(),
    date: options.date,
    meal: options.meal,
    loggedAt: options.loggedAt ?? new Date().toISOString(),
    productId: product.id,
    name: product.name,
    quantity: options.quantity,
    unit: options.unit,
    amount: portion.amount,
    amountUnit: portion.amountUnit,
    nutrients,
    source: options.source ?? 'manual',
  };
  if (product.brand) entry.brand = product.brand;
  if (product.emoji) entry.emoji = product.emoji;
  if (product.additives.length > 0) entry.additives = [...product.additives];
  if (cost !== undefined) entry.cost = cost;
  if (options.note) entry.note = options.note;
  if (options.demo) entry.demo = true;
  return entry;
}

/**
 * Changes the portion of an existing entry. Uses the product when it still
 * exists; otherwise scales the stored snapshot proportionally.
 */
export function rescaleEntry(
  entry: LoggedEntry,
  product: FoodProduct | undefined,
  quantity: number,
  unit: EntryUnit,
): LoggedEntry {
  if (product) {
    const rebuilt = buildEntry(product, {
      quantity,
      unit,
      meal: entry.meal,
      date: entry.date,
      source: entry.source,
      id: entry.id,
      loggedAt: entry.loggedAt,
      note: entry.note,
      demo: entry.demo,
    });
    return rebuilt;
  }
  const ratio = entry.quantity > 0 && unit === entry.unit ? quantity / entry.quantity : 1;
  return {
    ...entry,
    quantity,
    unit,
    amount: roundTo(entry.amount * ratio, 3),
    nutrients: scaleAmounts(entry.nutrients, ratio),
    ...(entry.cost !== undefined ? { cost: roundTo(entry.cost * ratio, 3) } : {}),
  };
}

export function scaleAmounts(amounts: NutrientAmounts, factor: number): NutrientAmounts {
  const values: NutrientAmounts['values'] = {};
  for (const [id, value] of Object.entries(amounts.values) as [NutrientId, number | undefined][]) {
    if (value !== undefined) values[id] = roundTo(value * factor, 4);
  }
  return {
    values,
    custom: amounts.custom.map((item) => ({ ...item, amount: roundTo(item.amount * factor, 4) })),
  };
}

// ---------------------------------------------------------------------------
// Totals
// ---------------------------------------------------------------------------

/** Adds one set of amounts into a totals object (mutates `totals`). */
export function addToTotals(totals: NutrientTotals, amounts: NutrientAmounts): NutrientTotals {
  for (const [id, value] of Object.entries(amounts.values) as [NutrientId, number | undefined][]) {
    if (value === undefined || !Number.isFinite(value)) continue;
    totals[id] = (totals[id] ?? 0) + value;
  }
  for (const item of amounts.custom) {
    if (!Number.isFinite(item.amount)) continue;
    const key = customKey(item.id);
    totals[key] = (totals[key] ?? 0) + item.amount;
  }
  return totals;
}

export function totalsOf(entries: readonly LoggedEntry[]): NutrientTotals {
  const totals: NutrientTotals = {};
  for (const entry of entries) addToTotals(totals, entry.nutrients);
  return totals;
}

export function amountsToTotals(amounts: NutrientAmounts): NutrientTotals {
  return addToTotals({}, amounts);
}

export function sumCost(entries: readonly LoggedEntry[]): number {
  let total = 0;
  for (const entry of entries) total += entry.cost ?? 0;
  return roundTo(total, 2);
}

// ---------------------------------------------------------------------------
// Energy
// ---------------------------------------------------------------------------

/** Atwater factors, kcal per gram. */
export const KCAL_PER_GRAM = { protein: 4, carbs: 4, fat: 9, fiber: 2, alcohol: 7 } as const;

/**
 * Energy calculated from the macros (4/4/9, fibre 2, alcohol 7 kcal per g).
 * Used to fill in missing calories and to sanity-check scanned labels.
 */
export function estimateEnergy(
  values: Partial<Record<StoredNutrientId, number>>,
  carbsIncludeFiber: boolean,
): number | undefined {
  const { protein, carbs, fat } = values;
  if (protein === undefined && carbs === undefined && fat === undefined) return undefined;
  const fiber = values.fiber ?? 0;
  const available = computeNetCarbs(values, carbsIncludeFiber) ?? 0;
  return (
    (protein ?? 0) * KCAL_PER_GRAM.protein +
    available * KCAL_PER_GRAM.carbs +
    (fat ?? 0) * KCAL_PER_GRAM.fat +
    fiber * KCAL_PER_GRAM.fiber +
    (values.alcohol ?? 0) * KCAL_PER_GRAM.alcohol
  );
}

export interface EnergyCheck {
  stated: number;
  estimated: number;
}

/**
 * Returns the stated and calculated energy when they disagree by more than
 * 20% (and at least 20 kcal), which usually means a misread label value.
 */
export function energyMismatch(
  values: Partial<Record<StoredNutrientId, number>>,
  carbsIncludeFiber: boolean,
): EnergyCheck | undefined {
  const stated = values.energy;
  const estimated = estimateEnergy(values, carbsIncludeFiber);
  if (stated === undefined || estimated === undefined) return undefined;
  if (values.protein === undefined || values.carbs === undefined || values.fat === undefined) return undefined;
  const difference = Math.abs(stated - estimated);
  if (difference <= 20 || difference <= 0.2 * Math.max(stated, estimated)) return undefined;
  return { stated, estimated: Math.round(estimated) };
}

export interface MacroEnergy {
  protein: number;
  carbs: number;
  fat: number;
  alcohol: number;
  /** Sum of the four parts, which can differ slightly from label energy. */
  total: number;
}

/** kcal contributed by each macro, for the split shown in the energy ring. */
export function macroEnergy(totals: NutrientTotals): MacroEnergy {
  const protein = (totals.protein ?? 0) * KCAL_PER_GRAM.protein;
  const carbs = (totals.netCarbs ?? totals.carbs ?? 0) * KCAL_PER_GRAM.carbs;
  const fat = (totals.fat ?? 0) * KCAL_PER_GRAM.fat;
  const alcohol = (totals.alcohol ?? 0) * KCAL_PER_GRAM.alcohol;
  return { protein, carbs, fat, alcohol, total: protein + carbs + fat + alcohol };
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

/**
 * - `none`: no goal set
 * - `ok`: on track (below a limit, or still working towards a target)
 * - `near`: within 20% of a limit
 * - `over`: above a limit
 * - `met`: target reached
 */
export type GoalStatus = 'none' | 'ok' | 'near' | 'over' | 'met';

export const NEAR_LIMIT_RATIO = 0.8;

export interface GoalProgress {
  status: GoalStatus;
  /** value / goal (0 when there is no goal). */
  ratio: number;
  /** How much is left before the goal amount is reached (never negative). */
  remaining: number;
  /** How far past the goal amount (never negative). */
  over: number;
}

export function goalProgress(value: number, goal: NutrientGoal | undefined): GoalProgress {
  if (!goal || !(goal.amount > 0)) return { status: 'none', ratio: 0, remaining: 0, over: 0 };
  const ratio = value / goal.amount;
  const remaining = Math.max(0, goal.amount - value);
  const over = Math.max(0, value - goal.amount);
  // A tiny tolerance keeps "exactly at the limit" from flickering to "over".
  const epsilon = 1e-6;
  let status: GoalStatus;
  if (goal.kind === 'limit') {
    if (ratio > 1 + epsilon) status = 'over';
    else if (ratio >= NEAR_LIMIT_RATIO) status = 'near';
    else status = 'ok';
  } else {
    status = ratio >= 1 - epsilon ? 'met' : 'ok';
  }
  return { status, ratio, remaining, over };
}

// ---------------------------------------------------------------------------
// Product helpers
// ---------------------------------------------------------------------------

/** Nutrients of one serving, or undefined when the serving size is unknown. */
export function perServingAmounts(product: FoodProduct): NutrientAmounts | undefined {
  if (product.nutrients.basis === 'perServing') {
    return scaleProfile(product.nutrients, 1, product.carbsIncludeFiber);
  }
  if (!(product.serving.size > 0)) return undefined;
  return scaleProfile(product.nutrients, product.serving.size / 100, product.carbsIncludeFiber);
}

/** Nutrients per 100 g/ml, or undefined when they cannot be derived. */
export function per100Amounts(product: FoodProduct): NutrientAmounts | undefined {
  if (product.nutrients.basis !== 'perServing') {
    return scaleProfile(product.nutrients, 1, product.carbsIncludeFiber);
  }
  if (!(product.serving.size > 0)) return undefined;
  return scaleProfile(product.nutrients, 100 / product.serving.size, product.carbsIncludeFiber);
}

/** Calories of the default serving (or per 100 when no serving is set). */
export function defaultPortionEnergy(product: FoodProduct): number | undefined {
  const amounts = perServingAmounts(product) ?? per100Amounts(product);
  return amounts?.values.energy;
}

/** The quantity and unit used for one-tap logging. */
export function defaultPortion(product: FoodProduct): { quantity: number; unit: EntryUnit } {
  if (product.nutrients.basis === 'perServing' || product.serving.size > 0) {
    return { quantity: 1, unit: 'serving' };
  }
  return { quantity: 100, unit: basisUnit(product) };
}

/** "1 slice (35 g)", "200 ml", "1 serving". */
export function describeServing(product: Pick<FoodProduct, 'serving' | 'nutrients'>): string {
  const { serving } = product;
  const size = serving.size > 0 ? `${roundTo(serving.size, 1)} ${serving.unit}` : undefined;
  if (serving.label && size) return `${serving.label} (${size})`;
  if (serving.label) return serving.label;
  if (size) return size;
  return product.nutrients.basis === 'perServing' ? '1 serving' : `100 ${basisUnit(product)}`;
}

/** "2 x slice (70 g)", "150 g". */
export function describeEntryAmount(entry: LoggedEntry, servingLabel?: string): string {
  const amount = entry.amount > 0 ? `${roundTo(entry.amount, 1)} ${entry.amountUnit}` : undefined;
  if (entry.unit === 'serving') {
    const count = roundTo(entry.quantity, 2);
    const label = servingLabel ?? (count === 1 ? 'serving' : 'servings');
    const base = servingLabel ? `${count} × ${label}` : `${count} ${label}`;
    return amount ? `${base} (${amount})` : base;
  }
  return amount ?? '';
}
