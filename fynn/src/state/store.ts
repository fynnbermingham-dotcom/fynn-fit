/**
 * The app's state: one store that holds everything in memory and writes
 * every change through to the data store (`services/storage`). Components
 * read from it with `useApp(selector)` and change it by calling actions.
 */
import { create } from 'zustand';
import { createDemoEntries } from '@/data/demoLog';
import { createSampleProducts } from '@/data/sampleFoods';
import { sameBarcode } from '@/domain/barcode';
import { buildEntry, type LogOptions } from '@/domain/calc';
import { todayISO, type ISODate } from '@/domain/dates';
import { defaultSettings } from '@/domain/defaults';
import { newId, slugify } from '@/domain/ids';
import { customKey, defaultGoals, normalizeName, SEED_CUSTOM_NUTRIENTS } from '@/domain/nutrients';
import type {
  CustomNutrientDefinition,
  DailyGoals,
  FoodProduct,
  LoggedEntry,
  NutrientGoal,
  NutrientKey,
  Settings,
  SpendingBudget,
  ThemePreference,
} from '@/domain/types';
import { setAppLocale } from '@/domain/units';
import { defaultModel } from '@/services/ai';
import type { ParsedImport } from '@/services/exportImport';
import { setHapticsEnabled } from '@/services/haptics';
import { deviceLocale, requestPersistentStorage } from '@/services/platform';
import { openDataStore, type AppData, type DataStore, type StoreKind } from '@/services/storage';
import { toastError } from './toast';

export interface ImportSummary {
  products: number;
  entries: number;
}

export interface AppState extends AppData {
  /** False until the saved data has been read. */
  ready: boolean;
  /** Set when start-up failed completely. */
  loadError: string | undefined;
  storageKind: StoreKind;
  /** The day shown on the Today screen. */
  selectedDate: ISODate;

  init(): Promise<void>;
  setSelectedDate(date: ISODate): void;

  // Diary
  logProduct(product: FoodProduct, options: LogOptions): LoggedEntry;
  addEntries(entries: readonly LoggedEntry[]): void;
  updateEntry(entry: LoggedEntry): void;
  deleteEntries(ids: readonly string[]): LoggedEntry[];

  // Catalog
  saveProduct(product: FoodProduct): FoodProduct;
  deleteProduct(id: string): FoodProduct | undefined;
  toggleFavorite(id: string): void;

  // Goals & settings
  updateSettings(patch: Partial<Settings>): void;
  setGoal(key: NutrientKey, goal: NutrientGoal | undefined): void;
  setBudget(budget: SpendingBudget): void;
  resetGoals(): void;

  // Custom nutrients
  addCustomNutrient(name: string, unit: string): CustomNutrientDefinition;
  ensureCustomNutrients(definitions: readonly CustomNutrientDefinition[]): void;
  updateCustomNutrient(id: string, patch: Pick<CustomNutrientDefinition, 'name' | 'unit'>): void;
  deleteCustomNutrient(id: string): void;

  // Data management
  loadDemoData(): number;
  removeDemoData(): number;
  restoreSampleFoods(): number;
  removeSampleFoods(): number;
  importData(parsed: ParsedImport, mode: 'merge' | 'replace'): ImportSummary;
  resetEverything(): Promise<void>;
  snapshot(): AppData;
}

let dataStore: DataStore | undefined;
let saveErrorShown = false;

/** Runs a write and tells the user (once) when saving does not work. */
function persist(write: (store: DataStore) => Promise<void>): void {
  if (!dataStore) return;
  write(dataStore).catch((error: unknown) => {
    console.error('Saving failed', error);
    if (saveErrorShown) return;
    saveErrorShown = true;
    toastError('Changes could not be saved on this device. Storage may be full or blocked.');
  });
}

const THEME_COLORS = { light: '#a9dcc6', dark: '#0e3b31' } as const;

/** Applies the theme to the page and remembers it for the next launch. */
export function applyTheme(theme: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  try {
    if (theme === 'system') localStorage.removeItem('fynn.theme');
    else localStorage.setItem('fynn.theme', theme);
  } catch {
    // The inline script in index.html simply follows the system theme then.
  }
  // Keep the browser chrome and status bar in step with a forced theme.
  for (const meta of Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))) {
    const scheme = meta.media.includes('dark') ? 'dark' : 'light';
    meta.content = THEME_COLORS[theme === 'system' ? scheme : theme];
  }
}

function applySettingsEffects(settings: Settings): void {
  applyTheme(settings.theme);
  setHapticsEnabled(settings.haptics);
}

function firstRunSettings(): Settings {
  const settings = defaultSettings(deviceLocale());
  return { ...settings, ai: { ...settings.ai, model: defaultModel() } };
}

function uniqueId(base: string, taken: ReadonlySet<string>): string {
  let id = base || 'nutrient';
  let counter = 2;
  while (taken.has(id)) {
    id = `${base}-${counter}`;
    counter += 1;
  }
  return id;
}

function productKey(product: Pick<FoodProduct, 'name' | 'brand'>): string {
  return `${normalizeName(product.name)}|${normalizeName(product.brand ?? '')}`;
}

export const useApp = create<AppState>()((set, get) => ({
  ready: false,
  loadError: undefined,
  storageKind: 'memory',
  selectedDate: todayISO(),
  settings: defaultSettings(),
  goals: defaultGoals(),
  customNutrients: [...SEED_CUSTOM_NUTRIENTS],
  products: [],
  entries: [],

  async init() {
    if (get().ready) return;
    setAppLocale(deviceLocale());
    try {
      dataStore = await openDataStore();
      const stored = await dataStore.load();
      const firstRun = stored.settings === undefined && stored.products.length === 0 && stored.entries.length === 0;
      const data: AppData = {
        settings: stored.settings ?? firstRunSettings(),
        goals: stored.goals ?? defaultGoals(),
        customNutrients: stored.customNutrients ?? [...SEED_CUSTOM_NUTRIENTS],
        // A new install starts with the sample foods, so search and logging
        // work straight away.
        products: firstRun ? createSampleProducts() : stored.products,
        entries: stored.entries,
      };
      if (firstRun) await dataStore.replaceAll(data);
      applySettingsEffects(data.settings);
      set({ ...data, ready: true, storageKind: dataStore.kind, selectedDate: todayISO() });
      void requestPersistentStorage();
    } catch (error) {
      console.error('Start-up failed', error);
      set({ ready: true, loadError: 'Your saved data could not be opened. The app is running with empty data.' });
    }
  },

  setSelectedDate(date) {
    set({ selectedDate: date });
  },

  // --- Diary ---------------------------------------------------------------

  logProduct(product, options) {
    const entry = buildEntry(product, options);
    const now = new Date().toISOString();
    const updated: FoodProduct = { ...product, lastLoggedAt: now, logCount: product.logCount + 1 };
    const known = get().products.some((item) => item.id === product.id);
    set((state) => ({
      entries: [...state.entries, entry],
      products: known ? state.products.map((item) => (item.id === product.id ? updated : item)) : state.products,
    }));
    persist(async (store) => {
      await store.putEntries([entry]);
      if (known) await store.putProducts([updated]);
    });
    return entry;
  },

  addEntries(entries) {
    if (entries.length === 0) return;
    const ids = new Set(entries.map((entry) => entry.id));
    set((state) => ({ entries: [...state.entries.filter((entry) => !ids.has(entry.id)), ...entries] }));
    persist((store) => store.putEntries(entries));
  },

  updateEntry(entry) {
    set((state) => ({ entries: state.entries.map((item) => (item.id === entry.id ? entry : item)) }));
    persist((store) => store.putEntries([entry]));
  },

  deleteEntries(ids) {
    const idSet = new Set(ids);
    const removed = get().entries.filter((entry) => idSet.has(entry.id));
    if (removed.length === 0) return removed;
    set((state) => ({ entries: state.entries.filter((entry) => !idSet.has(entry.id)) }));
    persist((store) => store.deleteEntries(removed.map((entry) => entry.id)));
    return removed;
  },

  // --- Catalog -------------------------------------------------------------

  saveProduct(product) {
    const saved: FoodProduct = { ...product, updatedAt: new Date().toISOString() };
    set((state) => {
      const exists = state.products.some((item) => item.id === saved.id);
      return {
        products: exists
          ? state.products.map((item) => (item.id === saved.id ? saved : item))
          : [...state.products, saved],
      };
    });
    persist((store) => store.putProducts([saved]));
    return saved;
  },

  deleteProduct(id) {
    const product = get().products.find((item) => item.id === id);
    if (!product) return undefined;
    set((state) => ({ products: state.products.filter((item) => item.id !== id) }));
    persist((store) => store.deleteProducts([id]));
    return product;
  },

  toggleFavorite(id) {
    const product = get().products.find((item) => item.id === id);
    if (!product) return;
    const updated = { ...product, favorite: !product.favorite };
    set((state) => ({ products: state.products.map((item) => (item.id === id ? updated : item)) }));
    persist((store) => store.putProducts([updated]));
  },

  // --- Goals & settings ----------------------------------------------------

  updateSettings(patch) {
    const settings: Settings = { ...get().settings, ...patch };
    set({ settings });
    applySettingsEffects(settings);
    persist((store) => store.saveSettings(settings));
  },

  setGoal(key, goal) {
    const nutrients = { ...get().goals.nutrients };
    if (goal && goal.amount > 0) nutrients[key] = goal;
    else delete nutrients[key];
    const goals: DailyGoals = { ...get().goals, nutrients, updatedAt: new Date().toISOString() };
    set({ goals });
    persist((store) => store.saveGoals(goals));
  },

  setBudget(budget) {
    const clean: SpendingBudget = {};
    if (budget.daily && budget.daily > 0) clean.daily = budget.daily;
    if (budget.weekly && budget.weekly > 0) clean.weekly = budget.weekly;
    const goals: DailyGoals = { ...get().goals, budget: clean, updatedAt: new Date().toISOString() };
    set({ goals });
    persist((store) => store.saveGoals(goals));
  },

  resetGoals() {
    const defaults = defaultGoals();
    // Keep the budget and the goals of the user's own nutrients.
    const custom = Object.fromEntries(
      Object.entries(get().goals.nutrients).filter(([key]) => key.startsWith('custom:') && key !== customKey('caffeine')),
    );
    const goals: DailyGoals = { ...defaults, nutrients: { ...defaults.nutrients, ...custom }, budget: get().goals.budget };
    set({ goals });
    persist((store) => store.saveGoals(goals));
  },

  // --- Custom nutrients ----------------------------------------------------

  addCustomNutrient(name, unit) {
    const existing = get().customNutrients;
    const sameName = existing.find((item) => normalizeName(item.name) === normalizeName(name));
    if (sameName) return sameName;
    const definition: CustomNutrientDefinition = {
      id: uniqueId(slugify(name), new Set(existing.map((item) => item.id))),
      name: name.trim(),
      unit: unit.trim(),
      createdAt: new Date().toISOString(),
    };
    const customNutrients = [...existing, definition];
    set({ customNutrients });
    persist((store) => store.saveCustomNutrients(customNutrients));
    return definition;
  },

  ensureCustomNutrients(definitions) {
    const existing = get().customNutrients;
    const known = new Set(existing.map((item) => item.id));
    const added = definitions.filter((definition) => !known.has(definition.id));
    if (added.length === 0) return;
    const customNutrients = [...existing, ...added];
    set({ customNutrients });
    persist((store) => store.saveCustomNutrients(customNutrients));
  },

  updateCustomNutrient(id, patch) {
    const customNutrients = get().customNutrients.map((item) =>
      item.id === id ? { ...item, name: patch.name.trim() || item.name, unit: patch.unit.trim() } : item,
    );
    set({ customNutrients });
    persist((store) => store.saveCustomNutrients(customNutrients));
  },

  deleteCustomNutrient(id) {
    const key = customKey(id);
    const customNutrients = get().customNutrients.filter((item) => item.id !== id);
    const { [key]: _removed, ...nutrients } = get().goals.nutrients;
    const goals: DailyGoals = { ...get().goals, nutrients };
    const settings: Settings = {
      ...get().settings,
      dashboardNutrients: get().settings.dashboardNutrients.filter((item) => item !== key),
    };
    set({ customNutrients, goals, settings });
    persist(async (store) => {
      await store.saveCustomNutrients(customNutrients);
      await store.saveGoals(goals);
      await store.saveSettings(settings);
    });
  },

  // --- Data management -----------------------------------------------------

  loadDemoData() {
    get().restoreSampleFoods();
    get().ensureCustomNutrients(SEED_CUSTOM_NUTRIENTS);
    const entries = createDemoEntries(get().products, { today: todayISO() });
    get().addEntries(entries);
    return entries.length;
  },

  removeDemoData() {
    const ids = get().entries.filter((entry) => entry.demo === true).map((entry) => entry.id);
    return get().deleteEntries(ids).length;
  },

  restoreSampleFoods() {
    const have = new Set(get().products.map((product) => product.id));
    const missing = createSampleProducts().filter((product) => !have.has(product.id));
    if (missing.length === 0) return 0;
    set((state) => ({ products: [...state.products, ...missing] }));
    persist((store) => store.putProducts(missing));
    return missing.length;
  },

  removeSampleFoods() {
    const ids = get().products.filter((product) => product.source === 'sample').map((product) => product.id);
    if (ids.length === 0) return 0;
    const idSet = new Set(ids);
    set((state) => ({ products: state.products.filter((product) => !idSet.has(product.id)) }));
    persist((store) => store.deleteProducts(ids));
    return ids.length;
  },

  importData(parsed, mode) {
    if (parsed.kind === 'backup' && mode === 'replace') {
      const { backup } = parsed;
      const data: AppData = {
        settings: { ...backup.settings, onboarded: true },
        goals: backup.goals,
        customNutrients: backup.customNutrients,
        products: backup.products,
        entries: backup.entries,
      };
      set({ ...data });
      applySettingsEffects(data.settings);
      persist((store) => store.replaceAll(data));
      return { products: data.products.length, entries: data.entries.length };
    }

    const incomingProducts = parsed.kind === 'entries' ? [] : parsed.kind === 'backup' ? parsed.backup.products : parsed.products;
    const incomingEntries = parsed.kind === 'products' ? [] : parsed.kind === 'backup' ? parsed.backup.entries : parsed.entries;
    const incomingCustom = parsed.kind === 'backup' ? parsed.backup.customNutrients : parsed.customNutrients;
    get().ensureCustomNutrients(incomingCustom);

    // Merge foods: the same id, barcode or name + brand updates the food
    // that is already there instead of creating a duplicate.
    const products = [...get().products];
    const changedProducts: FoodProduct[] = [];
    const idMap = new Map<string, string>();
    for (const incoming of incomingProducts) {
      const index = products.findIndex(
        (item) =>
          item.id === incoming.id ||
          (incoming.barcode !== undefined && sameBarcode(item.barcode, incoming.barcode)) ||
          productKey(item) === productKey(incoming),
      );
      const existing = index === -1 ? undefined : products[index];
      if (existing) {
        const merged: FoodProduct = {
          ...incoming,
          id: existing.id,
          createdAt: existing.createdAt,
          logCount: Math.max(existing.logCount, incoming.logCount),
          lastLoggedAt: existing.lastLoggedAt ?? incoming.lastLoggedAt,
          favorite: existing.favorite || incoming.favorite,
          // A CSV file has no recipe; that must not take a meal apart.
          ...(existing.recipe && !incoming.recipe ? { recipe: existing.recipe } : {}),
        };
        products[index] = merged;
        changedProducts.push(merged);
        idMap.set(incoming.id, existing.id);
      } else {
        products.push(incoming);
        changedProducts.push(incoming);
      }
    }

    const entries = incomingEntries.map((entry) => {
      const mapped = entry.productId ? idMap.get(entry.productId) : undefined;
      return mapped ? { ...entry, productId: mapped } : entry;
    });

    if (changedProducts.length > 0) {
      set({ products });
      persist((store) => store.putProducts(changedProducts));
    }
    get().addEntries(entries);
    return { products: changedProducts.length, entries: entries.length };
  },

  async resetEverything() {
    const data: AppData = {
      settings: firstRunSettings(),
      goals: defaultGoals(),
      customNutrients: [...SEED_CUSTOM_NUTRIENTS],
      products: createSampleProducts(),
      entries: [],
    };
    set({ ...data, selectedDate: todayISO() });
    applySettingsEffects(data.settings);
    if (dataStore) await dataStore.replaceAll(data);
  },

  snapshot() {
    const { settings, goals, customNutrients, products, entries } = get();
    return { settings, goals, customNutrients, products, entries };
  },
}));

/** A new, empty product for the editor. */
export function blankProduct(settings: Settings, overrides: Partial<FoodProduct> = {}): FoodProduct {
  const now = new Date().toISOString();
  return {
    id: newId(),
    name: '',
    source: 'custom',
    nutrients: { basis: 'per100g', values: {}, custom: [] },
    serving: { size: 0, unit: 'g' },
    carbsIncludeFiber: settings.labelRegion === 'us',
    additives: [],
    allergens: [],
    favorite: false,
    createdAt: now,
    updatedAt: now,
    logCount: 0,
    ...overrides,
  };
}
