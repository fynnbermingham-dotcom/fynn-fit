import { describe, expect, it } from 'vitest';
import {
  buildEntry,
  computeNetCarbs,
  defaultPortion,
  describeEntryAmount,
  describeServing,
  energyMismatch,
  estimateEnergy,
  goalProgress,
  macroEnergy,
  portionCost,
  pricePer100,
  rescaleEntry,
  resolvePortion,
  scaleProfile,
  totalsOf,
} from '@/domain/calc';
import { addDays, dateLocaleFor, diffDays, isISODate, lastNDays, mealForTime, startOfWeek, weekDays } from '@/domain/dates';
import { defaultGoals, matchNutrientName, nutrientView, NUTRIENTS } from '@/domain/nutrients';
import type { FoodProduct } from '@/domain/types';
import {
  convertMass,
  formatAmount,
  formatForInput,
  formatMoney,
  iuToCanonical,
  kcalToKj,
  kjToKcal,
  parseDecimal,
  roundTo,
  saltGToSodiumMg,
  sodiumMgToSaltG,
  toCanonical,
} from '@/domain/units';

function product(overrides: Partial<FoodProduct> = {}): FoodProduct {
  return {
    id: 'p1',
    name: 'Test bread',
    source: 'custom',
    nutrients: {
      basis: 'per100g',
      values: { energy: 240, protein: 10, carbs: 40, fiber: 6, fat: 3, sodium: 400 },
      custom: [{ id: 'caffeine', name: 'Caffeine', amount: 20, unit: 'mg' }],
    },
    serving: { size: 35, unit: 'g', label: '1 slice' },
    carbsIncludeFiber: false,
    additives: ['E300'],
    allergens: [],
    favorite: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    logCount: 0,
    ...overrides,
  };
}

describe('units', () => {
  it('converts sodium and salt with the standard factor of 2.5', () => {
    expect(sodiumMgToSaltG(2400)).toBeCloseTo(6);
    expect(saltGToSodiumMg(1)).toBeCloseTo(400);
    expect(saltGToSodiumMg(sodiumMgToSaltG(735))).toBeCloseTo(735);
  });

  it('converts energy between kcal and kJ', () => {
    expect(kcalToKj(100)).toBeCloseTo(418.4);
    expect(kjToKcal(418.4)).toBeCloseTo(100);
  });

  it('converts between mass units without floating point noise', () => {
    expect(convertMass(1, 'g', 'mg')).toBe(1000);
    expect(convertMass(250, 'mcg', 'mg')).toBe(0.25);
    expect(convertMass(0.3, 'g', 'µg')).toBe(300000);
    expect(convertMass(5, 'ml', 'g')).toBeUndefined();
  });

  it('converts label amounts to canonical units', () => {
    expect(toCanonical(1.2, 'g', 'mg')).toBe(1200);
    expect(toCanonical(837, 'kJ', 'kcal')).toBeCloseTo(200.05, 1);
    expect(toCanonical(5, '%', 'mg')).toBeUndefined();
    expect(iuToCanonical('vitaminD', 400)).toBeCloseTo(10);
  });

  it('parses numbers typed with a decimal comma or point', () => {
    expect(parseDecimal('1,5')).toBe(1.5);
    expect(parseDecimal('1.5')).toBe(1.5);
    expect(parseDecimal(' 1 250,5 ')).toBe(1250.5);
    expect(parseDecimal('1.250,5')).toBe(1250.5);
    expect(parseDecimal('1,250.5')).toBe(1250.5);
    expect(parseDecimal('<0,5')).toBe(0.5);
    expect(parseDecimal('.5')).toBe(0.5);
    expect(parseDecimal('12.')).toBe(12);
    expect(parseDecimal('')).toBeUndefined();
    expect(parseDecimal('abc')).toBeUndefined();
    expect(parseDecimal('1,2,3x')).toBeUndefined();
  });

  it('formats amounts with sensible precision', () => {
    expect(formatAmount(1240.4, 'kcal')).toBe('1,240');
    expect(formatAmount(12.54)).toBe('12.5');
    expect(formatAmount(0.256)).toBe('0.26');
    expect(formatAmount(0.0123)).toBe('0.012');
    expect(formatAmount(undefined)).toBe('–');
    expect(formatMoney(3.5, 'EUR')).toBe('€3.50');
    expect(roundTo(1.005, 2)).toBe(1.01);
  });

  it('fills number inputs without grouping, and money with two decimals', () => {
    expect(formatForInput(1250.5)).toBe('1250.5');
    expect(formatForInput(0.1, 2, 2)).toBe('0.10');
    expect(formatForInput(3, 2, 2)).toBe('3.00');
    expect(formatForInput(undefined, 2, 2)).toBe('');
  });
});

describe('portions', () => {
  it('resolves servings, grams and per-serving products', () => {
    const bread = product();
    expect(resolvePortion(bread, 2, 'serving')).toMatchObject({ amount: 70, amountUnit: 'g', factor: 0.7, servings: 2 });
    expect(resolvePortion(bread, 50, 'g')).toMatchObject({ amount: 50, factor: 0.5 });
    const bar = product({ nutrients: { basis: 'perServing', values: { energy: 180 }, custom: [] }, serving: { size: 45, unit: 'g' } });
    expect(resolvePortion(bar, 2, 'serving')).toMatchObject({ amount: 90, factor: 2 });
    expect(resolvePortion(bar, 90, 'g').factor).toBeCloseTo(2);
    const unknown = product({ nutrients: { basis: 'perServing', values: { energy: 180 }, custom: [] }, serving: { size: 0, unit: 'g' } });
    expect(resolvePortion(unknown, 1, 'serving')).toMatchObject({ amount: 0, factor: 1 });
    expect(resolvePortion(bread, -3, 'g').factor).toBe(0);
  });

  it('scales nutrients and derives net carbs for EU and US labels', () => {
    const eu = scaleProfile(product().nutrients, 0.5, false);
    expect(eu.values).toMatchObject({ energy: 120, protein: 5, carbs: 20, netCarbs: 20, sodium: 200 });
    expect(eu.custom[0]?.amount).toBe(10);
    const us = scaleProfile(product().nutrients, 1, true);
    expect(us.values.netCarbs).toBe(34);
    expect(computeNetCarbs({ carbs: 3, fiber: 5 }, true)).toBe(0);
    expect(computeNetCarbs({ fiber: 5 }, true)).toBeUndefined();
  });

  it('costs a portion from the package price', () => {
    const bread = product({ price: { amount: 2, packageSize: 800, packageUnit: 'g', updatedAt: '' } });
    expect(portionCost(bread, 2, 'serving')).toBeCloseTo(0.175, 3);
    expect(pricePer100(bread)).toBeCloseTo(0.25);
    const eggs = product({
      serving: { size: 50, unit: 'g' },
      price: { amount: 3, packageSize: 10, packageUnit: 'serving', updatedAt: '' },
    });
    expect(portionCost(eggs, 2, 'serving')).toBeCloseTo(0.6);
    expect(portionCost(eggs, 100, 'g')).toBeCloseTo(0.6);
    expect(pricePer100(eggs)).toBeCloseTo(0.6);
    expect(portionCost(product(), 1, 'serving')).toBeUndefined();
  });

  it('builds an entry with a nutrient and cost snapshot', () => {
    const bread = product({ price: { amount: 2, packageSize: 800, packageUnit: 'g', updatedAt: '' } });
    const entry = buildEntry(bread, { quantity: 2, unit: 'serving', meal: 'lunch', date: '2026-12-13' });
    expect(entry).toMatchObject({ name: 'Test bread', amount: 70, amountUnit: 'g', productId: 'p1', cost: 0.175 });
    expect(entry.nutrients.values.energy).toBe(168);
    expect(entry.additives).toEqual(['E300']);
    expect(describeEntryAmount(entry, 'slice')).toBe('2 × slice (70 g)');
    expect(describeServing(bread)).toBe('1 slice (35 g)');
    expect(defaultPortion(bread)).toEqual({ quantity: 1, unit: 'serving' });
    expect(totalsOf([entry, entry])).toMatchObject({ energy: 336, 'custom:caffeine': 28 });
  });

  it('rescales an entry with and without its product', () => {
    const bread = product();
    const entry = buildEntry(bread, { quantity: 1, unit: 'serving', meal: 'lunch', date: '2026-12-13', cost: 0.2 });
    const withProduct = rescaleEntry(entry, bread, 100, 'g');
    expect(withProduct.nutrients.values.energy).toBe(240);
    expect(withProduct.id).toBe(entry.id);
    const orphan = rescaleEntry(entry, undefined, 3, 'serving');
    expect(orphan.nutrients.values.energy).toBeCloseTo(252);
    expect(orphan.cost).toBeCloseTo(0.6);
    expect(orphan.amount).toBe(105);
  });
});

describe('energy checks', () => {
  it('estimates energy from macros with Atwater factors', () => {
    expect(estimateEnergy({ protein: 10, carbs: 40, fat: 3, fiber: 6 }, false)).toBe(239);
    expect(estimateEnergy({}, false)).toBeUndefined();
  });

  it('flags labels whose calories do not match the macros', () => {
    expect(energyMismatch({ energy: 240, protein: 10, carbs: 40, fat: 3, fiber: 6 }, false)).toBeUndefined();
    expect(energyMismatch({ energy: 24, protein: 10, carbs: 40, fat: 3 }, false)).toEqual({ stated: 24, estimated: 227 });
    expect(energyMismatch({ energy: 24, protein: 10 }, false)).toBeUndefined();
  });

  it('splits energy by macro', () => {
    const split = macroEnergy({ protein: 50, carbs: 200, netCarbs: 180, fat: 70, alcohol: 10 });
    expect(split).toEqual({ protein: 200, carbs: 720, fat: 630, alcohol: 70, total: 1620 });
  });
});

describe('goals', () => {
  it('reports limits as ok, near and over', () => {
    const limit = { amount: 2400, kind: 'limit' as const };
    expect(goalProgress(1000, limit).status).toBe('ok');
    expect(goalProgress(1920, limit).status).toBe('near');
    expect(goalProgress(2400, limit).status).toBe('near');
    expect(goalProgress(2401, limit)).toMatchObject({ status: 'over', over: 1, remaining: 0 });
  });

  it('reports targets as ok until they are met', () => {
    const target = { amount: 30, kind: 'target' as const };
    expect(goalProgress(12, target)).toMatchObject({ status: 'ok', remaining: 18 });
    expect(goalProgress(30, target).status).toBe('met');
    expect(goalProgress(5, undefined).status).toBe('none');
  });

  it('ships EU reference intakes as defaults', () => {
    const goals = defaultGoals('2026-01-01T00:00:00.000Z');
    expect(goals.nutrients.energy).toEqual({ kind: 'limit', amount: 2000 });
    expect(goals.nutrients.sodium).toEqual({ kind: 'limit', amount: 2400 });
    expect(goals.nutrients.saturatedFat).toEqual({ kind: 'limit', amount: 20 });
    expect(goals.nutrients.vitaminC).toEqual({ kind: 'target', amount: 80 });
    expect(goals.nutrients['custom:caffeine']).toEqual({ kind: 'limit', amount: 400 });
    expect(goals.nutrients.netCarbs).toBeUndefined();
  });
});

describe('nutrient registry', () => {
  it('has unique ids and canonical units', () => {
    const ids = NUTRIENTS.map((nutrient) => nutrient.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('iodine');
    expect(ids).toContain('vitaminB12');
  });

  it('matches label names in several languages', () => {
    expect(matchNutrientName('Waarvan suikers')).toEqual({ kind: 'nutrient', id: 'sugars' });
    expect(matchNutrientName('of which saturates')).toEqual({ kind: 'nutrient', id: 'saturatedFat' });
    expect(matchNutrientName('davon gesättigte Fettsäuren')).toEqual({ kind: 'nutrient', id: 'saturatedFat' });
    expect(matchNutrientName('Eiweiß')).toEqual({ kind: 'nutrient', id: 'protein' });
    expect(matchNutrientName('Fibres alimentaires')).toEqual({ kind: 'nutrient', id: 'fiber' });
    expect(matchNutrientName('Vitamin B12')).toEqual({ kind: 'nutrient', id: 'vitaminB12' });
    expect(matchNutrientName('Zout')).toEqual({ kind: 'salt' });
    expect(matchNutrientName('Energy (kJ)')).toEqual({ kind: 'energyKj' });
    expect(matchNutrientName('Unobtainium')).toBeUndefined();
  });

  it('applies the unit preferences when presenting a nutrient', () => {
    const salt = nutrientView('sodium', { energyUnit: 'kcal', sodiumDisplay: 'salt' });
    expect(salt).toMatchObject({ label: 'Salt', unit: 'g' });
    expect(2400 * salt.factor).toBeCloseTo(6);
    expect(nutrientView('sodium', { energyUnit: 'kcal', sodiumDisplay: 'sodium' })).toMatchObject({ label: 'Sodium', unit: 'mg', factor: 1 });
    expect(nutrientView('energy', { energyUnit: 'kJ', sodiumDisplay: 'salt' })).toMatchObject({ unit: 'kJ', factor: 4.184 });
    const custom = nutrientView('custom:caffeine', { energyUnit: 'kcal', sodiumDisplay: 'salt' }, [
      { id: 'caffeine', name: 'Caffeine', unit: 'mg', createdAt: '' },
    ]);
    expect(custom).toMatchObject({ label: 'Caffeine', unit: 'mg', group: 'custom' });
  });
});

describe('dates', () => {
  it('does day arithmetic across month ends and daylight saving changes', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(diffDays('2026-12-13', '2026-11-29')).toBe(14);
    expect(lastNDays('2026-12-13', 3)).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
  });

  it('finds the week of a day for Monday and Sunday starts', () => {
    // 13 December 2026 is a Sunday.
    expect(startOfWeek('2026-12-13', 1)).toBe('2026-12-07');
    expect(startOfWeek('2026-12-13', 0)).toBe('2026-12-13');
    expect(weekDays('2026-12-09', 1)).toHaveLength(7);
    expect(weekDays('2026-12-09', 1)[6]).toBe('2026-12-13');
  });

  it('validates ISO days and guesses the meal from the time', () => {
    expect(isISODate('2026-02-28')).toBe(true);
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('13-12-2026')).toBe(false);
    expect(mealForTime(new Date(2026, 11, 13, 8, 0))).toBe('breakfast');
    expect(mealForTime(new Date(2026, 11, 13, 12, 30))).toBe('lunch');
    expect(mealForTime(new Date(2026, 11, 13, 18, 0))).toBe('dinner');
    expect(mealForTime(new Date(2026, 11, 13, 22, 0))).toBe('snacks');
  });

  it('writes dates in English in the style of the device region', () => {
    expect(dateLocaleFor('nl-NL')).toBe('en-NL');
    expect(dateLocaleFor('nl')).toBe('en-NL');
    expect(dateLocaleFor('en-US')).toBe('en-US');
    expect(dateLocaleFor('en-GB')).toBe('en-GB');
    expect(dateLocaleFor(undefined)).toBeUndefined();
    expect(dateLocaleFor('not a locale!')).toBeUndefined();
  });
});
