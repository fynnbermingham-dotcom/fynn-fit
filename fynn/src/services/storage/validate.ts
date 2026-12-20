import {
  sanitizeCustomDefinitions,
  sanitizeEntry,
  sanitizeGoals,
  sanitizeProduct,
  sanitizeSettings,
} from '@/domain/sanitize';
import { getAppLocale } from '@/domain/units';
import type { FoodProduct, LoggedEntry } from '@/domain/types';
import type { StoredData } from './DataStore';

/** Raw values as they come out of a storage engine, before validation. */
export interface RawStoredData {
  settings: unknown;
  goals: unknown;
  customNutrients: unknown;
  products: readonly unknown[];
  entries: readonly unknown[];
}

/**
 * Validates everything read from storage. Records that cannot be repaired
 * are skipped instead of crashing the app on start-up.
 */
export function validateStoredData(raw: RawStoredData): StoredData {
  const now = new Date().toISOString();
  const products: FoodProduct[] = [];
  for (const item of raw.products) {
    const product = sanitizeProduct(item, now);
    if (product) products.push(product);
  }
  const entries: LoggedEntry[] = [];
  for (const item of raw.entries) {
    const entry = sanitizeEntry(item, now);
    if (entry) entries.push(entry);
  }
  return {
    settings: raw.settings === undefined ? undefined : sanitizeSettings(raw.settings, getAppLocale()),
    goals: raw.goals === undefined ? undefined : sanitizeGoals(raw.goals, now),
    customNutrients:
      raw.customNutrients === undefined ? undefined : sanitizeCustomDefinitions(raw.customNutrients, now),
    products,
    entries,
  };
}
