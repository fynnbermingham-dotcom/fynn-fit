/**
 * A starter catalog of everyday foods so that search, logging and the charts
 * work the moment the app is opened. Values are typical figures per 100 g or
 * 100 ml, in the units used on European labels (energy in kcal, sodium in mg,
 * which the app shows as salt in g). They are realistic but generic: scan or
 * edit a product to record the exact numbers of the brand you buy.
 *
 * Barcodes use the GS1 "200" prefix that is reserved for in-store use, so
 * they are valid EAN-13 codes that can never clash with a real product.
 */
import { withCheckDigit } from '@/domain/barcode';
import type {
  CustomNutrientAmount,
  FoodProduct,
  MeasureUnit,
  NutrientBasis,
  ProductPrice,
  StoredNutrientId,
} from '@/domain/types';

type Values = Partial<Record<StoredNutrientId, number>>;

interface Seed {
  slug: string;
  name: string;
  emoji: string;
  category: string;
  /** Defaults to per 100 g. */
  basis?: Extract<NutrientBasis, 'per100g' | 'per100ml'>;
  values: Values;
  /** [size, label, servings per container] */
  serving: [number, string, number?];
  /** [price, package size, package unit (defaults to the basis unit), store] */
  price?: [number, number, (MeasureUnit | 'serving')?, string?];
  additives?: string[];
  allergens?: string[];
  ingredients?: string;
  caffeine?: number;
  omega3?: number;
  favorite?: boolean;
}

const SEEDS: Seed[] = [
  // --- Dairy & eggs --------------------------------------------------------
  {
    slug: 'semi-skimmed-milk',
    name: 'Semi-skimmed milk',
    emoji: '🥛',
    category: 'Dairy & eggs',
    basis: 'per100ml',
    values: {
      energy: 46, protein: 3.4, carbs: 4.7, sugars: 4.7, fat: 1.5, saturatedFat: 1.0, cholesterol: 6,
      sodium: 42, potassium: 160, calcium: 122, magnesium: 11, phosphorus: 95, zinc: 0.4, iodine: 15,
      vitaminA: 14, riboflavin: 0.18, vitaminB12: 0.45,
    },
    serving: [200, '1 glass', 5],
    price: [1.19, 1000],
    allergens: ['milk'],
    favorite: true,
  },
  {
    slug: 'gouda-cheese',
    name: 'Gouda cheese 48+',
    emoji: '🧀',
    category: 'Dairy & eggs',
    values: {
      energy: 368, protein: 23, carbs: 0, sugars: 0, fat: 30.5, saturatedFat: 20, cholesterol: 95,
      sodium: 740, potassium: 90, calcium: 800, magnesium: 30, phosphorus: 520, zinc: 3.7,
      vitaminA: 240, vitaminK: 50, riboflavin: 0.3, vitaminB12: 1.7,
    },
    serving: [20, '1 slice', 12],
    price: [3.29, 250],
    additives: ['E160b', 'E251'],
    allergens: ['milk'],
    ingredients: 'Pasteurised cow’s milk, salt, starter culture, rennet, preservative (E251), colour (E160b).',
    favorite: true,
  },
  {
    slug: 'low-fat-quark',
    name: 'Low-fat quark',
    emoji: '🥣',
    category: 'Dairy & eggs',
    values: {
      energy: 57, protein: 9.5, carbs: 3.6, sugars: 3.6, fat: 0.2, saturatedFat: 0.1,
      sodium: 40, potassium: 130, calcium: 110, phosphorus: 150, riboflavin: 0.25, vitaminB12: 0.6,
    },
    serving: [150, '1 bowl', 3],
    price: [1.29, 500],
    allergens: ['milk'],
  },
  {
    slug: 'greek-yoghurt',
    name: 'Greek-style yoghurt 10%',
    emoji: '🍦',
    category: 'Dairy & eggs',
    values: {
      energy: 121, protein: 4.2, carbs: 3.7, sugars: 3.7, fat: 10, saturatedFat: 6.6, cholesterol: 30,
      sodium: 45, potassium: 140, calcium: 120, vitaminA: 90, riboflavin: 0.2, vitaminB12: 0.3,
    },
    serving: [150, '1 bowl', 3],
    price: [1.59, 500],
    allergens: ['milk'],
  },
  {
    slug: 'unsalted-butter',
    name: 'Butter, unsalted',
    emoji: '🧈',
    category: 'Dairy & eggs',
    values: {
      energy: 743, protein: 0.6, carbs: 0.7, sugars: 0.7, fat: 82, saturatedFat: 54, transFat: 2.5,
      monounsaturatedFat: 20, polyunsaturatedFat: 2.5, cholesterol: 220, sodium: 8,
      vitaminA: 750, vitaminD: 0.8, vitaminE: 2, vitaminK: 7,
    },
    serving: [8, '1 portion', 31],
    price: [2.59, 250],
    allergens: ['milk'],
  },
  {
    slug: 'boiled-egg',
    name: 'Egg, boiled',
    emoji: '🥚',
    category: 'Dairy & eggs',
    values: {
      energy: 143, protein: 12.5, carbs: 0.7, sugars: 0.4, fat: 10, saturatedFat: 3.1, cholesterol: 370,
      sodium: 140, potassium: 130, calcium: 55, phosphorus: 200, iron: 1.8, zinc: 1.3, selenium: 30, iodine: 25,
      vitaminA: 160, vitaminD: 1.8, riboflavin: 0.45, folate: 50, vitaminB12: 1.1,
    },
    serving: [50, '1 egg'],
    price: [3.19, 10, 'serving'],
    allergens: ['egg'],
    favorite: true,
  },

  // --- Bread & grains ------------------------------------------------------
  {
    slug: 'wholemeal-bread',
    name: 'Wholemeal bread',
    emoji: '🍞',
    category: 'Bread & grains',
    values: {
      energy: 240, protein: 10.5, carbs: 39, sugars: 2.5, fiber: 6.7, fat: 3, saturatedFat: 0.6,
      sodium: 400, potassium: 250, calcium: 35, magnesium: 70, phosphorus: 200, iron: 2.2, zinc: 1.6,
      selenium: 5, iodine: 60, thiamin: 0.2, niacin: 3.5, folate: 40,
    },
    serving: [35, '1 slice', 22],
    price: [1.99, 800],
    additives: ['E300'],
    allergens: ['gluten', 'wheat'],
    ingredients:
      'Wholemeal wheat flour, water, yeast, iodised salt, wheat gluten, flour treatment agent (E300).',
    favorite: true,
  },
  {
    slug: 'rolled-oats',
    name: 'Rolled oats',
    emoji: '🌾',
    category: 'Bread & grains',
    values: {
      energy: 372, protein: 13.5, carbs: 59, sugars: 1, fiber: 10, fat: 7, saturatedFat: 1.3,
      sodium: 3, potassium: 370, calcium: 50, magnesium: 130, phosphorus: 410, iron: 4.2, zinc: 3.2,
      copper: 0.4, manganese: 3.6, selenium: 9, thiamin: 0.55, folate: 32,
    },
    serving: [40, '1 portion', 12],
    price: [0.99, 500],
    allergens: ['gluten', 'oats'],
    favorite: true,
  },
  {
    slug: 'brown-rice-cooked',
    name: 'Brown rice, cooked',
    emoji: '🍚',
    category: 'Bread & grains',
    values: {
      energy: 123, protein: 2.7, carbs: 25.6, sugars: 0.2, fiber: 1.6, fat: 1, saturatedFat: 0.3,
      sodium: 2, potassium: 80, magnesium: 39, phosphorus: 100, manganese: 1, selenium: 6, niacin: 1.5,
    },
    serving: [150, '1 portion'],
    price: [0.25, 1, 'serving'],
  },
  {
    slug: 'wholewheat-pasta-cooked',
    name: 'Wholewheat pasta, cooked',
    emoji: '🍝',
    category: 'Bread & grains',
    values: {
      energy: 145, protein: 5.6, carbs: 27, sugars: 0.8, fiber: 4.2, fat: 0.9, saturatedFat: 0.2,
      sodium: 3, potassium: 70, magnesium: 40, phosphorus: 120, iron: 1.4, zinc: 1.1, manganese: 1.3,
      thiamin: 0.1,
    },
    serving: [180, '1 plate'],
    price: [0.3, 1, 'serving'],
    allergens: ['gluten', 'wheat'],
  },

  // --- Spreads & sweets ----------------------------------------------------
  {
    slug: 'peanut-butter',
    name: 'Peanut butter',
    emoji: '🥜',
    category: 'Spreads & sweets',
    values: {
      energy: 620, protein: 25, carbs: 12, sugars: 5, fiber: 7.5, fat: 51, saturatedFat: 8.5,
      monounsaturatedFat: 26, polyunsaturatedFat: 14, sodium: 240, potassium: 700, magnesium: 180,
      phosphorus: 370, iron: 1.9, zinc: 3, vitaminE: 8, niacin: 14, folate: 90,
    },
    serving: [15, '1 tablespoon', 23],
    price: [2.49, 350],
    allergens: ['peanuts'],
    ingredients: 'Peanuts (99%), salt.',
  },
  {
    slug: 'chocolate-sprinkles',
    name: 'Chocolate sprinkles, dark',
    emoji: '🍫',
    category: 'Spreads & sweets',
    values: {
      energy: 460, protein: 5.5, carbs: 66, sugars: 61, addedSugars: 60, fiber: 7, fat: 17, saturatedFat: 10.5,
      sodium: 8, potassium: 420, magnesium: 90, iron: 6,
    },
    serving: [15, '1 portion', 26],
    price: [1.89, 400],
    additives: ['E322', 'E414', 'E904'],
    allergens: ['soy'],
    ingredients:
      'Sugar, cocoa mass, cocoa butter, fat-reduced cocoa powder, emulsifier (soy lecithin E322), glazing agents (E414, E904).',
  },
  {
    slug: 'stroopwafel',
    name: 'Stroopwafel',
    emoji: '🧇',
    category: 'Spreads & sweets',
    values: {
      energy: 462, protein: 3.9, carbs: 66, sugars: 37, addedSugars: 36, fiber: 1.2, fat: 20, saturatedFat: 10.5,
      sodium: 200, potassium: 80,
    },
    serving: [31, '1 waffle', 10],
    price: [1.79, 10, 'serving'],
    additives: ['E322', 'E330', 'E500'],
    allergens: ['gluten', 'wheat', 'milk', 'egg', 'soy'],
    ingredients:
      'Wheat flour, glucose-fructose syrup, sugar, palm fat, butter, egg, soy flour, salt, emulsifier (E322), raising agent (E500), acid (E330), cinnamon.',
  },
  {
    slug: 'dark-chocolate',
    name: 'Dark chocolate 72%',
    emoji: '🍫',
    category: 'Spreads & sweets',
    values: {
      energy: 571, protein: 8.5, carbs: 32, sugars: 26, addedSugars: 25, fiber: 11, fat: 43, saturatedFat: 26,
      sodium: 10, potassium: 700, magnesium: 200, phosphorus: 300, iron: 11, zinc: 3, copper: 1.6, manganese: 1.9,
    },
    serving: [20, '2 squares', 5],
    price: [2.19, 100],
    additives: ['E322'],
    allergens: ['soy'],
    caffeine: 70,
  },

  // --- Fruit & vegetables --------------------------------------------------
  {
    slug: 'banana',
    name: 'Banana',
    emoji: '🍌',
    category: 'Fruit & vegetables',
    values: {
      energy: 93, protein: 1.2, carbs: 20.5, sugars: 16, fiber: 1.9, fat: 0.3, saturatedFat: 0.1,
      sodium: 1, potassium: 370, magnesium: 30, manganese: 0.3, vitaminC: 10, vitaminB6: 0.36, folate: 20,
    },
    serving: [120, '1 medium'],
    price: [1.89, 1000],
    favorite: true,
  },
  {
    slug: 'apple',
    name: 'Apple',
    emoji: '🍎',
    category: 'Fruit & vegetables',
    values: {
      energy: 54, protein: 0.3, carbs: 12, sugars: 10.4, fiber: 2.2, fat: 0.2,
      sodium: 1, potassium: 120, vitaminC: 5, vitaminK: 2,
    },
    serving: [150, '1 apple'],
    price: [2.49, 1000],
  },
  {
    slug: 'avocado',
    name: 'Avocado',
    emoji: '🥑',
    category: 'Fruit & vegetables',
    values: {
      energy: 161, protein: 2, carbs: 1.9, sugars: 0.7, fiber: 6.7, fat: 14.7, saturatedFat: 2.1,
      monounsaturatedFat: 9.8, polyunsaturatedFat: 1.8, sodium: 7, potassium: 485, magnesium: 29, copper: 0.19,
      vitaminC: 10, vitaminE: 2.1, vitaminK: 21, pantothenicAcid: 1.4, vitaminB6: 0.26, folate: 81,
    },
    serving: [80, 'half an avocado'],
    price: [1.09, 2, 'serving'],
  },
  {
    slug: 'tomato',
    name: 'Tomato',
    emoji: '🍅',
    category: 'Fruit & vegetables',
    values: {
      energy: 19, protein: 0.8, carbs: 3, sugars: 2.9, fiber: 1.2, fat: 0.2,
      sodium: 5, potassium: 240, vitaminA: 55, vitaminC: 15, vitaminK: 6, folate: 20,
    },
    serving: [80, '1 tomato'],
    price: [1.79, 500],
  },
  {
    slug: 'broccoli-boiled',
    name: 'Broccoli, boiled',
    emoji: '🥦',
    category: 'Fruit & vegetables',
    values: {
      energy: 27, protein: 3, carbs: 2, sugars: 1.5, fiber: 2.8, fat: 0.4,
      sodium: 8, potassium: 250, calcium: 40, iron: 0.8, vitaminA: 50, vitaminC: 55, vitaminK: 140, folate: 60,
    },
    serving: [150, '1 portion'],
    price: [1.29, 500],
  },
  {
    slug: 'spinach-raw',
    name: 'Spinach, raw',
    emoji: '🥬',
    category: 'Fruit & vegetables',
    values: {
      energy: 23, protein: 2.9, carbs: 1, sugars: 0.4, fiber: 2.2, fat: 0.4,
      sodium: 70, potassium: 560, calcium: 100, magnesium: 79, iron: 2.7, manganese: 0.9,
      vitaminA: 470, vitaminC: 28, vitaminE: 2, vitaminK: 480, folate: 190,
    },
    serving: [75, '1 portion'],
    price: [1.19, 300],
  },
  {
    slug: 'potatoes-boiled',
    name: 'Potatoes, boiled',
    emoji: '🥔',
    category: 'Fruit & vegetables',
    values: {
      energy: 82, protein: 2, carbs: 17, sugars: 0.8, fiber: 1.8, fat: 0.1,
      sodium: 3, potassium: 400, magnesium: 20, vitaminC: 8, vitaminB6: 0.25,
    },
    serving: [200, '1 portion'],
    price: [2.49, 2000],
  },

  // --- Meat, fish & pulses -------------------------------------------------
  {
    slug: 'chicken-breast',
    name: 'Chicken breast',
    emoji: '🍗',
    category: 'Meat, fish & pulses',
    values: {
      energy: 110, protein: 23.1, carbs: 0, fat: 1.9, saturatedFat: 0.5, cholesterol: 70,
      sodium: 60, potassium: 370, phosphorus: 220, zinc: 0.8, selenium: 20, niacin: 11, vitaminB6: 0.8,
      vitaminB12: 0.3,
    },
    serving: [150, '1 fillet'],
    price: [8.49, 1000],
  },
  {
    slug: 'salmon-fillet',
    name: 'Salmon fillet',
    emoji: '🐟',
    category: 'Meat, fish & pulses',
    values: {
      energy: 202, protein: 20, carbs: 0, fat: 13.5, saturatedFat: 2.5, monounsaturatedFat: 5.5,
      polyunsaturatedFat: 4.2, cholesterol: 55, sodium: 50, potassium: 360, phosphorus: 240, selenium: 25,
      iodine: 12, vitaminD: 8, vitaminE: 2.5, niacin: 8, vitaminB6: 0.6, vitaminB12: 3.5,
    },
    serving: [125, '1 fillet', 2],
    price: [5.99, 250],
    allergens: ['fish'],
    omega3: 2.3,
  },
  {
    slug: 'tuna-canned',
    name: 'Tuna in water, canned',
    emoji: '🐟',
    category: 'Meat, fish & pulses',
    values: {
      energy: 109, protein: 25, carbs: 0, fat: 1, saturatedFat: 0.3, cholesterol: 45,
      sodium: 320, potassium: 230, phosphorus: 180, iron: 1, selenium: 70, iodine: 12,
      vitaminD: 2, niacin: 12, vitaminB12: 2.5,
    },
    serving: [110, '1 can, drained'],
    price: [1.69, 1, 'serving'],
    allergens: ['fish'],
    omega3: 0.25,
  },
  {
    slug: 'smoked-sausage',
    name: 'Smoked sausage (rookworst)',
    emoji: '🌭',
    category: 'Meat, fish & pulses',
    values: {
      energy: 285, protein: 12, carbs: 3, sugars: 1, fat: 25, saturatedFat: 10, cholesterol: 60,
      sodium: 800, potassium: 180, phosphorus: 180, iron: 1, zinc: 1.8, vitaminB12: 0.9,
    },
    serving: [90, 'a third of a sausage', 3],
    price: [2.79, 275],
    additives: ['E250', 'E301', 'E450', 'E451'],
    ingredients:
      'Pork (78%), water, salt, potato starch, spices, stabilisers (E450, E451), antioxidant (E301), preservative (E250), smoke.',
  },
  {
    slug: 'cooked-ham',
    name: 'Cooked ham',
    emoji: '🥓',
    category: 'Meat, fish & pulses',
    values: {
      energy: 110, protein: 19, carbs: 1, sugars: 0.8, fat: 3, saturatedFat: 1.1, cholesterol: 50,
      sodium: 880, potassium: 280, phosphorus: 260, zinc: 1.9, thiamin: 0.5, vitaminB12: 0.6,
    },
    serving: [15, '1 slice', 10],
    price: [1.99, 150],
    additives: ['E250', 'E301', 'E407', 'E450', 'E451'],
    ingredients:
      'Pork (85%), water, salt, dextrose, stabilisers (E450, E451, E407), antioxidant (E301), preservative (E250).',
  },
  {
    slug: 'lentils-canned',
    name: 'Lentils, canned',
    emoji: '🫘',
    category: 'Meat, fish & pulses',
    values: {
      energy: 110, protein: 9, carbs: 14, sugars: 1, fiber: 6, fat: 0.5, saturatedFat: 0.1,
      sodium: 220, potassium: 280, magnesium: 30, phosphorus: 150, iron: 2.8, zinc: 1.1, copper: 0.25,
      manganese: 0.5, folate: 70,
    },
    serving: [130, 'half a can', 2],
    price: [0.99, 265],
  },
  {
    slug: 'hummus',
    name: 'Hummus',
    emoji: '🧆',
    category: 'Meat, fish & pulses',
    values: {
      energy: 300, protein: 7, carbs: 10, sugars: 0.8, fiber: 5.5, fat: 25, saturatedFat: 2.5,
      sodium: 400, potassium: 230, magnesium: 45, iron: 2, folate: 50,
    },
    serving: [30, '2 tablespoons', 6],
    price: [1.49, 200],
    additives: ['E202', 'E330'],
    allergens: ['sesame'],
    ingredients:
      'Chickpeas (55%), rapeseed oil, sesame paste, water, lemon juice, salt, garlic, acid (E330), preservative (E202).',
  },

  // --- Nuts & oils ---------------------------------------------------------
  {
    slug: 'almonds',
    name: 'Almonds',
    emoji: '🌰',
    category: 'Nuts & oils',
    values: {
      energy: 611, protein: 24, carbs: 5.5, sugars: 4.6, fiber: 11, fat: 52, saturatedFat: 4,
      monounsaturatedFat: 32, polyunsaturatedFat: 12, sodium: 1, potassium: 730, calcium: 265, magnesium: 270,
      phosphorus: 480, iron: 3.7, zinc: 3.1, copper: 1, manganese: 2.2, vitaminE: 25, riboflavin: 1.1,
    },
    serving: [25, '1 handful', 8],
    price: [2.99, 200],
    allergens: ['nuts'],
  },
  {
    slug: 'walnuts',
    name: 'Walnuts',
    emoji: '🌰',
    category: 'Nuts & oils',
    values: {
      energy: 686, protein: 15, carbs: 7, sugars: 2.6, fiber: 6.7, fat: 65, saturatedFat: 6.1,
      monounsaturatedFat: 9, polyunsaturatedFat: 47, sodium: 2, potassium: 440, magnesium: 160, phosphorus: 350,
      iron: 2.9, zinc: 3.1, copper: 1.6, manganese: 3.4, vitaminE: 0.7, vitaminB6: 0.54, folate: 98,
    },
    serving: [25, '1 handful', 6],
    price: [2.79, 150],
    allergens: ['nuts'],
    omega3: 9.1,
  },
  {
    slug: 'olive-oil',
    name: 'Olive oil, extra virgin',
    emoji: '🫒',
    category: 'Nuts & oils',
    basis: 'per100ml',
    values: {
      energy: 822, protein: 0, carbs: 0, fat: 91.3, saturatedFat: 13, monounsaturatedFat: 66,
      polyunsaturatedFat: 7.5, sodium: 0, vitaminE: 12, vitaminK: 50,
    },
    serving: [10, '1 tablespoon', 75],
    price: [8.99, 750],
  },

  // --- Ready meals & snacks ------------------------------------------------
  {
    slug: 'tomato-soup',
    name: 'Tomato soup, canned',
    emoji: '🥫',
    category: 'Ready meals & snacks',
    basis: 'per100ml',
    values: {
      energy: 36, protein: 0.9, carbs: 5, sugars: 3.8, fiber: 0.6, fat: 1.2, saturatedFat: 0.2,
      sodium: 320, potassium: 150, vitaminA: 20, vitaminC: 3,
    },
    serving: [250, '1 bowl', 3],
    price: [1.49, 800],
    additives: ['E330', 'E1422'],
    ingredients:
      'Water, tomato purée (20%), sugar, modified starch (E1422), sunflower oil, salt, onion, acid (E330), herbs.',
  },
  {
    slug: 'frozen-pizza-margherita',
    name: 'Pizza Margherita, frozen',
    emoji: '🍕',
    category: 'Ready meals & snacks',
    values: {
      energy: 233, protein: 10, carbs: 28, sugars: 3.2, fiber: 2, fat: 8.5, saturatedFat: 3.8,
      sodium: 480, potassium: 190, calcium: 180,
    },
    serving: [350, '1 pizza', 1],
    price: [2.49, 1, 'serving'],
    additives: ['E300', 'E330'],
    allergens: ['gluten', 'wheat', 'milk'],
    ingredients:
      'Wheat flour, tomato purée, mozzarella (18%), water, rapeseed oil, yeast, salt, sugar, herbs, acid (E330), flour treatment agent (E300).',
  },
  {
    slug: 'salted-crisps',
    name: 'Crisps, salted',
    emoji: '🥔',
    category: 'Ready meals & snacks',
    values: {
      energy: 539, protein: 6, carbs: 50, sugars: 0.5, fiber: 4.5, fat: 34, saturatedFat: 3,
      sodium: 480, potassium: 1200, vitaminC: 12, vitaminE: 6,
    },
    serving: [30, '1 small bowl', 7],
    price: [1.39, 225],
    ingredients: 'Potatoes, sunflower oil (33%), salt.',
  },

  // --- Drinks --------------------------------------------------------------
  {
    slug: 'black-coffee',
    name: 'Coffee, black',
    emoji: '☕',
    category: 'Drinks',
    basis: 'per100ml',
    values: { energy: 1, protein: 0.1, carbs: 0, fat: 0, sodium: 1, potassium: 50, magnesium: 3, niacin: 0.2 },
    serving: [150, '1 cup'],
    price: [0.12, 1, 'serving'],
    caffeine: 40,
    favorite: true,
  },
  {
    slug: 'green-tea',
    name: 'Green tea',
    emoji: '🍵',
    category: 'Drinks',
    basis: 'per100ml',
    values: { energy: 0, protein: 0, carbs: 0, fat: 0, sodium: 1, potassium: 20, manganese: 0.2, fluoride: 0.1 },
    serving: [200, '1 mug'],
    price: [0.06, 1, 'serving'],
    caffeine: 12,
  },
  {
    slug: 'orange-juice',
    name: 'Orange juice',
    emoji: '🍊',
    category: 'Drinks',
    basis: 'per100ml',
    values: {
      energy: 43, protein: 0.7, carbs: 9, sugars: 8.6, fiber: 0.2, fat: 0.1,
      sodium: 1, potassium: 180, magnesium: 10, vitaminC: 40, thiamin: 0.08, folate: 25,
    },
    serving: [200, '1 glass', 5],
    price: [1.99, 1000],
  },
  {
    slug: 'cola',
    name: 'Cola',
    emoji: '🥤',
    category: 'Drinks',
    basis: 'per100ml',
    values: { energy: 42, protein: 0, carbs: 10.6, sugars: 10.6, addedSugars: 10.6, fat: 0, sodium: 4, phosphorus: 15 },
    serving: [330, '1 can', 1],
    price: [0.89, 330],
    additives: ['E150d', 'E338'],
    ingredients: 'Carbonated water, sugar, colour (E150d), acid (E338), natural flavourings, caffeine.',
    caffeine: 10,
  },
  {
    slug: 'lager-beer',
    name: 'Lager beer 5%',
    emoji: '🍺',
    category: 'Drinks',
    basis: 'per100ml',
    values: {
      energy: 42, protein: 0.4, carbs: 3, sugars: 0.1, fat: 0, alcohol: 3.9,
      sodium: 4, potassium: 30, magnesium: 7, phosphorus: 14, niacin: 0.5, folate: 6,
    },
    serving: [300, '1 bottle', 1],
    price: [0.79, 300],
    allergens: ['gluten', 'barley'],
  },
];

const SAMPLE_CREATED_AT = '2026-01-01T00:00:00.000Z';

export const SAMPLE_ID_PREFIX = 'sample-';

export function sampleId(slug: string): string {
  return `${SAMPLE_ID_PREFIX}${slug}`;
}

function toProduct(seed: Seed, index: number): FoodProduct {
  const basis = seed.basis ?? 'per100g';
  const unit: MeasureUnit = basis === 'per100ml' ? 'ml' : 'g';
  const custom: CustomNutrientAmount[] = [];
  if (seed.caffeine !== undefined) custom.push({ id: 'caffeine', name: 'Caffeine', amount: seed.caffeine, unit: 'mg' });
  if (seed.omega3 !== undefined) custom.push({ id: 'omega3', name: 'Omega-3', amount: seed.omega3, unit: 'g' });

  const [size, label, servingsPerContainer] = seed.serving;
  const product: FoodProduct = {
    id: sampleId(seed.slug),
    name: seed.name,
    barcode: withCheckDigit(`200${String(index + 1).padStart(9, '0')}`),
    category: seed.category,
    emoji: seed.emoji,
    source: 'sample',
    nutrients: { basis, values: { ...seed.values }, custom },
    serving: { size, unit, label, ...(servingsPerContainer ? { servingsPerContainer } : {}) },
    carbsIncludeFiber: false,
    additives: [...(seed.additives ?? [])],
    allergens: [...(seed.allergens ?? [])],
    favorite: seed.favorite === true,
    createdAt: SAMPLE_CREATED_AT,
    updatedAt: SAMPLE_CREATED_AT,
    logCount: 0,
  };
  if (seed.ingredients) product.ingredients = seed.ingredients;
  if (seed.price) {
    const [amount, packageSize, packageUnit, store] = seed.price;
    const price: ProductPrice = {
      amount,
      packageSize,
      packageUnit: packageUnit ?? unit,
      updatedAt: SAMPLE_CREATED_AT,
    };
    if (store) price.store = store;
    product.price = price;
  }
  return product;
}

/** A fresh copy of the starter catalog. */
export function createSampleProducts(): FoodProduct[] {
  return SEEDS.map(toProduct);
}

export const SAMPLE_PRODUCT_COUNT = SEEDS.length;
