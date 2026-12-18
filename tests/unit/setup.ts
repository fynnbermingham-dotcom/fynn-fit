// IndexedDB for the storage tests.
import 'fake-indexeddb/auto';

/** A small in-memory Web Storage, for code that uses localStorage or sessionStorage. */
class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, String(value));
  }
}

const globals = globalThis as unknown as Record<string, unknown>;
if (typeof globals.localStorage === 'undefined' || typeof (globals.localStorage as Storage | undefined)?.getItem !== 'function') {
  globals.localStorage = new MemoryStorage();
}
if (typeof globals.sessionStorage === 'undefined' || typeof (globals.sessionStorage as Storage | undefined)?.getItem !== 'function') {
  globals.sessionStorage = new MemoryStorage();
}
