import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { createStandardBreakfast } from '@/data/standardBreakfast';
import { parseMealImport } from '@/services/mealImport';

/** Reads the meal codes that public/quick.html (the widget's quick add page) copies. */
function quickMeals(): Record<string, { options: { name: string; code: unknown }[] }> {
  const html = readFileSync(new URL('../../public/quick.html', import.meta.url), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
  const upToMeals = script.slice(0, script.indexOf('var key ='));
  const sandbox: Record<string, unknown> = {};
  runInNewContext(`${upToMeals}\nthis.MEALS = MEALS;`, sandbox);
  return sandbox.MEALS as ReturnType<typeof quickMeals>;
}

describe('quick add page codes', () => {
  const meals = quickMeals();

  it('has breakfast and snack options', () => {
    expect(meals.breakfast?.options.length).toBe(1);
    expect(meals.snack?.options.length).toBeGreaterThan(2);
  });

  it('has the same breakfast as the Add breakfast button in the app', () => {
    const result = parseMealImport(JSON.stringify(meals.breakfast?.options[0]?.code), []);
    if (!result.ok) throw new Error(result.message);
    const { values } = createStandardBreakfast().nutrients;
    for (const key of ['energy', 'protein', 'carbs', 'sugars', 'fat', 'sodium'] as const) {
      const sum = result.value.scan.items.reduce((total, item) => total + (item.nutrients.values[key] ?? 0), 0);
      // The page rounds each food, the app only the total.
      expect(Math.abs(sum / (values[key] ?? 0) - 1), key).toBeLessThan(0.02);
    }
  });

  for (const [key, meal] of Object.entries(meals)) {
    for (const option of meal.options) {
      it(`${key}: ${option.name} parses as a Chapsels meal code`, () => {
        const result = parseMealImport(JSON.stringify(option.code, null, 1), []);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.meal).toBe(key === 'breakfast' ? 'breakfast' : 'snacks');
        expect(result.value.saveAsMeal).toBe(true);
        expect(result.value.scan.items.length).toBeGreaterThan(0);
      });
    }
  }
});
