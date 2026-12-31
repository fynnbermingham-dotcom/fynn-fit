import { isISODate, startOfWeek, todayISO } from './dates';
import type { Equipment, LibraryModality, PlanAdaptation, TimeWindow, UserFitnessPreferences, Weekday } from './types';
import { LIBRARY_MODALITIES } from './types';

export const ALL_EQUIPMENT: readonly Equipment[] = ['erg', 'mat', 'bands', 'chair', 'table', 'pullup-bar', 'dumbbells', 'kettlebell'];

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  erg: 'Rowing machine (erg)',
  mat: 'Exercise mat',
  bands: 'Resistance bands',
  chair: 'Sturdy chair',
  table: 'Sturdy table (for rows)',
  'pullup-bar': 'Pull-up bar',
  dumbbells: 'Dumbbells',
  kettlebell: 'Kettlebell',
};

/** Henk's starting profile and the plan's defaults. */
export function defaultPreferences(today = todayISO()): UserFitnessPreferences {
  return {
    version: 1,
    onboarded: false,
    athlete: { weightKg: 62, heightCm: 175, maxPullUps: 9, maxPushUps: 35, asthma: true },
    plan: { enabled: true, cycleStart: startOfWeek(today), qualityDay: 2, strengthDay: 4, clubDays: [5, 7], testKind: '2k', shoulderWork: false },
    adapt: { changes: [], keep: [] },
    windows: {
      weekdayMorning: { enabled: true, start: '06:15', end: '07:15' },
      weekdayEvening: { enabled: true, start: '19:00', end: '21:30' },
      weekend: { enabled: true, start: '08:00', end: '20:00' },
    },
    preferredTime: 'morning',
    preferredMorningStart: '06:25',
    preferredEveningStart: '19:30',
    bufferBeforeMin: 15,
    bufferAfterMin: 15,
    minSlotMin: 20,
    mealGapMin: 120,
    equipment: ['erg', 'mat', 'bands', 'chair', 'table'],
    modalities: ['erg', 'calisthenics', 'home'],
    fitnessKeywords: [],
    eventOverrides: {},
    calendar: {
      mode: 'demo',
      clientId: '',
      accountHint: '',
      readCalendarIds: ['primary'],
      writeCalendarId: 'primary',
      reminderMin: 30,
      markDone: true,
      emojiTitles: true,
      logReminder: true,
      logReminderEvents: {},
    },
    sound: true,
    haptics: true,
    theme: 'system',
  };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
const str = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
const hhmm = (value: unknown, fallback: string) => (typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? value : fallback);
const weekday = (value: unknown, fallback: Weekday): Weekday =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 7 ? (value as Weekday) : fallback;

function windowOf(value: unknown, fallback: TimeWindow): TimeWindow {
  if (!isObject(value)) return fallback;
  return { enabled: bool(value.enabled, fallback.enabled), start: hhmm(value.start, fallback.start), end: hhmm(value.end, fallback.end) };
}

function adaptOf(value: unknown): PlanAdaptation {
  const raw = isObject(value) ? value : {};
  const changes = (Array.isArray(raw.changes) ? raw.changes : []).flatMap((item): PlanAdaptation['changes'] => {
    if (!isObject(item) || typeof item.id !== 'string' || typeof item.at !== 'string' || !isISODate(item.date)) return [];
    return [
      {
        id: item.id,
        at: item.at,
        date: item.date,
        pace: item.pace === -1 || item.pace === 1 ? item.pace : 0,
        shorter: item.shorter === true,
        ...(item.suggest === 'easy-week' ? { suggest: item.suggest } : {}),
        ...(item.undone === true ? { undone: true } : {}),
      },
    ];
  });
  return { changes, keep: (Array.isArray(raw.keep) ? raw.keep : []).filter((item): item is string => isISODate(item)) };
}

/** Fills gaps in stored preferences (older versions, hand edits, imports). */
export function normalizePreferences(raw: unknown, today = todayISO()): UserFitnessPreferences {
  const base = defaultPreferences(today);
  if (!isObject(raw)) return base;
  const athlete = isObject(raw.athlete) ? raw.athlete : {};
  const plan = isObject(raw.plan) ? raw.plan : {};
  const windows = isObject(raw.windows) ? raw.windows : {};
  const calendar = isObject(raw.calendar) ? raw.calendar : {};
  const equipment = Array.isArray(raw.equipment) ? raw.equipment.filter((item): item is Equipment => ALL_EQUIPMENT.includes(item as Equipment)) : base.equipment;
  const modalities = Array.isArray(raw.modalities)
    ? raw.modalities.filter((item): item is LibraryModality => (LIBRARY_MODALITIES as readonly string[]).includes(item as string))
    : base.modalities;
  const overrides: UserFitnessPreferences['eventOverrides'] = {};
  if (isObject(raw.eventOverrides)) {
    for (const [key, value] of Object.entries(raw.eventOverrides)) {
      if (value === 'appointment' || value === 'fitness' || value === 'club' || value === 'meal') overrides[key] = value;
    }
  }
  const reminderEvents: UserFitnessPreferences['calendar']['logReminderEvents'] = {};
  if (isObject(calendar.logReminderEvents)) {
    for (const day of [1, 2, 3, 4, 5, 6, 7] as const) {
      const item = calendar.logReminderEvents[day];
      if (isObject(item) && typeof item.calendarId === 'string' && typeof item.eventId === 'string') {
        reminderEvents[day] = { calendarId: item.calendarId, eventId: item.eventId, time: hhmm(item.time, '') };
      }
    }
  }
  const reminder = calendar.reminderMin === null ? null : num(calendar.reminderMin, base.calendar.reminderMin ?? 30, 0, 24 * 60);
  return {
    version: 1,
    onboarded: bool(raw.onboarded, false),
    athlete: {
      weightKg: num(athlete.weightKg, base.athlete.weightKg, 25, 250),
      heightCm: num(athlete.heightCm, base.athlete.heightCm, 100, 230),
      maxPullUps: typeof athlete.maxPullUps === 'number' ? athlete.maxPullUps : base.athlete.maxPullUps,
      maxPushUps: typeof athlete.maxPushUps === 'number' ? athlete.maxPushUps : base.athlete.maxPushUps,
      asthma: bool(athlete.asthma, base.athlete.asthma),
    },
    plan: {
      // Version 2 has no workout library, so there is nothing to do without the plan.
      enabled: true,
      cycleStart: isISODate(plan.cycleStart) ? startOfWeek(plan.cycleStart) : base.plan.cycleStart,
      qualityDay: weekday(plan.qualityDay, base.plan.qualityDay),
      strengthDay: weekday(plan.strengthDay, base.plan.strengthDay),
      clubDays: Array.isArray(plan.clubDays) ? plan.clubDays.map((day) => weekday(day, 5)).filter((day, index, list) => list.indexOf(day) === index) : base.plan.clubDays,
      testKind: plan.testKind === '30min' ? '30min' : '2k',
      shoulderWork: bool(plan.shoulderWork, base.plan.shoulderWork),
    },
    adapt: adaptOf(raw.adapt),
    windows: {
      weekdayMorning: windowOf(windows.weekdayMorning, base.windows.weekdayMorning),
      weekdayEvening: windowOf(windows.weekdayEvening, base.windows.weekdayEvening),
      weekend: windowOf(windows.weekend, base.windows.weekend),
    },
    preferredTime: raw.preferredTime === 'evening' ? 'evening' : 'morning',
    preferredMorningStart: hhmm(raw.preferredMorningStart, base.preferredMorningStart),
    preferredEveningStart: hhmm(raw.preferredEveningStart, base.preferredEveningStart),
    bufferBeforeMin: num(raw.bufferBeforeMin, base.bufferBeforeMin, 0, 120),
    bufferAfterMin: num(raw.bufferAfterMin, base.bufferAfterMin, 0, 120),
    minSlotMin: num(raw.minSlotMin, base.minSlotMin, 10, 120),
    mealGapMin: num(raw.mealGapMin, base.mealGapMin, 0, 240),
    equipment,
    modalities: modalities.length ? modalities : base.modalities,
    fitnessKeywords: Array.isArray(raw.fitnessKeywords) ? raw.fitnessKeywords.filter((item): item is string => typeof item === 'string').slice(0, 50) : [],
    eventOverrides: overrides,
    calendar: {
      mode: calendar.mode === 'google' ? 'google' : 'demo',
      clientId: str(calendar.clientId, '').trim(),
      accountHint: str(calendar.accountHint, ''),
      readCalendarIds: Array.isArray(calendar.readCalendarIds)
        ? calendar.readCalendarIds.filter((item): item is string => typeof item === 'string')
        : base.calendar.readCalendarIds,
      writeCalendarId: str(calendar.writeCalendarId, 'primary') || 'primary',
      reminderMin: reminder,
      markDone: bool(calendar.markDone, true),
      emojiTitles: bool(calendar.emojiTitles, true),
      logReminder: bool(calendar.logReminder, true),
      logReminderEvents: reminderEvents,
    },
    sound: bool(raw.sound, true),
    haptics: bool(raw.haptics, true),
    theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'system',
  };
}
