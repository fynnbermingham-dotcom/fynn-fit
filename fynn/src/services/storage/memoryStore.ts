import type {
  CustomNutrientDefinition,
  DailyGoals,
  FoodProduct,
  LoggedEntry,
  Settings,
} from '@/domain/types';
import type { AppData, DataStore, StoreKind, StoredData } from './DataStore';
import { validateStoredData, type RawStoredData } from './validate';

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

/**
 * Keeps everything in memory. Used directly when the browser offers no
 * storage at all (some private modes and embedded previews), and as the base
 * of the localStorage store, which only adds reading and writing.
 */
export class MemoryStore implements DataStore {
  readonly kind: StoreKind = 'memory';

  protected products = new Map<string, FoodProduct>();
  protected entries = new Map<string, LoggedEntry>();
  protected settings: Settings | undefined;
  protected goals: DailyGoals | undefined;
  protected customNutrients: CustomNutrientDefinition[] | undefined;

  /** Called after every change with the collections that changed. */
  protected persist(_changed: ReadonlySet<keyof RawStoredData>): void {
    // Nothing to do for the in-memory store.
  }

  private changed(...keys: (keyof RawStoredData)[]): void {
    this.persist(new Set(keys));
  }

  async load(): Promise<StoredData> {
    return validateStoredData(
      clone({
        settings: this.settings,
        goals: this.goals,
        customNutrients: this.customNutrients,
        products: [...this.products.values()],
        entries: [...this.entries.values()],
      }),
    );
  }

  async putProducts(products: readonly FoodProduct[]): Promise<void> {
    for (const product of products) this.products.set(product.id, clone(product));
    this.changed('products');
  }

  async deleteProducts(ids: readonly string[]): Promise<void> {
    for (const id of ids) this.products.delete(id);
    this.changed('products');
  }

  async putEntries(entries: readonly LoggedEntry[]): Promise<void> {
    for (const entry of entries) this.entries.set(entry.id, clone(entry));
    this.changed('entries');
  }

  async deleteEntries(ids: readonly string[]): Promise<void> {
    for (const id of ids) this.entries.delete(id);
    this.changed('entries');
  }

  async saveSettings(settings: Settings): Promise<void> {
    this.settings = clone(settings);
    this.changed('settings');
  }

  async saveGoals(goals: DailyGoals): Promise<void> {
    this.goals = clone(goals);
    this.changed('goals');
  }

  async saveCustomNutrients(definitions: readonly CustomNutrientDefinition[]): Promise<void> {
    this.customNutrients = clone([...definitions]);
    this.changed('customNutrients');
  }

  async replaceAll(data: AppData): Promise<void> {
    const copy = clone(data);
    this.products = new Map(copy.products.map((product) => [product.id, product]));
    this.entries = new Map(copy.entries.map((entry) => [entry.id, entry]));
    this.settings = copy.settings;
    this.goals = copy.goals;
    this.customNutrients = copy.customNutrients;
    this.changed('products', 'entries', 'settings', 'goals', 'customNutrients');
  }

  async clear(): Promise<void> {
    this.products.clear();
    this.entries.clear();
    this.settings = undefined;
    this.goals = undefined;
    this.customNutrients = undefined;
    this.changed('products', 'entries', 'settings', 'goals', 'customNutrients');
  }
}
