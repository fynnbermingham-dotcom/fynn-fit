import { describe, expect, it } from 'vitest';
import { parseMealImport } from '@/services/mealImport';

const CODE = {
  fynn: 'meal/1',
  meal_name: 'Pasta pesto with salad',
  meal: 'dinner',
  cost: '4,50',
  save_as_meal: true,
  items: [
    {
      name: 'Pasta with pesto',
      portion_description: '1 plate',
      amount: 300,
      unit: 'g',
      confidence: 'medium',
      nutrients: [
        { id: 'energy', name: 'Energy', amount: 540, unit: 'kcal' },
        { id: 'protein', name: 'Protein', amount: '16,5', unit: 'g' },
        { id: 'carbs', name: 'Carbohydrates', amount: 66, unit: 'g' },
        { id: 'fat', name: 'Fat', amount: 22, unit: 'g' },
        { id: 'salt', name: 'Salt', amount: 1.5, unit: 'g' },
      ],
    },
    {
      name: 'Side salad',
      portion_description: 'small bowl',
      amount: 80,
      unit: 'g',
      confidence: 'high',
      nutrients: [{ id: 'energy', name: 'Energy', amount: 20, unit: 'kcal' }],
    },
  ],
  notes: 'Pesto amount is a guess.',
};

describe('meal import codes', () => {
  it('reads a code wrapped in chat text and code fences', () => {
    const text = `Here is your Fynn meal code:\n\nFYNN-MEAL\n\`\`\`json\n${JSON.stringify(CODE, null, 2)}\n\`\`\`\nEnjoy!`;
    const result = parseMealImport(text, []);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { scan, meal, cost, saveAsMeal } = result.value;
    expect(scan.mealName).toBe('Pasta pesto with salad');
    expect(scan.items).toHaveLength(2);
    expect(scan.items[0]?.nutrients.values.protein).toBe(16.5);
    expect(scan.items[0]?.nutrients.values.sodium).toBeCloseTo(600, 0);
    expect(scan.demo).toBe(false);
    expect(scan.provider).toBe('import');
    expect(meal).toBe('dinner');
    expect(cost).toBe(4.5);
    expect(saveAsMeal).toBe(true);
  });

  it('accepts curly quotes', () => {
    const curly = JSON.stringify(CODE).replace(/"/g, '“');
    const result = parseMealImport(curly, []);
    expect(result.ok).toBe(true);
  });

  it('rejects text that is not a meal code', () => {
    expect(parseMealImport('', []).ok).toBe(false);
    expect(parseMealImport('just some words', []).ok).toBe(false);
    expect(parseMealImport('{"fynn":"meal/1","items":[]}', []).ok).toBe(false);
    expect(parseMealImport('{"fynn":"meal/1","items":[{"name":"x"', []).ok).toBe(false);
  });

  it('refuses a newer format with a clear message', () => {
    const result = parseMealImport(JSON.stringify({ ...CODE, fynn: 'meal/2' }), []);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('newer format');
  });

  it('needs nutrition values', () => {
    const result = parseMealImport(
      JSON.stringify({ fynn: 'meal/1', meal_name: 'X', items: [{ name: 'X', amount: 100, unit: 'g', nutrients: [] }] }),
      [],
    );
    expect(result.ok).toBe(false);
  });

  it('defaults to saving the meal and has no meal slot when none is given', () => {
    const { meal: _meal, save_as_meal: _save, ...rest } = CODE;
    const result = parseMealImport(JSON.stringify(rest), []);
    expect(result.ok && result.value.saveAsMeal).toBe(true);
    expect(result.ok && result.value.meal).toBeUndefined();
  });
});
