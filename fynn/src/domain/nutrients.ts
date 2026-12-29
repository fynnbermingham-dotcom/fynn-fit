import type {
  CustomNutrientDefinition,
  DailyGoals,
  EnergyUnit,
  GoalKind,
  NutrientGoal,
  NutrientGroup,
  NutrientId,
  NutrientKey,
  NutrientUnit,
  SodiumDisplay,
  StoredNutrientId,
} from './types';

/**
 * Where a default goal comes from, shown next to it in the Goals screen.
 * - `eu-ri`: reference intake for an average adult from EU Regulation
 *   1169/2011, Annex XIII (the same values "%RI" on a label refers to).
 * - `guideline`: a widely used public-health guideline for nutrients that
 *   have no EU label reference (fibre, added sugars, trans fat, ...).
 */
export type GoalSource = 'eu-ri' | 'guideline';

export interface NutrientDefinition {
  id: NutrientId;
  name: string;
  unit: NutrientUnit;
  group: Exclude<NutrientGroup, 'custom'>;
  /** Shown indented under this nutrient in tables ("of which ..."). */
  parent?: NutrientId;
  /** Calculated when food is logged; cannot be typed on a product. */
  derived?: boolean;
  defaultGoal?: NutrientGoal;
  goalSource?: GoalSource;
  /** Key of this nutrient in Open Food Facts data. */
  offKey?: string;
  /** Lower-case names used on labels and in spreadsheets (EN, NL, DE, FR). */
  aliases: string[];
}

function def(
  id: NutrientId,
  name: string,
  unit: NutrientUnit,
  group: NutrientDefinition['group'],
  extra: Partial<Omit<NutrientDefinition, 'id' | 'name' | 'unit' | 'group'>> & {
    goal?: [GoalKind, number, GoalSource];
  } = {},
): NutrientDefinition {
  const { goal, ...rest } = extra;
  return {
    id,
    name,
    unit,
    group,
    aliases: [],
    ...rest,
    ...(goal ? { defaultGoal: { kind: goal[0], amount: goal[1] }, goalSource: goal[2] } : {}),
  };
}

/**
 * Every standard nutrient Chapsels tracks, in display order.
 *
 * Default goals for vitamins and minerals are the EU nutrient reference
 * values; energy, fat, saturates, carbohydrate, sugars, protein and salt use
 * the EU reference intakes (2000 kcal diet).
 */
export const NUTRIENTS: readonly NutrientDefinition[] = [
  // --- Energy & macronutrients -------------------------------------------
  def('energy', 'Energy', 'kcal', 'macros', {
    goal: ['limit', 2000, 'eu-ri'],
    offKey: 'energy-kcal',
    aliases: ['energy', 'calories', 'kcal', 'energie', 'energiewaarde', 'calorieen', 'brennwert', 'valeur energetique'],
  }),
  def('protein', 'Protein', 'g', 'macros', {
    goal: ['target', 50, 'eu-ri'],
    offKey: 'proteins',
    aliases: ['protein', 'proteins', 'eiwit', 'eiwitten', 'eiweiss', 'eiweiß', 'proteines'],
  }),
  def('carbs', 'Carbohydrates', 'g', 'macros', {
    goal: ['limit', 260, 'eu-ri'],
    offKey: 'carbohydrates',
    aliases: ['carbohydrate', 'carbohydrates', 'carbs', 'total carbohydrate', 'total carbohydrates', 'koolhydraten', 'kohlenhydrate', 'glucides'],
  }),
  def('netCarbs', 'Net carbs', 'g', 'macros', {
    parent: 'carbs',
    derived: true,
    aliases: ['net carbs', 'net carbohydrates', 'netto koolhydraten'],
  }),
  def('sugars', 'Sugars', 'g', 'macros', {
    parent: 'carbs',
    goal: ['limit', 90, 'eu-ri'],
    offKey: 'sugars',
    aliases: ['sugars', 'sugar', 'total sugars', 'of which sugars', 'waarvan suikers', 'suikers', 'davon zucker', 'zucker', 'dont sucres', 'sucres'],
  }),
  def('addedSugars', 'Added sugars', 'g', 'macros', {
    parent: 'carbs',
    goal: ['limit', 50, 'guideline'],
    offKey: 'added-sugars',
    aliases: ['added sugars', 'added sugar', 'includes added sugars', 'toegevoegde suikers', 'zugesetzter zucker', 'sucres ajoutes'],
  }),
  def('fiber', 'Fibre', 'g', 'macros', {
    goal: ['target', 30, 'guideline'],
    offKey: 'fiber',
    aliases: ['fiber', 'fibre', 'dietary fiber', 'dietary fibre', 'vezels', 'voedingsvezel', 'voedingsvezels', 'ballaststoffe', 'fibres', 'fibres alimentaires'],
  }),
  def('fat', 'Fat', 'g', 'macros', {
    goal: ['limit', 70, 'eu-ri'],
    offKey: 'fat',
    aliases: ['fat', 'fats', 'total fat', 'vet', 'vetten', 'fett', 'matieres grasses', 'lipides'],
  }),
  def('saturatedFat', 'Saturated fat', 'g', 'macros', {
    parent: 'fat',
    goal: ['limit', 20, 'eu-ri'],
    offKey: 'saturated-fat',
    aliases: ['saturated fat', 'saturates', 'saturated', 'of which saturates', 'waarvan verzadigd', 'verzadigd', 'verzadigd vet', 'verzadigde vetzuren', 'davon gesattigte fettsauren', 'gesattigte fettsauren', 'dont acides gras satures', 'acides gras satures'],
  }),
  def('transFat', 'Trans fat', 'g', 'macros', {
    parent: 'fat',
    goal: ['limit', 2, 'guideline'],
    offKey: 'trans-fat',
    aliases: ['trans fat', 'trans', 'trans fats', 'transvet', 'transvetzuren', 'trans-fettsauren', 'acides gras trans'],
  }),
  def('monounsaturatedFat', 'Monounsaturated fat', 'g', 'macros', {
    parent: 'fat',
    offKey: 'monounsaturated-fat',
    aliases: ['monounsaturated fat', 'monounsaturates', 'mono-unsaturates', 'monounsaturated', 'enkelvoudig onverzadigd', 'waarvan enkelvoudig onverzadigd', 'einfach ungesattigte fettsauren', 'acides gras mono-insatures'],
  }),
  def('polyunsaturatedFat', 'Polyunsaturated fat', 'g', 'macros', {
    parent: 'fat',
    offKey: 'polyunsaturated-fat',
    aliases: ['polyunsaturated fat', 'polyunsaturates', 'polyunsaturated', 'meervoudig onverzadigd', 'waarvan meervoudig onverzadigd', 'mehrfach ungesattigte fettsauren', 'acides gras polyinsatures'],
  }),
  def('cholesterol', 'Cholesterol', 'mg', 'macros', {
    goal: ['limit', 300, 'guideline'],
    offKey: 'cholesterol',
    aliases: ['cholesterol', 'cholesterin'],
  }),
  def('alcohol', 'Alcohol', 'g', 'macros', {
    goal: ['limit', 10, 'guideline'],
    aliases: ['alcohol', 'ethanol', 'alkohol', 'alcool'],
  }),

  // --- Minerals & electrolytes -------------------------------------------
  def('sodium', 'Sodium', 'mg', 'minerals', {
    // 6 g salt, the EU reference intake, equals 2400 mg sodium.
    goal: ['limit', 2400, 'eu-ri'],
    offKey: 'sodium',
    aliases: ['sodium', 'natrium'],
  }),
  def('potassium', 'Potassium', 'mg', 'minerals', {
    goal: ['target', 2000, 'eu-ri'],
    offKey: 'potassium',
    aliases: ['potassium', 'kalium'],
  }),
  def('calcium', 'Calcium', 'mg', 'minerals', {
    goal: ['target', 800, 'eu-ri'],
    offKey: 'calcium',
    aliases: ['calcium', 'kalzium'],
  }),
  def('magnesium', 'Magnesium', 'mg', 'minerals', {
    goal: ['target', 375, 'eu-ri'],
    offKey: 'magnesium',
    aliases: ['magnesium'],
  }),
  def('phosphorus', 'Phosphorus', 'mg', 'minerals', {
    goal: ['target', 700, 'eu-ri'],
    offKey: 'phosphorus',
    aliases: ['phosphorus', 'fosfor', 'phosphor', 'phosphore'],
  }),
  def('iron', 'Iron', 'mg', 'minerals', {
    goal: ['target', 14, 'eu-ri'],
    offKey: 'iron',
    aliases: ['iron', 'ijzer', 'eisen', 'fer'],
  }),
  def('zinc', 'Zinc', 'mg', 'minerals', {
    goal: ['target', 10, 'eu-ri'],
    offKey: 'zinc',
    aliases: ['zinc', 'zink'],
  }),
  def('copper', 'Copper', 'mg', 'minerals', {
    goal: ['target', 1, 'eu-ri'],
    offKey: 'copper',
    aliases: ['copper', 'koper', 'kupfer', 'cuivre'],
  }),
  def('manganese', 'Manganese', 'mg', 'minerals', {
    goal: ['target', 2, 'eu-ri'],
    offKey: 'manganese',
    aliases: ['manganese', 'mangaan', 'mangan'],
  }),
  def('selenium', 'Selenium', 'µg', 'minerals', {
    goal: ['target', 55, 'eu-ri'],
    offKey: 'selenium',
    aliases: ['selenium', 'seleen', 'selen'],
  }),
  def('iodine', 'Iodine', 'µg', 'minerals', {
    goal: ['target', 150, 'eu-ri'],
    offKey: 'iodine',
    aliases: ['iodine', 'jodium', 'jood', 'jod', 'iode'],
  }),
  def('chloride', 'Chloride', 'mg', 'minerals', {
    goal: ['target', 800, 'eu-ri'],
    offKey: 'chloride',
    aliases: ['chloride', 'chlorid', 'chlorure'],
  }),
  def('chromium', 'Chromium', 'µg', 'minerals', {
    goal: ['target', 40, 'eu-ri'],
    offKey: 'chromium',
    aliases: ['chromium', 'chroom', 'chrom', 'chrome'],
  }),
  def('molybdenum', 'Molybdenum', 'µg', 'minerals', {
    goal: ['target', 50, 'eu-ri'],
    offKey: 'molybdenum',
    aliases: ['molybdenum', 'molybdeen', 'molybdan', 'molybdene'],
  }),
  def('fluoride', 'Fluoride', 'mg', 'minerals', {
    goal: ['target', 3.5, 'eu-ri'],
    offKey: 'fluoride',
    aliases: ['fluoride', 'fluorid', 'fluorure'],
  }),

  // --- Vitamins ----------------------------------------------------------
  def('vitaminA', 'Vitamin A', 'µg', 'vitamins', {
    goal: ['target', 800, 'eu-ri'],
    offKey: 'vitamin-a',
    aliases: ['vitamin a', 'vitamine a', 'retinol'],
  }),
  def('vitaminC', 'Vitamin C', 'mg', 'vitamins', {
    goal: ['target', 80, 'eu-ri'],
    offKey: 'vitamin-c',
    aliases: ['vitamin c', 'vitamine c', 'ascorbic acid', 'ascorbinezuur'],
  }),
  def('vitaminD', 'Vitamin D', 'µg', 'vitamins', {
    goal: ['target', 5, 'eu-ri'],
    offKey: 'vitamin-d',
    aliases: ['vitamin d', 'vitamine d', 'vitamin d3', 'vitamine d3', 'cholecalciferol'],
  }),
  def('vitaminE', 'Vitamin E', 'mg', 'vitamins', {
    goal: ['target', 12, 'eu-ri'],
    offKey: 'vitamin-e',
    aliases: ['vitamin e', 'vitamine e', 'tocopherol'],
  }),
  def('vitaminK', 'Vitamin K', 'µg', 'vitamins', {
    goal: ['target', 75, 'eu-ri'],
    offKey: 'vitamin-k',
    aliases: ['vitamin k', 'vitamine k', 'vitamin k1', 'vitamin k2'],
  }),
  def('thiamin', 'Thiamin (B1)', 'mg', 'vitamins', {
    goal: ['target', 1.1, 'eu-ri'],
    offKey: 'vitamin-b1',
    aliases: ['thiamin', 'thiamine', 'vitamin b1', 'vitamine b1'],
  }),
  def('riboflavin', 'Riboflavin (B2)', 'mg', 'vitamins', {
    goal: ['target', 1.4, 'eu-ri'],
    offKey: 'vitamin-b2',
    aliases: ['riboflavin', 'riboflavine', 'vitamin b2', 'vitamine b2'],
  }),
  def('niacin', 'Niacin (B3)', 'mg', 'vitamins', {
    goal: ['target', 16, 'eu-ri'],
    offKey: 'vitamin-pp',
    aliases: ['niacin', 'niacine', 'vitamin b3', 'vitamine b3', 'vitamin pp', 'nicotinamide'],
  }),
  def('pantothenicAcid', 'Pantothenic acid (B5)', 'mg', 'vitamins', {
    goal: ['target', 6, 'eu-ri'],
    offKey: 'pantothenic-acid',
    aliases: ['pantothenic acid', 'pantotheenzuur', 'vitamin b5', 'vitamine b5', 'pantothensaure', 'acide pantothenique'],
  }),
  def('vitaminB6', 'Vitamin B6', 'mg', 'vitamins', {
    goal: ['target', 1.4, 'eu-ri'],
    offKey: 'vitamin-b6',
    aliases: ['vitamin b6', 'vitamine b6', 'pyridoxine'],
  }),
  def('biotin', 'Biotin (B7)', 'µg', 'vitamins', {
    goal: ['target', 50, 'eu-ri'],
    offKey: 'biotin',
    aliases: ['biotin', 'biotine', 'vitamin b7', 'vitamine b7', 'vitamin b8', 'vitamine b8', 'vitamin h'],
  }),
  def('folate', 'Folate (B9)', 'µg', 'vitamins', {
    goal: ['target', 200, 'eu-ri'],
    offKey: 'vitamin-b9',
    aliases: ['folate', 'folates', 'folic acid', 'foliumzuur', 'folsaure', 'acide folique', 'vitamin b9', 'vitamine b9', 'vitamin b11', 'vitamine b11'],
  }),
  def('vitaminB12', 'Vitamin B12', 'µg', 'vitamins', {
    goal: ['target', 2.5, 'eu-ri'],
    offKey: 'vitamin-b12',
    aliases: ['vitamin b12', 'vitamine b12', 'cobalamin', 'cobalamine'],
  }),
];

export const NUTRIENT_IDS: readonly NutrientId[] = NUTRIENTS.map((n) => n.id);

/** Nutrients that can be typed in on a product (everything except derived). */
export const STORED_NUTRIENTS: readonly NutrientDefinition[] = NUTRIENTS.filter((n) => !n.derived);
export const STORED_NUTRIENT_IDS = STORED_NUTRIENTS.map((n) => n.id) as readonly StoredNutrientId[];

const BY_ID = new Map<string, NutrientDefinition>(NUTRIENTS.map((n) => [n.id, n]));

export function isNutrientId(value: string): value is NutrientId {
  return BY_ID.has(value);
}

export function isStoredNutrientId(value: string): value is StoredNutrientId {
  const found = BY_ID.get(value);
  return found !== undefined && !found.derived;
}

export function getNutrient(id: NutrientId): NutrientDefinition {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`Unknown nutrient: ${id}`);
  return found;
}

export const GROUP_LABELS: Record<NutrientGroup, string> = {
  macros: 'Energy & macros',
  minerals: 'Minerals & electrolytes',
  vitamins: 'Vitamins',
  custom: 'Custom',
};

export const GROUP_ORDER: readonly NutrientGroup[] = ['macros', 'minerals', 'vitamins', 'custom'];

/** The three energy-giving macros, in the fixed order used for chart colours. */
export const MACRO_IDS = ['protein', 'carbs', 'fat'] as const;
export type MacroId = (typeof MACRO_IDS)[number];

// ---------------------------------------------------------------------------
// Custom nutrient keys
// ---------------------------------------------------------------------------

export const CUSTOM_PREFIX = 'custom:';

export function customKey(definitionId: string): NutrientKey {
  return `${CUSTOM_PREFIX}${definitionId}`;
}

export function isCustomKey(key: string): key is `custom:${string}` {
  return key.startsWith(CUSTOM_PREFIX);
}

export function customIdFromKey(key: string): string {
  return key.slice(CUSTOM_PREFIX.length);
}

/** Custom nutrients every new install starts with (they can be removed). */
export const SEED_CUSTOM_NUTRIENTS: readonly CustomNutrientDefinition[] = [
  { id: 'caffeine', name: 'Caffeine', unit: 'mg', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'omega3', name: 'Omega-3', unit: 'g', createdAt: '2026-01-01T00:00:00.000Z' },
];

/** Names that map a label line to one of the seeded custom nutrients. */
export const SEED_CUSTOM_ALIASES: Record<string, string[]> = {
  caffeine: ['caffeine', 'cafeine', 'koffein', 'coffeine'],
  omega3: ['omega-3', 'omega 3', 'omega3', 'omega-3 fatty acids', 'omega-3 vetzuren', 'omega-3-fettsauren'],
};

// ---------------------------------------------------------------------------
// Display: units the user chose (kcal/kJ, salt/sodium)
// ---------------------------------------------------------------------------

export const KJ_PER_KCAL = 4.184;
/** Salt (g) = sodium (g) x 2.5, the conversion used on EU labels. */
export const SALT_PER_SODIUM = 2.5;

export interface DisplayPreferences {
  energyUnit: EnergyUnit;
  sodiumDisplay: SodiumDisplay;
}

/**
 * How a nutrient is presented with the user's unit choices applied.
 * Multiply a canonical amount by `factor` to get the amount to show.
 */
export interface NutrientView {
  key: NutrientKey;
  label: string;
  unit: string;
  factor: number;
  group: NutrientGroup;
  parent?: NutrientId;
  derived: boolean;
}

export function nutrientView(
  key: NutrientKey,
  prefs: DisplayPreferences,
  customDefinitions: readonly CustomNutrientDefinition[] = [],
): NutrientView {
  if (isCustomKey(key)) {
    const id = customIdFromKey(key);
    const custom = customDefinitions.find((c) => c.id === id);
    return {
      key,
      label: custom?.name ?? 'Custom nutrient',
      unit: custom?.unit ?? '',
      factor: 1,
      group: 'custom',
      derived: false,
    };
  }
  const nutrient = getNutrient(key);
  const base = {
    key,
    group: nutrient.group,
    parent: nutrient.parent,
    derived: nutrient.derived === true,
  };
  if (key === 'energy' && prefs.energyUnit === 'kJ') {
    return { ...base, label: nutrient.name, unit: 'kJ', factor: KJ_PER_KCAL };
  }
  if (key === 'sodium' && prefs.sodiumDisplay === 'salt') {
    // mg sodium -> g salt
    return { ...base, label: 'Salt', unit: 'g', factor: SALT_PER_SODIUM / 1000 };
  }
  return { ...base, label: nutrient.name, unit: nutrient.unit, factor: 1 };
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export const DEFAULT_DASHBOARD_NUTRIENTS: readonly NutrientKey[] = [
  'sodium',
  'saturatedFat',
  'sugars',
  'fiber',
  'potassium',
  'calcium',
];

export function defaultGoals(now: string = new Date().toISOString()): DailyGoals {
  const nutrients: DailyGoals['nutrients'] = {};
  for (const nutrient of NUTRIENTS) {
    if (nutrient.defaultGoal) nutrients[nutrient.id] = { ...nutrient.defaultGoal };
  }
  // A sensible starting point for the one seeded custom nutrient with a
  // well-known ceiling: 400 mg caffeine a day for adults (EFSA).
  nutrients[customKey('caffeine')] = { kind: 'limit', amount: 400 };
  return { nutrients, budget: {}, updatedAt: now };
}

export function goalSourceLabel(source: GoalSource | undefined): string | undefined {
  if (source === 'eu-ri') return 'EU reference intake';
  if (source === 'guideline') return 'Common guideline';
  return undefined;
}

// ---------------------------------------------------------------------------
// Matching free-text names (CSV headers, label lines, AI output)
// ---------------------------------------------------------------------------

/** Lower-cases, strips accents and collapses punctuation for comparisons. */
export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[_()[\]:*.,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ALIAS_INDEX: Map<string, NutrientId> = (() => {
  const index = new Map<string, NutrientId>();
  for (const nutrient of NUTRIENTS) {
    index.set(normalizeName(nutrient.id), nutrient.id);
    index.set(normalizeName(nutrient.name), nutrient.id);
    for (const alias of nutrient.aliases) index.set(normalizeName(alias), nutrient.id);
  }
  return index;
})();

const SALT_ALIASES = new Set(['salt', 'zout', 'salz', 'sel', 'keukenzout', 'sale']);

export type NameMatch =
  | { kind: 'nutrient'; id: NutrientId }
  | { kind: 'salt' }
  | { kind: 'energyKj' }
  | undefined;

/**
 * Maps a free-text nutrient name ("waarvan suikers", "Vitamin B12", "Salt")
 * to a standard nutrient. Salt and kJ energy get their own result because
 * they are stored as sodium and kcal.
 */
export function matchNutrientName(raw: string): NameMatch {
  const name = normalizeName(raw);
  if (!name) return undefined;
  if (SALT_ALIASES.has(name)) return { kind: 'salt' };
  if (name === 'kj' || name === 'energy kj' || name === 'energie kj') return { kind: 'energyKj' };
  const direct = ALIAS_INDEX.get(name);
  if (direct) return { kind: 'nutrient', id: direct };
  // "of which sugars", "- waarvan verzadigd", "davon Zucker"
  const stripped = name.replace(/^(- )?(of which|waarvan|davon|dont|including|includes)\s+/, '');
  const second = ALIAS_INDEX.get(stripped);
  if (second) return { kind: 'nutrient', id: second };
  return undefined;
}
