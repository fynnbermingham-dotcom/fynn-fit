/** Light checks on stored records, so one damaged record cannot break the app. */
import type { CollectionName, StoredData } from './DataStore';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const REQUIRED: Record<CollectionName, readonly string[]> = {
  customWorkouts: ['id', 'title', 'blocks', 'modality'],
  scheduled: ['id', 'template', 'date', 'startMs', 'endMs', 'status'],
  sessions: ['id', 'date', 'durationMin', 'modality'],
  tests: ['id', 'date', 'kind', 'twoKSplitSec'],
  readiness: ['date'],
  demoEvents: ['id', 'startMs', 'endMs', 'title'],
};

export function validRecords<T>(collection: CollectionName, raw: unknown): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item) => isObject(item) && REQUIRED[collection].every((key) => item[key] !== undefined)) as T[];
}

export function validateStoredData(raw: Record<string, unknown>): StoredData {
  const cache = raw.calendarCache;
  return {
    prefs: raw.prefs,
    progression: isObject(raw.progression) ? (raw.progression as Record<string, number>) : undefined,
    calendarCache:
      isObject(cache) && Array.isArray(cache.events) && typeof cache.syncedAt === 'number'
        ? (cache as unknown as StoredData['calendarCache'])
        : undefined,
    customWorkouts: validRecords('customWorkouts', raw.customWorkouts),
    scheduled: validRecords('scheduled', raw.scheduled),
    sessions: validRecords('sessions', raw.sessions),
    tests: validRecords('tests', raw.tests),
    readiness: validRecords('readiness', raw.readiness),
    demoEvents: validRecords('demoEvents', raw.demoEvents),
  };
}
