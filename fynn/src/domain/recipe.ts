/**
 * Standard meals: a food that is put together from other foods, such as
 * "3 Weetabix and 250 ml milk". The meal is an ordinary product (nutrients per
 * serving, one serving is the whole meal), so logging, export and insights
 * treat it like any other food. `recipe` remembers what is in it.
 */
import { portionCost, portionNutrients } from './calc';
import { roundTo } from './units';
import type { CustomNutrientAmount, FoodProduct, NutrientAmounts, NutrientProfile, Recipe, RecipeItem } from './types';

export const MAX_RECIPE_ITEMS = 40;
export const MEAL_CATEGORY = 'My meals';

export type StandardMeal = FoodProduct & { recipe: Recipe };

export function isStandardMeal(product: FoodProduct): product is StandardMeal {
  return product.recipe !== undefined;
}

/** The copy of a food kept inside a meal: no photo, notes or nested recipe. */
export function recipeFood(product: FoodProduct): FoodProduct {
  const { image: _image, notes: _notes, ingredients: _ingredients, recipe: _recipe, ...food } = product;
  return food;
}

/** Adds up the amounts of several portions. */
export function sumAmounts(list: readonly NutrientAmounts[]): NutrientAmounts {
  const values: NutrientAmounts['values'] = {};
  const custom: CustomNutrientAmount[] = [];
  for (const amounts of list) {
    for (const [key, amount] of Object.entries(amounts.values) as [keyof NutrientAmounts['values'], number | undefined][]) {
      if (amount === undefined) continue;
      values[key] = roundTo((values[key] ?? 0) + amount, 4);
    }
    for (const item of amounts.custom) {
      const existing = custom.find((entry) => entry.id === item.id);
      if (existing) existing.amount = roundTo(existing.amount + item.amount, 4);
      else custom.push({ ...item });
    }
  }
  return { values, custom };
}

export function recipeAmounts(items: readonly RecipeItem[]): NutrientAmounts {
  return sumAmounts(items.map((item) => portionNutrients(item.food, item.quantity, item.unit)));
}

/** "3 × Weetabix, 250 ml Semi-skimmed milk" */
export function describeRecipe(items: readonly RecipeItem[]): string {
  return items
    .map((item) =>
      item.unit === 'serving'
        ? `${roundTo(item.quantity, 2)} × ${item.food.name}`
        : `${roundTo(item.quantity, 1)} ${item.unit} ${item.food.name}`,
    )
    .join(', ');
}

type MealFields = Pick<FoodProduct, 'nutrients' | 'serving' | 'carbsIncludeFiber' | 'additives' | 'allergens' | 'price' | 'recipe'>;

/** Everything about the meal's product that follows from its recipe. */
export function mealFields(recipe: Recipe, now = new Date().toISOString()): MealFields {
  const { items } = recipe;
  const total = recipeAmounts(items);
  // Labels that count fibre as carbohydrate cannot be added to labels that
  // don't, so a meal always holds the available carbohydrates.
  const { netCarbs, ...rest } = total.values;
  const values: NutrientProfile['values'] = { ...rest };
  if (netCarbs !== undefined) values.carbs = netCarbs;

  let size = 0;
  for (const { food, quantity, unit } of items) {
    const amount = unit === 'serving' ? quantity * food.serving.size : quantity;
    if (!(amount > 0)) {
      size = 0;
      break;
    }
    size += amount;
  }
  const costs = items.map((item) => portionCost(item.food, item.quantity, item.unit));
  // Only when every part has a price: half a price would look like a cheap meal.
  const price = costs.every((cost) => cost !== undefined) ? costs.reduce((sum, cost) => sum + cost, 0) : undefined;
  return {
    recipe,
    nutrients: { basis: 'perServing', values, custom: total.custom },
    serving: { size: roundTo(size, 1), unit: 'g', label: '1 meal' },
    carbsIncludeFiber: false,
    additives: [...new Set(items.flatMap((item) => item.food.additives))],
    allergens: [...new Set(items.flatMap((item) => item.food.allergens))],
    price: price !== undefined ? { amount: roundTo(price, 2), packageSize: 1, packageUnit: 'serving', updatedAt: now } : undefined,
  };
}
