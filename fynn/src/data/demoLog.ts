/**
 * Quick-test data: about two weeks of plausible eating, generated from the
 * sample foods. Every entry is flagged `demo: true`, so it can be removed
 * again with one tap in Settings without touching real entries.
 *
 * The generator is seeded, so the same days always get the same meals and
 * the charts look identical from one launch to the next.
 */
import { buildEntry } from '@/domain/calc';
import { addDays, fromISODate, type ISODate } from '@/domain/dates';
import type { EntryUnit, FoodProduct, LoggedEntry, MealType } from '@/domain/types';
import { sampleId } from './sampleFoods';

/** [sample slug, quantity, unit] */
type Item = [slug: string, quantity: number, unit: EntryUnit];

const BREAKFASTS: Item[][] = [
  [['rolled-oats', 50, 'g'], ['semi-skimmed-milk', 250, 'ml'], ['banana', 1, 'serving'], ['black-coffee', 1, 'serving']],
  [
    ['wholemeal-bread', 2, 'serving'],
    ['unsalted-butter', 2, 'serving'],
    ['peanut-butter', 1, 'serving'],
    ['chocolate-sprinkles', 1, 'serving'],
    ['semi-skimmed-milk', 1, 'serving'],
    ['black-coffee', 1, 'serving'],
  ],
  [['low-fat-quark', 250, 'g'], ['walnuts', 20, 'g'], ['apple', 1, 'serving'], ['black-coffee', 1, 'serving']],
  [['greek-yoghurt', 200, 'g'], ['rolled-oats', 30, 'g'], ['banana', 1, 'serving'], ['green-tea', 1, 'serving']],
  [['wholemeal-bread', 2, 'serving'], ['boiled-egg', 2, 'serving'], ['orange-juice', 1, 'serving'], ['black-coffee', 1, 'serving']],
];

const LUNCHES: Item[][] = [
  [
    ['wholemeal-bread', 3, 'serving'],
    ['unsalted-butter', 2, 'serving'],
    ['gouda-cheese', 2, 'serving'],
    ['cooked-ham', 2, 'serving'],
    ['tomato', 1, 'serving'],
    ['semi-skimmed-milk', 1, 'serving'],
  ],
  [
    ['wholemeal-bread', 2, 'serving'],
    ['hummus', 2, 'serving'],
    ['avocado', 1, 'serving'],
    ['boiled-egg', 1, 'serving'],
    ['tomato', 1, 'serving'],
  ],
  [
    ['tomato-soup', 1, 'serving'],
    ['wholemeal-bread', 2, 'serving'],
    ['unsalted-butter', 2, 'serving'],
    ['gouda-cheese', 2, 'serving'],
  ],
  [
    ['tuna-canned', 1, 'serving'],
    ['wholemeal-bread', 2, 'serving'],
    ['spinach-raw', 50, 'g'],
    ['tomato', 1, 'serving'],
    ['olive-oil', 1, 'serving'],
  ],
];

const DINNERS: Item[][] = [
  [['chicken-breast', 150, 'g'], ['brown-rice-cooked', 200, 'g'], ['broccoli-boiled', 200, 'g'], ['olive-oil', 1, 'serving']],
  [['salmon-fillet', 1, 'serving'], ['potatoes-boiled', 250, 'g'], ['spinach-raw', 150, 'g'], ['unsalted-butter', 1, 'serving']],
  [
    ['wholewheat-pasta-cooked', 220, 'g'],
    ['lentils-canned', 1, 'serving'],
    ['tomato', 2, 'serving'],
    ['olive-oil', 15, 'ml'],
    ['gouda-cheese', 1, 'serving'],
  ],
  [['smoked-sausage', 135, 'g'], ['potatoes-boiled', 250, 'g'], ['broccoli-boiled', 150, 'g'], ['unsalted-butter', 1, 'serving']],
];

/** Friday and weekend treats. */
const TREAT_DINNERS: Item[][] = [
  [['frozen-pizza-margherita', 1, 'serving'], ['lager-beer', 1, 'serving']],
  [['frozen-pizza-margherita', 1, 'serving'], ['cola', 1, 'serving']],
];

const SNACKS: Item[] = [
  ['apple', 1, 'serving'],
  ['banana', 1, 'serving'],
  ['almonds', 1, 'serving'],
  ['stroopwafel', 1, 'serving'],
  ['stroopwafel', 2, 'serving'],
  ['dark-chocolate', 1, 'serving'],
  ['salted-crisps', 40, 'g'],
  ['cola', 1, 'serving'],
  ['black-coffee', 1, 'serving'],
  ['black-coffee', 1, 'serving'],
  ['green-tea', 1, 'serving'],
  ['orange-juice', 1, 'serving'],
  ['greek-yoghurt', 1, 'serving'],
];

/** Small, fast seeded random number generator (mulberry32). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(list: readonly T[], random: () => number): T {
  const item = list[Math.floor(random() * list.length)];
  if (item === undefined) throw new Error('Cannot pick from an empty list');
  return item;
}

/** A stable seed for a calendar day, independent of when the app is opened. */
function seedFor(date: ISODate): number {
  let hash = 2166136261;
  for (let index = 0; index < date.length; index += 1) {
    hash ^= date.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const MEAL_HOUR: Record<MealType, number> = { breakfast: 7.75, lunch: 12.5, dinner: 18.5, snacks: 15.5 };

function timestamp(date: ISODate, hour: number): string {
  const moment = fromISODate(date);
  moment.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0);
  return moment.toISOString();
}

export interface DemoOptions {
  /** The last day to fill, normally today. */
  today: ISODate;
  /** Number of days to generate, counting back from `today`. */
  days?: number;
  /** Used to leave today's later meals empty. Defaults to the current time. */
  now?: Date;
}

/**
 * Builds demo diary entries from the sample catalog. Meals whose sample food
 * is missing (for example because it was deleted) are skipped.
 */
export function createDemoEntries(products: readonly FoodProduct[], options: DemoOptions): LoggedEntry[] {
  const { today, days = 14, now = new Date() } = options;
  const byId = new Map(products.map((product) => [product.id, product]));
  const entries: LoggedEntry[] = [];
  const hourNow = now.getHours() + now.getMinutes() / 60;

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset);
    const random = mulberry32(seedFor(date));
    const weekday = fromISODate(date).getDay();
    const isToday = offset === 0;
    let sequence = 0;

    const add = (meal: MealType, items: readonly Item[], hour: number) => {
      items.forEach(([slug, quantity, unit], index) => {
        const product = byId.get(sampleId(slug));
        if (!product) return;
        sequence += 1;
        entries.push(
          buildEntry(product, {
            id: `demo-${date}-${String(sequence).padStart(2, '0')}`,
            quantity,
            unit,
            meal,
            date,
            source: 'demo',
            demo: true,
            loggedAt: timestamp(date, hour + index / 60),
          }),
        );
      });
    };

    // One day in twelve is left empty, the way real diaries have gaps.
    if (!isToday && offset > 1 && random() < 0.08) continue;

    const breakfast = pick(BREAKFASTS, random);
    const lunch = pick(LUNCHES, random);
    const treatNight = weekday === 5 || weekday === 6 ? random() < 0.7 : random() < 0.1;
    const dinner = treatNight ? pick(TREAT_DINNERS, random) : pick(DINNERS, random);
    const snackCount = 2 + Math.floor(random() * 3);
    const snacks: Item[] = [];
    for (let index = 0; index < snackCount; index += 1) snacks.push(pick(SNACKS, random));

    add('breakfast', breakfast, MEAL_HOUR.breakfast);
    if (!isToday || hourNow >= 12.5) add('lunch', lunch, MEAL_HOUR.lunch);
    if (!isToday || hourNow >= 19) add('dinner', dinner, MEAL_HOUR.dinner);
    if (!isToday) {
      add('snacks', snacks, MEAL_HOUR.snacks);
    } else {
      // Today: only the snacks that would already have been eaten.
      const eaten = snacks.slice(0, hourNow >= 16 ? snacks.length : hourNow >= 10.5 ? 1 : 0);
      add('snacks', eaten, Math.min(MEAL_HOUR.snacks, Math.max(10, hourNow - 0.5)));
    }
  }
  return entries;
}

export function isDemoEntry(entry: LoggedEntry): boolean {
  return entry.demo === true;
}
