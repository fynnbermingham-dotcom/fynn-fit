/**
 * Demo mode: a stand-in for the AI that needs no key and no connection.
 *
 * It answers every scan with a fixed, realistic example in exactly the JSON
 * shape the real model returns, so the whole flow (photo, loading state,
 * review, editing, saving, logging) can be tried out of the box. The review
 * screen marks these results clearly as examples.
 */
import type { RawLabelScan, RawMealScan, ScanRequestBody, ScanResponseBody } from './shared/contract';

const DEMO_LABEL: RawLabelScan = {
  is_food_label: true,
  product_name: 'Crunchy muesli with hazelnut',
  brand: 'Example brand',
  basis: 'per_100g',
  serving_size: 45,
  serving_unit: 'g',
  serving_label: '1 bowl',
  servings_per_container: 11,
  carbs_include_fiber: false,
  nutrients: [
    { id: 'energy', name: 'Energie', amount: 446, unit: 'kcal' },
    { id: 'fat', name: 'Vetten', amount: 16, unit: 'g' },
    { id: 'saturatedFat', name: 'waarvan verzadigd', amount: 3.9, unit: 'g' },
    { id: 'carbs', name: 'Koolhydraten', amount: 60, unit: 'g' },
    { id: 'sugars', name: 'waarvan suikers', amount: 19, unit: 'g' },
    { id: 'fiber', name: 'Vezels', amount: 8.1, unit: 'g' },
    { id: 'protein', name: 'Eiwitten', amount: 9.8, unit: 'g' },
    { id: 'salt', name: 'Zout', amount: 0.35, unit: 'g' },
    { id: 'magnesium', name: 'Magnesium', amount: 95, unit: 'mg' },
    { id: 'iron', name: 'IJzer', amount: 3.2, unit: 'mg' },
    { id: 'vitaminE', name: 'Vitamine E', amount: 2.9, unit: 'mg' },
  ],
  ingredients:
    'Havervlokken (52%), suiker, zonnebloemolie, tarwebloem, hazelnoten (5%), honing, kokos, zout, emulgator (sojalecithine E322), antioxidant (E306).',
  additives: ['E322', 'E306'],
  allergens: ['oats', 'wheat', 'hazelnuts', 'soy'],
  confidence: 'high',
  notes: '',
};

const DEMO_MEAL: RawMealScan = {
  is_food: true,
  meal_name: 'Chicken with rice and broccoli',
  items: [
    {
      name: 'Grilled chicken breast',
      portion_description: '1 fillet (about 150 g)',
      amount: 150,
      unit: 'g',
      confidence: 'high',
      nutrients: [
        { id: 'energy', name: '', amount: 248, unit: 'kcal' },
        { id: 'protein', name: '', amount: 46, unit: 'g' },
        { id: 'carbs', name: '', amount: 0, unit: 'g' },
        { id: 'sugars', name: '', amount: 0, unit: 'g' },
        { id: 'fiber', name: '', amount: 0, unit: 'g' },
        { id: 'fat', name: '', amount: 5.4, unit: 'g' },
        { id: 'saturatedFat', name: '', amount: 1.5, unit: 'g' },
        { id: 'salt', name: '', amount: 0.3, unit: 'g' },
        { id: 'potassium', name: '', amount: 510, unit: 'mg' },
        { id: 'niacin', name: '', amount: 17, unit: 'mg' },
      ],
    },
    {
      name: 'White rice, cooked',
      portion_description: '1 cup (about 180 g)',
      amount: 180,
      unit: 'g',
      confidence: 'medium',
      nutrients: [
        { id: 'energy', name: '', amount: 234, unit: 'kcal' },
        { id: 'protein', name: '', amount: 4.9, unit: 'g' },
        { id: 'carbs', name: '', amount: 51, unit: 'g' },
        { id: 'sugars', name: '', amount: 0.1, unit: 'g' },
        { id: 'fiber', name: '', amount: 0.7, unit: 'g' },
        { id: 'fat', name: '', amount: 0.5, unit: 'g' },
        { id: 'saturatedFat', name: '', amount: 0.1, unit: 'g' },
        { id: 'salt', name: '', amount: 0, unit: 'g' },
      ],
    },
    {
      name: 'Steamed broccoli',
      portion_description: 'about 120 g',
      amount: 120,
      unit: 'g',
      confidence: 'high',
      nutrients: [
        { id: 'energy', name: '', amount: 42, unit: 'kcal' },
        { id: 'protein', name: '', amount: 3.4, unit: 'g' },
        { id: 'carbs', name: '', amount: 4.8, unit: 'g' },
        { id: 'sugars', name: '', amount: 1.7, unit: 'g' },
        { id: 'fiber', name: '', amount: 4, unit: 'g' },
        { id: 'fat', name: '', amount: 0.5, unit: 'g' },
        { id: 'saturatedFat', name: '', amount: 0.1, unit: 'g' },
        { id: 'salt', name: '', amount: 0.05, unit: 'g' },
        { id: 'vitaminC', name: '', amount: 78, unit: 'mg' },
        { id: 'vitaminK', name: '', amount: 170, unit: 'ug' },
        { id: 'folate', name: '', amount: 130, unit: 'ug' },
      ],
    },
    {
      name: 'Olive oil',
      portion_description: '1 teaspoon (about 5 ml)',
      amount: 5,
      unit: 'ml',
      confidence: 'low',
      nutrients: [
        { id: 'energy', name: '', amount: 41, unit: 'kcal' },
        { id: 'protein', name: '', amount: 0, unit: 'g' },
        { id: 'carbs', name: '', amount: 0, unit: 'g' },
        { id: 'sugars', name: '', amount: 0, unit: 'g' },
        { id: 'fiber', name: '', amount: 0, unit: 'g' },
        { id: 'fat', name: '', amount: 4.6, unit: 'g' },
        { id: 'saturatedFat', name: '', amount: 0.7, unit: 'g' },
        { id: 'salt', name: '', amount: 0, unit: 'g' },
        { id: 'vitaminE', name: '', amount: 0.6, unit: 'mg' },
      ],
    },
  ],
  notes: 'The amount of oil is the least certain part of this estimate.',
};

export const DEMO_MODEL_NAME = 'demo';

function delay(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('The scan was cancelled.', 'AbortError'));
      },
      { once: true },
    );
  });
}

/** Answers like the real scanner would, after a short pause. */
export async function runDemoScan(
  request: Pick<ScanRequestBody, 'task'>,
  options: { signal?: AbortSignal; delayMs?: number } = {},
): Promise<ScanResponseBody> {
  await delay(options.delayMs ?? 1400, options.signal);
  const result: RawLabelScan | RawMealScan = request.task === 'label' ? DEMO_LABEL : DEMO_MEAL;
  // A deep copy, so callers can never modify the shared example.
  return { result: JSON.parse(JSON.stringify(result)) as unknown, model: DEMO_MODEL_NAME };
}
