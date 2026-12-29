import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atTime } from '@/domain/dates';
import { classifyEvents } from '@/domain/classify';
import { defaultPreferences } from '@/domain/defaults';
import { logReminderTargets } from '@/domain/logReminder';
import { qualitySession, strengthEasySession } from '@/domain/plan';
import type { CalendarEvent, CompletedSession } from '@/domain/types';
import { consumeRedirect, loadToken, clearToken, shouldRetryWithPrompt } from '@/services/google/auth';
import { fromGoogleEvent, toGoogleBody, type GoogleEventItem } from '@/services/google/calendarApi';
import { GoogleCalendarProvider } from '@/services/calendar/provider';
import { sessionsToCsv, toSuiteActivities } from '@/services/share/suite';
import { MemoryStore } from '@/services/storage';
import { usePlayer } from '@/state/player';
import { useApp, useStoreBackend } from '@/state/store';

describe('Google Calendar mapping', () => {
  it('round-trips a planned workout through an event body', () => {
    const startMs = atTime('2026-12-22', '06:20');
    const body = toGoogleBody(
      {
        title: '🚣 Threshold erg',
        description: 'Warm-up …',
        startMs,
        endMs: startMs + 55 * 60_000,
        reminderMin: 30,
        app: { scheduledId: 'w1', templateId: 'plan-quality-winter-w2', modality: 'erg', intensity: 'hard', done: true, kcal: 412 },
      },
      'Europe/Amsterdam',
    );
    expect(body.reminders).toEqual({ useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] });
    const item: GoogleEventItem = {
      id: 'g1',
      summary: body.summary as string,
      start: body.start as { dateTime: string },
      end: body.end as { dateTime: string },
      extendedProperties: body.extendedProperties as { private: Record<string, string> },
    };
    const event = fromGoogleEvent(item, 'primary');
    expect(event?.startMs).toBe(startMs);
    expect(event?.app).toMatchObject({ scheduledId: 'w1', modality: 'erg', intensity: 'hard', done: true, kcal: 412 });
  });

  it('skips cancelled events and treats declined or free events as not busy', () => {
    expect(fromGoogleEvent({ id: 'x', status: 'cancelled', start: { dateTime: '2026-12-22T09:00:00+01:00' }, end: { dateTime: '2026-12-22T10:00:00+01:00' } }, 'p')).toBeUndefined();
    const declined = fromGoogleEvent(
      { id: 'y', summary: 'Meeting', start: { dateTime: '2026-12-22T09:00:00+01:00' }, end: { dateTime: '2026-12-22T10:00:00+01:00' }, attendees: [{ self: true, responseStatus: 'declined' }] },
      'p',
    );
    expect(declined?.busy).toBe(false);
    const free = fromGoogleEvent({ id: 'z', summary: 'Focus', transparency: 'transparent', start: { date: '2026-12-24' }, end: { date: '2026-12-25' } }, 'p');
    expect(free?.allDay).toBe(true);
    expect(free?.busy).toBe(false);
  });
});

describe('Google sign-in redirect', () => {
  beforeEach(() => clearToken());

  it('rejects an answer with the wrong state', () => {
    localStorage.setItem('fynnfit.google.state', JSON.stringify({ state: 'abc', at: Date.now(), silent: false }));
    const result = consumeRedirect('#access_token=t&state=other&expires_in=3600');
    expect(result).toMatchObject({ kind: 'error', error: 'state_mismatch' });
    expect(loadToken()).toBeUndefined();
  });

  it('stores the token from a valid answer', () => {
    localStorage.setItem('fynnfit.google.state', JSON.stringify({ state: 'abc', at: Date.now(), silent: true }));
    const result = consumeRedirect('#access_token=tok123&state=abc&expires_in=3599&scope=https://www.googleapis.com/auth/calendar.events');
    expect(result).toMatchObject({ kind: 'token', silent: true });
    expect(loadToken()?.accessToken).toBe('tok123');
  });

  it('falls back to the normal sign-in page only after a quick sign-in that needs the person', () => {
    localStorage.setItem('fynnfit.google.state', JSON.stringify({ state: 'q1', at: Date.now(), silent: true }));
    const quick = consumeRedirect('#error=interaction_required&state=q1');
    expect(quick).toMatchObject({ kind: 'error', error: 'interaction_required', silent: true });
    expect(shouldRetryWithPrompt(quick)).toBe(true);

    localStorage.setItem('fynnfit.google.state', JSON.stringify({ state: 'n1', at: Date.now(), silent: false }));
    const normal = consumeRedirect('#error=interaction_required&state=n1');
    expect(shouldRetryWithPrompt(normal)).toBe(false);

    localStorage.setItem('fynnfit.google.state', JSON.stringify({ state: 'q2', at: Date.now(), silent: true }));
    expect(shouldRetryWithPrompt(consumeRedirect('#error=access_denied&state=q2'))).toBe(false);
    expect(shouldRetryWithPrompt(null)).toBe(false);
  });
});

describe('workout player', () => {
  it('counts down from timestamps, and skips pauses', () => {
    const template = strengthEasySession('winter', 1, {}, 117.75);
    const t0 = Date.now();
    usePlayer.getState().start(template, 117.75, 'w9');
    const { timeline } = usePlayer.getState();
    expect(timeline.length).toBeGreaterThan(10);
    usePlayer.getState().pause(t0 + 10_000);
    usePlayer.getState().resume(t0 + 70_000);
    const result = usePlayer.getState().finish(t0 + 130_000);
    expect(result?.activeSec).toBe(70);
    expect(result?.scheduledId).toBe('w9');
  });

  it('moves past finished timed steps after the phone was locked', () => {
    const template = qualitySession('winter', 1, 117.75);
    const t0 = Date.now();
    usePlayer.getState().start(template, 117.75);
    const first = usePlayer.getState().timeline[0];
    expect(first?.durationSec).toBeGreaterThan(0);
    usePlayer.getState().catchUp(t0 + ((first?.durationSec ?? 0) + 5) * 1000);
    expect(usePlayer.getState().active?.index).toBe(1);
    usePlayer.getState().discard();
  });
});

describe('store with the demo calendar', () => {
  it('plans a workout into the demo calendar and marks it done after logging', async () => {
    useStoreBackend(new MemoryStore());
    useApp.setState({ ready: true });
    await useApp.getState().resetAll();
    const template = qualitySession('winter', 1, 117.75);
    const startMs = atTime('2030-01-08', '06:25');
    const item = await useApp.getState().scheduleWorkout({ template, startMs, endMs: startMs + template.durationMin * 60_000, reminderMin: 30 });
    expect(item.calendar?.source).toBe('demo');
    const event = useApp.getState().demoEvents.find((entry) => entry.id === item.calendar?.eventId);
    expect(event?.app?.scheduledId).toBe(item.id);
    expect(event?.title).toContain('Threshold erg');

    const outcome = await useApp.getState().logSession({
      title: template.title,
      date: '2030-01-08',
      startedAtMs: startMs,
      durationMin: 50,
      modality: 'erg',
      intensity: 'hard',
      scheduledId: item.id,
      planRole: 'quality',
      source: 'timer',
    });
    expect(outcome.session.kcal).toBeGreaterThan(300);
    expect(useApp.getState().scheduled.find((entry) => entry.id === item.id)?.status).toBe('done');
    const updated = useApp.getState().demoEvents.find((entry) => entry.id === item.calendar?.eventId);
    expect(updated?.title.startsWith('✓')).toBe(true);
    expect(updated?.app?.done).toBe(true);
  });
});

describe('sharing with the suite', () => {
  const session = (partial: Partial<CompletedSession>): CompletedSession => ({
    id: 's1',
    date: '2026-12-15',
    startedAtMs: atTime('2026-12-15', '06:25'),
    durationMin: 45,
    title: 'Threshold erg',
    modality: 'erg',
    modalities: ['erg'],
    intensity: 'hard',
    kcal: 380,
    source: 'timer',
    createdAt: '2026-12-15T07:15:00Z',
    ...partial,
  });

  it('exports activities without sample data', () => {
    const activities = toSuiteActivities([session({}), session({ id: 's2', demo: true })]);
    expect(activities).toHaveLength(1);
    expect(activities[0]).toMatchObject({ date: '2026-12-15', minutes: 45, kcal: 380 });
  });

  it('writes a semicolon CSV with quoted notes', () => {
    const csv = sessionsToCsv([session({ notes: 'Felt good; strong finish' })]);
    const [header, row] = csv.split('\n');
    expect(header?.split(';')).toContain('kcal (estimate)');
    expect(row).toContain('"Felt good; strong finish"');
    expect(row?.startsWith('2026-12-15;06:25;Threshold erg;erg;hard;45')).toBe(true);
  });
});

describe('the weekly log reminder', () => {
  const PREFS = defaultPreferences('2026-12-29');
  const NOW = atTime('2026-12-29', '08:00');
  const event = (id: string, title: string, date: string, from: string, to: string): CalendarEvent => ({
    ...(fromGoogleEvent({ id, summary: title, start: { dateTime: new Date(atTime(date, from)).toISOString() }, end: { dateTime: new Date(atTime(date, to)).toISOString() } }, 'cal') as CalendarEvent),
  });
  const friday = event('f', 'Rowing', '2027-01-01', '18:30', '20:00');
  const sunday = event('s', 'Rowing', '2027-01-03', '10:00', '11:30');

  beforeEach(() => {
    useStoreBackend(new MemoryStore());
    localStorage.setItem('fynnfit.google.token', JSON.stringify({ accessToken: 't', expiresAt: Date.now() + 3_000_000, scope: '' }));
    useApp.setState((state) => ({
      nowMs: NOW,
      prefs: { ...PREFS, calendar: { ...PREFS.calendar, mode: 'google', logReminderEvents: {} } },
      calendar: { ...state.calendar, events: [friday, sunday] },
    }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    clearToken();
  });

  it('starts when the last club session of the day ends, and skips past and other events', () => {
    const events = classifyEvents([event('old', 'Rowing', '2026-12-27', '10:00', '11:30'), friday, sunday, event('d', 'Dentist', '2027-01-01', '20:30', '21:00')], PREFS);
    expect(logReminderTargets(events, [5, 7], NOW)).toEqual([
      { weekday: 5, date: '2027-01-01', time: '20:00', startMs: friday.endMs },
      { weekday: 7, date: '2027-01-03', time: '11:30', startMs: sunday.endMs },
    ]);
  });

  it('is a weekly event at the end time that does not block the calendar', () => {
    const body = toGoogleBody({ title: 'Log', startMs: friday.endMs, endMs: friday.endMs + 600_000, reminderMin: 0, weekly: true, free: true, app: { logReminder: 5 } }, 'Europe/Amsterdam');
    expect(body).toMatchObject({
      recurrence: ['RRULE:FREQ=WEEKLY'],
      transparency: 'transparent',
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
      extendedProperties: { private: { fynnLogReminder: '5' } },
    });
  });

  it('is made once per club day, moves with the session, and stays away when deleted by hand', async () => {
    const create = vi.spyOn(GoogleCalendarProvider.prototype, 'createEvent').mockImplementation(async (calendarId, draft) => ({ ...friday, id: `r${draft.app?.logReminder}`, calendarId }));
    const update = vi.spyOn(GoogleCalendarProvider.prototype, 'updateEvent').mockResolvedValue(friday);
    await useApp.getState().syncLogReminders();
    await useApp.getState().syncLogReminders();
    expect(create).toHaveBeenCalledTimes(2);
    expect(update).not.toHaveBeenCalled();
    expect(useApp.getState().prefs.calendar.logReminderEvents[5]).toMatchObject({ eventId: 'r5', time: '20:00' });

    const later = event('f', 'Rowing', '2027-01-01', '19:00', '20:30');
    useApp.setState((state) => ({ calendar: { ...state.calendar, events: [later, sunday] } }));
    await useApp.getState().syncLogReminders();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith('primary', 'r5', { startMs: later.endMs, endMs: later.endMs + 600_000 });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('is removed from the calendar when switched off', async () => {
    vi.spyOn(GoogleCalendarProvider.prototype, 'createEvent').mockImplementation(async (calendarId, draft) => ({ ...friday, id: `r${draft.app?.logReminder}`, calendarId }));
    const remove = vi.spyOn(GoogleCalendarProvider.prototype, 'deleteEvent').mockResolvedValue(undefined);
    vi.spyOn(GoogleCalendarProvider.prototype, 'listEvents').mockResolvedValue([]);
    await useApp.getState().syncLogReminders();
    await useApp.getState().setLogReminder(false);
    expect(remove).toHaveBeenCalledTimes(2);
    expect(useApp.getState().prefs.calendar).toMatchObject({ logReminder: false, logReminderEvents: {} });
  });
});
