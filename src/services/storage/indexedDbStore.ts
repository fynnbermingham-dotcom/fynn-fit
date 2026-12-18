import { openDB, type IDBPDatabase } from 'idb';
import {
  COLLECTIONS,
  type AppData,
  type CollectionName,
  type Collections,
  type DataStore,
  type SingletonName,
  type Singletons,
  type StoredData,
} from './DataStore';
import { validateStoredData } from './validate';

const DB_NAME = 'fynn-fit';
const DB_VERSION = 1;
const META = 'meta';

/** The default store: IndexedDB, with room for years of sessions. */
export class IndexedDbStore implements DataStore {
  readonly kind = 'indexeddb' as const;

  private constructor(private readonly db: IDBPDatabase) {}

  static async open(name: string = DB_NAME): Promise<IndexedDbStore> {
    const db = await openDB(name, DB_VERSION, {
      upgrade(database) {
        // Version 1. Later versions add `if (oldVersion < n)` blocks here.
        database.createObjectStore('customWorkouts', { keyPath: 'id' });
        database.createObjectStore('scheduled', { keyPath: 'id' }).createIndex('date', 'date');
        database.createObjectStore('sessions', { keyPath: 'id' }).createIndex('date', 'date');
        database.createObjectStore('tests', { keyPath: 'id' });
        database.createObjectStore('readiness', { keyPath: 'date' });
        database.createObjectStore('demoEvents', { keyPath: 'id' });
        database.createObjectStore(META);
      },
    });
    return new IndexedDbStore(db);
  }

  async load(): Promise<StoredData> {
    const tx = this.db.transaction([...COLLECTIONS, META], 'readonly');
    const raw: Record<string, unknown> = {};
    await Promise.all([
      ...COLLECTIONS.map(async (name) => {
        raw[name] = await tx.objectStore(name).getAll();
      }),
      ...(['prefs', 'progression', 'calendarCache'] as const).map(async (name) => {
        raw[name] = await tx.objectStore(META).get(name);
      }),
    ]);
    await tx.done;
    return validateStoredData(raw);
  }

  async put<K extends CollectionName>(collection: K, records: readonly Collections[K][]): Promise<void> {
    const tx = this.db.transaction(collection, 'readwrite');
    for (const record of records) void tx.store.put(record);
    await tx.done;
  }

  async remove(collection: CollectionName, keys: readonly string[]): Promise<void> {
    const tx = this.db.transaction(collection, 'readwrite');
    for (const key of keys) void tx.store.delete(key);
    await tx.done;
  }

  async setSingleton<K extends SingletonName>(name: K, value: Singletons[K]): Promise<void> {
    await this.db.put(META, value, name);
  }

  async replaceAll(data: AppData): Promise<void> {
    const tx = this.db.transaction([...COLLECTIONS, META], 'readwrite');
    for (const name of COLLECTIONS) {
      const store = tx.objectStore(name);
      void store.clear();
      for (const record of data[name]) void store.put(record);
    }
    const meta = tx.objectStore(META);
    void meta.clear();
    void meta.put(data.prefs, 'prefs');
    void meta.put(data.progression, 'progression');
    if (data.calendarCache) void meta.put(data.calendarCache, 'calendarCache');
    await tx.done;
  }

  async clear(): Promise<void> {
    const tx = this.db.transaction([...COLLECTIONS, META], 'readwrite');
    for (const name of [...COLLECTIONS, META]) void tx.objectStore(name).clear();
    await tx.done;
  }
}
