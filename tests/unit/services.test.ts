import { beforeEach, describe, expect, it } from 'vitest';
import { atTime } from '@/domain/dates';
import { qualitySession, strengthEasySession } from '@/domain/plan';
import type { CompletedSession } from '@/domain/types';
import { consumeRedirect, loadToken, clearToken, shouldRetryWithPrompt } from '@/services/google/auth';
import { fromGoogleEvent, toGoogleBody, type GoogleEventItem } from '@/services/google/calendarApi';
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
  it('counts down from timestamps, skips pauses and collects reps', () => {
    const template = strengthEasySession('winter', 1, {}, 117.75);
    const t0 = Date.now();
    usePlayer.getState().start(template, 117.75, {}, 'w9');
    const { timeline } = usePlayer.getState();
    expect(timeline.length).toBeGreaterThan(10);
    // Mark the first strength exercise at the top of its range in every round.
    const pushSteps = timeline.filter((step) => step.step.exerciseId === 'push');
    for (const step of pushSteps) usePlayer.getState().setReps(step.index, 20);
    usePlayer.getState().pause(t0 + 10_000);
    usePlayer.getState().resume(t0 + 70_000);
    const result = usePlayer.getState().finish(t0 + 130_000);
    expect(result?.activeSec).toBe(70);
    expect(result?.scheduledId).toBe('w9');
    const push = result?.exercises.find((item) => item.exerciseId === 'push');
    expect(push?.rounds).toEqual(pushSteps.map(() => 20));
    expect(push?.topOfRange).toBe(true);
  });

  it('moves past finished timed steps after the phone was locked', () => {
    const template = qualitySession('winter', 1, 117.75);
    const t0 = Date.now();
    usePlayer.getState().start(template, 117.75, {});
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
      exercises: [{ exerciseId: 'push', name: 'Push-ups', level: 0, rounds: [20, 20, 20], target: '15-20', topOfRange: true }],
    });
    expect(outcome.session.kcal).toBeGreaterThan(300);
    expect(outcome.levelUps.map((level) => level.ladderId)).toEqual(['push']);
    expect(useApp.getState().progression.push).toBe(1);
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
