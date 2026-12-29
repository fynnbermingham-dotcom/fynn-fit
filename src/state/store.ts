/**
 * The app store: all state in memory, every change written through the
 * DataStore, calendar access through a CalendarProvider.
 */
import { create } from 'zustand';
import { DEMO_CALENDARS } from '@/data/demoCalendar';
import { sampleHistory } from '@/data/sampleHistory';
import { estimateKcal, estimateRunKcal } from '@/domain/calories';
import { classifyEvents } from '@/domain/classify';
import { addDays, dateOfMs, formatHHMM, minutesOfDay, startOfWeek, todayISO, weekdayName } from '@/domain/dates';
import { defaultPreferences, normalizePreferences } from '@/domain/defaults';
import { newId } from '@/domain/ids';
import { LOG_REMINDER_MIN, logReminderTargets } from '@/domain/logReminder';
import { twoKSplitFromTest } from '@/domain/paces';
import { currentTwoKSplit } from '@/domain/plan';
import type {
  CalendarEvent,
  CalendarInfo,
  CalendarSource,
  CompletedSession,
  ErgResult,
  ExerciseResult,
  Feel,
  Intensity,
  ISODate,
  Modality,
  RunResult,
  PlanRole,
  Progression,
  Readiness,
  ScheduledWorkout,
  TestKind,
  TestResult,
  UserFitnessPreferences,
  WorkoutTemplate,
} from '@/domain/types';
import { eventDraft } from '@/services/calendar/drafts';
import { DemoCalendarProvider, GoogleCalendarProvider, type CalendarProvider } from '@/services/calendar/provider';
import {
  clearToken,
  consumeRedirect,
  describeSignInError,
  shouldRetryWithPrompt,
  loadToken,
  revokeToken,
  startSignIn,
} from '@/services/google/auth';
import { GoogleApiError, GoogleAuthError } from '@/services/google/calendarApi';
import { setHapticsEnabled } from '@/services/haptics';
import { MemoryStore, openDataStore, type AppData, type DataStore, type StoreKind } from '@/services/storage';
import { toast, toastError } from './toast';

export type CalendarStatus = 'idle' | 'loading' | 'ready' | 'error' | 'signed-out';

export interface CalendarState {
  source: CalendarSource;
  status: CalendarStatus;
  events: CalendarEvent[];
  calendars: CalendarInfo[];
  fromMs: number;
  toMs: number;
  syncedAt?: number;
  error?: string;
}

export interface LogInput {
  title: string;
  date: ISODate;
  startedAtMs: number;
  durationMin: number;
  modality: Modality;
  modalities?: Modality[];
  intensity: Intensity;
  feel?: Feel;
  rpe?: number;
  notes?: string;
  templateId?: string;
  scheduledId?: string;
  planRole?: PlanRole;
  erg?: ErgResult;
  run?: RunResult;
  exercises?: ExerciseResult[];
  test?: { kind: TestKind; timeSec: number; meters: number };
  source: CompletedSession['source'];
}

/** Runs with a distance use the per-km estimate; everything else the MET table. */
function sessionKcal(session: Pick<CompletedSession, 'modality' | 'intensity' | 'durationMin' | 'run'>, weightKg: number): number {
  if (session.modality === 'run' && session.run?.meters) return estimateRunKcal(session.run.meters, weightKg);
  return estimateKcal(session.modality, session.intensity, Math.max(1, Math.round(session.durationMin)), weightKg);
}

export interface LogOutcome {
  session: CompletedSession;
  test?: TestResult;
}

export interface ScheduleInput {
  template: WorkoutTemplate;
  startMs: number;
  endMs: number;
  reminderMin: number | null;
}

interface AppState {
  ready: boolean;
  storeKind: StoreKind;
  prefs: UserFitnessPreferences;
  progression: Progression;
  /** Made in version 1's workout builder. Kept so a backup still holds them. */
  customWorkouts: WorkoutTemplate[];
  scheduled: ScheduledWorkout[];
  sessions: CompletedSession[];
  tests: TestResult[];
  readiness: Readiness[];
  demoEvents: CalendarEvent[];
  calendar: CalendarState;
  /** True while a Google token is valid. */
  googleSignedIn: boolean;
  /** Ticks every minute so time-based views stay current. */
  nowMs: number;

  init(): Promise<void>;
  tick(): void;
  updatePrefs(change: (prefs: UserFitnessPreferences) => UserFitnessPreferences): Promise<void>;
  refreshCalendar(options?: { fromMs?: number; toMs?: number; quiet?: boolean }): Promise<void>;
  ensureRange(date: ISODate): void;
  switchToDemoCalendar(): Promise<void>;
  connectGoogle(options?: { silent?: boolean }): boolean;
  disconnectGoogle(): Promise<void>;
  scheduleWorkout(input: ScheduleInput): Promise<ScheduledWorkout>;
  rescheduleWorkout(id: string, change: { startMs: number; endMs: number; reminderMin: number | null }): Promise<void>;
  removeScheduled(id: string): Promise<void>;
  syncOutbox(): Promise<number>;
  /** Keeps the weekly "log your rowing" reminders in Google Calendar in step with the club sessions. */
  syncLogReminders(): Promise<void>;
  setLogReminder(on: boolean): Promise<void>;
  logSession(input: LogInput): Promise<LogOutcome>;
  updateSession(session: CompletedSession): Promise<void>;
  deleteSession(id: string): Promise<void>;
  setReadiness(date: ISODate, change: Partial<Pick<Readiness, 'poorSleep' | 'ill' | 'asthma'>>): Promise<void>;
  addTest(input: { date: ISODate; kind: TestKind; timeSec: number; meters: number; sessionId?: string }): Promise<TestResult>;
  deleteTest(id: string): Promise<void>;
  loadSampleData(): Promise<void>;
  removeSampleData(): Promise<void>;
  exportData(): AppData;
  importData(data: AppData): Promise<void>;
  resetAll(): Promise<void>;
}

let store: DataStore = new MemoryStore();

const WEEK = 7 * 86_400_000;

function rangeAround(date: ISODate): { fromMs: number; toMs: number } {
  const monday = startOfWeek(date);
  const from = new Date(`${addDays(monday, -7)}T00:00:00`).getTime();
  const to = new Date(`${addDays(monday, 21)}T00:00:00`).getTime();
  return { fromMs: from, toMs: to };
}

function nowIso(): string {
  return new Date().toISOString();
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function baselineTest(today: ISODate): TestResult {
  return { id: newId('t'), date: today, kind: '2k', timeSec: 471, meters: 2000, twoKSplitSec: 471 / 4 };
}

export const useApp = create<AppState>()((set, get) => {
  const demoProvider = new DemoCalendarProvider({
    list: () => get().demoEvents,
    save: async (event) => {
      set((state) => ({ demoEvents: [...state.demoEvents.filter((item) => item.id !== event.id), event] }));
      await store.put('demoEvents', [event]);
    },
    remove: async (id) => {
      set((state) => ({ demoEvents: state.demoEvents.filter((item) => item.id !== id) }));
      await store.remove('demoEvents', [id]);
    },
  });
  const googleProvider = new GoogleCalendarProvider(() => loadToken()?.accessToken);

  // Two calendar refreshes can overlap; only one may create reminders.
  let remindersBusy = false;

  const provider = (): CalendarProvider => (get().prefs.calendar.mode === 'google' ? googleProvider : demoProvider);
  const split = () => currentTwoKSplit(get().tests);

  const saveScheduled = async (item: ScheduledWorkout) => {
    set((state) => ({ scheduled: [...state.scheduled.filter((entry) => entry.id !== item.id), item].sort((a, b) => a.startMs - b.startMs) }));
    await store.put('scheduled', [item]);
  };

  const putEventInView = (event: CalendarEvent | undefined, removeId?: string) => {
    set((state) => {
      const events = state.calendar.events.filter((item) => item.id !== removeId && item.id !== event?.id);
      return { calendar: { ...state.calendar, events: event ? [...events, event] : events } };
    });
  };

  const handleCalendarError = (error: unknown, quiet = false) => {
    if (error instanceof GoogleAuthError) {
      clearToken();
      set((state) => ({ googleSignedIn: false, calendar: { ...state.calendar, status: 'signed-out', error: error.message } }));
      if (!quiet) toastError(`${error.message} Tap Reconnect on Today to sign in again.`);
      return;
    }
    set((state) => ({ calendar: { ...state.calendar, status: 'error', error: errorText(error) } }));
    if (!quiet) toastError(errorText(error));
  };

  /** Adds a planned workout to the calendar. Returns undefined when it stays local for now. */
  const pushToCalendar = async (item: ScheduledWorkout): Promise<ScheduledWorkout | undefined> => {
    const { prefs } = get();
    if (prefs.calendar.mode === 'google' && !loadToken()) return undefined;
    const p = provider();
    const calendarId = prefs.calendar.mode === 'google' ? prefs.calendar.writeCalendarId || 'primary' : 'demo-personal';
    try {
      const event = await p.createEvent(calendarId, eventDraft(item, prefs, split()));
      const linked: ScheduledWorkout = {
        ...item,
        calendar: { source: p.source, calendarId, eventId: event.id, htmlLink: event.htmlLink },
        updatedAt: nowIso(),
      };
      await saveScheduled(linked);
      putEventInView(event);
      return linked;
    } catch (error) {
      handleCalendarError(error);
      return undefined;
    }
  };

  const persistPrefs = async (prefs: UserFitnessPreferences) => {
    set({ prefs });
    setHapticsEnabled(prefs.haptics);
    applyTheme(prefs.theme);
    await store.setSingleton('prefs', prefs);
  };

  return {
    ready: false,
    storeKind: 'memory',
    prefs: defaultPreferences(),
    progression: {},
    customWorkouts: [],
    scheduled: [],
    sessions: [],
    tests: [],
    readiness: [],
    demoEvents: [],
    calendar: { source: 'demo', status: 'idle', events: [], calendars: [], ...rangeAround(todayISO()) },
    googleSignedIn: false,
    nowMs: Date.now(),

    async init() {
      store = await openDataStore();
      const data = await store.load();
      const today = todayISO();
      const firstRun = data.prefs === undefined;
      const prefs = normalizePreferences(data.prefs, today);
      const tests = data.tests.length > 0 ? data.tests : [baselineTest(today)];
      if (data.tests.length === 0) await store.put('tests', tests);
      if (firstRun) await store.setSingleton('prefs', prefs);
      const cache = data.calendarCache;
      set({
        ready: true,
        storeKind: store.kind,
        prefs,
        progression: data.progression ?? {},
        customWorkouts: data.customWorkouts,
        scheduled: data.scheduled.sort((a, b) => a.startMs - b.startMs),
        sessions: data.sessions.sort((a, b) => b.startedAtMs - a.startedAtMs),
        tests,
        readiness: data.readiness,
        demoEvents: data.demoEvents,
        googleSignedIn: Boolean(loadToken()),
        calendar:
          cache && cache.source === prefs.calendar.mode
            ? { source: cache.source, status: 'idle', events: cache.events, calendars: cache.calendars, fromMs: cache.fromMs, toMs: cache.toMs, syncedAt: cache.syncedAt }
            : { source: prefs.calendar.mode, status: 'idle', events: [], calendars: prefs.calendar.mode === 'demo' ? DEMO_CALENDARS : [], ...rangeAround(today) },
      });
      setHapticsEnabled(prefs.haptics);
      applyTheme(prefs.theme);

      // Back from Google's sign-in page?
      const result = consumeRedirect();
      if (result?.kind === 'token') {
        set({ googleSignedIn: true });
        if (get().prefs.calendar.mode !== 'google') {
          await persistPrefs({ ...get().prefs, calendar: { ...get().prefs.calendar, mode: 'google' } });
          set((state) => ({ calendar: { ...state.calendar, source: 'google', events: [], calendars: [] } }));
        }
        if (!result.silent) toast('Google Calendar connected.', { tone: 'success' });
      } else if (result?.kind === 'error') {
        // The quick sign-in needs the person (Google session or consent ran out):
        // go to Google's normal sign-in page once, instead of failing again on the next tap.
        if (shouldRetryWithPrompt(result) && get().connectGoogle()) return;
        if (result.error !== 'access_denied' || !result.silent) toastError(describeSignInError(result.error));
        set((state) => ({ calendar: { ...state.calendar, status: 'signed-out', error: describeSignInError(result.error) } }));
      }

      const range = rangeAround(today);
      await get().refreshCalendar({ ...range, quiet: true });
    },

    tick() {
      set({ nowMs: Date.now() });
    },

    async updatePrefs(change) {
      const next = normalizePreferences(change(structuredClone(get().prefs)));
      await persistPrefs(next);
    },

    async refreshCalendar(options = {}) {
      const state = get();
      const mode = state.prefs.calendar.mode;
      const fromMs = options.fromMs ?? state.calendar.fromMs;
      const toMs = options.toMs ?? state.calendar.toMs;
      if (mode === 'google' && !loadToken()) {
        set((current) => ({ googleSignedIn: false, calendar: { ...current.calendar, source: 'google', status: 'signed-out' } }));
        return;
      }
      set((current) => ({ calendar: { ...current.calendar, source: mode, status: 'loading' } }));
      try {
        const p = provider();
        const calendars = await p.listCalendars();
        const primary = calendars.find((item) => item.primary);
        let readIds = mode === 'demo' ? calendars.map((item) => item.id) : state.prefs.calendar.readCalendarIds.map((id) => (id === 'primary' && primary ? primary.id : id));
        readIds = readIds.filter((id) => calendars.some((item) => item.id === id));
        if (readIds.length === 0 && primary) readIds = [primary.id];
        const events = await p.listEvents(readIds, fromMs, toMs);
        const syncedAt = Date.now();
        set({ calendar: { source: mode, status: 'ready', events, calendars, fromMs, toMs, syncedAt }, googleSignedIn: mode === 'google' ? true : get().googleSignedIn });
        await store.setSingleton('calendarCache', { source: mode, fromMs, toMs, syncedAt, events, calendars });
        if (mode === 'google' && primary && primary.id !== get().prefs.calendar.accountHint && primary.id.includes('@')) {
          await persistPrefs({ ...get().prefs, calendar: { ...get().prefs.calendar, accountHint: primary.id } });
        }
        await get().syncLogReminders();
        const pushed = await get().syncOutbox();
        if (pushed > 0) toast(`${pushed} planned workout${pushed === 1 ? '' : 's'} added to your calendar.`, { tone: 'success' });
      } catch (error) {
        handleCalendarError(error, options.quiet);
      }
    },

    ensureRange(date) {
      const { calendar } = get();
      const wanted = rangeAround(date);
      const covered = wanted.fromMs >= calendar.fromMs && wanted.toMs <= calendar.toMs;
      if (covered && calendar.source === get().prefs.calendar.mode) return;
      void get().refreshCalendar({
        fromMs: Math.min(wanted.fromMs, covered ? calendar.fromMs : wanted.fromMs),
        toMs: Math.max(wanted.toMs, covered ? calendar.toMs : wanted.toMs),
        quiet: true,
      });
      void WEEK;
    },

    async switchToDemoCalendar() {
      await persistPrefs({ ...get().prefs, calendar: { ...get().prefs.calendar, mode: 'demo' } });
      set((state) => ({ calendar: { ...state.calendar, source: 'demo', events: [], calendars: DEMO_CALENDARS, status: 'idle' } }));
      await get().refreshCalendar({ ...rangeAround(todayISO()) });
    },

    connectGoogle(options = {}) {
      const { calendar } = get().prefs;
      if (!calendar.clientId) {
        toastError('Paste your Google OAuth client ID first (Settings › Google Calendar).');
        return false;
      }
      startSignIn({
        clientId: calendar.clientId,
        prompt: options.silent ? 'none' : calendar.accountHint ? undefined : 'select_account consent',
        loginHint: calendar.accountHint || undefined,
      });
      return true;
    },

    async disconnectGoogle() {
      revokeToken(loadToken());
      clearToken();
      set({ googleSignedIn: false });
      await persistPrefs({ ...get().prefs, calendar: { ...get().prefs.calendar, mode: 'demo', accountHint: '', logReminderEvents: {} } });
      set((state) => ({ calendar: { ...state.calendar, source: 'demo', events: [], calendars: DEMO_CALENDARS, status: 'idle' } }));
      await get().refreshCalendar({ ...rangeAround(todayISO()), quiet: true });
    },

    async scheduleWorkout(input) {
      const stamp = nowIso();
      const item: ScheduledWorkout = {
        id: newId('w'),
        template: input.template,
        date: dateOfMs(input.startMs),
        startMs: input.startMs,
        endMs: input.endMs,
        status: 'planned',
        reminderMin: input.reminderMin,
        createdAt: stamp,
        updatedAt: stamp,
      };
      await saveScheduled(item);
      return (await pushToCalendar(item)) ?? item;
    },

    async rescheduleWorkout(id, change) {
      const current = get().scheduled.find((item) => item.id === id);
      if (!current) return;
      const next: ScheduledWorkout = { ...current, ...change, date: dateOfMs(change.startMs), updatedAt: nowIso() };
      await saveScheduled(next);
      if (!next.calendar) {
        await pushToCalendar(next);
        return;
      }
      if (next.calendar.source !== get().prefs.calendar.mode) return;
      try {
        const event = await provider().updateEvent(next.calendar.calendarId, next.calendar.eventId, {
          startMs: next.startMs,
          endMs: next.endMs,
          reminderMin: next.reminderMin,
        });
        putEventInView(event, next.calendar.eventId);
      } catch (error) {
        handleCalendarError(error);
      }
    },

    async removeScheduled(id) {
      const current = get().scheduled.find((item) => item.id === id);
      if (!current) return;
      set((state) => ({ scheduled: state.scheduled.filter((item) => item.id !== id) }));
      await store.remove('scheduled', [id]);
      if (current.calendar && current.calendar.source === get().prefs.calendar.mode) {
        putEventInView(undefined, current.calendar.eventId);
        try {
          await provider().deleteEvent(current.calendar.calendarId, current.calendar.eventId);
        } catch (error) {
          handleCalendarError(error);
        }
      }
    },

    async syncOutbox() {
      const { prefs, scheduled } = get();
      if (prefs.calendar.mode === 'google' && !loadToken()) return 0;
      const today = todayISO();
      const waiting = scheduled.filter((item) => item.status === 'planned' && item.date >= today && (!item.calendar || item.calendar.source !== prefs.calendar.mode));
      let pushed = 0;
      for (const item of waiting) {
        const { calendar: _old, ...rest } = item;
        if (await pushToCalendar(rest)) pushed += 1;
        else break;
      }
      return pushed;
    },

    async syncLogReminders() {
      const { prefs, calendar, nowMs } = get();
      if (remindersBusy || prefs.calendar.mode !== 'google' || !prefs.calendar.logReminder || !loadToken()) return;
      remindersBusy = true;
      try {
        const known = { ...prefs.calendar.logReminderEvents };
        const created: string[] = [];
        let changed = false;
        for (const target of logReminderTargets(classifyEvents(calendar.events, prefs), prefs.plan.clubDays, nowMs)) {
          const { weekday, time, startMs } = target;
          const times = { startMs, endMs: startMs + LOG_REMINDER_MIN * 60_000 };
          // Made earlier, perhaps on another phone: take that one over.
          const inCalendar = calendar.events.find((event) => event.app?.logReminder === weekday && event.seriesId);
          const current = known[weekday] ?? (inCalendar?.seriesId ? { calendarId: inCalendar.calendarId, eventId: inCalendar.seriesId, time: formatHHMM(minutesOfDay(inCalendar.startMs)) } : undefined);
          if (current) {
            if (current.time !== time) {
              try {
                await googleProvider.updateEvent(current.calendarId, current.eventId, times);
              } catch (error) {
                // Deleted in Google Calendar by hand: respect that.
                if (!(error instanceof GoogleApiError && (error.status === 404 || error.status === 410))) throw error;
              }
            }
            if (known[weekday]?.time !== time) changed = true;
            known[weekday] = { ...current, time };
            continue;
          }
          const calendarId = prefs.calendar.writeCalendarId || 'primary';
          const event = await googleProvider.createEvent(calendarId, {
            title: 'How was rowing? Log it in Hoes!',
            description: 'Open Hoes! from your Home Screen and tap how hard it was. A hard Sunday makes Tuesday lighter.',
            ...times,
            reminderMin: 0,
            weekly: true,
            free: true,
            app: { logReminder: weekday },
          });
          known[weekday] = { calendarId, eventId: event.id, time };
          changed = true;
          created.push(weekdayName(weekday));
          // Store each one right away, so a failure on the next never makes this one twice.
          await persistPrefs({ ...get().prefs, calendar: { ...get().prefs.calendar, logReminderEvents: { ...known } } });
        }
        if (changed) await persistPrefs({ ...get().prefs, calendar: { ...get().prefs.calendar, logReminderEvents: known } });
        if (created.length) toast(`Google Calendar now reminds you to log rowing on ${created.join(' and ')}.`, { tone: 'success', duration: 5000 });
      } catch (error) {
        handleCalendarError(error, true);
      } finally {
        remindersBusy = false;
      }
    },

    async setLogReminder(on) {
      const { calendar } = get().prefs;
      if (on) {
        await persistPrefs({ ...get().prefs, calendar: { ...calendar, logReminder: true } });
        await get().syncLogReminders();
        return;
      }
      if (Object.keys(calendar.logReminderEvents).length > 0) {
        try {
          for (const item of Object.values(calendar.logReminderEvents)) await googleProvider.deleteEvent(item.calendarId, item.eventId);
        } catch (error) {
          handleCalendarError(error);
          return;
        }
      }
      await persistPrefs({ ...get().prefs, calendar: { ...get().prefs.calendar, logReminder: false, logReminderEvents: {} } });
      await get().refreshCalendar({ quiet: true });
    },

    async logSession(input) {
      const { prefs } = get();
      const modalities = input.modalities ?? [input.modality];
      const session: CompletedSession = {
        id: newId('s'),
        date: input.date,
        startedAtMs: input.startedAtMs,
        durationMin: Math.max(1, Math.round(input.durationMin)),
        title: input.title,
        modality: input.modality,
        modalities,
        intensity: input.intensity,
        feel: input.feel,
        rpe: input.rpe,
        notes: input.notes?.trim() || undefined,
        templateId: input.templateId,
        scheduledId: input.scheduledId,
        planRole: input.planRole,
        erg: input.erg,
        run: input.run,
        exercises: input.exercises,
        test: input.test,
        kcal: sessionKcal(input, prefs.athlete.weightKg),
        source: input.source,
        createdAt: nowIso(),
      };
      set((state) => ({ sessions: [session, ...state.sessions].sort((a, b) => b.startedAtMs - a.startedAtMs) }));
      await store.put('sessions', [session]);

      let test: TestResult | undefined;
      if (input.test) test = await get().addTest({ date: input.date, ...input.test, sessionId: session.id });

      if (input.scheduledId) {
        const item = get().scheduled.find((entry) => entry.id === input.scheduledId);
        if (item) {
          const done: ScheduledWorkout = { ...item, status: 'done', sessionId: session.id, updatedAt: nowIso() };
          await saveScheduled(done);
          if (prefs.calendar.markDone && done.calendar && done.calendar.source === prefs.calendar.mode) {
            try {
              const draft = eventDraft(done, prefs, split(), { done: true, kcal: session.kcal });
              const event = await provider().updateEvent(done.calendar.calendarId, done.calendar.eventId, { title: draft.title, app: draft.app });
              putEventInView(event, done.calendar.eventId);
            } catch (error) {
              handleCalendarError(error, true);
            }
          }
        }
      }
      return { session, test };
    },

    async updateSession(session) {
      const next = { ...session, kcal: sessionKcal(session, get().prefs.athlete.weightKg) };
      set((state) => ({ sessions: state.sessions.map((item) => (item.id === next.id ? next : item)) }));
      await store.put('sessions', [next]);
    },

    async deleteSession(id) {
      const session = get().sessions.find((item) => item.id === id);
      set((state) => ({ sessions: state.sessions.filter((item) => item.id !== id) }));
      await store.remove('sessions', [id]);
      const linkedTest = get().tests.find((item) => item.sessionId === id);
      if (linkedTest) await get().deleteTest(linkedTest.id);
      if (session?.scheduledId) {
        const item = get().scheduled.find((entry) => entry.id === session.scheduledId);
        if (item) await saveScheduled({ ...item, status: 'planned', sessionId: undefined, updatedAt: nowIso() });
      }
    },

    async setReadiness(date, change) {
      const current = get().readiness.find((item) => item.date === date) ?? { date, poorSleep: false, ill: false, asthma: false, updatedAt: '' };
      const next: Readiness = { ...current, ...change, updatedAt: nowIso() };
      set((state) => ({ readiness: [...state.readiness.filter((item) => item.date !== date), next] }));
      await store.put('readiness', [next]);
    },

    async addTest(input) {
      const test: TestResult = {
        id: newId('t'),
        date: input.date,
        kind: input.kind,
        timeSec: input.timeSec,
        meters: input.meters,
        twoKSplitSec: twoKSplitFromTest(input.kind, input.timeSec, input.meters),
        sessionId: input.sessionId,
        createdAt: nowIso(),
      };
      set((state) => ({ tests: [...state.tests, test] }));
      await store.put('tests', [test]);
      return test;
    },

    async deleteTest(id) {
      const remaining = get().tests.filter((item) => item.id !== id);
      if (remaining.length === 0) {
        toastError('Keep at least one 2k or 30-minute result: all paces come from it.');
        return;
      }
      set({ tests: remaining });
      await store.remove('tests', [id]);
    },

    async loadSampleData() {
      const sessions = sampleHistory(todayISO(), get().prefs.athlete.weightKg);
      set((state) => ({ sessions: [...sessions, ...state.sessions].sort((a, b) => b.startedAtMs - a.startedAtMs) }));
      await store.put('sessions', sessions);
    },

    async removeSampleData() {
      const ids = get().sessions.filter((item) => item.demo).map((item) => item.id);
      set((state) => ({ sessions: state.sessions.filter((item) => !item.demo) }));
      await store.remove('sessions', ids);
    },

    exportData() {
      const state = get();
      return {
        prefs: { ...state.prefs, calendar: { ...state.prefs.calendar } },
        progression: state.progression,
        customWorkouts: state.customWorkouts,
        scheduled: state.scheduled,
        sessions: state.sessions,
        tests: state.tests,
        readiness: state.readiness,
        demoEvents: state.demoEvents,
      };
    },

    async importData(data) {
      const prefs = normalizePreferences(data.prefs);
      const clean: AppData = { ...data, prefs, calendarCache: undefined };
      await store.replaceAll(clean);
      set({
        prefs,
        progression: data.progression ?? {},
        customWorkouts: data.customWorkouts,
        scheduled: data.scheduled,
        sessions: data.sessions.sort((a, b) => b.startedAtMs - a.startedAtMs),
        tests: data.tests.length ? data.tests : [baselineTest(todayISO())],
        readiness: data.readiness,
        demoEvents: data.demoEvents,
      });
      setHapticsEnabled(prefs.haptics);
      applyTheme(prefs.theme);
      await get().refreshCalendar({ ...rangeAround(todayISO()), quiet: true });
    },

    async resetAll() {
      revokeToken(loadToken());
      clearToken();
      await store.clear();
      const today = todayISO();
      const prefs = defaultPreferences(today);
      const tests = [baselineTest(today)];
      await store.setSingleton('prefs', prefs);
      await store.put('tests', tests);
      set({
        prefs,
        progression: {},
        customWorkouts: [],
        scheduled: [],
        sessions: [],
        tests,
        readiness: [],
        demoEvents: [],
        googleSignedIn: false,
        calendar: { source: 'demo', status: 'idle', events: [], calendars: DEMO_CALENDARS, ...rangeAround(today) },
      });
      applyTheme(prefs.theme);
      await get().refreshCalendar({ ...rangeAround(today), quiet: true });
    },
  };
});

/** Applies the theme choice to the page (the inline script in index.html does it before first paint). */
export function applyTheme(theme: UserFitnessPreferences['theme']): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  try {
    localStorage.setItem('fynnfit.theme', theme);
  } catch {
    // ignore
  }
}

/** For tests: swap the storage backend. */
export function useStoreBackend(backend: DataStore): void {
  store = backend;
}
