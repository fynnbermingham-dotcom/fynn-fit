/**
 * "Meal from Claude": turns a meal code, written by Claude in a chat after
 * looking at a photo, into the same draft the meal review screen shows.
 *
 * The code is plain JSON (format `fynn-meal/1`, see docs/meal-import.md).
 * Nothing is sent anywhere: the person copies the code in the chat and pastes
 * it into the app. The parser is forgiving about what chats add around it
 * (a "FYNN-MEAL" heading, code fences, curly quotes, decimal commas).
 */
import type { CustomNutrientDefinition, MealType } from '@/domain/types';
import { asAmount, isRecord, sanitizeMeal } from '@/domain/sanitize';
import type { MealScanResult } from './ai';
import { normalizeMealScan } from './ai/normalize';

export const MEAL_IMPORT_FORMAT = 'meal/1';
/** Codes larger than this are not something Claude wrote for one meal. */
const MAX_CODE_LENGTH = 60_000;

export interface MealImport {
  scan: MealScanResult;
  /** Meal slot suggested in the code, if any. */
  meal?: MealType;
  /** What the meal cost, if the person said so in the chat. */
  cost?: number;
  /** Save the whole meal as one favourite food for next time (default true). */
  saveAsMeal: boolean;
}

export type MealImportResult = { ok: true; value: MealImport } | { ok: false; message: string };

const fail = (message: string): MealImportResult => ({ ok: false, message });

/** Cuts the JSON object out of whatever was pasted around it. */
function extractJson(text: string): string | undefined {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  return text.slice(start, end + 1);
}

function parseLoosely(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    // Notes apps and chats sometimes turn straight quotes into curly ones.
    const straightened = json.replace(/[“”„‟″]/g, '"').replace(/[‘’]/g, "'");
    return JSON.parse(straightened);
  }
}

/** "12,5" -> 12.5, so a decimal comma never breaks a number. */
function number(value: unknown): number | undefined {
  if (typeof value === 'string') return asAmount(value.trim().replace(',', '.'));
  return asAmount(value);
}

function fixNumbers(raw: Record<string, unknown>): Record<string, unknown> {
  const items = Array.isArray(raw.items) ? raw.items : [];
  return {
    ...raw,
    is_food: true,
    items: items.map((item) => {
      if (!isRecord(item)) return item;
      const nutrients = Array.isArray(item.nutrients) ? item.nutrients : [];
      return {
        ...item,
        amount: number(item.amount) ?? 0,
        nutrients: nutrients.map((nutrient) =>
          isRecord(nutrient) ? { ...nutrient, amount: number(nutrient.amount) } : nutrient,
        ),
      };
    }),
  };
}

export function parseMealImport(
  text: string,
  customNutrients: readonly CustomNutrientDefinition[],
): MealImportResult {
  const trimmed = text.trim();
  if (!trimmed) return fail('Paste the meal code from the chat first.');
  if (trimmed.length > MAX_CODE_LENGTH) return fail('This is too long to be a meal code.');
  const json = extractJson(trimmed);
  if (!json) return fail('This does not look like a meal code. Copy the whole code block from the chat, including { and }.');

  let raw: unknown;
  try {
    raw = parseLoosely(json);
  } catch {
    return fail('The meal code is incomplete or damaged. Copy the whole code block again with the Copy button.');
  }
  if (!isRecord(raw)) return fail('This does not look like a meal code.');

  if (raw.fynn !== undefined) {
    const format = typeof raw.fynn === 'string' ? raw.fynn.trim() : '';
    if (!format.startsWith('meal/')) return fail('This code is not a meal code for Chapsels.');
    if (format.split('/')[1]?.split('.')[0] !== '1') {
      return fail(`This meal code uses a newer format (${format}). Update Chapsels, or ask Claude for format ${MEAL_IMPORT_FORMAT}.`);
    }
  }
  if (!Array.isArray(raw.items) || raw.items.length === 0) return fail('The meal code has no foods in it.');

  const draft = normalizeMealScan(fixNumbers(raw), { customNutrients });
  if (draft.items.length === 0) return fail('None of the foods in the code could be read. Ask Claude for a new code.');
  if (draft.items.every((item) => Object.keys(item.nutrients.values).length === 0)) {
    return fail('The meal code has no nutrition values. Ask Claude to include energy, protein, carbs and fat.');
  }

  const cost = number(raw.cost);
  const meal = sanitizeMeal(raw.meal);
  return {
    ok: true,
    value: {
      scan: { ...draft, provider: 'import', demo: false, model: 'Claude (chat)' },
      ...(meal ? { meal } : {}),
      ...(cost !== undefined ? { cost } : {}),
      saveAsMeal: raw.save_as_meal !== false,
    },
  };
}
