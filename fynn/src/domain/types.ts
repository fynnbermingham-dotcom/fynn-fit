/**
 * Core data model for Chapsels.
 *
 * Everything the app stores, exports or sends to a backend is described here.
 * The types are plain JSON-serialisable objects (no classes, no Dates), so a
 * record can be written to IndexedDB, exported to a file or POSTed to an API
 * without any conversion.
 */

// ---------------------------------------------------------------------------
// Meals
// ---------------------------------------------------------------------------

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

// ---------------------------------------------------------------------------
// Nutrients
// ---------------------------------------------------------------------------

/**
 * Nutrients that are stored on a product, in their canonical unit
 * (see `NUTRIENTS` in `nutrients.ts` for the unit of each one).
 *
 * Salt is not stored: it is always derived from sodium (salt = sodium x 2.5),
 * so the two can never disagree. Energy is stored in kcal; kJ is derived.
 */
export type StoredNutrientId =
  // energy & macronutrients
  | 'energy'
  | 'protein'
  | 'carbs'
  | 'sugars'
  | 'addedSugars'
  | 'fiber'
  | 'fat'
  | 'saturatedFat'
  | 'transFat'
  | 'monounsaturatedFat'
  | 'polyunsaturatedFat'
  | 'cholesterol'
  | 'alcohol'
  // minerals & electrolytes
  | 'sodium'
  | 'potassium'
  | 'calcium'
  | 'magnesium'
  | 'phosphorus'
  | 'iron'
  | 'zinc'
  | 'copper'
  | 'manganese'
  | 'selenium'
  | 'iodine'
  | 'chloride'
  | 'chromium'
  | 'molybdenum'
  | 'fluoride'
  // vitamins
  | 'vitaminA'
  | 'vitaminC'
  | 'vitaminD'
  | 'vitaminE'
  | 'vitaminK'
  | 'thiamin'
  | 'riboflavin'
  | 'niacin'
  | 'pantothenicAcid'
  | 'vitaminB6'
  | 'biotin'
  | 'folate'
  | 'vitaminB12';

/** Nutrients that are calculated when food is logged, never typed in. */
export type DerivedNutrientId = 'netCarbs';

export type NutrientId = StoredNutrientId | DerivedNutrientId;

/** Canonical units of the standard nutrients. */
export type NutrientUnit = 'kcal' | 'g' | 'mg' | 'µg';

export type NutrientGroup = 'macros' | 'minerals' | 'vitamins' | 'custom';

/**
 * Key used in totals, goals and dashboards. Either a standard nutrient id or
 * `custom:<definition id>` for a user-defined nutrient.
 */
export type NutrientKey = NutrientId | `custom:${string}`;

/** A user-defined measurable, for example "Caffeine (mg)" or "Omega-3 (g)". */
export interface CustomNutrientDefinition {
  id: string;
  name: string;
  /** Free unit label: g, mg, µg, ml, IU, or anything else the user types. */
  unit: string;
  createdAt: string;
}

/** The amount of a custom nutrient on a product or a logged entry. */
export interface CustomNutrientAmount {
  /** Id of the matching `CustomNutrientDefinition`. */
  id: string;
  name: string;
  amount: number;
  unit: string;
}

/** What the numbers in a nutrient profile refer to. */
export type NutrientBasis = 'per100g' | 'per100ml' | 'perServing';

/**
 * The nutrition specification of a product: standard nutrients in canonical
 * units plus any number of custom measurable attributes.
 */
export interface NutrientProfile {
  basis: NutrientBasis;
  values: Partial<Record<StoredNutrientId, number>>;
  custom: CustomNutrientAmount[];
}

/** Absolute nutrient amounts, for example of one logged portion or one day. */
export interface NutrientAmounts {
  values: Partial<Record<NutrientId, number>>;
  custom: CustomNutrientAmount[];
}

/** Totals keyed by `NutrientKey`. Missing keys mean "nothing recorded". */
export type NutrientTotals = Partial<Record<NutrientKey, number>>;

// ---------------------------------------------------------------------------
// Products (the personal food catalog)
// ---------------------------------------------------------------------------

export type MeasureUnit = 'g' | 'ml';

export interface ServingInfo {
  /** Size of one serving, in `unit`. */
  size: number;
  unit: MeasureUnit;
  /** Human description, for example "1 slice" or "1 glass". */
  label?: string;
  servingsPerContainer?: number;
}

/** What was paid for a product, so every logged portion can be costed. */
export interface ProductPrice {
  /** Price paid, in the currency chosen in Settings. */
  amount: number;
  /** How much product that price buys. */
  packageSize: number;
  packageUnit: MeasureUnit | 'serving';
  store?: string;
  updatedAt: string;
}

export type ProductSource =
  | 'sample'
  | 'custom'
  | 'barcode'
  | 'label-scan'
  | 'meal-scan'
  | 'import';

export interface FoodProduct {
  id: string;
  name: string;
  brand?: string;
  /** EAN/UPC digits, when known. */
  barcode?: string;
  category?: string;
  /** Shown in lists when there is no photo. */
  emoji?: string;
  source: ProductSource;
  nutrients: NutrientProfile;
  serving: ServingInfo;
  /**
   * True when the label counts fibre inside "carbohydrates" (US and Canadian
   * labels). EU labels list available carbohydrates, so this is false.
   */
  carbsIncludeFiber: boolean;
  ingredients?: string;
  /** Normalised E-numbers, for example "E330". */
  additives: string[];
  allergens: string[];
  price?: ProductPrice;
  /** Small `data:` thumbnail or an https image URL. */
  image?: string;
  favorite: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  lastLoggedAt?: string;
  logCount: number;
  /** Set on a standard meal: the foods it is made of. */
  recipe?: Recipe;
}

/** One food in a standard meal, with a copy of its values. */
export interface RecipeItem {
  food: FoodProduct;
  quantity: number;
  unit: EntryUnit;
}

export interface Recipe {
  /** The meal its button on Today adds to. */
  meal: MealType;
  items: RecipeItem[];
}

// ---------------------------------------------------------------------------
// Diary
// ---------------------------------------------------------------------------

export type EntryUnit = MeasureUnit | 'serving';

export type EntrySource =
  | 'manual'
  | 'barcode'
  | 'label-scan'
  | 'meal-scan'
  | 'quick-add'
  | 'import'
  | 'demo';

/**
 * One logged portion. The nutrient amounts and the cost are a snapshot taken
 * at logging time, so editing or deleting a product later never rewrites
 * history.
 */
export interface LoggedEntry {
  id: string;
  /** Local calendar day, `YYYY-MM-DD`. */
  date: string;
  meal: MealType;
  /** ISO timestamp of when the entry was created. */
  loggedAt: string;
  productId?: string;
  name: string;
  brand?: string;
  emoji?: string;
  /** What the user entered, for example 2 x "serving" or 150 x "g". */
  quantity: number;
  unit: EntryUnit;
  /** The same portion resolved to grams or millilitres (0 when unknown). */
  amount: number;
  amountUnit: MeasureUnit;
  nutrients: NutrientAmounts;
  additives?: string[];
  /** Price paid for this portion, in the currency chosen in Settings. */
  cost?: number;
  source: EntrySource;
  note?: string;
  /** Marks entries created by the quick-test mode so they can be removed. */
  demo?: boolean;
}

// ---------------------------------------------------------------------------
// Goals & settings
// ---------------------------------------------------------------------------

/** `target`: reach at least this much. `limit`: stay at or below this much. */
export type GoalKind = 'target' | 'limit';

export interface NutrientGoal {
  /** Daily amount in the nutrient's canonical unit. */
  amount: number;
  kind: GoalKind;
}

export interface SpendingBudget {
  daily?: number;
  weekly?: number;
}

export interface DailyGoals {
  nutrients: Partial<Record<NutrientKey, NutrientGoal>>;
  budget: SpendingBudget;
  updatedAt: string;
}

export type EnergyUnit = 'kcal' | 'kJ';
export type SodiumDisplay = 'salt' | 'sodium';
export type ThemePreference = 'system' | 'light' | 'dark';
export type AiMode = 'auto' | 'demo';
export type CsvStyle = 'auto' | 'comma' | 'semicolon';

export interface Settings {
  energyUnit: EnergyUnit;
  sodiumDisplay: SodiumDisplay;
  /** ISO 4217 currency code used for every price. */
  currency: string;
  theme: ThemePreference;
  /** 1 = Monday (default), 0 = Sunday. */
  weekStartsOn: 0 | 1;
  /** Nutrients shown as meters on the Today screen, in order. */
  dashboardNutrients: NutrientKey[];
  /** Default for new products: do labels count fibre in carbohydrates? */
  labelRegion: 'eu' | 'us';
  haptics: boolean;
  ai: {
    /** `auto` uses a configured key or endpoint and falls back to demo. */
    mode: AiMode;
    model: string;
  };
  openFoodFacts: {
    /** Country subdomain used for text search: "world", "nl", "be", ... */
    country: string;
  };
  csvStyle: CsvStyle;
  /** Set once the welcome sheet has been answered. */
  onboarded: boolean;
}

// ---------------------------------------------------------------------------
// Backup file
// ---------------------------------------------------------------------------

export const BACKUP_SCHEMA_VERSION = 1;

/** The shape of a full JSON export. */
export interface BackupFile {
  app: 'fynn';
  schemaVersion: number;
  exportedAt: string;
  settings: Settings;
  goals: DailyGoals;
  customNutrients: CustomNutrientDefinition[];
  products: FoodProduct[];
  entries: LoggedEntry[];
}
