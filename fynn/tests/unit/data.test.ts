import { describe, expect, it } from 'vitest';
import { createDemoEntries } from '@/data/demoLog';
import { createSampleProducts } from '@/data/sampleFoods';
import { additiveInfo, additiveLabel, cleanAdditives, normalizeAdditive, parseAdditives } from '@/domain/additives';
import { cleanBarcode, gtinCheckDigit, isValidGtin, sameBarcode, withCheckDigit } from '@/domain/barcode';
import { energyMismatch, goalProgress } from '@/domain/calc';
import { lastNDays } from '@/domain/dates';
import { defaultSettings } from '@/domain/defaults';
import {
  additiveCounts,
  changeRatio,
  groupByDate,
  groupByMeal,
  spendingStats,
  summarizeRange,
  topSources,
  topSpending,
} from '@/domain/insights';
import { defaultGoals } from '@/domain/nutrients';
import {
  sanitizeEntry,
  sanitizeGoals,
  sanitizeMeal,
  sanitizeProduct,
  sanitizeSettings,
} from '@/domain/sanitize';

describe('barcodes', () => {
  it('calculates and validates GTIN check digits', () => {
    expect(gtinCheckDigit('871234567890')).toBe(6);
    expect(isValidGtin('8712345678906')).toBe(true);
    expect(isValidGtin('8712345678905')).toBe(false);
    expect(isValidGtin('96385074')).toBe(true); // EAN-8
    expect(isValidGtin('036000291452')).toBe(true); // UPC-A
    expect(isValidGtin('12345')).toBe(false);
    expect(isValidGtin(withCheckDigit('200000000001'))).toBe(true);
  });

  it('cleans typed codes and compares UPC with EAN forms', () => {
    expect(cleanBarcode(' 8712-3456 78906 ')).toBe('8712345678906');
    expect(sameBarcode('036000291452', '0036000291452')).toBe(true);
    expect(sameBarcode('036000291452', undefined)).toBe(false);
  });
});

describe('additives', () => {
  it('normalises the many ways an E-number is written', () => {
    expect(normalizeAdditive('e 330')).toBe('E330');
    expect(normalizeAdditive('E-150d')).toBe('E150d');
    expect(normalizeAdditive('en:e1422')).toBe('E1422');
    expect(normalizeAdditive('E12')).toBeUndefined();
    expect(normalizeAdditive('vitamin E')).toBeUndefined();
  });

  it('finds E-numbers in an ingredient list', () => {
    const text = 'Water, sugar, colour (E150d), acid: E 338, preservative E-202, emulsifier (e322).';
    expect(parseAdditives(text)).toEqual(['E150d', 'E202', 'E322', 'E338']);
    expect(parseAdditives('Vitamin E, 100% peanuts')).toEqual([]);
    expect(cleanAdditives(['en:e330', 'E330', 42, 'nope'])).toEqual(['E330']);
  });

  it('names known additives and tolerates unknown ones', () => {
    expect(additiveInfo('E330')?.name).toBe('Citric acid');
    expect(additiveLabel('E150d')).toContain('E150d');
    expect(additiveLabel('E1599')).toBe('E1599');
  });
});

describe('sample foods', () => {
  const products = createSampleProducts();

  it('has unique ids, names and valid barcodes', () => {
    expect(products.length).toBeGreaterThanOrEqual(35);
    expect(new Set(products.map((p) => p.id)).size).toBe(products.length);
    expect(new Set(products.map((p) => p.name)).size).toBe(products.length);
    for (const product of products) {
      expect(product.barcode && isValidGtin(product.barcode), product.name).toBe(true);
      expect(product.serving.size, product.name).toBeGreaterThan(0);
    }
  });

  it('has calories that agree with the macros', () => {
    for (const product of products) {
      const mismatch = energyMismatch(product.nutrients.values, product.carbsIncludeFiber);
      expect(mismatch, `${product.name}: ${JSON.stringify(mismatch)}`).toBeUndefined();
    }
  });

  it('keeps sub-nutrients within their parents', () => {
    for (const product of products) {
      const v = product.nutrients.values;
      if (v.sugars !== undefined && v.carbs !== undefined) expect(v.sugars, product.name).toBeLessThanOrEqual(v.carbs);
      if (v.addedSugars !== undefined && v.sugars !== undefined) expect(v.addedSugars, product.name).toBeLessThanOrEqual(v.sugars);
      if (v.saturatedFat !== undefined && v.fat !== undefined) expect(v.saturatedFat, product.name).toBeLessThanOrEqual(v.fat);
      const fatParts = (v.saturatedFat ?? 0) + (v.monounsaturatedFat ?? 0) + (v.polyunsaturatedFat ?? 0) + (v.transFat ?? 0);
      if (v.fat !== undefined) expect(fatParts, product.name).toBeLessThanOrEqual(v.fat + 0.5);
    }
  });
});

describe('demo diary', () => {
  const products = createSampleProducts();
  const today = '2026-12-13';
  const entries = createDemoEntries(products, { today, days: 14, now: new Date(2026, 11, 13, 21, 0) });
  const byDate = groupByDate(entries);

  it('is deterministic and flagged as demo data', () => {
    const again = createDemoEntries(products, { today, days: 14, now: new Date(2026, 11, 13, 21, 0) });
    expect(again).toEqual(entries);
    expect(entries.every((entry) => entry.demo === true && entry.source === 'demo')).toBe(true);
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length);
  });

  it('produces believable days', () => {
    const range = summarizeRange(lastNDays(today, 14), byDate);
    expect(range.loggedDays).toBeGreaterThanOrEqual(11);
    for (const day of range.days) {
      if (day.entryCount === 0) continue;
      expect(day.totals.energy, day.date).toBeGreaterThan(1300);
      expect(day.totals.energy, day.date).toBeLessThan(3200);
      expect(day.cost, day.date).toBeGreaterThan(2);
      expect(day.cost, day.date).toBeLessThan(15);
    }
    expect(range.averages.energy).toBeGreaterThan(1700);
    expect(range.averages.energy).toBeLessThan(2500);
    // Salt should hover around the 6 g limit so the warnings are visible.
    expect(range.averages.sodium).toBeGreaterThan(1600);
    expect(range.averages.sodium).toBeLessThan(3600);
  });

  it('leaves the rest of today empty early in the day', () => {
    const morning = createDemoEntries(products, { today, days: 1, now: new Date(2026, 11, 13, 9, 0) });
    expect(new Set(morning.map((entry) => entry.meal))).toEqual(new Set(['breakfast']));
  });

  it('supports the insight calculations', () => {
    const range = summarizeRange(lastNDays(today, 14), byDate);
    const saltSources = topSources(entries, 'sodium', 5);
    expect(saltSources).toHaveLength(5);
    expect(saltSources[4]?.id).toBe('other');
    expect(saltSources.reduce((sum, item) => sum + item.share, 0)).toBeCloseTo(1);
    expect(topSources(entries, 'custom:caffeine')[0]?.name).toMatch(/Coffee|Cola|chocolate|tea/i);
    expect(topSpending(entries, 3)[0]?.amount).toBeGreaterThan(0);

    const stats = spendingStats(entries, range.loggedDays);
    expect(stats.total).toBeCloseTo(range.cost, 1);
    expect(stats.costPer1000Kcal).toBeGreaterThan(1);
    expect(stats.unpricedCount).toBe(0);

    const additives = additiveCounts(entries);
    expect(additives.length).toBeGreaterThan(3);
    expect(additives[0]?.count).toBeGreaterThanOrEqual(additives[1]?.count ?? 0);

    const todayMeals = groupByMeal(byDate.get(today) ?? []);
    expect(todayMeals.breakfast.length).toBeGreaterThan(0);
    expect(changeRatio(110, 100)).toBeCloseTo(0.1);
    expect(changeRatio(110, 0)).toBeUndefined();
    expect(goalProgress(range.averages.energy ?? 0, defaultGoals().nutrients.energy).status).not.toBe('none');
  });
});

describe('sanitising untrusted data', () => {
  it('cleans a product and drops what it cannot trust', () => {
    const product = sanitizeProduct({
      id: 'x1',
      name: '  Oat drink  ',
      source: 'hacked',
      nutrients: {
        basis: 'per100ml',
        values: { energy: 46, protein: '1.0', sodium: -5, bogus: 3, netCarbs: 4, fat: Number.NaN },
        custom: [{ id: 'caffeine', name: 'Caffeine', amount: 5, unit: 'mg' }, { id: '', name: 'x', amount: 1 }],
      },
      serving: { size: 200, unit: 'litre' },
      additives: ['en:e330', 'E330', 'junk'],
      allergens: ['oats', 'oats'],
      price: { amount: 1.99, packageSize: 1000, packageUnit: 'ml' },
      image: 'javascript:alert(1)',
      barcode: '8712-3456 78906',
      favorite: 'true',
      logCount: 3.6,
    });
    expect(product).toBeDefined();
    expect(product?.name).toBe('Oat drink');
    expect(product?.source).toBe('custom');
    expect(product?.nutrients.values).toEqual({ energy: 46, protein: 1 });
    expect(product?.nutrients.custom).toHaveLength(1);
    expect(product?.serving).toEqual({ size: 200, unit: 'ml' });
    expect(product?.additives).toEqual(['E330']);
    expect(product?.allergens).toEqual(['oats']);
    expect(product?.image).toBeUndefined();
    expect(product?.barcode).toBe('8712345678906');
    expect(product?.favorite).toBe(true);
    expect(product?.logCount).toBe(4);
    expect(sanitizeProduct({ nutrients: {} })).toBeUndefined();
    expect(sanitizeProduct('nope')).toBeUndefined();
  });

  it('cleans diary entries', () => {
    const entry = sanitizeEntry({
      name: 'Soup',
      date: '2026-12-13',
      meal: 'Avondeten',
      quantity: 1,
      unit: 'bowl',
      nutrients: { values: { energy: 90, netCarbs: 10 }, custom: [] },
      cost: '1.25',
    });
    expect(entry).toMatchObject({ meal: 'dinner', unit: 'serving', cost: 1.25, source: 'manual' });
    expect(entry?.nutrients.values).toEqual({ energy: 90, netCarbs: 10 });
    expect(sanitizeEntry({ name: 'Soup', date: '2026-13-45', meal: 'dinner' })).toBeUndefined();
    expect(sanitizeMeal('Snack')).toBe('snacks');
    expect(sanitizeMeal('brunch')).toBeUndefined();
  });

  it('falls back to defaults for broken settings and goals', () => {
    const settings = sanitizeSettings({ energyUnit: 'joules', currency: 'usd', theme: 'dark', ai: { mode: 'demo' } }, 'nl-NL');
    expect(settings).toMatchObject({ energyUnit: 'kcal', currency: 'USD', theme: 'dark', sodiumDisplay: 'salt' });
    expect(settings.ai).toEqual({ mode: 'demo', model: 'claude-opus-5-5' });
    expect(sanitizeSettings(null, 'en-US')).toMatchObject({ currency: 'USD', sodiumDisplay: 'sodium', weekStartsOn: 0 });
    expect(defaultSettings('nl-NL').openFoodFacts.country).toBe('nl');

    const goals = sanitizeGoals({
      nutrients: { energy: { amount: 1800, kind: 'limit' }, protein: { amount: -1, kind: 'target' }, nope: { amount: 1, kind: 'limit' } },
      budget: { daily: 12, weekly: 'x' },
    });
    expect(goals.nutrients).toEqual({ energy: { amount: 1800, kind: 'limit' } });
    expect(goals.budget).toEqual({ daily: 12 });
    expect(sanitizeGoals(undefined).nutrients.energy?.amount).toBe(2000);
  });
});
