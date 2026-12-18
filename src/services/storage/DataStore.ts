import type {
  CalendarEvent,
  CalendarInfo,
  CalendarSource,
  CompletedSession,
  Progression,
  Readiness,
  ScheduledWorkout,
  TestResult,
  UserFitnessPreferences,
  WorkoutTemplate,
} from '@/domain/types';

/** The last calendar data seen, so the app works offline and opens fast. */
export interface CalendarCache {
  source: CalendarSource;
  fromMs: number;
  toMs: number;
  syncedAt: number;
  events: CalendarEvent[];
  calendars: CalendarInfo[];
}

/** Record collections, each keyed by `id` (readiness by `date`). */
export interface Collections {
  customWorkouts: WorkoutTemplate;
  scheduled: ScheduledWorkout;
  sessions: CompletedSession;
  tests: TestResult;
  readiness: Readiness;
  demoEvents: CalendarEvent;
}
export type CollectionName = keyof Collections;
export const COLLECTIONS: readonly CollectionName[] = ['customWorkouts', 'scheduled', 'sessions', 'tests', 'readiness', 'demoEvents'];

export interface Singletons {
  prefs: UserFitnessPreferences;
  progression: Progression;
  calendarCache: CalendarCache;
}
export type SingletonName = keyof Singletons;

/** Everything the app persists. */
export interface AppData {
  prefs: UserFitnessPreferences;
  progression: Progression;
  calendarCache?: CalendarCache;
  customWorkouts: WorkoutTemplate[];
  scheduled: ScheduledWorkout[];
  sessions: CompletedSession[];
  tests: TestResult[];
  readiness: Readiness[];
  demoEvents: CalendarEvent[];
}

/** What a store returns on start-up; `prefs` is undefined on a first run. */
export type StoredData = Omit<AppData, 'prefs' | 'progression'> & {
  prefs: unknown;
  progression: Progression | undefined;
};

export type StoreKind = 'indexeddb' | 'localstorage' | 'memory';

export function keyOf<K extends CollectionName>(collection: K, record: Collections[K]): string {
  return collection === 'readiness' ? (record as Readiness).date : (record as { id: string }).id;
}

/**
 * The persistence boundary. The UI never touches IndexedDB directly: the app
 * store keeps state in memory and writes each change through this interface.
 * A backend sync would implement the same interface.
 */
export interface DataStore {
  readonly kind: StoreKind;
  load(): Promise<StoredData>;
  put<K extends CollectionName>(collection: K, records: readonly Collections[K][]): Promise<void>;
  remove(collection: CollectionName, keys: readonly string[]): Promise<void>;
  setSingleton<K extends SingletonName>(name: K, value: Singletons[K]): Promise<void>;
  replaceAll(data: AppData): Promise<void>;
  clear(): Promise<void>;
}
