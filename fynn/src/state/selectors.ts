/**
 * Derived data and the hooks that read it. Expensive groupings are cached by
 * the identity of the array they were computed from, so they are recomputed
 * only when the diary or the catalog actually changes.
 */
import { useEffect, useMemo, useState } from 'react';
import { todayISO, type ISODate } from '@/domain/dates';
import { groupByDate, summarizeDay, type DaySummary } from '@/domain/insights';
import {
  GROUP_ORDER,
  isCustomKey,
  NUTRIENTS,
  customKey,
  nutrientView,
  type DisplayPreferences,
  type NutrientView,
} from '@/domain/nutrients';
import type {
  CustomNutrientDefinition,
  FoodProduct,
  LoggedEntry,
  NutrientGroup,
  NutrientKey,
} from '@/domain/types';
import { useApp } from './store';

const EMPTY_ENTRIES: LoggedEntry[] = [];

let byDateSource: readonly LoggedEntry[] | undefined;
let byDateCache = new Map<ISODate, LoggedEntry[]>();

export function entriesByDate(entries: readonly LoggedEntry[]): Map<ISODate, LoggedEntry[]> {
  if (entries !== byDateSource) {
    byDateCache = groupByDate(entries);
    byDateSource = entries;
  }
  return byDateCache;
}

let productMapSource: readonly FoodProduct[] | undefined;
let productMapCache = new Map<string, FoodProduct>();

export function productMap(products: readonly FoodProduct[]): Map<string, FoodProduct> {
  if (products !== productMapSource) {
    productMapCache = new Map(products.map((product) => [product.id, product]));
    productMapSource = products;
  }
  return productMapCache;
}

export function useEntriesByDate(): Map<ISODate, LoggedEntry[]> {
  return entriesByDate(useApp((state) => state.entries));
}

export function useDayEntries(date: ISODate): LoggedEntry[] {
  return useEntriesByDate().get(date) ?? EMPTY_ENTRIES;
}

export function useDaySummary(date: ISODate): DaySummary {
  const entries = useDayEntries(date);
  return useMemo(() => summarizeDay(date, entries), [date, entries]);
}

export function useProductMap(): Map<string, FoodProduct> {
  return productMap(useApp((state) => state.products));
}

export function useProduct(id: string | undefined): FoodProduct | undefined {
  const map = useProductMap();
  return id ? map.get(id) : undefined;
}

/** The unit choices (kcal or kJ, salt or sodium) as a stable object. */
export function useDisplayPrefs(): DisplayPreferences {
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const sodiumDisplay = useApp((state) => state.settings.sodiumDisplay);
  return useMemo(() => ({ energyUnit, sodiumDisplay }), [energyUnit, sodiumDisplay]);
}

/** A function that presents any nutrient with the user's units applied. */
export function useNutrientViews(): (key: NutrientKey) => NutrientView {
  const prefs = useDisplayPrefs();
  const customNutrients = useApp((state) => state.customNutrients);
  return useMemo(() => {
    const cache = new Map<NutrientKey, NutrientView>();
    return (key: NutrientKey) => {
      let view = cache.get(key);
      if (!view) {
        view = nutrientView(key, prefs, customNutrients);
        cache.set(key, view);
      }
      return view;
    };
  }, [prefs, customNutrients]);
}

/** Every nutrient key the app knows, standard ones first, in display order. */
export function allNutrientKeys(customNutrients: readonly CustomNutrientDefinition[]): NutrientKey[] {
  return [...NUTRIENTS.map((nutrient) => nutrient.id), ...customNutrients.map((item) => customKey(item.id))];
}

export function groupOfKey(key: NutrientKey): NutrientGroup {
  if (isCustomKey(key)) return 'custom';
  return NUTRIENTS.find((nutrient) => nutrient.id === key)?.group ?? 'macros';
}

export function keysByGroup(customNutrients: readonly CustomNutrientDefinition[]): Record<NutrientGroup, NutrientKey[]> {
  const groups: Record<NutrientGroup, NutrientKey[]> = { macros: [], minerals: [], vitamins: [], custom: [] };
  for (const key of allNutrientKeys(customNutrients)) groups[groupOfKey(key)].push(key);
  return groups;
}

export { GROUP_ORDER };

/** Today's date, kept current when the app stays open past midnight. */
export function useToday(): ISODate {
  const [today, setToday] = useState(() => todayISO());
  useEffect(() => {
    const refresh = () => setToday(todayISO());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}
