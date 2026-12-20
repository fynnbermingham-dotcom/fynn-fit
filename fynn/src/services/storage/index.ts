import type { DataStore } from './DataStore';
import { IndexedDbStore } from './indexedDbStore';
import { LocalStorageStore } from './localStorageStore';
import { MemoryStore } from './memoryStore';

export type { AppData, DataStore, StoredData, StoreKind } from './DataStore';
export { IndexedDbStore } from './indexedDbStore';
export { LocalStorageStore } from './localStorageStore';
export { MemoryStore } from './memoryStore';

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Storage did not respond in time')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * Opens the best storage the browser offers: IndexedDB, then localStorage,
 * then memory only. This is the one place to swap in a backend-backed store.
 */
export async function openDataStore(): Promise<DataStore> {
  if (typeof indexedDB !== 'undefined') {
    try {
      return await withTimeout(IndexedDbStore.open(), 4000);
    } catch (error) {
      console.warn('IndexedDB is unavailable, falling back to localStorage.', error);
    }
  }
  try {
    if (typeof localStorage !== 'undefined') return new LocalStorageStore(localStorage);
  } catch (error) {
    console.warn('localStorage is unavailable, data will not be saved.', error);
  }
  return new MemoryStore();
}
