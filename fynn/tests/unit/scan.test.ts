import Anthropic from '@anthropic-ai/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expandUpcE } from '@/domain/barcode';
import { SEED_CUSTOM_NUTRIENTS } from '@/domain/nutrients';
import { runDemoScan } from '@/services/ai/mockProvider';
import { normalizeLabelScan, normalizeMealScan, normalizeNutrients } from '@/services/ai/normalize';
import { parseModelJson, runScan, toScanFailure } from '@/services/ai/shared/anthropicCore';
import { LABEL_SCHEMA, MEAL_SCHEMA, type ScanRequestBody } from '@/services/ai/shared/contract';
import { ScanFailure } from '@/services/ai/shared/errors';
import { lookupBarcode, mapOffProduct, OffError, searchProducts } from '@/services/openFoodFacts';
import { handleScanRequest } from '../../server/scanHandler';

const NOW = '2026-12-13T10:00:00.000Z';

describe('UPC-E', () => {
  it('expands short codes to UPC-A', () => {
    expect(expandUpcE('01234565')).toBe('012345000065');
    expect(expandUpcE('04252614')).toBe('042100005264');
    expect(expandUpcE('12345678')).toBeUndefined();
    expect(expandUpcE('96385074')).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Open Food Facts
// ---------------------------------------------------------------------------

const LEGACY_PRODUCT = {
  code: '8710398500434',
  product_name: 'Hagelslag puur',
  product_name_nl: 'Hagelslag Puur',
  brands: 'De Ruijter,Heinz',
  quantity: '390 g',
  product_quantity: 390,
  product_quantity_unit: 'g',
  serving_size: '15 g',
  serving_quantity: '15',
  nutrition_data_per: '100g',
  nutriments: {
    'energy-kcal_100g': 446,
    energy_100g: 1872,
    'energy-kj_100g': 1872,
    fat_100g: 15,
    'saturated-fat_100g': 9.2,
    carbohydrates_100g: 68,
    sugars_100g: 63,
    fiber_100g: 6.6,
    proteins_100g: 5.4,
    salt_100g: 0.01,
    sodium_100g: 0.004,
    'vitamin-c_100g': 0.012,
    iron_100g: '0.006',
    caffeine_100g: 0.02,
    'nova-group': 4,
  },
  ingredients_text: 'Sugar, cocoa mass',
  ingredients_text_nl: 'Suiker, cacaomassa, cacaoboter, emulgator (E322), glansmiddelen (E414, E904)',
  additives_tags: ['en:e322', 'en:e414', 'en:e904'],
  allergens_tags: ['en:soybeans', 'en:milk'],
  image_front_small_url: 'https://images.openfoodfacts.org/images/products/871/039/850/0434/front_nl.200.jpg',
};

const MODERN_PRODUCT = {
  code: '5449000000996',
  product_name: 'Cola',
  quantity: '330 ml',
  product_quantity: 330,
  product_quantity_unit: 'ml',
  serving_size: '1 can (330 ml)',
  serving_quantity: 330,
  serving_quantity_unit: 'ml',
  nutrition: {
    aggregated_set: {
      preparation: 'as_sold',
      per: '100ml',
      nutrients: {
        'energy-kcal': { value: 42, unit: 'kcal', source: 'packaging' },
        'energy-kj': { value: 180, unit: 'kJ' },
        energy: { value: 180, unit: 'kJ' },
        carbohydrates: { value: 10.6, unit: 'g' },
        sugars: { value: 10.6, unit: 'g' },
        fat: { value: 0, unit: 'g' },
        proteins: { value: 0, unit: 'g' },
        salt: { value: 0.01, unit: 'g' },
        caffeine: { value: 0.01, unit: 'g' },
        'vitamin-d': { value: 0.000002, unit: 'g' },
        calcium: { value: 12, unit: 'mg' },
      },
    },
  },
};

describe('Open Food Facts mapping', () => {
  it('maps the classic flat nutriments format', () => {
    const product = mapOffProduct(LEGACY_PRODUCT, { language: 'nl', now: NOW });
    expect(product).toMatchObject({
      name: 'Hagelslag Puur',
      brand: 'De Ruijter',
      barcode: '8710398500434',
      source: 'barcode',
      carbsIncludeFiber: false,
      additives: ['E322', 'E414', 'E904'],
      allergens: ['soybeans', 'milk'],
      notes: 'Package: 390 g',
    });
    expect(product?.nutrients.basis).toBe('per100g');
    expect(product?.nutrients.values).toEqual({
      energy: 446, protein: 5.4, carbs: 68, sugars: 63, fiber: 6.6, fat: 15, saturatedFat: 9.2,
      sodium: 4, iron: 6, vitaminC: 12,
    });
    expect(product?.nutrients.custom).toEqual([{ id: 'caffeine', name: 'Caffeine', amount: 20, unit: 'mg' }]);
    expect(product?.serving).toEqual({ size: 15, unit: 'g', servingsPerContainer: 26 });
    expect(product?.ingredients).toContain('cacaomassa');
    expect(product?.image).toMatch(/^https:\/\/images\.openfoodfacts\.org/);
  });

  it('maps the newer aggregated nutrition format', () => {
    const product = mapOffProduct(MODERN_PRODUCT, { now: NOW });
    expect(product?.nutrients.basis).toBe('per100ml');
    expect(product?.nutrients.values).toEqual({
      energy: 42, protein: 0, carbs: 10.6, sugars: 10.6, fat: 0, sodium: 4, calcium: 12, vitaminD: 2,
    });
    expect(product?.nutrients.custom).toEqual([{ id: 'caffeine', name: 'Caffeine', amount: 10, unit: 'mg' }]);
    expect(product?.serving).toEqual({ size: 330, unit: 'ml', label: '1 can (330 ml)', servingsPerContainer: 1 });
  });

  it('handles per-serving data, kJ-only energy, salt-only and alcohol', () => {
    const perServing = mapOffProduct({
      code: '036000291452',
      product_name: 'Granola bar',
      serving_size: '1 bar (40 g)',
      serving_quantity: 40,
      nutriments: { 'energy-kcal_serving': 190, proteins_serving: 4, sodium_serving: 0.095 },
    });
    expect(perServing?.nutrients).toMatchObject({ basis: 'perServing', values: { energy: 190, protein: 4, sodium: 95 } });
    expect(perServing?.serving).toMatchObject({ size: 40, unit: 'g', label: '1 bar (40 g)' });

    const beer = mapOffProduct({
      product_name: 'Pils',
      quantity: '30 cl',
      nutriments: { energy_100g: 176, salt_100g: 0.01, alcohol_100g: 5 },
    });
    expect(beer?.nutrients.basis).toBe('per100ml');
    expect(beer?.nutrients.values.energy).toBeCloseTo(42.1, 1);
    expect(beer?.nutrients.values.sodium).toBe(4);
    expect(beer?.nutrients.values.alcohol).toBeCloseTo(3.95, 2);
  });

  it('rejects records without a name and tolerates junk', () => {
    expect(mapOffProduct({ code: '123', nutriments: {} })).toBeUndefined();
    expect(mapOffProduct(null)).toBeUndefined();
    const sparse = mapOffProduct({ product_name: 'Mystery', nutriments: { fat_100g: 'abc', proteins_100g: -3 }, additives_tags: 'x' });
    expect(sparse?.nutrients.values).toEqual({});
    expect(sparse?.additives).toEqual([]);
  });
});

describe('Open Food Facts requests', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubFetch(responses: (Response | Error)[]) {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(String(url));
      const next = responses.shift();
      if (!next) throw new Error('unexpected request');
      if (next instanceof Error) throw next;
      return next;
    });
    return calls;
  }
  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  it('finds a product by barcode', async () => {
    const calls = stubFetch([jsonResponse({ status: 1, code: '8710398500434', product: LEGACY_PRODUCT })]);
    const result = await lookupBarcode('8710398500434', { language: 'nl', now: NOW });
    expect(result.status).toBe('found');
    expect(result.status === 'found' && result.hasNutrition).toBe(true);
    expect(calls[0]).toContain('https://world.openfoodfacts.org/api/v2/product/8710398500434?fields=');
    expect(calls[0]).toContain('product_name_nl');
  });

  it('reports unknown products as not found', async () => {
    stubFetch([jsonResponse({ status: 0, status_verbose: 'product not found' })]);
    expect(await lookupBarcode('8712345678906')).toEqual({ status: 'not-found' });
    stubFetch([jsonResponse({ status: 'failure', result: { id: 'product_not_found' } }, 404)]);
    expect(await lookupBarcode('8712345678906')).toEqual({ status: 'not-found' });
    expect(await lookupBarcode('abc')).toEqual({ status: 'not-found' });
  });

  it('falls back to the v3 endpoint when v2 fails', async () => {
    const calls = stubFetch([
      new Response('gone', { status: 410 }),
      jsonResponse({ status: 'success', result: { id: 'product_found' }, product: MODERN_PRODUCT }),
    ]);
    const result = await lookupBarcode('5449000000996');
    expect(result.status).toBe('found');
    expect(calls[1]).toContain('/api/v3/product/5449000000996');
  });

  it('explains rate limits, outages and connection problems', async () => {
    stubFetch([new Response('slow down', { status: 429 })]);
    await expect(lookupBarcode('8712345678906')).rejects.toMatchObject({ kind: 'rate-limit' });
    stubFetch([new Response('oops', { status: 500 }), new Response('oops', { status: 502 })]);
    await expect(lookupBarcode('8712345678906')).rejects.toMatchObject({ kind: 'server' });
    stubFetch([new TypeError('Failed to fetch')]);
    await expect(lookupBarcode('8712345678906')).rejects.toBeInstanceOf(OffError);
  });

  it('searches by text on the chosen country site', async () => {
    const calls = stubFetch([
      jsonResponse({ count: 3, products: [LEGACY_PRODUCT, LEGACY_PRODUCT, { code: '1', product_name: '' }, MODERN_PRODUCT] }),
    ]);
    const results = await searchProducts('hagelslag', { country: 'nl', language: 'nl' });
    expect(results.map((product) => product.barcode)).toEqual(['8710398500434', '5449000000996']);
    expect(calls[0]).toContain('https://nl.openfoodfacts.org/cgi/search.pl?search_terms=hagelslag');
    expect(await searchProducts('a')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// AI answers
// ---------------------------------------------------------------------------

describe('reading AI answers', () => {
  it('turns the demo label into a product draft', async () => {
    const { result } = await runDemoScan({ task: 'label' }, { delayMs: 0 });
    const draft = normalizeLabelScan(result, { customNutrients: SEED_CUSTOM_NUTRIENTS, now: NOW });
    expect(draft.recognized).toBe(true);
    expect(draft.warnings).toEqual([]);
    expect(draft.confidence).toBe('high');
    expect(draft.product).toMatchObject({
      name: 'Crunchy muesli with hazelnut',
      source: 'label-scan',
      carbsIncludeFiber: false,
      additives: ['E306', 'E322'],
      allergens: ['oats', 'wheat', 'hazelnuts', 'soy'],
    });
    expect(draft.product.nutrients.basis).toBe('per100g');
    expect(draft.product.nutrients.values).toMatchObject({ energy: 446, fat: 16, saturatedFat: 3.9, carbs: 60, sugars: 19, fiber: 8.1, protein: 9.8, sodium: 140, magnesium: 95 });
    expect(draft.product.serving).toEqual({ size: 45, unit: 'g', label: '1 bowl', servingsPerContainer: 11 });
  });

  it('converts units, salt, kJ, IU and unknown nutrients', () => {
    const normalized = normalizeNutrients(
      [
        { id: 'energy', name: 'Energy', amount: 1046, unit: 'kJ' },
        { id: 'salt', name: 'Salt', amount: 1.5, unit: 'g' },
        { id: 'vitaminD', name: 'Vitamin D', amount: 400, unit: 'IU' },
        { id: 'vitaminB12', name: 'B12', amount: 2.5, unit: 'ug' },
        { id: 'calcium', name: 'Calcium', amount: 0.12, unit: 'g' },
        { id: 'other', name: 'Vezels', amount: 4, unit: 'g' },
        { id: 'other', name: 'Cafeïne', amount: 0.032, unit: 'g' },
        { id: 'other', name: 'Taurine', amount: 400, unit: 'mg' },
        { id: 'iron', name: 'Iron', amount: 15, unit: 'percent' },
        { id: 'fat', name: 'Fat', amount: -1, unit: 'g' },
        { id: 'protein', name: 'Protein', amount: 3, unit: 'g' },
        { id: 'protein', name: 'Protein again', amount: 99, unit: 'g' },
        'junk',
      ],
      SEED_CUSTOM_NUTRIENTS,
      NOW,
    );
    expect(normalized.values).toEqual({ energy: 250, sodium: 600, vitaminD: 10, vitaminB12: 2.5, calcium: 120, fiber: 4, protein: 3 });
    expect(normalized.custom).toEqual([
      { id: 'caffeine', name: 'Caffeine', amount: 32, unit: 'mg' },
      { id: 'taurine', name: 'Taurine', amount: 400, unit: 'mg' },
    ]);
    expect(normalized.newDefinitions).toEqual([{ id: 'taurine', name: 'Taurine', unit: 'mg', createdAt: NOW }]);
    expect(normalized.warnings).toEqual(['Left out because the unit could not be converted: Iron.']);
  });

  it('flags values that cannot be right', () => {
    const draft = normalizeLabelScan(
      {
        is_food_label: true,
        product_name: '',
        basis: 'per_100g',
        nutrients: [
          { id: 'energy', name: '', amount: 50, unit: 'kcal' },
          { id: 'fat', name: '', amount: 250, unit: 'g' },
          { id: 'carbs', name: '', amount: 10, unit: 'g' },
          { id: 'sugars', name: '', amount: 40, unit: 'g' },
          { id: 'protein', name: '', amount: 30, unit: 'g' },
        ],
      },
      { customNutrients: [], now: NOW },
    );
    expect(draft.product.nutrients.values.fat).toBeUndefined();
    expect(draft.warnings.join(' ')).toMatch(/Fat was read as more than 100 g/);
    expect(draft.warnings.join(' ')).toMatch(/Sugars are higher than carbohydrates/);
    expect(draft.product.serving).toEqual({ size: 0, unit: 'g' });
    expect(draft.confidence).toBe('medium');
  });

  it('reports photos that are not labels', () => {
    const draft = normalizeLabelScan({ is_food_label: false, nutrients: [], notes: 'This is a photo of a cat.' }, { customNutrients: [] });
    expect(draft.recognized).toBe(false);
    expect(draft.notes).toBe('This is a photo of a cat.');
    expect(normalizeLabelScan('garbage', { customNutrients: [] }).recognized).toBe(false);
  });

  it('turns the demo meal into editable items', async () => {
    const { result } = await runDemoScan({ task: 'meal' }, { delayMs: 0 });
    const meal = normalizeMealScan(result, { customNutrients: SEED_CUSTOM_NUTRIENTS, now: NOW });
    expect(meal.recognized).toBe(true);
    expect(meal.items).toHaveLength(4);
    expect(meal.items[0]).toMatchObject({ name: 'Grilled chicken breast', amount: 150, unit: 'g', confidence: 'high' });
    expect(meal.items[0]?.nutrients.values).toMatchObject({ energy: 248, protein: 46, sodium: 120, netCarbs: 0 });
    expect(meal.items[2]?.nutrients.values.vitaminK).toBe(170);
    expect(meal.items[3]?.unit).toBe('ml');
    const energy = meal.items.reduce((sum, item) => sum + (item.nutrients.values.energy ?? 0), 0);
    expect(energy).toBe(565);
    expect(normalizeMealScan({ is_food: false, items: [] }, { customNutrients: [] }).recognized).toBe(false);
  });

  it('keeps the schemas within structured-output limits', () => {
    for (const schema of [LABEL_SCHEMA, MEAL_SCHEMA]) {
      expect(schema.additionalProperties).toBe(false);
      expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
    }
    expect(JSON.stringify([LABEL_SCHEMA, MEAL_SCHEMA])).not.toMatch(/minimum|maximum|minLength|maxLength|oneOf|\$ref/);
  });
});

// ---------------------------------------------------------------------------
// Claude API calls (with a stand-in client)
// ---------------------------------------------------------------------------

type Params = Record<string, unknown>;

function fakeClient(handlers: { beta?: (params: Params) => unknown; messages: (params: Params) => unknown }) {
  const calls: { endpoint: 'beta' | 'messages'; params: Params }[] = [];
  const client = {
    beta: {
      messages: {
        create: async (params: Params) => {
          calls.push({ endpoint: 'beta', params });
          if (!handlers.beta) throw new Error('beta endpoint should not be called');
          return handlers.beta(params);
        },
      },
    },
    messages: {
      create: async (params: Params) => {
        calls.push({ endpoint: 'messages', params });
        return handlers.messages(params);
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

const reply = (text: string, stopReason = 'end_turn', model = 'claude-opus-5-5') => ({
  model,
  stop_reason: stopReason,
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }],
});

const apiError = (status: number, message = 'nope') =>
  Anthropic.APIError.generate(status, { type: 'error', error: { type: 'x', message } }, message, new Headers());

const REQUEST: ScanRequestBody = {
  task: 'label',
  image: { mediaType: 'image/jpeg', data: 'AAAA' },
  language: 'nl',
  hint: 'pack of 400 g',
  model: 'claude-opus-5-5',
};

describe('runScan', () => {
  it('asks for structured output with fallbacks on models that support them', async () => {
    const { client, calls } = fakeClient({ beta: () => reply('{"is_food_label":true}'), messages: () => reply('{}') });
    const response = await runScan(client, REQUEST);
    expect(response).toEqual({ result: { is_food_label: true }, model: 'claude-opus-5-5' });
    expect(calls).toHaveLength(1);
    const params = calls[0]?.params as Record<string, never>;
    expect(calls[0]?.endpoint).toBe('beta');
    expect(params.model).toBe('claude-opus-5-5');
    expect(params.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect(params.fallbacks).toBe('default');
    expect(params.output_config).toMatchObject({ effort: 'low', format: { type: 'json_schema' } });
    expect(params).not.toHaveProperty('thinking');
    expect(params).not.toHaveProperty('temperature');
    expect(JSON.stringify(params.messages)).toContain('"media_type":"image/jpeg"');
    expect(JSON.stringify(params.messages)).toContain('pack of 400 g');
    expect(String(params.system)).toContain('nutrition table');
  });

  it('skips fallbacks for Haiku and uses medium effort for meals', async () => {
    const { client, calls } = fakeClient({ messages: () => reply('{"is_food":true,"items":[]}', 'end_turn', 'claude-haiku-5-5') });
    await runScan(client, { ...REQUEST, task: 'meal', model: 'claude-haiku-5-5' });
    expect(calls.map((call) => call.endpoint)).toEqual(['messages']);
    expect(calls[0]?.params).not.toHaveProperty('fallbacks');
    expect(calls[0]?.params.output_config).toMatchObject({ effort: 'medium' });
    expect(JSON.stringify(calls[0]?.params.messages)).toContain('Dutch');
  });

  it('retries in simpler forms when the request shape is rejected', async () => {
    let plainCalls = 0;
    const { client, calls } = fakeClient({
      beta: () => {
        throw apiError(400, 'fallbacks: Extra inputs are not permitted');
      },
      messages: (params) => {
        plainCalls += 1;
        if (params.output_config) throw apiError(400, 'output_config.format: unsupported');
        return reply('```json\n{"is_food_label": true, "nutrients": []}\n```');
      },
    });
    const response = await runScan(client, REQUEST);
    expect(response.result).toEqual({ is_food_label: true, nutrients: [] });
    expect(calls.map((call) => call.endpoint)).toEqual(['beta', 'messages', 'messages']);
    expect(plainCalls).toBe(2);
    expect(JSON.stringify(calls[2]?.params.messages)).toContain('single JSON object');
  });

  it('does not retry errors that a simpler request cannot fix', async () => {
    const auth = fakeClient({ beta: () => { throw apiError(401); }, messages: () => reply('{}') });
    await expect(runScan(auth.client, REQUEST)).rejects.toMatchObject({ kind: 'auth' });
    expect(auth.calls).toHaveLength(1);

    const credit = fakeClient({ beta: () => { throw apiError(400, 'Your credit balance is too low'); }, messages: () => reply('{}') });
    await expect(runScan(credit.client, REQUEST)).rejects.toMatchObject({ kind: 'billing' });
    expect(credit.calls).toHaveLength(1);

    const limited = fakeClient({ beta: () => { throw apiError(429); }, messages: () => reply('{}') });
    await expect(runScan(limited.client, REQUEST)).rejects.toMatchObject({ kind: 'rate-limit' });
    const busy = fakeClient({ beta: () => { throw apiError(529); }, messages: () => reply('{}') });
    await expect(runScan(busy.client, REQUEST)).rejects.toMatchObject({ kind: 'overloaded' });
  });

  it('handles refusals and unreadable answers', async () => {
    const refused = fakeClient({ beta: () => reply('', 'refusal'), messages: () => reply('{}') });
    await expect(runScan(refused.client, REQUEST)).rejects.toMatchObject({ kind: 'refused' });
    const cutOff = fakeClient({ beta: () => reply('{"is_food_label": tr', 'max_tokens'), messages: () => reply('{}') });
    await expect(runScan(cutOff.client, REQUEST)).rejects.toMatchObject({ kind: 'unreadable' });
    const chatty = fakeClient({ beta: () => reply('Sure! Here you go: {"is_food_label": false} Hope that helps.'), messages: () => reply('{}') });
    expect((await runScan(chatty.client, REQUEST)).result).toEqual({ is_food_label: false });
  });

  it('parses JSON leniently and maps unknown errors', () => {
    expect(parseModelJson('{"a":1}')).toEqual({ a: 1 });
    expect(parseModelJson('```\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseModelJson('no json here')).toBeUndefined();
    expect(toScanFailure(new TypeError('Failed to fetch')).kind).toBe('network');
    expect(toScanFailure(new Anthropic.APIConnectionError({ message: 'x' })).kind).toBe('network');
    expect(toScanFailure('weird').kind).toBe('unknown');
    expect(toScanFailure(new ScanFailure('refused'))).toMatchObject({ kind: 'refused' });
  });
});

// ---------------------------------------------------------------------------
// Optional scan endpoint
// ---------------------------------------------------------------------------

describe('scan endpoint', () => {
  const env = { ANTHROPIC_API_KEY: 'test-key' };
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    new Request('https://example.test/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  it('answers a valid request and sets CORS headers', async () => {
    const { client, calls } = fakeClient({ beta: () => reply('{"is_food_label":true}'), messages: () => reply('{}') });
    let usedKey = '';
    const response = await handleScanRequest(
      post({ ...REQUEST, model: 'some-unknown-model' }),
      { ...env, ALLOWED_ORIGIN: 'https://fynn.example' },
      { createClient: (key) => ((usedKey = key), client) },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: { is_food_label: true }, model: 'claude-opus-5-5' });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://fynn.example');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(usedKey).toBe('test-key');
    expect(calls[0]?.params.model).toBe('claude-opus-5-5');
  });

  it('validates the method, body and image', async () => {
    const options = await handleScanRequest(new Request('https://example.test/api/scan', { method: 'OPTIONS' }), env);
    expect(options.status).toBe(204);
    expect((await handleScanRequest(new Request('https://example.test/api/scan'), env)).status).toBe(405);
    expect((await handleScanRequest(post('{not json'), env)).status).toBe(400);
    expect((await handleScanRequest(post({ task: 'poem', image: REQUEST.image }), env)).status).toBe(400);
    expect((await handleScanRequest(post({ task: 'label', image: { mediaType: 'image/gif', data: 'AAAA' } }), env)).status).toBe(400);
    const badData = await handleScanRequest(post({ task: 'label', image: { mediaType: 'image/jpeg', data: '<script>' } }), env);
    expect(await badData.json()).toMatchObject({ error: { kind: 'bad-request' } });
  });

  it('needs a key on the server and honours the access token', async () => {
    const noKey = await handleScanRequest(post(REQUEST), {});
    expect(noKey.status).toBe(500);
    const locked = { ...env, SCAN_PROXY_TOKEN: 'secret-token' };
    expect((await handleScanRequest(post(REQUEST), locked)).status).toBe(401);
    expect((await handleScanRequest(post(REQUEST, { Authorization: 'Bearer wrong-token!' }), locked)).status).toBe(401);
    const { client } = fakeClient({ beta: () => reply('{"ok":true}'), messages: () => reply('{}') });
    const allowed = await handleScanRequest(post(REQUEST, { Authorization: 'Bearer secret-token' }), locked, { createClient: () => client });
    expect(allowed.status).toBe(200);
  });

  it('maps upstream failures without leaking details', async () => {
    const limited = fakeClient({ beta: () => { throw apiError(429); }, messages: () => reply('{}') });
    const response = await handleScanRequest(post(REQUEST), env, { createClient: () => limited.client });
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ error: { kind: 'rate-limit' } });

    const badKey = fakeClient({ beta: () => { throw apiError(401, 'invalid x-api-key sk-ant-secret'); }, messages: () => reply('{}') });
    const hidden = await handleScanRequest(post(REQUEST), env, { createClient: () => badKey.client });
    expect(hidden.status).toBe(500);
    expect(JSON.stringify(await hidden.json())).not.toContain('sk-ant');
  });
});
