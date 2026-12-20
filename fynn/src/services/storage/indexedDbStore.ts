import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  CustomNutrientDefinition,
  DailyGoals,
  FoodProduct,
  LoggedEntry,
  Settings,
} from '@/domain/types';
import type { AppData, DataStore, StoredData } from './DataStore';
import { validateStoredData } from './validate';

const DB_NAME = 'fynn';
const DB_VERSION = 1;

interface FynnSchema extends DBSchema {
  products: { key: string; value: FoodProduct; indexes: { barcode: string } };
  entries: { key: string; value: LoggedEntry; indexes: { date: string } };
  /** Singletons: `settings`, `goals`, `customNutrients`. */
  meta: { key: string; value: unknown };
}

/** The default store: IndexedDB, which has room for years of entries. */
export class IndexedDbStore implements DataStore {
  readonly kind = 'indexeddb' as const;

  private constructor(private readonly db: IDBPDatabase<FynnSchema>) {}

  static async open(name: string = DB_NAME): Promise<IndexedDbStore> {
    const db = await openDB<FynnSchema>(name, DB_VERSION, {
      upgrade(database) {
        // Version 1. Later versions add `if (oldVersion < n)` blocks here.
        const products = database.createObjectStore('products', { keyPath: 'id' });
        products.createIndex('barcode', 'barcode');
        const entries = database.createObjectStore('entries', { keyPath: 'id' });
        entries.createIndex('date', 'date');
        database.createObjectStore('meta');
      },
    });
    return new IndexedDbStore(db);
  }

  async load(): Promise<StoredData> {
    const tx = this.db.transaction(['products', 'entries', 'meta'], 'readonly');
    const [products, entries, settings, goals, customNutrients] = await Promise.all([
      tx.objectStore('products').getAll(),
      tx.objectStore('entries').getAll(),
      tx.objectStore('meta').get('settings'),
      tx.objectStore('meta').get('goals'),
      tx.objectStore('meta').get('customNutrients'),
    ]);
    await tx.done;
    return validateStoredData({ settings, goals, customNutrients, products, entries });
  }

  async putProducts(products: readonly FoodProduct[]): Promise<void> {
    const tx = this.db.transaction('products', 'readwrite');
    for (const product of products) void tx.store.put(product);
    await tx.done;
  }

  async deleteProducts(ids: readonly string[]): Promise<void> {
    const tx = this.db.transaction('products', 'readwrite');
    for (const id of ids) void tx.store.delete(id);
    await tx.done;
  }

  async putEntries(entries: readonly LoggedEntry[]): Promise<void> {
    const tx = this.db.transaction('entries', 'readwrite');
    for (const entry of entries) void tx.store.put(entry);
    await tx.done;
  }

  async deleteEntries(ids: readonly string[]): Promise<void> {
    const tx = this.db.transaction('entries', 'readwrite');
    for (const id of ids) void tx.store.delete(id);
    await tx.done;
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.db.put('meta', settings, 'settings');
  }

  async saveGoals(goals: DailyGoals): Promise<void> {
    await this.db.put('meta', goals, 'goals');
  }

  async saveCustomNutrients(definitions: readonly CustomNutrientDefinition[]): Promise<void> {
    await this.db.put('meta', [...definitions], 'customNutrients');
  }

  async replaceAll(data: AppData): Promise<void> {
    const tx = this.db.transaction(['products', 'entries', 'meta'], 'readwrite');
    const products = tx.objectStore('products');
    const entries = tx.objectStore('entries');
    const meta = tx.objectStore('meta');
    void products.clear();
    void entries.clear();
    void meta.clear();
    for (const product of data.products) void products.put(product);
    for (const entry of data.entries) void entries.put(entry);
    void meta.put(data.settings, 'settings');
    void meta.put(data.goals, 'goals');
    void meta.put(data.customNutrients, 'customNutrients');
    await tx.done;
  }

  async clear(): Promise<void> {
    const tx = this.db.transaction(['products', 'entries', 'meta'], 'readwrite');
    void tx.objectStore('products').clear();
    void tx.objectStore('entries').clear();
    void tx.objectStore('meta').clear();
    await tx.done;
  }

  close(): void {
    this.db.close();
  }
}
