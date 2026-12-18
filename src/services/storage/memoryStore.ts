import {
  COLLECTIONS,
  keyOf,
  type AppData,
  type CollectionName,
  type Collections,
  type DataStore,
  type SingletonName,
  type Singletons,
  type StoredData,
  type StoreKind,
} from './DataStore';
import { validateStoredData } from './validate';

type Tables = { [K in CollectionName]: Map<string, Collections[K]> };

/** Keeps everything in memory. Used in tests and when the browser blocks storage. */
export class MemoryStore implements DataStore {
  readonly kind: StoreKind = 'memory';
  protected tables: Tables = MemoryStore.emptyTables();
  protected singletons: Partial<Singletons> = {};

  protected static emptyTables(): Tables {
    return {
      customWorkouts: new Map(),
      scheduled: new Map(),
      sessions: new Map(),
      tests: new Map(),
      readiness: new Map(),
      demoEvents: new Map(),
    };
  }

  /** Called after every change; the localStorage store saves here. */
  protected persist(): void {}

  protected snapshot(): Record<string, unknown> {
    const out: Record<string, unknown> = { ...this.singletons };
    for (const name of COLLECTIONS) out[name] = [...this.tables[name].values()];
    return out;
  }

  load(): Promise<StoredData> {
    return Promise.resolve(validateStoredData(structuredClone(this.snapshot())));
  }

  put<K extends CollectionName>(collection: K, records: readonly Collections[K][]): Promise<void> {
    const table = this.tables[collection] as Map<string, Collections[K]>;
    for (const record of records) table.set(keyOf(collection, record), structuredClone(record));
    this.persist();
    return Promise.resolve();
  }

  remove(collection: CollectionName, keys: readonly string[]): Promise<void> {
    for (const key of keys) this.tables[collection].delete(key);
    this.persist();
    return Promise.resolve();
  }

  setSingleton<K extends SingletonName>(name: K, value: Singletons[K]): Promise<void> {
    this.singletons[name] = structuredClone(value);
    this.persist();
    return Promise.resolve();
  }

  async replaceAll(data: AppData): Promise<void> {
    this.tables = MemoryStore.emptyTables();
    this.singletons = {};
    for (const name of COLLECTIONS) {
      for (const record of data[name] as Collections[typeof name][]) {
        (this.tables[name] as Map<string, unknown>).set(keyOf(name, record as never), structuredClone(record));
      }
    }
    this.singletons = { prefs: structuredClone(data.prefs), progression: structuredClone(data.progression) };
    if (data.calendarCache) this.singletons.calendarCache = structuredClone(data.calendarCache);
    this.persist();
  }

  clear(): Promise<void> {
    this.tables = MemoryStore.emptyTables();
    this.singletons = {};
    this.persist();
    return Promise.resolve();
  }
}
