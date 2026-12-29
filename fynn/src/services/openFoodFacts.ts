/**
 * Open Food Facts client: barcode lookup and text search.
 *
 * Open Food Facts (https://world.openfoodfacts.org) is a free, open database
 * of packaged foods. Its data is published under the Open Database License.
 *
 * The API is rate limited per device (about 15 product lookups and 10
 * searches a minute), so the app only calls it on an explicit action and
 * saves every product that is found into the personal catalog.
 *
 * Two response shapes are understood, because the API is moving from one to
 * the other: the long-standing flat `nutriments` object
 * (`"proteins_100g": 7.5`) and the newer `nutrition.aggregated_set`
 * (`{ "per": "100g", "nutrients": { "proteins": { "value": 7.5, "unit": "g" } } }`).
 */
import { cleanAdditives, parseAdditives } from '@/domain/additives';
import { cleanBarcode } from '@/domain/barcode';
import { NUTRIENTS } from '@/domain/nutrients';
import { isRecord, sanitizeProduct } from '@/domain/sanitize';
import type { CustomNutrientAmount, FoodProduct, NutrientBasis, StoredNutrientId } from '@/domain/types';
import { kjToKcal, roundTo, saltGToSodiumMg, toCanonical } from '@/domain/units';

const DEFAULT_BASE_URL = 'https://world.openfoodfacts.org';
const REQUEST_TIMEOUT_MS = 12_000;

/** Grams of pure alcohol in 100 ml per 1% alcohol by volume. */
const ALCOHOL_G_PER_VOLUME_PERCENT = 0.789;

export type OffErrorKind = 'offline' | 'rate-limit' | 'server' | 'network' | 'aborted';

export class OffError extends Error {
  constructor(
    readonly kind: OffErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'OffError';
  }
}

export type OffLookup =
  | { status: 'found'; product: FoodProduct; hasNutrition: boolean }
  | { status: 'not-found' };

export interface OffRequestOptions {
  signal?: AbortSignal;
  /** Two-letter language for names and ingredients, for example "nl". */
  language?: string;
  now?: string;
}

function baseUrl(country?: string): string {
  const configured = import.meta.env?.VITE_OFF_BASE_URL;
  if (configured) return configured.replace(/\/+$/, '');
  if (country && /^[a-z]{2}$/.test(country)) return `https://${country}.openfoodfacts.org`;
  return DEFAULT_BASE_URL;
}

function productFields(language: string | undefined): string {
  const fields = [
    'code', 'product_name', 'generic_name', 'brands', 'quantity', 'product_quantity', 'product_quantity_unit',
    'serving_size', 'serving_quantity', 'serving_quantity_unit', 'nutrition_data_per', 'nutriments', 'nutrition',
    'image_front_small_url', 'ingredients_text', 'additives_tags', 'allergens_tags',
  ];
  for (const lang of new Set([language, 'en'])) {
    if (lang && /^[a-z]{2}$/.test(lang)) fields.push(`product_name_${lang}`, `ingredients_text_${lang}`);
  }
  return fields.join(',');
}

async function getJson(url: string, signal: AbortSignal | undefined): Promise<{ status: number; body: unknown }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new OffError('offline', 'You are offline. Connect to the internet to look up products.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      credentials: 'omit',
    });
    if (response.status === 429) {
      throw new OffError('rate-limit', 'Too many lookups in a short time. Wait a minute and try again.');
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    return { status: response.status, body };
  } catch (error) {
    if (error instanceof OffError) throw error;
    if (signal?.aborted) throw new OffError('aborted', 'The lookup was cancelled.');
    if (controller.signal.aborted) {
      throw new OffError('network', 'Open Food Facts took too long to answer. Try again in a moment.');
    }
    throw new OffError('network', 'Open Food Facts could not be reached. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Looks a barcode up. Resolves to `not-found` when the product is unknown. */
export async function lookupBarcode(barcode: string, options: OffRequestOptions = {}): Promise<OffLookup> {
  const code = cleanBarcode(barcode);
  if (!/^\d{6,14}$/.test(code)) return { status: 'not-found' };
  const fields = encodeURIComponent(productFields(options.language));
  const urls = [
    `${baseUrl()}/api/v2/product/${code}?fields=${fields}`,
    // Used only when the v2 endpoint itself fails (it is being phased out).
    `${baseUrl()}/api/v3/product/${code}?fields=${fields}`,
  ];
  let lastStatus = 0;
  for (const url of urls) {
    const { status, body } = await getJson(url, options.signal);
    lastStatus = status;
    const parsed = readProductResponse(status, body);
    if (parsed === 'not-found') return { status: 'not-found' };
    if (parsed !== 'error') {
      const product = mapOffProduct(parsed, { barcode: code, language: options.language, now: options.now });
      if (!product) return { status: 'not-found' };
      return { status: 'found', product, hasNutrition: Object.keys(product.nutrients.values).length > 0 };
    }
  }
  throw new OffError('server', `Open Food Facts is having trouble right now (error ${lastStatus}). Try again later.`);
}

/** Interprets both the v2 and the v3 response envelope. */
function readProductResponse(status: number, body: unknown): Record<string, unknown> | 'not-found' | 'error' {
  if (isRecord(body)) {
    const product = body.product;
    // v2: { status: 1 | 0, product }. v3: { status: "success" | "failure", result: { id }, product }.
    const resultId = isRecord(body.result) ? body.result.id : undefined;
    if (resultId === 'product_not_found' || body.status === 0 || body.status === 'failure') {
      if (status === 404 || resultId === 'product_not_found' || body.status === 0) return 'not-found';
    }
    if (isRecord(product) && (body.status === 1 || body.status === 'success' || body.status === 'success_with_warnings' || resultId === 'product_found')) {
      return product;
    }
    if (isRecord(product) && status === 200) return product;
  }
  if (status === 404) return 'not-found';
  return 'error';
}

export interface OffSearchOptions extends OffRequestOptions {
  /** Country site to search: "world", "nl", "be" ... */
  country?: string;
  pageSize?: number;
}

/** Full-text product search. Call only on an explicit user action. */
export async function searchProducts(query: string, options: OffSearchOptions = {}): Promise<FoodProduct[]> {
  const terms = query.trim();
  if (terms.length < 2) return [];
  const params = new URLSearchParams({
    search_terms: terms,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: String(options.pageSize ?? 20),
    fields: productFields(options.language),
  });
  const country = options.country && options.country !== 'world' ? options.country : undefined;
  const { status, body } = await getJson(`${baseUrl(country)}/cgi/search.pl?${params.toString()}`, options.signal);
  if (!isRecord(body) || !Array.isArray(body.products)) {
    throw new OffError('server', `Open Food Facts is having trouble right now (error ${status}). Try again later.`);
  }
  const results: FoodProduct[] = [];
  const seen = new Set<string>();
  for (const raw of body.products) {
    const product = mapOffProduct(raw, { language: options.language, now: options.now });
    if (!product || !product.barcode || seen.has(product.barcode)) continue;
    seen.add(product.barcode);
    results.push(product);
  }
  return results;
}

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

function numberOf(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

interface NutrientReading {
  /** Value in the unit below. */
  value: number;
  /** "g", "mg", "kJ", "kcal", "% vol" ... */
  unit: string;
}

/** Reads one nutrient for a column ("100g" or "serving") from either shape. */
type NutrientSource = (offKey: string) => NutrientReading | undefined;

/** The flat `nutriments` object: `<key>_100g` values are normalised to grams. */
function legacySource(nutriments: Record<string, unknown>, column: '100g' | 'serving'): NutrientSource {
  return (offKey) => {
    const value = numberOf(nutriments[`${offKey}_${column}`]);
    if (value === undefined || value < 0) return undefined;
    if (offKey === 'energy-kcal') return { value, unit: 'kcal' };
    if (offKey === 'energy-kj' || offKey === 'energy') return { value, unit: 'kJ' };
    if (offKey === 'alcohol') return { value, unit: '% vol' };
    return { value, unit: 'g' };
  };
}

/** The newer `nutrition.aggregated_set.nutrients` object. */
function aggregatedSource(nutrients: Record<string, unknown>): NutrientSource {
  return (offKey) => {
    const item = nutrients[offKey];
    if (!isRecord(item)) return undefined;
    const value = numberOf(item.value) ?? numberOf(item.value_computed);
    if (value === undefined || value < 0) return undefined;
    const unit = textOf(item.unit);
    if (unit) return { value, unit };
    if (offKey === 'energy-kcal') return { value, unit: 'kcal' };
    if (offKey === 'energy-kj' || offKey === 'energy') return { value, unit: 'kJ' };
    if (offKey === 'alcohol') return { value, unit: '% vol' };
    return { value, unit: 'g' };
  };
}

function readValues(source: NutrientSource): {
  values: Partial<Record<StoredNutrientId, number>>;
  custom: CustomNutrientAmount[];
} {
  const values: Partial<Record<StoredNutrientId, number>> = {};
  for (const nutrient of NUTRIENTS) {
    if (!nutrient.offKey || nutrient.derived) continue;
    const reading = source(nutrient.offKey);
    if (!reading) continue;
    const canonical = toCanonical(reading.value, reading.unit, nutrient.unit);
    if (canonical !== undefined) values[nutrient.id as StoredNutrientId] = roundTo(canonical, 4);
  }
  if (values.energy === undefined) {
    const kj = source('energy-kj') ?? source('energy');
    if (kj) values.energy = roundTo(kj.unit.toLowerCase() === 'kcal' ? kj.value : kjToKcal(kj.value), 1);
  }
  if (values.sodium === undefined) {
    const salt = source('salt');
    const grams = salt ? toCanonical(salt.value, salt.unit, 'g') : undefined;
    if (grams !== undefined) values.sodium = roundTo(saltGToSodiumMg(grams), 2);
  }
  const alcohol = source('alcohol');
  if (alcohol && alcohol.value > 0) {
    const unit = alcohol.unit.toLowerCase();
    values.alcohol = roundTo(unit === 'g' ? alcohol.value : alcohol.value * ALCOHOL_G_PER_VOLUME_PERCENT, 2);
  }

  const custom: CustomNutrientAmount[] = [];
  const caffeine = source('caffeine');
  const caffeineMg = caffeine ? toCanonical(caffeine.value, caffeine.unit, 'mg') : undefined;
  if (caffeineMg !== undefined && caffeineMg > 0) {
    custom.push({ id: 'caffeine', name: 'Caffeine', amount: roundTo(caffeineMg, 2), unit: 'mg' });
  }
  const omega3 = source('omega-3-fat');
  const omega3G = omega3 ? toCanonical(omega3.value, omega3.unit, 'g') : undefined;
  if (omega3G !== undefined && omega3G > 0) {
    custom.push({ id: 'omega3', name: 'Omega-3', amount: roundTo(omega3G, 3), unit: 'g' });
  }
  return { values, custom };
}

function isVolumeUnit(unit: string | undefined): boolean {
  return unit !== undefined && /^(ml|cl|dl|l|fl ?oz)$/i.test(unit.trim());
}

function tagToText(tag: string): string {
  return tag.replace(/^[a-z]{2,3}:/, '').replace(/-/g, ' ').trim();
}

export interface OffMapOptions {
  barcode?: string;
  language?: string;
  now?: string;
}

/**
 * Converts an Open Food Facts product into a Chapsels product. Returns undefined
 * when the record has no usable name.
 */
export function mapOffProduct(raw: unknown, options: OffMapOptions = {}): FoodProduct | undefined {
  if (!isRecord(raw)) return undefined;
  const language = options.language;
  const name =
    (language ? textOf(raw[`product_name_${language}`]) : undefined) ??
    textOf(raw.product_name) ??
    textOf(raw.product_name_en) ??
    textOf(raw.generic_name);
  if (!name) return undefined;

  const quantityUnit = textOf(raw.product_quantity_unit);
  const servingUnitText = textOf(raw.serving_quantity_unit);
  const quantityText = textOf(raw.quantity) ?? '';
  const liquid =
    isVolumeUnit(quantityUnit) || isVolumeUnit(servingUnitText) || /\d\s?(ml|cl|l)\b/i.test(quantityText);

  // --- nutrients ---
  let basis: NutrientBasis = liquid ? 'per100ml' : 'per100g';
  let values: Partial<Record<StoredNutrientId, number>> = {};
  let custom: CustomNutrientAmount[] = [];

  const aggregated = isRecord(raw.nutrition) && isRecord(raw.nutrition.aggregated_set) ? raw.nutrition.aggregated_set : undefined;
  if (aggregated && isRecord(aggregated.nutrients)) {
    const per = textOf(aggregated.per)?.toLowerCase().replace(/\s/g, '');
    if (per === '100ml') basis = 'per100ml';
    else if (per === '100g') basis = 'per100g';
    else if (per === 'serving') basis = 'perServing';
    ({ values, custom } = readValues(aggregatedSource(aggregated.nutrients)));
  }
  if (Object.keys(values).length === 0 && isRecord(raw.nutriments)) {
    ({ values, custom } = readValues(legacySource(raw.nutriments, '100g')));
    if (Object.keys(values).length === 0) {
      // Some US products only carry per-serving numbers.
      const perServing = readValues(legacySource(raw.nutriments, 'serving'));
      if (Object.keys(perServing.values).length > 0) {
        basis = 'perServing';
        ({ values, custom } = perServing);
      }
    }
  }

  // --- serving ---
  const servingQuantity = numberOf(raw.serving_quantity);
  const servingText = textOf(raw.serving_size);
  const servingUnit = liquid ? 'ml' : 'g';
  const packageQuantity = numberOf(raw.product_quantity);
  const serving: Record<string, unknown> = { size: servingQuantity ?? 0, unit: servingUnit };
  // Keep the label when it says more than the bare amount ("1 slice (30 g)").
  if (servingText && !/^\s*[\d.,]+\s*(g|ml|cl|l|oz)?\s*$/i.test(servingText)) serving.label = servingText;
  if (servingQuantity && packageQuantity && packageQuantity >= servingQuantity) {
    serving.servingsPerContainer = roundTo(packageQuantity / servingQuantity, 1);
  }

  const ingredients =
    (language ? textOf(raw[`ingredients_text_${language}`]) : undefined) ??
    textOf(raw.ingredients_text) ??
    textOf(raw.ingredients_text_en);
  const tagAdditives = cleanAdditives(Array.isArray(raw.additives_tags) ? raw.additives_tags : undefined);
  const allergens = Array.isArray(raw.allergens_tags)
    ? raw.allergens_tags.filter((tag): tag is string => typeof tag === 'string').map(tagToText).filter(Boolean)
    : [];
  const barcode = options.barcode ?? cleanBarcode(String(raw.code ?? ''));
  const brand = textOf(raw.brands)?.split(',')[0]?.trim();

  return sanitizeProduct(
    {
      name,
      brand,
      barcode,
      source: 'barcode',
      nutrients: { basis, values, custom },
      serving,
      carbsIncludeFiber: false,
      ingredients,
      additives: tagAdditives.length > 0 ? tagAdditives : parseAdditives(ingredients),
      allergens,
      image: textOf(raw.image_front_small_url),
      notes: quantityText ? `Package: ${quantityText}` : undefined,
    },
    options.now ?? new Date().toISOString(),
  );
}

/** Link to a product page, for "view on Open Food Facts". */
export function offProductUrl(barcode: string): string {
  return `${DEFAULT_BASE_URL}/product/${encodeURIComponent(barcode)}`;
}
