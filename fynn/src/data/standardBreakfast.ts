import { MEAL_CATEGORY, mealFields, type StandardMeal } from '@/domain/recipe';
import type { FoodProduct, LoggedEntry, Recipe } from '@/domain/types';

/**
 * The breakfast behind the "Add breakfast" button on Today. It is a standard
 * meal that is always there; the first tap (or edit) saves it to the foods.
 */
export const BREAKFAST_ID = 'standard-breakfast';

function food(
  now: string,
  fields: Pick<FoodProduct, 'id' | 'name' | 'emoji' | 'nutrients' | 'serving' | 'allergens'>,
): FoodProduct {
  return { source: 'custom', carbsIncludeFiber: false, additives: [], favorite: false, createdAt: now, updatedAt: now, logCount: 0, ...fields };
}

/** 3 Weetabix and 250 ml semi-skimmed milk. Same figures as public/quick.html. Sodium in mg. */
function breakfastRecipe(now: string): Recipe {
  return {
    meal: 'breakfast',
    items: [
      {
        food: food(now, {
          id: 'standard-weetabix',
          name: 'Weetabix',
          emoji: '🥣',
          nutrients: {
            basis: 'per100g',
            values: { energy: 362, protein: 12, carbs: 69, sugars: 4.4, fiber: 10, fat: 2, saturatedFat: 0.6, sodium: 112 },
            custom: [],
          },
          serving: { size: 18.75, unit: 'g', label: '1 biscuit' },
          allergens: ['gluten'],
        }),
        quantity: 3,
        unit: 'serving',
      },
      {
        food: food(now, {
          id: 'standard-milk',
          name: 'Semi-skimmed milk',
          emoji: '🥛',
          nutrients: {
            basis: 'per100ml',
            values: { energy: 46, protein: 3.5, carbs: 4.7, sugars: 4.7, fiber: 0, fat: 1.5, saturatedFat: 1, sodium: 40 },
            custom: [],
          },
          serving: { size: 250, unit: 'ml', label: '1 glass' },
          allergens: ['milk'],
        }),
        quantity: 250,
        unit: 'ml',
      },
    ],
  };
}

export function createStandardBreakfast(now = new Date().toISOString()): StandardMeal {
  const recipe = breakfastRecipe(now);
  return {
    ...food(now, { id: BREAKFAST_ID, name: 'My breakfast', emoji: '🥣', nutrients: { basis: 'perServing', values: {}, custom: [] }, serving: { size: 0, unit: 'g' }, allergens: [] }),
    category: MEAL_CATEGORY,
    ...mealFields(recipe, now),
    recipe,
  };
}

/**
 * The breakfast as it is now. Version 2.1.0 saved it without its parts; if it
 * was never edited it gets them here, an edited one is left as the user made it.
 */
export function currentBreakfast(saved: FoodProduct | undefined): FoodProduct {
  if (!saved) return createStandardBreakfast();
  const { energy, protein } = saved.nutrients.values;
  if (saved.recipe || energy !== 319 || protein !== 15.6 || saved.name !== 'My breakfast') return saved;
  return {
    ...createStandardBreakfast(),
    favorite: saved.favorite,
    createdAt: saved.createdAt,
    logCount: saved.logCount,
    lastLoggedAt: saved.lastLoggedAt,
  };
}

/** True when the standard breakfast is already on this day's breakfast. */
export function hasStandardBreakfast(entries: readonly LoggedEntry[]): boolean {
  return entries.some((entry) => entry.productId === BREAKFAST_ID && entry.meal === 'breakfast');
}
