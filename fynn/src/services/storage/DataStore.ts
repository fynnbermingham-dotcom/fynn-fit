import type {
  CustomNutrientDefinition,
  DailyGoals,
  FoodProduct,
  LoggedEntry,
  Settings,
} from '@/domain/types';

/** Everything the app persists. */
export interface AppData {
  settings: Settings;
  goals: DailyGoals;
  customNutrients: CustomNutrientDefinition[];
  products: FoodProduct[];
  entries: LoggedEntry[];
}

/**
 * What a store returns on start-up. The three singletons are undefined on a
 * first run, which is how the app knows to create defaults.
 */
export interface StoredData {
  settings: Settings | undefined;
  goals: DailyGoals | undefined;
  customNutrients: CustomNutrientDefinition[] | undefined;
  products: FoodProduct[];
  entries: LoggedEntry[];
}

export type StoreKind = 'indexeddb' | 'localstorage' | 'memory';

/**
 * The persistence boundary of the app.
 *
 * The UI never touches IndexedDB or localStorage directly: it calls the app
 * store (`src/state/store.ts`), which keeps state in memory and writes every
 * change through this interface. To sync with a backend, implement the same
 * interface against your API (each method maps onto one REST call) and
 * return it from `openDataStore()`; nothing else in the app has to change.
 */
export interface DataStore {
  readonly kind: StoreKind;

  /** Reads everything. Records are validated before they are returned. */
  load(): Promise<StoredData>;

  putProducts(products: readonly FoodProduct[]): Promise<void>;
  deleteProducts(ids: readonly string[]): Promise<void>;

  putEntries(entries: readonly LoggedEntry[]): Promise<void>;
  deleteEntries(ids: readonly string[]): Promise<void>;

  saveSettings(settings: Settings): Promise<void>;
  saveGoals(goals: DailyGoals): Promise<void>;
  saveCustomNutrients(definitions: readonly CustomNutrientDefinition[]): Promise<void>;

  /** Replaces the whole data set in one go (restore from backup). */
  replaceAll(data: AppData): Promise<void>;

  /** Deletes everything. */
  clear(): Promise<void>;
}
