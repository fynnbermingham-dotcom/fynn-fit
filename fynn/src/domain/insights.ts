import { addToTotals } from './calc';
import { customIdFromKey, isCustomKey } from './nutrients';
import { roundTo } from './units';
import type { ISODate } from './dates';
import { MEAL_TYPES, type LoggedEntry, type MealType, type NutrientKey, type NutrientTotals } from './types';

function zeroPerMeal(): Record<MealType, number> {
  return { breakfast: 0, lunch: 0, dinner: 0, snacks: 0 };
}

/** Groups entries by their local calendar day. */
export function groupByDate(entries: readonly LoggedEntry[]): Map<ISODate, LoggedEntry[]> {
  const map = new Map<ISODate, LoggedEntry[]>();
  for (const entry of entries) {
    const list = map.get(entry.date);
    if (list) list.push(entry);
    else map.set(entry.date, [entry]);
  }
  return map;
}

export function groupByMeal(entries: readonly LoggedEntry[]): Record<MealType, LoggedEntry[]> {
  const groups: Record<MealType, LoggedEntry[]> = { breakfast: [], lunch: [], dinner: [], snacks: [] };
  for (const entry of entries) groups[entry.meal].push(entry);
  for (const meal of MEAL_TYPES) {
    groups[meal].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
  }
  return groups;
}

export interface DaySummary {
  date: ISODate;
  entryCount: number;
  totals: NutrientTotals;
  cost: number;
  /** Entries that have no price, so the cost is known to be incomplete. */
  unpricedCount: number;
  costByMeal: Record<MealType, number>;
  energyByMeal: Record<MealType, number>;
}

export function summarizeDay(date: ISODate, entries: readonly LoggedEntry[]): DaySummary {
  const totals: NutrientTotals = {};
  const costByMeal = zeroPerMeal();
  const energyByMeal = zeroPerMeal();
  let cost = 0;
  let unpricedCount = 0;
  for (const entry of entries) {
    addToTotals(totals, entry.nutrients);
    energyByMeal[entry.meal] += entry.nutrients.values.energy ?? 0;
    if (entry.cost === undefined) {
      unpricedCount += 1;
    } else {
      cost += entry.cost;
      costByMeal[entry.meal] += entry.cost;
    }
  }
  return {
    date,
    entryCount: entries.length,
    totals,
    cost: roundTo(cost, 2),
    unpricedCount,
    costByMeal,
    energyByMeal,
  };
}

export interface RangeSummary {
  /** One summary for every day in the range, including empty days. */
  days: DaySummary[];
  /** Days with at least one entry. Averages are taken over these days. */
  loggedDays: number;
  totals: NutrientTotals;
  averages: NutrientTotals;
  cost: number;
  averageCost: number;
  unpricedCount: number;
  costByMeal: Record<MealType, number>;
}

/**
 * Summarises a list of days. Averages are per *logged* day, so a day on
 * which nothing was recorded does not drag the average down.
 */
export function summarizeRange(dates: readonly ISODate[], byDate: Map<ISODate, LoggedEntry[]>): RangeSummary {
  const days = dates.map((date) => summarizeDay(date, byDate.get(date) ?? []));
  const totals: NutrientTotals = {};
  const costByMeal = zeroPerMeal();
  let loggedDays = 0;
  let cost = 0;
  let unpricedCount = 0;
  for (const day of days) {
    if (day.entryCount === 0) continue;
    loggedDays += 1;
    cost += day.cost;
    unpricedCount += day.unpricedCount;
    for (const meal of MEAL_TYPES) costByMeal[meal] += day.costByMeal[meal];
    for (const [key, value] of Object.entries(day.totals) as [NutrientKey, number][]) {
      totals[key] = (totals[key] ?? 0) + value;
    }
  }
  const averages: NutrientTotals = {};
  if (loggedDays > 0) {
    for (const [key, value] of Object.entries(totals) as [NutrientKey, number][]) {
      averages[key] = value / loggedDays;
    }
  }
  return {
    days,
    loggedDays,
    totals,
    averages,
    cost: roundTo(cost, 2),
    averageCost: loggedDays > 0 ? roundTo(cost / loggedDays, 2) : 0,
    unpricedCount,
    costByMeal,
  };
}

/** The amount of one nutrient in one entry (0 when it has none). */
export function entryValue(entry: LoggedEntry, key: NutrientKey): number {
  if (isCustomKey(key)) {
    const id = customIdFromKey(key);
    return entry.nutrients.custom.find((item) => item.id === id)?.amount ?? 0;
  }
  return entry.nutrients.values[key] ?? 0;
}

export interface SourceShare {
  /** Stable identity of the food across entries. */
  id: string;
  name: string;
  emoji?: string;
  productId?: string;
  amount: number;
  /** Fraction of the total, 0..1. */
  share: number;
  /** How many times it was logged in the period. */
  count: number;
}

function rankSources(
  entries: readonly LoggedEntry[],
  valueOf: (entry: LoggedEntry) => number,
  limit: number,
): SourceShare[] {
  const groups = new Map<string, SourceShare>();
  let total = 0;
  for (const entry of entries) {
    const amount = valueOf(entry);
    if (!(amount > 0)) continue;
    total += amount;
    const id = entry.productId ?? `name:${entry.name.trim().toLowerCase()}`;
    const existing = groups.get(id);
    if (existing) {
      existing.amount += amount;
      existing.count += 1;
    } else {
      groups.set(id, {
        id,
        name: entry.name,
        emoji: entry.emoji,
        productId: entry.productId,
        amount,
        share: 0,
        count: 1,
      });
    }
  }
  const ranked = [...groups.values()].sort((a, b) => b.amount - a.amount);
  for (const item of ranked) item.share = total > 0 ? item.amount / total : 0;
  if (ranked.length <= limit) return ranked;
  const top = ranked.slice(0, limit - 1);
  const rest = ranked.slice(limit - 1);
  const restAmount = rest.reduce((sum, item) => sum + item.amount, 0);
  top.push({
    id: 'other',
    name: `Other (${rest.length} foods)`,
    amount: restAmount,
    share: total > 0 ? restAmount / total : 0,
    count: rest.reduce((sum, item) => sum + item.count, 0),
  });
  return top;
}

/** The foods that contributed most of a nutrient, largest first. */
export function topSources(entries: readonly LoggedEntry[], key: NutrientKey, limit = 6): SourceShare[] {
  return rankSources(entries, (entry) => entryValue(entry, key), limit);
}

/** The foods most money was spent on, largest first. */
export function topSpending(entries: readonly LoggedEntry[], limit = 6): SourceShare[] {
  return rankSources(entries, (entry) => entry.cost ?? 0, limit);
}

export interface AdditiveCount {
  code: string;
  /** Number of logged entries that contained it. */
  count: number;
  foods: string[];
}

export function additiveCounts(entries: readonly LoggedEntry[]): AdditiveCount[] {
  const map = new Map<string, AdditiveCount>();
  for (const entry of entries) {
    for (const code of entry.additives ?? []) {
      const existing = map.get(code);
      if (existing) {
        existing.count += 1;
        if (!existing.foods.includes(entry.name)) existing.foods.push(entry.name);
      } else {
        map.set(code, { code, count: 1, foods: [entry.name] });
      }
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

/** Relative change from `previous` to `current`, or undefined without a base. */
export function changeRatio(current: number, previous: number): number | undefined {
  if (!(previous > 0) || !Number.isFinite(current)) return undefined;
  return (current - previous) / previous;
}

export interface SpendingStats {
  total: number;
  averagePerLoggedDay: number;
  /** Cost of 1000 kcal, counting only entries that have a price. */
  costPer1000Kcal?: number;
  /** Cost of 100 g protein, counting only entries that have a price. */
  costPer100gProtein?: number;
  byMeal: Record<MealType, number>;
  unpricedCount: number;
  pricedCount: number;
}

export function spendingStats(entries: readonly LoggedEntry[], loggedDays: number): SpendingStats {
  const byMeal = zeroPerMeal();
  let total = 0;
  let pricedEnergy = 0;
  let pricedProtein = 0;
  let unpricedCount = 0;
  let pricedCount = 0;
  for (const entry of entries) {
    if (entry.cost === undefined) {
      unpricedCount += 1;
      continue;
    }
    pricedCount += 1;
    total += entry.cost;
    byMeal[entry.meal] += entry.cost;
    pricedEnergy += entry.nutrients.values.energy ?? 0;
    pricedProtein += entry.nutrients.values.protein ?? 0;
  }
  return {
    total: roundTo(total, 2),
    averagePerLoggedDay: loggedDays > 0 ? roundTo(total / loggedDays, 2) : 0,
    costPer1000Kcal: pricedEnergy > 0 ? roundTo((total / pricedEnergy) * 1000, 2) : undefined,
    costPer100gProtein: pricedProtein > 0 ? roundTo((total / pricedProtein) * 100, 2) : undefined,
    byMeal,
    unpricedCount,
    pricedCount,
  };
}
