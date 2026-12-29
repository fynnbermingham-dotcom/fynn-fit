import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createDemoEntries } from '@/data/demoLog';
import { createSampleProducts } from '@/data/sampleFoods';
import { totalsOf } from '@/domain/calc';
import { defaultSettings } from '@/domain/defaults';
import { defaultGoals, SEED_CUSTOM_NUTRIENTS } from '@/domain/nutrients';
import { COMMA_FORMAT, csvFormatForLocale, detectDelimiter, parseCsv, parseCsvTable, SEMICOLON_FORMAT, toCsv } from '@/services/csv';
import {
  buildBackup,
  entriesToCsv,
  exportFileName,
  ImportError,
  parseImport,
  productsToCsv,
  serializeBackup,
} from '@/services/exportImport';
import { IndexedDbStore, LocalStorageStore, MemoryStore, type AppData, type DataStore } from '@/services/storage';

const products = createSampleProducts();
const entries = createDemoEntries(products, { today: '2026-12-13', days: 5, now: new Date(2026, 11, 13, 21, 0) });

function appData(): AppData {
  return {
    settings: defaultSettings('nl-NL'),
    goals: defaultGoals('2026-01-01T00:00:00.000Z'),
    customNutrients: [...SEED_CUSTOM_NUTRIENTS],
    products,
    entries,
  };
}

class FakeStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('csv', () => {
  it('parses quoted fields, embedded delimiters and line breaks', () => {
    const text = '﻿name,note,amount\r\n"Soup, tomato","said ""hot""\nline two",1.5\r\n\r\nplain,,2\n';
    expect(parseCsv(text)).toEqual([
      ['name', 'note', 'amount'],
      ['Soup, tomato', 'said "hot"\nline two', '1.5'],
      ['plain', '', '2'],
    ]);
  });

  it('detects semicolon and tab delimiters', () => {
    expect(detectDelimiter('a;b;c\n1,5;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\tc')).toBe('\t');
    expect(detectDelimiter('"a;b",c,d')).toBe(',');
    const table = parseCsvTable('Name;Salt (g)\nBread;1,2\n');
    expect(table.records).toEqual([{ Name: 'Bread', 'Salt (g)': '1,2' }]);
  });

  it('writes numbers in the chosen format and escapes what needs it', () => {
    const csv = toCsv(['Name', 'Value'], [['A;B', 1.5], ['say "hi"', 1234.56789], ['=SUM(A1)', undefined]], SEMICOLON_FORMAT);
    expect(csv).toBe('Name;Value\r\n"A;B";1,5\r\n"say ""hi""";1234,5679\r\n\'=SUM(A1);\r\n');
    expect(toCsv(['a'], [[0.1 + 0.2]], COMMA_FORMAT)).toBe('a\r\n0.3\r\n');
  });

  it('chooses the format a local spreadsheet expects', () => {
    expect(csvFormatForLocale('nl-NL')).toEqual(SEMICOLON_FORMAT);
    expect(csvFormatForLocale('en-GB')).toEqual(COMMA_FORMAT);
  });
});

describe('backup', () => {
  it('round-trips everything through JSON', () => {
    const data = appData();
    const text = serializeBackup(buildBackup(data, new Date('2026-12-13T10:00:00Z')));
    const parsed = parseImport(text, { customNutrients: [] });
    expect(parsed.kind).toBe('backup');
    if (parsed.kind !== 'backup') return;
    expect(parsed.warnings).toEqual([]);
    expect(parsed.backup.products).toEqual(data.products);
    expect(parsed.backup.entries).toEqual(data.entries);
    expect(parsed.backup.settings).toEqual(data.settings);
    expect(parsed.backup.goals).toEqual(data.goals);
    expect(parsed.backup.customNutrients).toEqual(data.customNutrients);
  });

  it('never contains anything that looks like an API key', () => {
    const text = serializeBackup(buildBackup(appData()));
    expect(text).not.toMatch(/sk-ant|apiKey|api_key/i);
  });

  it('rejects files it cannot use with a clear message', () => {
    expect(() => parseImport('', { customNutrients: [] })).toThrow(ImportError);
    expect(() => parseImport('{"hello": "world"}', { customNutrients: [] })).toThrow(/does not look like a Chapsels backup/);
    expect(() => parseImport('{broken', { customNutrients: [] })).toThrow(/not valid JSON/);
    expect(() => parseImport('{"app":"fynn","schemaVersion":99,"products":[],"entries":[]}', { customNutrients: [] })).toThrow(/newer version/);
    expect(() => parseImport('just some text', { customNutrients: [] })).toThrow(ImportError);
  });

  it('skips broken records but keeps the rest', () => {
    const text = JSON.stringify({ app: 'fynn', schemaVersion: 1, products: [{ name: 'Good' }, { nope: true }], entries: [] });
    const parsed = parseImport(text, { customNutrients: [] });
    expect(parsed.kind === 'backup' && parsed.backup.products.map((p) => p.name)).toEqual(['Good']);
    expect(parsed.warnings).toEqual(['Skipped 1 foods that could not be read.']);
  });

  it('names export files by date', () => {
    const now = new Date(2026, 11, 13, 9, 0);
    expect(exportFileName('backup', now)).toBe('fynn-backup-2026-12-13.json');
    expect(exportFileName('diary', now)).toBe('fynn-diary-2026-12-13.csv');
  });
});

describe('csv export and import', () => {
  for (const format of [COMMA_FORMAT, SEMICOLON_FORMAT]) {
    it(`round-trips the diary (${format.delimiter === ',' ? 'comma' : 'semicolon'} style)`, () => {
      const csv = entriesToCsv(entries, SEED_CUSTOM_NUTRIENTS, format);
      expect(csv.split('\r\n')[0]).toContain('Salt (g)');
      const parsed = parseImport(csv, { customNutrients: SEED_CUSTOM_NUTRIENTS });
      expect(parsed.kind).toBe('entries');
      if (parsed.kind !== 'entries') return;
      expect(parsed.warnings).toEqual([]);
      expect(parsed.customNutrients).toEqual([]);
      expect(parsed.entries).toHaveLength(entries.length);
      const before = totalsOf(entries);
      const after = totalsOf(parsed.entries);
      for (const key of ['energy', 'protein', 'sodium', 'netCarbs', 'vitaminC', 'custom:caffeine'] as const) {
        expect(after[key], key).toBeCloseTo(before[key] ?? 0, 1);
      }
      expect(parsed.entries.map((e) => e.id).sort()).toEqual(entries.map((e) => e.id).sort());
      const first = parsed.entries.find((e) => e.id === entries[0]?.id);
      expect(first).toMatchObject({ date: entries[0]?.date, meal: entries[0]?.meal, cost: entries[0]?.cost, source: 'import' });
    });

    it(`round-trips the food catalog (${format.delimiter === ',' ? 'comma' : 'semicolon'} style)`, () => {
      const csv = productsToCsv(products, SEED_CUSTOM_NUTRIENTS, format);
      const parsed = parseImport(csv, { customNutrients: SEED_CUSTOM_NUTRIENTS });
      expect(parsed.kind).toBe('products');
      if (parsed.kind !== 'products') return;
      expect(parsed.warnings).toEqual([]);
      expect(parsed.products).toHaveLength(products.length);
      const cheese = parsed.products.find((p) => p.id === 'sample-gouda-cheese');
      const original = products.find((p) => p.id === 'sample-gouda-cheese');
      expect(cheese?.nutrients).toEqual(original?.nutrients);
      expect(cheese?.serving).toEqual(original?.serving);
      expect(cheese?.price).toMatchObject({ amount: 3.29, packageSize: 250, packageUnit: 'g' });
      expect(cheese?.additives).toEqual(['E160b', 'E251']);
      expect(cheese?.allergens).toEqual(['milk']);
      expect(cheese?.favorite).toBe(true);
      const coffee = parsed.products.find((p) => p.id === 'sample-black-coffee');
      expect(coffee?.nutrients.basis).toBe('per100ml');
      expect(coffee?.nutrients.custom).toEqual([{ id: 'caffeine', name: 'Caffeine', amount: 40, unit: 'mg' }]);
      expect(coffee?.price).toMatchObject({ amount: 0.12, packageSize: 1, packageUnit: 'serving' });
    });
  }

  it('imports a hand-made Dutch spreadsheet with salt, kJ and a new custom column', () => {
    const csv = [
      'Naam;Merk;EAN;Energie (kJ);Eiwitten (g);Koolhydraten (g);Waarvan suikers (g);Vet (g);Zout (g);Taurine (mg);Opmerking',
      'Energiedrank;Voorbeeld;8712345678906;192;0;11;11;0;0,2;400;lekker',
      ';;;;;;;;;;',
    ].join('\n');
    const parsed = parseImport(csv, { customNutrients: SEED_CUSTOM_NUTRIENTS });
    expect(parsed.kind).toBe('products');
    if (parsed.kind !== 'products') return;
    const [drink] = parsed.products;
    expect(drink).toMatchObject({ name: 'Energiedrank', brand: 'Voorbeeld', barcode: '8712345678906', source: 'import' });
    expect(drink?.nutrients.values.energy).toBeCloseTo(45.9, 1);
    expect(drink?.nutrients.values.sodium).toBeCloseTo(80);
    expect(drink?.nutrients.values.sugars).toBe(11);
    expect(drink?.nutrients.custom).toEqual([{ id: 'taurine', name: 'Taurine', amount: 400, unit: 'mg' }]);
    expect(parsed.customNutrients.map((d) => d.id)).toEqual(['taurine']);
    expect(parsed.warnings).toEqual(['Ignored column: Opmerking.', 'Skipped 1 row without a name.']);
  });

  it('gives diary rows without an id a repeatable one', () => {
    const csv = 'Date,Meal,Food,Energy (kcal)\n13-12-2026,Lunch,Soup,90\n13-12-2026,Lunch,Soup,90\n2026-12-13,brunch,Cake,300\n';
    const first = parseImport(csv, { customNutrients: [] });
    const second = parseImport(csv, { customNutrients: [] });
    expect(first.kind).toBe('entries');
    if (first.kind !== 'entries' || second.kind !== 'entries') return;
    expect(first.entries).toHaveLength(2);
    expect(first.entries[0]?.date).toBe('2026-12-13');
    expect(first.entries[0]?.id).not.toBe(first.entries[1]?.id);
    expect(first.entries.map((e) => e.id)).toEqual(second.entries.map((e) => e.id));
    expect(first.warnings[0]).toMatch(/Skipped 1 row/);
  });
});

describe.each<[string, () => Promise<DataStore>]>([
  ['memory', async () => new MemoryStore()],
  ['localStorage', async () => new LocalStorageStore(new FakeStorage())],
  ['IndexedDB', async () => IndexedDbStore.open(`test-${Math.random()}`)],
])('%s store', (_name, open) => {
  it('starts empty and reads back what was written', async () => {
    const store = await open();
    const empty = await store.load();
    expect(empty).toEqual({ settings: undefined, goals: undefined, customNutrients: undefined, products: [], entries: [] });

    const data = appData();
    await store.putProducts(data.products);
    await store.putEntries(data.entries);
    await store.saveSettings(data.settings);
    await store.saveGoals(data.goals);
    await store.saveCustomNutrients(data.customNutrients);

    const loaded = await store.load();
    expect(loaded.products).toHaveLength(data.products.length);
    expect(loaded.products.find((p) => p.id === 'sample-banana')).toEqual(data.products.find((p) => p.id === 'sample-banana'));
    expect(loaded.entries).toHaveLength(data.entries.length);
    expect(loaded.settings).toEqual(data.settings);
    expect(loaded.goals).toEqual(data.goals);
    expect(loaded.customNutrients).toEqual(data.customNutrients);
  });

  it('updates, deletes, replaces and clears', async () => {
    const store = await open();
    const data = appData();
    await store.putProducts(data.products.slice(0, 3));
    const banana = { ...data.products[0]!, name: 'Renamed' };
    await store.putProducts([banana]);
    await store.deleteProducts([data.products[1]!.id]);
    let loaded = await store.load();
    expect(loaded.products.map((p) => p.name).sort()).toEqual(['Renamed', data.products[2]!.name].sort());

    await store.putEntries(data.entries.slice(0, 4));
    await store.deleteEntries([data.entries[0]!.id, data.entries[1]!.id]);
    loaded = await store.load();
    expect(loaded.entries.map((e) => e.id).sort()).toEqual([data.entries[2]!.id, data.entries[3]!.id].sort());

    await store.replaceAll(data);
    loaded = await store.load();
    expect(loaded.products).toHaveLength(data.products.length);
    expect(loaded.entries).toHaveLength(data.entries.length);
    expect(loaded.settings).toEqual(data.settings);

    await store.clear();
    loaded = await store.load();
    expect(loaded).toEqual({ settings: undefined, goals: undefined, customNutrients: undefined, products: [], entries: [] });
  });
});

describe('localStorage store', () => {
  it('survives a reload and ignores corrupt data', async () => {
    const storage = new FakeStorage();
    const first = new LocalStorageStore(storage);
    await first.putProducts(products.slice(0, 2));
    await first.saveSettings(defaultSettings('nl-NL'));
    const second = new LocalStorageStore(storage);
    expect((await second.load()).products).toHaveLength(2);

    storage.setItem('fynn.db.products', '{not json');
    storage.setItem('fynn.db.entries', JSON.stringify([{ id: 'x', junk: true }, null]));
    const third = await new LocalStorageStore(storage).load();
    expect(third.products).toEqual([]);
    expect(third.entries).toEqual([]);
    expect(third.settings?.currency).toBe('EUR');
  });
});
