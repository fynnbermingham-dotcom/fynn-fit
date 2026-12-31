import type { FoodProduct, LoggedEntry } from '@/domain/types';

/**
 * The breakfast behind the "Add breakfast" button on Today. The first tap
 * saves it as a normal food; from then on the button logs that saved food, so
 * editing it in Foods changes what the button adds.
 */
export const BREAKFAST_ID = 'standard-breakfast';

/** 3 Weetabix (56.25 g) + 250 ml semi-skimmed milk. Same figures as public/quick.html. */
export function createStandardBreakfast(now = new Date().toISOString()): FoodProduct {
  return {
    id: BREAKFAST_ID,
    name: 'My breakfast',
    emoji: '🥣',
    source: 'custom',
    nutrients: {
      basis: 'perServing',
      // Sodium in mg; salt (0.41 g) is derived from it.
      values: { energy: 319, protein: 15.6, carbs: 50.6, sugars: 14.3, fiber: 5.6, fat: 4.9, saturatedFat: 2.8, sodium: 164 },
      custom: [],
    },
    serving: { size: 306, unit: 'g', label: '3 Weetabix, 250 ml milk' },
    carbsIncludeFiber: false,
    additives: [],
    allergens: ['gluten', 'milk'],
    favorite: false,
    notes: 'Weetabix: 3 biscuits (56 g)\nSemi-skimmed milk: 250 ml',
    createdAt: now,
    updatedAt: now,
    logCount: 0,
  };
}

/** True when the standard breakfast is already on this day's breakfast. */
export function hasStandardBreakfast(entries: readonly LoggedEntry[]): boolean {
  return entries.some((entry) => entry.productId === BREAKFAST_ID && entry.meal === 'breakfast');
}
