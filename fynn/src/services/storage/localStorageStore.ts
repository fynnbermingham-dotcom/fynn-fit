import type { FoodProduct, LoggedEntry } from '@/domain/types';
import { MemoryStore } from './memoryStore';
import type { RawStoredData } from './validate';

const PREFIX = 'fynn.db.';

function parse(text: string | null): unknown {
  if (text === null) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Fallback for browsers where IndexedDB is unavailable. Each collection is
 * one JSON document in localStorage, which is plenty for personal use
 * (roughly 5 MB, several years of entries).
 */
export class LocalStorageStore extends MemoryStore {
  override readonly kind = 'localstorage' as const;

  constructor(private readonly storage: Storage) {
    super();
    // Throws when storage is blocked, so the caller can fall back further.
    const probe = `${PREFIX}probe`;
    storage.setItem(probe, '1');
    storage.removeItem(probe);

    const products = parse(storage.getItem(`${PREFIX}products`));
    if (Array.isArray(products)) {
      for (const item of products as FoodProduct[]) {
        if (item && typeof item.id === 'string') this.products.set(item.id, item);
      }
    }
    const entries = parse(storage.getItem(`${PREFIX}entries`));
    if (Array.isArray(entries)) {
      for (const item of entries as LoggedEntry[]) {
        if (item && typeof item.id === 'string') this.entries.set(item.id, item);
      }
    }
    // Validation happens in `load()`, so these can be assigned as read.
    this.settings = parse(storage.getItem(`${PREFIX}settings`)) as typeof this.settings;
    this.goals = parse(storage.getItem(`${PREFIX}goals`)) as typeof this.goals;
    this.customNutrients = parse(storage.getItem(`${PREFIX}customNutrients`)) as typeof this.customNutrients;
  }

  protected override persist(changed: ReadonlySet<keyof RawStoredData>): void {
    const write = (key: keyof RawStoredData, value: unknown) => {
      if (!changed.has(key)) return;
      if (value === undefined) this.storage.removeItem(`${PREFIX}${key}`);
      else this.storage.setItem(`${PREFIX}${key}`, JSON.stringify(value));
    };
    // A full quota surfaces here as an exception, which rejects the write
    // promise and lets the app tell the user that saving failed.
    write('products', [...this.products.values()]);
    write('entries', [...this.entries.values()]);
    write('settings', this.settings);
    write('goals', this.goals);
    write('customNutrients', this.customNutrients);
  }
}
