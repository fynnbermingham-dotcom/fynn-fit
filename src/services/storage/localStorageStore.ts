import { COLLECTIONS, keyOf, type CollectionName, type StoreKind } from './DataStore';
import { MemoryStore } from './memoryStore';

const KEY = 'fynnfit.data.v1';

/** Fallback when IndexedDB is missing: everything in one localStorage entry. */
export class LocalStorageStore extends MemoryStore {
  override readonly kind: StoreKind = 'localstorage';

  constructor(private readonly storage: Storage) {
    super();
    try {
      const raw = storage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const name of COLLECTIONS) {
        const list = Array.isArray(parsed[name]) ? (parsed[name] as unknown[]) : [];
        for (const record of list) {
          if (record && typeof record === 'object') {
            (this.tables[name as CollectionName] as Map<string, unknown>).set(keyOf(name, record as never), record);
          }
        }
      }
      for (const name of ['prefs', 'progression', 'calendarCache'] as const) {
        if (parsed[name] !== undefined) (this.singletons as Record<string, unknown>)[name] = parsed[name];
      }
    } catch (error) {
      console.warn('Saved data could not be read.', error);
    }
  }

  protected override persist(): void {
    try {
      this.storage.setItem(KEY, JSON.stringify(this.snapshot()));
    } catch (error) {
      console.warn('Could not save to localStorage.', error);
    }
  }
}
