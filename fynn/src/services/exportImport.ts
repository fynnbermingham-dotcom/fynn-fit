/**
 * Export and import of the user's data.
 *
 * - JSON backup: everything (settings, goals, custom nutrients, foods and
 *   diary) in one file that restores the app exactly.
 * - CSV: the diary or the food catalog as a spreadsheet, readable by Excel,
 *   Numbers and Google Sheets, and importable again.
 *
 * API keys are never part of an export: they live outside the app data
 * (see `services/secrets.ts`).
 */
import { cleanAdditives, parseAdditives } from '@/domain/additives';
import { cleanBarcode } from '@/domain/barcode';
import { isISODate, toISODate } from '@/domain/dates';
import { slugify } from '@/domain/ids';
import {
  getNutrient,
  matchNutrientName,
  normalizeName,
  NUTRIENTS,
  SEED_CUSTOM_ALIASES,
} from '@/domain/nutrients';
import {
  isRecord,
  sanitizeCustomDefinitions,
  sanitizeEntry,
  sanitizeGoals,
  sanitizeMeal,
  sanitizeProduct,
  sanitizeSettings,
} from '@/domain/sanitize';
import {
  BACKUP_SCHEMA_VERSION,
  type BackupFile,
  type CustomNutrientAmount,
  type CustomNutrientDefinition,
  type FoodProduct,
  type LoggedEntry,
  type NutrientBasis,
  type NutrientId,
  type StoredNutrientId,
} from '@/domain/types';
import {
  convertMass,
  getAppLocale,
  kcalToKj,
  normalizeUnit,
  parseDecimal,
  saltGToSodiumMg,
  sodiumMgToSaltG,
  toCanonical,
} from '@/domain/units';
import { parseCsvTable, toCsv, type CsvFormat, type CsvValue } from './csv';
import type { AppData } from './storage/DataStore';

// ---------------------------------------------------------------------------
// JSON backup
// ---------------------------------------------------------------------------

export function buildBackup(data: AppData, now: Date = new Date()): BackupFile {
  return {
    app: 'fynn',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    settings: data.settings,
    goals: data.goals,
    customNutrients: data.customNutrients,
    products: data.products,
    entries: data.entries,
  };
}

export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

export function exportFileName(kind: 'backup' | 'diary' | 'foods', now: Date = new Date()): string {
  const day = toISODate(now);
  if (kind === 'backup') return `fynn-backup-${day}.json`;
  return `fynn-${kind}-${day}.csv`;
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

interface NutrientColumn {
  header: string;
  value(values: Partial<Record<NutrientId, number>>, custom: readonly CustomNutrientAmount[]): number | undefined;
}

/** Columns for every nutrient that occurs in the data, in registry order. */
function nutrientColumns(
  used: ReadonlySet<string>,
  customDefinitions: readonly Pick<CustomNutrientDefinition, 'id' | 'name' | 'unit'>[],
): NutrientColumn[] {
  const columns: NutrientColumn[] = [];
  for (const nutrient of NUTRIENTS) {
    if (!used.has(nutrient.id)) continue;
    columns.push({ header: `${nutrient.name} (${nutrient.unit})`, value: (values) => values[nutrient.id] });
    if (nutrient.id === 'energy') {
      columns.push({
        header: 'Energy (kJ)',
        value: (values) => (values.energy === undefined ? undefined : Math.round(kcalToKj(values.energy))),
      });
    }
    if (nutrient.id === 'sodium') {
      columns.push({
        header: 'Salt (g)',
        value: (values) => (values.sodium === undefined ? undefined : sodiumMgToSaltG(values.sodium)),
      });
    }
  }
  for (const definition of customDefinitions) {
    if (!used.has(`custom:${definition.id}`)) continue;
    columns.push({
      header: definition.unit ? `${definition.name} (${definition.unit})` : definition.name,
      value: (_values, custom) => custom.find((item) => item.id === definition.id)?.amount,
    });
  }
  return columns;
}

function collectUsed(
  items: readonly { values: Partial<Record<NutrientId, number>>; custom: readonly CustomNutrientAmount[] }[],
  customDefinitions: readonly CustomNutrientDefinition[],
): { used: Set<string>; definitions: Pick<CustomNutrientDefinition, 'id' | 'name' | 'unit'>[] } {
  const used = new Set<string>(['energy', 'protein', 'carbs', 'fat', 'sodium']);
  const definitions = new Map<string, Pick<CustomNutrientDefinition, 'id' | 'name' | 'unit'>>(
    customDefinitions.map((definition) => [definition.id, definition]),
  );
  for (const item of items) {
    for (const [id, value] of Object.entries(item.values)) {
      if (value !== undefined) used.add(id);
    }
    for (const custom of item.custom) {
      used.add(`custom:${custom.id}`);
      if (!definitions.has(custom.id)) definitions.set(custom.id, { id: custom.id, name: custom.name, unit: custom.unit });
    }
  }
  return { used, definitions: [...definitions.values()] };
}

function localTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function entriesToCsv(
  entries: readonly LoggedEntry[],
  customDefinitions: readonly CustomNutrientDefinition[],
  format: CsvFormat,
): string {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.loggedAt.localeCompare(b.loggedAt));
  const { used, definitions } = collectUsed(sorted.map((entry) => entry.nutrients), customDefinitions);
  const columns = nutrientColumns(used, definitions);
  const headers = [
    'Date', 'Meal', 'Time', 'Food', 'Brand', 'Quantity', 'Unit', 'Amount', 'Amount unit', 'Cost',
    ...columns.map((column) => column.header),
    'Additives', 'Note', 'Source', 'Entry ID', 'Product ID',
  ];
  const rows = sorted.map((entry): CsvValue[] => [
    entry.date,
    entry.meal,
    localTime(entry.loggedAt),
    entry.name,
    entry.brand,
    entry.quantity,
    entry.unit,
    entry.amount > 0 ? entry.amount : undefined,
    entry.amount > 0 ? entry.amountUnit : undefined,
    entry.cost,
    ...columns.map((column) => column.value(entry.nutrients.values, entry.nutrients.custom)),
    (entry.additives ?? []).join(' '),
    entry.note,
    entry.source,
    entry.id,
    entry.productId,
  ]);
  return toCsv(headers, rows, format);
}

const BASIS_LABEL: Record<NutrientBasis, string> = { per100g: '100 g', per100ml: '100 ml', perServing: 'serving' };

export function productsToCsv(
  products: readonly FoodProduct[],
  customDefinitions: readonly CustomNutrientDefinition[],
  format: CsvFormat,
): string {
  const sorted = [...products].sort((a, b) => a.name.localeCompare(b.name));
  const { used, definitions } = collectUsed(sorted.map((product) => product.nutrients), customDefinitions);
  const columns = nutrientColumns(used, definitions);
  const headers = [
    'Name', 'Brand', 'Barcode', 'Category', 'Emoji', 'Values per', 'Serving size', 'Serving unit', 'Serving label',
    'Servings per container', 'Price', 'Price for', 'Price unit', 'Store',
    ...columns.map((column) => column.header),
    'Carbs include fiber', 'Additives', 'Allergens', 'Ingredients', 'Notes', 'Favorite', 'Source', 'Product ID',
  ];
  const rows = sorted.map((product): CsvValue[] => [
    product.name,
    product.brand,
    product.barcode,
    product.category,
    product.emoji,
    BASIS_LABEL[product.nutrients.basis],
    product.serving.size > 0 ? product.serving.size : undefined,
    product.serving.unit,
    product.serving.label,
    product.serving.servingsPerContainer,
    product.price?.amount,
    product.price?.packageSize,
    product.price?.packageUnit,
    product.price?.store,
    ...columns.map((column) => column.value(product.nutrients.values, product.nutrients.custom)),
    product.carbsIncludeFiber,
    product.additives.join(' '),
    product.allergens.join(', '),
    product.ingredients,
    product.notes,
    product.favorite,
    product.source,
    product.id,
  ]);
  return toCsv(headers, rows, format);
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

export type ParsedImport =
  | { kind: 'backup'; backup: BackupFile; warnings: string[] }
  | { kind: 'products'; products: FoodProduct[]; customNutrients: CustomNutrientDefinition[]; warnings: string[] }
  | { kind: 'entries'; entries: LoggedEntry[]; customNutrients: CustomNutrientDefinition[]; warnings: string[] };

export interface ImportContext {
  /** Existing custom nutrients, so CSV columns can be matched to them. */
  customNutrients: readonly CustomNutrientDefinition[];
  /** Default for products that do not say whether carbs include fibre. */
  carbsIncludeFiber?: boolean;
  now?: Date;
}

/** Reads a backup or CSV file and returns validated data ready to merge. */
export function parseImport(text: string, context: ImportContext): ParsedImport {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new ImportError('The file is empty.');
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return parseJsonImport(trimmed, context);
  return parseCsvImport(trimmed, context);
}

function parseJsonImport(text: string, context: ImportContext): ParsedImport {
  const now = (context.now ?? new Date()).toISOString();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ImportError('The file is not valid JSON. Choose a Chapsels backup (.json) or a CSV file.');
  }

  const warnings: string[] = [];
  if (Array.isArray(json)) {
    // A bare list of products or entries, for example from another tool.
    const looksLikeEntries = json.some((item) => isRecord(item) && 'date' in item && 'meal' in item);
    if (looksLikeEntries) {
      const entries = sanitizeList(json, (item) => sanitizeEntry(item, now), 'entries', warnings);
      return { kind: 'entries', entries, customNutrients: [], warnings };
    }
    const products = sanitizeList(json, (item) => sanitizeProduct(item, now), 'foods', warnings);
    return { kind: 'products', products, customNutrients: [], warnings };
  }

  if (!isRecord(json)) throw new ImportError('This file does not contain Chapsels data.');
  if (json.app !== 'fynn' && !Array.isArray(json.products) && !Array.isArray(json.entries)) {
    throw new ImportError('This file does not look like a Chapsels backup.');
  }
  const version = typeof json.schemaVersion === 'number' ? json.schemaVersion : 1;
  if (version > BACKUP_SCHEMA_VERSION) {
    throw new ImportError('This backup was made with a newer version of Chapsels. Update the app and try again.');
  }
  const products = sanitizeList(Array.isArray(json.products) ? json.products : [], (item) => sanitizeProduct(item, now), 'foods', warnings);
  const entries = sanitizeList(Array.isArray(json.entries) ? json.entries : [], (item) => sanitizeEntry(item, now), 'entries', warnings);
  const backup: BackupFile = {
    app: 'fynn',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: typeof json.exportedAt === 'string' ? json.exportedAt : now,
    settings: sanitizeSettings(json.settings, getAppLocale()),
    goals: sanitizeGoals(json.goals, now),
    customNutrients: sanitizeCustomDefinitions(json.customNutrients, now),
    products,
    entries,
  };
  return { kind: 'backup', backup, warnings };
}

function sanitizeList<T>(
  items: readonly unknown[],
  sanitize: (item: unknown) => T | undefined,
  label: string,
  warnings: string[],
): T[] {
  const result: T[] = [];
  let skipped = 0;
  for (const item of items) {
    const clean = sanitize(item);
    if (clean) result.push(clean);
    else skipped += 1;
  }
  if (skipped > 0) warnings.push(`Skipped ${skipped} ${label} that could not be read.`);
  return result;
}

// --- CSV -------------------------------------------------------------------

type ColumnTarget =
  | { kind: 'nutrient'; id: NutrientId; unit: string }
  | { kind: 'salt'; unit: string }
  | { kind: 'custom'; id: string; name: string; unit: string };

/** Splits "Protein (g)", "protein_g" or "Protein [g]" into name and unit. */
function splitHeader(header: string): { name: string; unit: string } {
  const bracket = /^(.*?)\s*[([]\s*([^)\]]+?)\s*[)\]]\s*$/.exec(header);
  if (bracket?.[1]) return { name: bracket[1], unit: normalizeUnit(bracket[2] ?? '') };
  const suffix = /^(.*?)[_\s](kcal|kj|g|mg|mcg|ug|µg|μg|iu)$/i.exec(header);
  if (suffix?.[1]) return { name: suffix[1].replace(/_/g, ' '), unit: normalizeUnit(suffix[2] ?? '') };
  return { name: header.replace(/_/g, ' '), unit: '' };
}

function resolveNutrientColumn(
  header: string,
  definitions: Map<string, CustomNutrientDefinition>,
  now: string,
): ColumnTarget | undefined {
  const { name, unit } = splitHeader(header);
  const match = matchNutrientName(name);
  if (match?.kind === 'nutrient') return { kind: 'nutrient', id: match.id, unit };
  if (match?.kind === 'salt') return { kind: 'salt', unit: unit || 'g' };
  if (match?.kind === 'energyKj') return { kind: 'nutrient', id: 'energy', unit: 'kJ' };

  const normalized = normalizeName(name);
  if (!normalized) return undefined;
  for (const definition of definitions.values()) {
    const aliases = SEED_CUSTOM_ALIASES[definition.id] ?? [];
    if (normalizeName(definition.name) === normalized || aliases.some((alias) => normalizeName(alias) === normalized)) {
      return { kind: 'custom', id: definition.id, name: definition.name, unit: unit || definition.unit };
    }
  }
  // An unknown column only becomes a custom nutrient when it states a unit,
  // which keeps free-text columns from turning into nutrients by accident.
  if (!unit) return undefined;
  const id = slugify(name) || `custom-${definitions.size + 1}`;
  const definition: CustomNutrientDefinition = { id, name: name.trim(), unit, createdAt: now };
  definitions.set(id, definition);
  return { kind: 'custom', id, name: definition.name, unit };
}

interface ParsedNutrients {
  values: Partial<Record<NutrientId, number>>;
  custom: CustomNutrientAmount[];
}

function readNutrients(
  record: Record<string, string>,
  columns: readonly { header: string; target: ColumnTarget }[],
): ParsedNutrients {
  const values: Partial<Record<NutrientId, number>> = {};
  const custom: CustomNutrientAmount[] = [];
  let saltSodium: number | undefined;
  let energyFromKj: number | undefined;
  for (const { header, target } of columns) {
    const raw = parseDecimal(record[header]);
    if (raw === undefined || raw < 0) continue;
    if (target.kind === 'salt') {
      const grams = convertMass(raw, target.unit, 'g');
      if (grams !== undefined) saltSodium = saltGToSodiumMg(grams);
    } else if (target.kind === 'custom') {
      if (!custom.some((item) => item.id === target.id)) {
        custom.push({ id: target.id, name: target.name, amount: raw, unit: target.unit });
      }
    } else {
      const canonical = toCanonical(raw, target.unit, getNutrient(target.id).unit);
      if (canonical === undefined) continue;
      if (target.id === 'energy' && target.unit === 'kJ') energyFromKj = canonical;
      else values[target.id] = canonical;
    }
  }
  // Sodium wins over salt and kcal over kJ when a file has both.
  if (values.sodium === undefined && saltSodium !== undefined) values.sodium = saltSodium;
  if (values.energy === undefined && energyFromKj !== undefined) values.energy = energyFromKj;
  return { values, custom };
}

/** Normalised header text -> field name, for the non-nutrient columns. */
const PRODUCT_FIELDS: Record<string, string> = {
  name: 'name', food: 'name', product: 'name', naam: 'name',
  brand: 'brand', merk: 'brand',
  barcode: 'barcode', ean: 'barcode', gtin: 'barcode', upc: 'barcode',
  category: 'category', categorie: 'category',
  emoji: 'emoji',
  'values per': 'basis', basis: 'basis', per: 'basis',
  'serving size': 'servingSize', portie: 'servingSize',
  'serving unit': 'servingUnit',
  'serving label': 'servingLabel', serving: 'servingLabel',
  'servings per container': 'servingsPerContainer',
  price: 'price', prijs: 'price',
  'price for': 'priceFor', 'package size': 'priceFor',
  'price unit': 'priceUnit', 'package unit': 'priceUnit',
  store: 'store', winkel: 'store', shop: 'store',
  'carbs include fiber': 'carbsIncludeFiber', 'carbs include fibre': 'carbsIncludeFiber',
  additives: 'additives', 'e-numbers': 'additives', 'e numbers': 'additives',
  allergens: 'allergens', allergenen: 'allergens',
  ingredients: 'ingredients', ingredienten: 'ingredients',
  notes: 'notes', note: 'notes',
  favorite: 'favorite', favourite: 'favorite',
  source: 'source',
  'product id': 'id', id: 'id',
};

const ENTRY_FIELDS: Record<string, string> = {
  date: 'date', datum: 'date', day: 'date',
  meal: 'meal', maaltijd: 'meal',
  time: 'time', tijd: 'time',
  food: 'name', name: 'name', product: 'name', naam: 'name',
  brand: 'brand', merk: 'brand',
  quantity: 'quantity', aantal: 'quantity', qty: 'quantity',
  unit: 'unit', eenheid: 'unit',
  amount: 'amount',
  'amount unit': 'amountUnit',
  cost: 'cost', price: 'cost', kosten: 'cost', prijs: 'cost',
  additives: 'additives',
  note: 'note', notes: 'note', notitie: 'note',
  source: 'source',
  'entry id': 'id', id: 'id',
  'product id': 'productId',
};

function mapColumns(
  headers: readonly string[],
  fields: Record<string, string>,
  definitions: Map<string, CustomNutrientDefinition>,
  now: string,
  warnings: string[],
): { fieldHeaders: Map<string, string>; nutrientHeaders: { header: string; target: ColumnTarget }[] } {
  const fieldHeaders = new Map<string, string>();
  const nutrientHeaders: { header: string; target: ColumnTarget }[] = [];
  const ignored: string[] = [];
  for (const header of headers) {
    if (!header) continue;
    const field = fields[normalizeName(header)];
    if (field) {
      if (!fieldHeaders.has(field)) fieldHeaders.set(field, header);
      continue;
    }
    const target = resolveNutrientColumn(header, definitions, now);
    if (target) nutrientHeaders.push({ header, target });
    else ignored.push(header);
  }
  if (ignored.length > 0) warnings.push(`Ignored ${ignored.length === 1 ? 'column' : 'columns'}: ${ignored.join(', ')}.`);
  return { fieldHeaders, nutrientHeaders };
}

/** Removes the apostrophe the exporter adds in front of formula-like text. */
function unguard(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

function parseBasis(text: string | undefined): NutrientBasis {
  const value = (text ?? '').toLowerCase().replace(/\s+/g, '');
  if (value.includes('100ml') || value === 'ml') return 'per100ml';
  if (value.includes('serving') || value.includes('portie') || value.includes('portion')) return 'perServing';
  return 'per100g';
}

function parseBoolean(text: string | undefined): boolean | undefined {
  const value = (text ?? '').trim().toLowerCase();
  if (['true', 'yes', 'ja', '1', 'y', 'x'].includes(value)) return true;
  if (['false', 'no', 'nee', '0', 'n'].includes(value)) return false;
  return undefined;
}

/** A short stable hash, used to give CSV rows without an id a repeatable one. */
function hashText(text: string): string {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function parseDateCell(text: string | undefined): string | undefined {
  const value = (text ?? '').trim();
  if (isISODate(value)) return value;
  // 13-12-2026, 13/12/2026 or 13.12.2026 (day first, as written in Europe).
  const match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(value);
  if (match) {
    const iso = `${match[3]}-${String(match[2]).padStart(2, '0')}-${String(match[1]).padStart(2, '0')}`;
    if (isISODate(iso)) return iso;
  }
  return undefined;
}

function parseCsvImport(text: string, context: ImportContext): ParsedImport {
  const now = (context.now ?? new Date()).toISOString();
  const table = parseCsvTable(text);
  if (table.headers.length < 2 || table.records.length === 0) {
    throw new ImportError('No rows found. The first line of a CSV file must contain the column names.');
  }
  const normalizedHeaders = table.headers.map((header) => normalizeName(header));
  const isDiary = normalizedHeaders.some((header) => ENTRY_FIELDS[header] === 'date') &&
    normalizedHeaders.some((header) => ENTRY_FIELDS[header] === 'meal');
  const hasName = normalizedHeaders.some((header) => PRODUCT_FIELDS[header] === 'name' || ENTRY_FIELDS[header] === 'name');
  if (!hasName) {
    throw new ImportError('The file needs a "Name" or "Food" column so each row can be recognised.');
  }

  const definitions = new Map(context.customNutrients.map((definition) => [definition.id, definition]));
  const knownIds = new Set(definitions.keys());
  const warnings: string[] = [];

  if (isDiary) {
    const { fieldHeaders, nutrientHeaders } = mapColumns(table.headers, ENTRY_FIELDS, definitions, now, warnings);
    const cell = (record: Record<string, string>, field: string) => unguard(record[fieldHeaders.get(field) ?? '']);
    const entries: LoggedEntry[] = [];
    const seen = new Map<string, number>();
    let skipped = 0;
    for (const record of table.records) {
      const date = parseDateCell(cell(record, 'date'));
      const meal = sanitizeMeal(cell(record, 'meal'));
      const name = cell(record, 'name');
      if (!date || !meal || !name) {
        skipped += 1;
        continue;
      }
      const time = /^(\d{1,2}):(\d{2})/.exec(cell(record, 'time') ?? '');
      const loggedAt = new Date(`${date}T${time ? `${time[1]?.padStart(2, '0')}:${time[2]}` : '12:00'}:00`);
      const quantity = parseDecimal(cell(record, 'quantity')) ?? 1;
      const unit = (cell(record, 'unit') ?? 'serving').toLowerCase();
      let id = cell(record, 'id');
      if (!id) {
        const key = hashText([date, meal, name, quantity, unit, cell(record, 'time') ?? ''].join('|'));
        const occurrence = seen.get(key) ?? 0;
        seen.set(key, occurrence + 1);
        id = `csv-${key}-${occurrence}`;
      }
      const entry = sanitizeEntry(
        {
          id,
          date,
          meal,
          loggedAt: Number.isNaN(loggedAt.getTime()) ? now : loggedAt.toISOString(),
          name,
          brand: cell(record, 'brand'),
          quantity,
          unit,
          amount: parseDecimal(cell(record, 'amount')),
          amountUnit: cell(record, 'amountUnit')?.toLowerCase(),
          nutrients: readNutrients(record, nutrientHeaders),
          additives: parseAdditives(cell(record, 'additives')),
          cost: parseDecimal(cell(record, 'cost')),
          note: cell(record, 'note'),
          source: 'import',
          productId: cell(record, 'productId'),
        },
        now,
      );
      if (entry) entries.push(entry);
      else skipped += 1;
    }
    if (skipped > 0) warnings.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} without a valid date, meal or food name.`);
    if (entries.length === 0) throw new ImportError('None of the rows could be read as diary entries.');
    return { kind: 'entries', entries, customNutrients: newDefinitions(definitions, knownIds, entries.map((e) => e.nutrients.custom)), warnings };
  }

  const { fieldHeaders, nutrientHeaders } = mapColumns(table.headers, PRODUCT_FIELDS, definitions, now, warnings);
  const cell = (record: Record<string, string>, field: string) => unguard(record[fieldHeaders.get(field) ?? '']);
  const products: FoodProduct[] = [];
  let skipped = 0;
  for (const record of table.records) {
    const name = cell(record, 'name');
    if (!name) {
      skipped += 1;
      continue;
    }
    const basis = parseBasis(cell(record, 'basis'));
    const { values, custom } = readNutrients(record, nutrientHeaders);
    // Net carbs are calculated, never stored on a product.
    const { netCarbs: _netCarbs, ...stored } = values;
    const servingUnit = (cell(record, 'servingUnit') ?? '').toLowerCase();
    const priceAmount = parseDecimal(cell(record, 'price'));
    const priceFor = parseDecimal(cell(record, 'priceFor'));
    const additivesText = cell(record, 'additives');
    const ingredients = cell(record, 'ingredients');
    const product = sanitizeProduct(
      {
        id: cell(record, 'id'),
        name,
        brand: cell(record, 'brand'),
        barcode: cleanBarcode(cell(record, 'barcode') ?? ''),
        category: cell(record, 'category'),
        emoji: cell(record, 'emoji'),
        source: 'import',
        nutrients: { basis, values: stored as Partial<Record<StoredNutrientId, number>>, custom },
        serving: {
          size: parseDecimal(cell(record, 'servingSize')),
          unit: servingUnit === 'ml' || servingUnit === 'g' ? servingUnit : basis === 'per100ml' ? 'ml' : 'g',
          label: cell(record, 'servingLabel'),
          servingsPerContainer: parseDecimal(cell(record, 'servingsPerContainer')),
        },
        carbsIncludeFiber: parseBoolean(cell(record, 'carbsIncludeFiber')) ?? context.carbsIncludeFiber ?? false,
        additives: cleanAdditives([...(additivesText ?? '').split(/[\s,;]+/), ...parseAdditives(ingredients)]),
        allergens: (cell(record, 'allergens') ?? '').split(/[,;]+/).map((item) => item.trim()).filter(Boolean),
        ingredients,
        notes: cell(record, 'notes'),
        favorite: parseBoolean(cell(record, 'favorite')) ?? false,
        price:
          priceAmount !== undefined
            ? {
                amount: priceAmount,
                packageSize: priceFor ?? 1,
                packageUnit: (cell(record, 'priceUnit') ?? (priceFor === undefined ? 'serving' : basis === 'per100ml' ? 'ml' : 'g')).toLowerCase(),
                store: cell(record, 'store'),
                updatedAt: now,
              }
            : undefined,
      },
      now,
    );
    if (product) products.push(product);
    else skipped += 1;
  }
  if (skipped > 0) warnings.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} without a name.`);
  if (products.length === 0) throw new ImportError('None of the rows could be read as foods.');
  return { kind: 'products', products, customNutrients: newDefinitions(definitions, knownIds, products.map((p) => p.nutrients.custom)), warnings };
}

/** Custom nutrients that were created by this import and are actually used. */
function newDefinitions(
  definitions: Map<string, CustomNutrientDefinition>,
  knownIds: ReadonlySet<string>,
  usage: readonly (readonly CustomNutrientAmount[])[],
): CustomNutrientDefinition[] {
  const usedIds = new Set(usage.flat().map((item) => item.id));
  return [...definitions.values()].filter((definition) => !knownIds.has(definition.id) && usedIds.has(definition.id));
}
