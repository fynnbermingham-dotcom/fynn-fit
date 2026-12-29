/**
 * Remembers when the last full backup was made, so Chapsels can remind the user
 * now and then. Data on an iPhone can be lost with the phone or cleared by
 * the system, and a backup file in iCloud Drive or Files is the safety net.
 */
const KEY = 'fynn.lastBackupAt';
const SNOOZE_KEY = 'fynn.backupSnoozedUntil';
export const BACKUP_REMINDER_DAYS = 14;
const DAY_MS = 86_400_000;

function storage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function lastBackupAt(store: Pick<Storage, 'getItem'> | undefined = storage()): string | undefined {
  try {
    const value = store?.getItem(KEY);
    return value && !Number.isNaN(Date.parse(value)) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function markBackupMade(store: Pick<Storage, 'setItem'> | undefined = storage(), now = new Date()): void {
  try {
    store?.setItem(KEY, now.toISOString());
  } catch {
    // Not remembered; the reminder may show again.
  }
}

export function snoozeBackupReminder(store: Pick<Storage, 'setItem'> | undefined = storage(), now = new Date(), days = 7): void {
  try {
    store?.setItem(SNOOZE_KEY, new Date(now.getTime() + days * DAY_MS).toISOString());
  } catch {
    // Not remembered.
  }
}

/**
 * True when there is data worth protecting and no backup was made in the
 * last two weeks (counting from the first entry when there never was one).
 */
export function backupDue(options: {
  firstEntryAt: string | undefined;
  entryCount: number;
  now?: Date;
  store?: Pick<Storage, 'getItem'> | undefined;
}): boolean {
  const { firstEntryAt, entryCount, now = new Date(), store = storage() } = options;
  if (entryCount < 10 || !firstEntryAt) return false;
  try {
    const snoozed = store?.getItem(SNOOZE_KEY);
    if (snoozed && Date.parse(snoozed) > now.getTime()) return false;
  } catch {
    // Ignore.
  }
  const last = lastBackupAt(store) ?? firstEntryAt;
  const age = now.getTime() - Date.parse(last);
  return Number.isFinite(age) && age >= BACKUP_REMINDER_DAYS * DAY_MS;
}

/** "today", "yesterday", "5 days ago" or "never". */
export function describeBackupAge(iso: string | undefined, now = new Date()): string {
  if (!iso) return 'Never';
  const days = Math.floor((now.getTime() - Date.parse(iso)) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${days} days ago`;
}
