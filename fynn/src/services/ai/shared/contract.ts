/**
 * The contract between the app and whatever runs the AI vision model.
 *
 * This folder (`ai/shared`) has no browser or Node dependencies, so the same
 * code builds the request in the app (direct mode) and on a server (proxy
 * mode, see `/server`). The model answers with JSON that matches the schemas
 * below; `normalize.ts` in the app turns that into products and entries.
 */

export type ScanTask = 'label' | 'meal';

export interface ScanImage {
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp';
  /** Base64 without a `data:` prefix. */
  data: string;
}

/** What the app sends to a scan endpoint (`POST`, JSON body). */
export interface ScanRequestBody {
  task: ScanTask;
  image: ScanImage;
  /** Language for food names in the answer, for example "nl" or "en". */
  language?: string;
  /** Free text from the user or app, for example a barcode or pack size. */
  hint?: string;
  model?: string;
}

/** What a scan endpoint answers with on success. */
export interface ScanResponseBody {
  /** The model's JSON, matching `LABEL_SCHEMA` or `MEAL_SCHEMA`. */
  result: unknown;
  /** The model that produced it. */
  model: string;
}

/** What a scan endpoint answers with on failure (with a 4xx/5xx status). */
export interface ScanErrorBody {
  error: { kind: ScanErrorKind; message: string };
}

export type ScanErrorKind =
  | 'auth' // missing or wrong API key
  | 'billing' // no credit on the API account
  | 'rate-limit'
  | 'overloaded'
  | 'refused' // the model declined to read the image
  | 'unreadable' // the answer was cut off or was not valid JSON
  | 'bad-request'
  | 'network'
  | 'cancelled'
  | 'unknown';

/** Nutrient ids the model may use. `other` carries its own name. */
export const AI_NUTRIENT_IDS = [
  'energy', 'protein', 'carbs', 'sugars', 'addedSugars', 'fiber', 'fat', 'saturatedFat', 'transFat',
  'monounsaturatedFat', 'polyunsaturatedFat', 'cholesterol', 'alcohol', 'salt', 'sodium', 'potassium', 'calcium',
  'magnesium', 'phosphorus', 'iron', 'zinc', 'copper', 'manganese', 'selenium', 'iodine', 'chloride', 'chromium',
  'molybdenum', 'fluoride', 'vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminK', 'thiamin', 'riboflavin',
  'niacin', 'pantothenicAcid', 'vitaminB6', 'biotin', 'folate', 'vitaminB12', 'other',
] as const;

/** Units the model may use. Plain ASCII: "ug" stands for micrograms. */
export const AI_UNITS = ['kcal', 'kJ', 'g', 'mg', 'ug', 'IU', 'ml', 'percent'] as const;

const NUTRIENT_ITEM = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'name', 'amount', 'unit'],
  properties: {
    id: { type: 'string', enum: AI_NUTRIENT_IDS },
    name: { type: 'string', description: 'The name as printed. Required for id "other", otherwise may be empty.' },
    amount: { type: 'number' },
    unit: { type: 'string', enum: AI_UNITS },
  },
} as const;

const CONFIDENCE = { type: 'string', enum: ['high', 'medium', 'low'] } as const;

/**
 * Structured-output schema for a nutrition label. Every field is required
 * (empty string, 0 or an empty list mean "not on the label"), which keeps
 * the schema within the limits of constrained decoding.
 */
export const LABEL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'is_food_label', 'product_name', 'brand', 'basis', 'serving_size', 'serving_unit', 'serving_label',
    'servings_per_container', 'carbs_include_fiber', 'nutrients', 'ingredients', 'additives', 'allergens',
    'confidence', 'notes',
  ],
  properties: {
    is_food_label: { type: 'boolean' },
    product_name: { type: 'string' },
    brand: { type: 'string' },
    basis: { type: 'string', enum: ['per_100g', 'per_100ml', 'per_serving'] },
    serving_size: { type: 'number' },
    serving_unit: { type: 'string', enum: ['g', 'ml', 'unknown'] },
    serving_label: { type: 'string' },
    servings_per_container: { type: 'number' },
    carbs_include_fiber: { type: 'boolean' },
    nutrients: { type: 'array', items: NUTRIENT_ITEM },
    ingredients: { type: 'string' },
    additives: { type: 'array', items: { type: 'string' } },
    allergens: { type: 'array', items: { type: 'string' } },
    confidence: CONFIDENCE,
    notes: { type: 'string' },
  },
} as const;

/** Structured-output schema for a photo of a meal. */
export const MEAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_food', 'meal_name', 'items', 'notes'],
  properties: {
    is_food: { type: 'boolean' },
    meal_name: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'portion_description', 'amount', 'unit', 'nutrients', 'confidence'],
        properties: {
          name: { type: 'string' },
          portion_description: { type: 'string' },
          amount: { type: 'number', description: 'Estimated portion in grams, or millilitres for drinks.' },
          unit: { type: 'string', enum: ['g', 'ml'] },
          nutrients: { type: 'array', items: NUTRIENT_ITEM },
          confidence: CONFIDENCE,
        },
      },
    },
    notes: { type: 'string' },
  },
} as const;

export function schemaFor(task: ScanTask): Record<string, unknown> {
  return (task === 'label' ? LABEL_SCHEMA : MEAL_SCHEMA) as unknown as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// The shapes those schemas describe
// ---------------------------------------------------------------------------

export interface RawNutrient {
  id: string;
  name: string;
  amount: number;
  unit: string;
}

export interface RawLabelScan {
  is_food_label: boolean;
  product_name: string;
  brand: string;
  basis: 'per_100g' | 'per_100ml' | 'per_serving';
  serving_size: number;
  serving_unit: 'g' | 'ml' | 'unknown';
  serving_label: string;
  servings_per_container: number;
  carbs_include_fiber: boolean;
  nutrients: RawNutrient[];
  ingredients: string;
  additives: string[];
  allergens: string[];
  confidence: 'high' | 'medium' | 'low';
  notes: string;
}

export interface RawMealItem {
  name: string;
  portion_description: string;
  amount: number;
  unit: 'g' | 'ml';
  nutrients: RawNutrient[];
  confidence: 'high' | 'medium' | 'low';
}

export interface RawMealScan {
  is_food: boolean;
  meal_name: string;
  items: RawMealItem[];
  notes: string;
}
