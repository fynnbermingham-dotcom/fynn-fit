/**
 * The demo calendar: a believable week of appointments, club rowing and one
 * workout you planned yourself, generated for any week so every feature can
 * be tried without a Google account.
 */
import { addDays, atTime, dateOfMs, isoWeekNumber, startOfWeek, weekdayOf } from '@/domain/dates';
import { seasonFor } from '@/domain/plan';
import type { CalendarEvent, CalendarInfo, ISODate } from '@/domain/types';

export const DEMO_CALENDARS: CalendarInfo[] = [
  { id: 'demo-personal', name: 'Personal (demo)', primary: true, accessRole: 'owner', color: '#6a4ce2' },
  { id: 'demo-work', name: 'Work & study (demo)', primary: false, accessRole: 'owner', color: '#257de0' },
  { id: 'demo-club', name: 'Rowing club (demo)', primary: false, accessRole: 'reader', color: '#00b894' },
];

interface DemoItem {
  title: string;
  start: string;
  end: string;
  calendarId: string;
  location?: string;
  busy?: boolean;
}

function itemsFor(date: ISODate): DemoItem[] {
  const weekday = weekdayOf(date);
  const evenWeek = isoWeekNumber(date) % 2 === 0;
  const winter = seasonFor(date) === 'winter';
  switch (weekday) {
    case 1:
      return [
        { title: 'Weekly planning', start: '09:00', end: '09:30', calendarId: 'demo-work' },
        { title: 'Project meeting', start: '13:00', end: '14:00', calendarId: 'demo-work' },
        { title: 'Study group', start: '19:30', end: '21:00', calendarId: 'demo-personal', location: 'Library' },
      ];
    case 2:
      return [
        { title: 'Team meeting', start: '10:00', end: '11:00', calendarId: 'demo-work' },
        { title: 'Dinner with family', start: '18:30', end: '19:15', calendarId: 'demo-personal' },
      ];
    case 3:
      return [
        { title: 'Lecture', start: '09:30', end: '11:00', calendarId: 'demo-work' },
        ...(evenWeek ? [{ title: 'Dentist', start: '15:00', end: '15:30', calendarId: 'demo-personal' }] : []),
        { title: 'Call with Sam', start: '20:00', end: '21:00', calendarId: 'demo-personal' },
      ];
    case 4:
      return [
        ...(evenWeek ? [{ title: 'Early meeting', start: '07:00', end: '07:45', calendarId: 'demo-work' }] : []),
        { title: 'Workshop', start: '13:30', end: '15:30', calendarId: 'demo-work' },
        { title: 'Dinner', start: '18:00', end: '18:45', calendarId: 'demo-personal' },
      ];
    case 5:
      return [
        { title: 'Lunch with colleagues', start: '12:30', end: '13:30', calendarId: 'demo-work' },
        winter
          ? { title: 'Rowing club: fitness, yoga + erg strength', start: '18:30', end: '20:00', calendarId: 'demo-club', location: 'Boathouse' }
          : { title: 'Rowing club outing', start: '18:30', end: '20:00', calendarId: 'demo-club', location: 'Boathouse' },
      ];
    case 6:
      return [
        evenWeek
          ? { title: 'Bike ride with friends', start: '09:30', end: '11:30', calendarId: 'demo-personal' }
          : { title: 'Errands', start: '10:00', end: '11:30', calendarId: 'demo-personal' },
        { title: 'Birthday party', start: '19:00', end: '23:00', calendarId: 'demo-personal' },
      ];
    default:
      return [
        { title: 'Rowing outing (club)', start: '09:30', end: '11:30', calendarId: 'demo-club', location: 'Boathouse' },
        { title: 'Family dinner', start: '17:30', end: '19:00', calendarId: 'demo-personal' },
      ];
  }
}

/** Generated demo events between two instants (whole days). */
export function demoEventsBetween(fromMs: number, toMs: number): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  const first = startOfWeek(dateOfMs(fromMs));
  const last = dateOfMs(toMs);
  for (let date = first; date <= last; date = addDays(date, 1)) {
    itemsFor(date).forEach((item, index) => {
      const startMs = atTime(date, item.start);
      const endMs = atTime(date, item.end);
      if (endMs <= fromMs || startMs >= toMs) return;
      out.push({
        id: `demo-${date}-${index}`,
        calendarId: item.calendarId,
        source: 'demo',
        title: item.title,
        location: item.location,
        startMs,
        endMs,
        allDay: false,
        busy: item.busy ?? true,
      });
    });
    if (date.endsWith('-12-25') || date.endsWith('-12-26')) {
      out.push({
        id: `demo-${date}-holiday`,
        calendarId: 'demo-personal',
        source: 'demo',
        title: date.endsWith('-12-25') ? 'Christmas Day' : 'Boxing Day',
        startMs: atTime(date, '00:00'),
        endMs: atTime(addDays(date, 1), '00:00'),
        allDay: true,
        busy: false,
      });
    }
  }
  return out;
}
