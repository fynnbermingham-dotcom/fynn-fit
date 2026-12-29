/**
 * A small client for the Google Calendar REST API (v3). Only the calls the
 * app needs: list calendars, list events, insert, patch and delete events.
 */
import { parseISODate } from '@/domain/dates';
import type { AppEventInfo, CalendarEvent, CalendarInfo, Intensity, Modality, Weekday } from '@/domain/types';

const BASE = 'https://www.googleapis.com/calendar/v3';

export class GoogleAuthError extends Error {
  constructor(message = 'Your Google sign-in has expired.') {
    super(message);
    this.name = 'GoogleAuthError';
  }
}

export class GoogleApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'GoogleApiError';
  }
}

type Fetch = typeof fetch;

async function call<T>(fetcher: Fetch, token: string, path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetcher(`${BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new GoogleApiError('Could not reach Google Calendar. Check your connection.', 0);
  }
  if (response.status === 401) throw new GoogleAuthError();
  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => undefined)) as { error?: { message?: string } } | undefined;
  if (!response.ok) {
    const message = body?.error?.message ?? `Google Calendar answered with error ${response.status}.`;
    if (response.status === 403 && /insufficient|scope/i.test(message)) {
      throw new GoogleAuthError('Hoes! needs permission to see and add calendar events. Connect again and allow both.');
    }
    throw new GoogleApiError(message, response.status);
  }
  return body as T;
}

interface GoogleDateTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

export interface GoogleEventItem {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: GoogleDateTime;
  end?: GoogleDateTime;
  transparency?: 'opaque' | 'transparent';
  eventType?: string;
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string> };
  recurringEventId?: string;
}

const MODALITIES: readonly Modality[] = ['erg', 'calisthenics', 'home', 'club', 'run', 'other'];
const INTENSITIES: readonly Intensity[] = ['recovery', 'easy', 'moderate', 'hard', 'max'];

function appInfo(privateProps: Record<string, string> | undefined): AppEventInfo | undefined {
  if (!privateProps || privateProps.fynnFit !== '1') return undefined;
  const modality = MODALITIES.find((item) => item === privateProps.fynnModality);
  const intensity = INTENSITIES.find((item) => item === privateProps.fynnIntensity);
  const kcal = Number(privateProps.fynnKcal);
  const logReminder = Number(privateProps.fynnLogReminder);
  return {
    scheduledId: privateProps.fynnScheduledId || undefined,
    templateId: privateProps.fynnTemplateId || undefined,
    modality,
    intensity,
    done: privateProps.fynnDone === 'true',
    kcal: Number.isFinite(kcal) && kcal > 0 ? kcal : undefined,
    logReminder: Number.isInteger(logReminder) && logReminder >= 1 && logReminder <= 7 ? (logReminder as Weekday) : undefined,
  };
}

export function fromGoogleEvent(item: GoogleEventItem, calendarId: string): CalendarEvent | undefined {
  if (item.status === 'cancelled' || item.eventType === 'workingLocation') return undefined;
  const allDay = Boolean(item.start?.date && !item.start.dateTime);
  const startMs = allDay ? parseISODate(item.start?.date ?? '').getTime() : Date.parse(item.start?.dateTime ?? '');
  const endMs = allDay ? parseISODate(item.end?.date ?? '').getTime() : Date.parse(item.end?.dateTime ?? '');
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return undefined;
  const declined = item.attendees?.some((attendee) => attendee.self && attendee.responseStatus === 'declined') ?? false;
  return {
    id: item.id,
    calendarId,
    source: 'google',
    title: item.summary?.trim() || '(No title)',
    description: item.description,
    location: item.location,
    startMs,
    endMs,
    allDay,
    busy: item.transparency !== 'transparent' && !declined,
    htmlLink: item.htmlLink,
    recurring: Boolean(item.recurringEventId),
    seriesId: item.recurringEventId,
    app: appInfo(item.extendedProperties?.private),
  };
}

/** What the app writes into a calendar event. */
export interface EventDraft {
  title: string;
  description: string;
  startMs: number;
  endMs: number;
  /** Minutes before the start, or null for no reminder. */
  reminderMin: number | null;
  /** Repeat every week. */
  weekly?: boolean;
  /** Show as free time, so it never blocks anything. */
  free?: boolean;
  app: AppEventInfo;
}

export function toGoogleBody(draft: Partial<EventDraft>, timeZone: string): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (draft.title !== undefined) body.summary = draft.title;
  if (draft.description !== undefined) body.description = draft.description;
  if (draft.startMs !== undefined) body.start = { dateTime: new Date(draft.startMs).toISOString(), timeZone };
  if (draft.endMs !== undefined) body.end = { dateTime: new Date(draft.endMs).toISOString(), timeZone };
  if (draft.reminderMin !== undefined) {
    body.reminders =
      draft.reminderMin === null
        ? { useDefault: false, overrides: [] }
        : { useDefault: false, overrides: [{ method: 'popup', minutes: Math.max(0, Math.round(draft.reminderMin)) }] };
  }
  if (draft.weekly) body.recurrence = ['RRULE:FREQ=WEEKLY'];
  if (draft.free) body.transparency = 'transparent';
  if (draft.app) {
    const props: Record<string, string> = { fynnFit: '1' };
    if (draft.app.scheduledId) props.fynnScheduledId = draft.app.scheduledId;
    if (draft.app.templateId) props.fynnTemplateId = draft.app.templateId;
    if (draft.app.modality) props.fynnModality = draft.app.modality;
    if (draft.app.intensity) props.fynnIntensity = draft.app.intensity;
    props.fynnDone = draft.app.done ? 'true' : 'false';
    if (draft.app.kcal) props.fynnKcal = String(Math.round(draft.app.kcal));
    if (draft.app.logReminder) props.fynnLogReminder = String(draft.app.logReminder);
    body.extendedProperties = { private: props };
  }
  return body;
}

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Amsterdam';
  } catch {
    return 'Europe/Amsterdam';
  }
}

export class GoogleCalendarApi {
  constructor(
    private readonly getToken: () => string | undefined,
    private readonly fetcher: Fetch = (...args) => fetch(...args),
  ) {}

  private token(): string {
    const token = this.getToken();
    if (!token) throw new GoogleAuthError('Connect Google Calendar first.');
    return token;
  }

  async listCalendars(): Promise<CalendarInfo[]> {
    type Item = { id: string; summary?: string; summaryOverride?: string; primary?: boolean; accessRole?: string; backgroundColor?: string };
    const out: CalendarInfo[] = [];
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({ minAccessRole: 'freeBusyReader', maxResults: '250' });
      if (pageToken) query.set('pageToken', pageToken);
      const page = await call<{ items?: Item[]; nextPageToken?: string }>(this.fetcher, this.token(), `/users/me/calendarList?${query.toString()}`);
      for (const item of page.items ?? []) {
        const role = item.accessRole === 'owner' || item.accessRole === 'writer' || item.accessRole === 'reader' ? item.accessRole : 'freeBusyReader';
        out.push({ id: item.id, name: item.summaryOverride ?? item.summary ?? item.id, primary: Boolean(item.primary), accessRole: role, color: item.backgroundColor });
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    return out.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name));
  }

  async listEvents(calendarId: string, fromMs: number, toMs: number): Promise<CalendarEvent[]> {
    const out: CalendarEvent[] = [];
    let pageToken: string | undefined;
    let guard = 0;
    do {
      const query = new URLSearchParams({
        timeMin: new Date(fromMs).toISOString(),
        timeMax: new Date(toMs).toISOString(),
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '2500',
      });
      if (pageToken) query.set('pageToken', pageToken);
      const page = await call<{ items?: GoogleEventItem[]; nextPageToken?: string }>(
        this.fetcher,
        this.token(),
        `/calendars/${encodeURIComponent(calendarId)}/events?${query.toString()}`,
      );
      for (const item of page.items ?? []) {
        const event = fromGoogleEvent(item, calendarId);
        if (event) out.push(event);
      }
      pageToken = page.nextPageToken;
      guard += 1;
    } while (pageToken && guard < 20);
    return out;
  }

  async insertEvent(calendarId: string, draft: EventDraft): Promise<CalendarEvent> {
    const item = await call<GoogleEventItem>(this.fetcher, this.token(), `/calendars/${encodeURIComponent(calendarId)}/events`, {
      method: 'POST',
      body: JSON.stringify(toGoogleBody(draft, localTimeZone())),
    });
    const event = fromGoogleEvent(item, calendarId);
    if (!event) throw new GoogleApiError('Google Calendar did not return the new event.', 500);
    return event;
  }

  async patchEvent(calendarId: string, eventId: string, draft: Partial<EventDraft>): Promise<CalendarEvent | undefined> {
    const item = await call<GoogleEventItem>(
      this.fetcher,
      this.token(),
      `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      { method: 'PATCH', body: JSON.stringify(toGoogleBody(draft, localTimeZone())) },
    );
    return fromGoogleEvent(item, calendarId);
  }

  async deleteEvent(calendarId: string, eventId: string): Promise<void> {
    try {
      await call<void>(this.fetcher, this.token(), `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
        method: 'DELETE',
      });
    } catch (error) {
      // Already gone is fine.
      if (error instanceof GoogleApiError && (error.status === 404 || error.status === 410)) return;
      throw error;
    }
  }
}
