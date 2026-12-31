import { describe, expect, it } from 'vitest';
import { createSampleProducts } from '@/data/sampleFoods';
import { createStandardBreakfast, currentBreakfast } from '@/data/standardBreakfast';
import { buildEntry } from '@/domain/calc';
import { describeRecipe, isStandardMeal, mealFields } from '@/domain/recipe';
import { sanitizeProduct } from '@/domain/sanitize';
import type { FoodProduct } from '@/domain/types';

function food(fields: Partial<FoodProduct>): FoodProduct {
  const [sample] = createSampleProducts();
  if (!sample) throw new Error('no samples');
  return { ...sample, id: 'x', allergens: [], additives: [], ...fields };
}

describe('standard meals', () => {
  it('adds up the breakfast', () => {
    const { values } = createStandardBreakfast().nutrients;
    expect(Math.round(values.energy ?? 0)).toBe(319);
    expect(values.protein).toBeCloseTo(15.5, 1);
    expect(createStandardBreakfast().allergens).toEqual(['gluten', 'milk']);
  });

  it('logs the whole meal as one entry', () => {
    const entry = buildEntry(createStandardBreakfast(), { quantity: 1, unit: 'serving', meal: 'breakfast', date: '2026-12-31' });
    expect(Math.round(entry.nutrients.values.energy ?? 0)).toBe(319);
    expect(entry.amount).toBeCloseTo(306.3, 1);
  });

  it('counts fibre once when labels differ, and prices only complete meals', () => {
    const us = food({ id: 'us', nutrients: { basis: 'per100g', values: { carbs: 50, fiber: 10 }, custom: [] }, carbsIncludeFiber: true, price: { amount: 2, packageSize: 100, packageUnit: 'g', updatedAt: '' } });
    const eu = food({ id: 'eu', nutrients: { basis: 'per100g', values: { carbs: 20, fiber: 5 }, custom: [] }, carbsIncludeFiber: false, price: undefined });
    const both = mealFields({ meal: 'lunch', items: [{ food: us, quantity: 100, unit: 'g' }, { food: eu, quantity: 100, unit: 'g' }] });
    expect(both.nutrients.values.carbs).toBe(60);
    expect(both.nutrients.values.fiber).toBe(15);
    expect(both.price).toBeUndefined();
    expect(mealFields({ meal: 'lunch', items: [{ food: us, quantity: 50, unit: 'g' }] }).price?.amount).toBe(1);
  });

  it('survives a backup, and a damaged recipe leaves an ordinary food', () => {
    const breakfast = createStandardBreakfast();
    const restored = sanitizeProduct(JSON.parse(JSON.stringify(breakfast)));
    expect(restored?.recipe).toEqual(breakfast.recipe);
    expect(describeRecipe(restored?.recipe?.items ?? [])).toBe('3 × Weetabix, 250 ml Semi-skimmed milk');
    const damaged = sanitizeProduct({ ...breakfast, recipe: { meal: 'breakfast', items: [{ quantity: 3 }] } });
    expect(damaged && isStandardMeal(damaged)).toBe(false);
  });

  it('gives a breakfast saved by 2.1.0 its parts, unless it was edited', () => {
    const { recipe: _recipe, ...plain } = createStandardBreakfast();
    const old: FoodProduct = { ...plain, logCount: 4, nutrients: { basis: 'perServing', values: { energy: 319, protein: 15.6 }, custom: [] } };
    expect(currentBreakfast(old).recipe?.items).toHaveLength(2);
    expect(currentBreakfast(old).logCount).toBe(4);
    const edited = { ...old, nutrients: { ...old.nutrients, values: { energy: 400, protein: 15.6 } } };
    expect(currentBreakfast(edited)).toBe(edited);
  });
});
