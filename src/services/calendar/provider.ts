/**
 * One interface for both calendars: the demo sandbox and Google Calendar.
 * The app store only talks to a `CalendarProvider`.
 */
import { DEMO_CALENDARS, demoEventsBetween } from '@/data/demoCalendar';
import { newId } from '@/domain/ids';
import type { CalendarEvent, CalendarInfo, CalendarSource } from '@/domain/types';
import { GoogleCalendarApi, type EventDraft } from '@/services/google/calendarApi';

export type { EventDraft } from '@/services/google/calendarApi';

export interface CalendarProvider {
  readonly source: CalendarSource;
  listCalendars(): Promise<CalendarInfo[]>;
  listEvents(calendarIds: readonly string[], fromMs: number, toMs: number): Promise<CalendarEvent[]>;
  createEvent(calendarId: string, draft: EventDraft): Promise<CalendarEvent>;
  updateEvent(calendarId: string, eventId: string, draft: Partial<EventDraft>): Promise<CalendarEvent | undefined>;
  deleteEvent(calendarId: string, eventId: string): Promise<void>;
}

export interface DemoEventStore {
  list(): readonly CalendarEvent[];
  save(event: CalendarEvent): Promise<void>;
  remove(id: string): Promise<void>;
}

/** The sandbox: generated sample events plus the workouts you add. */
export class DemoCalendarProvider implements CalendarProvider {
  readonly source = 'demo' as const;

  constructor(private readonly store: DemoEventStore) {}

  listCalendars(): Promise<CalendarInfo[]> {
    return Promise.resolve(DEMO_CALENDARS);
  }

  listEvents(_calendarIds: readonly string[], fromMs: number, toMs: number): Promise<CalendarEvent[]> {
    const own = this.store.list().filter((event) => event.endMs > fromMs && event.startMs < toMs);
    return Promise.resolve([...demoEventsBetween(fromMs, toMs), ...own]);
  }

  async createEvent(calendarId: string, draft: EventDraft): Promise<CalendarEvent> {
    const event: CalendarEvent = {
      id: newId('demo'),
      calendarId,
      source: 'demo',
      title: draft.title,
      description: draft.description,
      startMs: draft.startMs,
      endMs: draft.endMs,
      allDay: false,
      busy: true,
      app: draft.app,
    };
    await this.store.save(event);
    return event;
  }

  async updateEvent(_calendarId: string, eventId: string, draft: Partial<EventDraft>): Promise<CalendarEvent | undefined> {
    const current = this.store.list().find((event) => event.id === eventId);
    if (!current) return undefined;
    const next: CalendarEvent = {
      ...current,
      title: draft.title ?? current.title,
      description: draft.description ?? current.description,
      startMs: draft.startMs ?? current.startMs,
      endMs: draft.endMs ?? current.endMs,
      app: draft.app ?? current.app,
    };
    await this.store.save(next);
    return next;
  }

  deleteEvent(_calendarId: string, eventId: string): Promise<void> {
    return this.store.remove(eventId);
  }
}

/** Google Calendar through the REST API. */
export class GoogleCalendarProvider implements CalendarProvider {
  readonly source = 'google' as const;
  private readonly api: GoogleCalendarApi;

  constructor(getToken: () => string | undefined, fetcher?: typeof fetch) {
    this.api = new GoogleCalendarApi(getToken, fetcher);
  }

  listCalendars(): Promise<CalendarInfo[]> {
    return this.api.listCalendars();
  }

  async listEvents(calendarIds: readonly string[], fromMs: number, toMs: number): Promise<CalendarEvent[]> {
    const lists = await Promise.all(calendarIds.map((id) => this.api.listEvents(id, fromMs, toMs)));
    // The same meeting can sit in two calendars: keep it once.
    const seen = new Set<string>();
    const out: CalendarEvent[] = [];
    for (const event of lists.flat()) {
      const key = `${event.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(event);
    }
    return out;
  }

  createEvent(calendarId: string, draft: EventDraft): Promise<CalendarEvent> {
    return this.api.insertEvent(calendarId, draft);
  }

  updateEvent(calendarId: string, eventId: string, draft: Partial<EventDraft>): Promise<CalendarEvent | undefined> {
    return this.api.patchEvent(calendarId, eventId, draft);
  }

  deleteEvent(calendarId: string, eventId: string): Promise<void> {
    return this.api.deleteEvent(calendarId, eventId);
  }
}
