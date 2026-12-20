/**
 * Counts barcode lookups on this phone, so it is visible how well Open Food
 * Facts covers the food actually bought. Kept in localStorage: it is only a
 * tally for this device, not part of the diary or of backups.
 */
const KEY = 'fynn.scanStats.v1';

export type LookupOutcome = 'saved' | 'found' | 'incomplete' | 'not-found';

export interface ScanStats {
  /** Already in your foods with nutrients: no lookup needed. */
  saved: number;
  /** Found in Open Food Facts with nutrition values. */
  found: number;
  /** Found, but without nutrition values. */
  incomplete: number;
  notFound: number;
  /** ISO timestamp of the first counted scan. */
  since?: string;
}

const EMPTY: ScanStats = { saved: 0, found: 0, incomplete: 0, notFound: 0 };

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

export function readScanStats(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): ScanStats {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      saved: count(parsed.saved),
      found: count(parsed.found),
      incomplete: count(parsed.incomplete),
      notFound: count(parsed.notFound),
      since: typeof parsed.since === 'string' ? parsed.since : undefined,
    };
  } catch {
    return { ...EMPTY };
  }
}

export function recordLookup(outcome: LookupOutcome, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeStorage(), now = new Date()): ScanStats {
  const stats = readScanStats(storage);
  if (outcome === 'saved') stats.saved += 1;
  else if (outcome === 'found') stats.found += 1;
  else if (outcome === 'incomplete') stats.incomplete += 1;
  else stats.notFound += 1;
  stats.since ??= now.toISOString();
  try {
    storage?.setItem(KEY, JSON.stringify(stats));
  } catch {
    // Not counted; the tally is only informative.
  }
  return stats;
}

export function resetScanStats(storage: Pick<Storage, 'removeItem'> | undefined = safeStorage()): void {
  try {
    storage?.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}

/** Share of Open Food Facts lookups that came back with nutrition values. */
export function coverage(stats: ScanStats): number | undefined {
  const lookups = stats.found + stats.incomplete + stats.notFound;
  return lookups === 0 ? undefined : stats.found / lookups;
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
