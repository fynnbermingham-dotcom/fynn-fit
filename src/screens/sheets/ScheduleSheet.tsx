/**
 * Pick a time for a workout (or move a planned one). Shows the free slots of
 * the chosen day and warns about overlaps, tight buffers and late meals.
 */
import { useMemo, useState } from 'react';
import {
  addDays,
  atTime,
  ceilToMinutes,
  dateOfMs,
  formatDayLong,
  formatHHMM,
  formatTime,
  formatTimeRange,
  isISODate,
  minutesOfDay,
  parseHHMM,
  relativeDayLabel,
  todayISO,
} from '@/domain/dates';
import type { Recommendation } from '@/domain/recommend';
import { conflictsWith, findFreeSlots, mealTooClose, placeInSlot, tightNeighbours, windowsForDate } from '@/domain/slots';
import type { ClassifiedEvent, DayPart, UserFitnessPreferences, WorkoutTemplate } from '@/domain/types';
import { addToCalendar } from '@/state/actions';
import { navigate } from '@/state/router';
import { useClassifiedEvents } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { Banner, FieldRow, Group, Stepper } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/overlay';
import { WorkoutMeta } from '@/ui/workout';

const MINUTE = 60_000;

export const REMINDER_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'None' },
  { value: 0, label: 'At the start' },
  { value: 5, label: '5 min before' },
  { value: 10, label: '10 min before' },
  { value: 15, label: '15 min before' },
  { value: 30, label: '30 min before' },
  { value: 60, label: '1 hour before' },
  { value: 120, label: '2 hours before' },
  { value: 720, label: 'The evening before (12 h)' },
];

export function ReminderSelect({ value, onChange, id }: { value: number | null; onChange(value: number | null): void; id?: string }) {
  const known = REMINDER_OPTIONS.some((option) => option.value === value);
  return (
    <select
      id={id}
      className="select"
      value={value === null ? 'none' : String(value)}
      onChange={(event) => onChange(event.target.value === 'none' ? null : Number(event.target.value))}
    >
      {REMINDER_OPTIONS.map((option) => (
        <option key={option.label} value={option.value === null ? 'none' : String(option.value)}>
          {option.label}
        </option>
      ))}
      {!known && value !== null ? <option value={String(value)}>{value} min before</option> : null}
    </select>
  );
}

function preferredMinutes(prefs: UserFitnessPreferences, part: DayPart): number | undefined {
  if (part === 'morning') return parseHHMM(prefs.preferredMorningStart);
  if (part === 'evening') return parseHHMM(prefs.preferredEveningStart);
  return undefined;
}

/** The first free slot from now on where the workout fits. */
function firstFreeStart(template: WorkoutTemplate, prefs: UserFitnessPreferences, events: readonly ClassifiedEvent[], nowMs: number): number {
  const today = todayISO(nowMs);
  for (let offset = 0; offset < 8; offset += 1) {
    const date = addDays(today, offset);
    for (const slot of findFreeSlots(events, date, prefs, offset === 0 ? nowMs : undefined)) {
      const placed = placeInSlot(slot, template.durationMin, preferredMinutes(prefs, slot.part));
      if (placed) return placed.start;
    }
  }
  return ceilToMinutes(nowMs + 60 * MINUTE, 15);
}

export interface ScheduleSheetProps {
  template: WorkoutTemplate;
  startMs?: number;
  scheduledId?: string;
  recommendation?: Recommendation;
}

export function ScheduleSheet({ template, startMs, scheduledId, recommendation }: ScheduleSheetProps) {
  const prefs = useApp((state) => state.prefs);
  const nowMs = useApp((state) => state.nowMs);
  const existing = useApp((state) => state.scheduled.find((item) => item.id === scheduledId));
  const googleSignedIn = useApp((state) => state.googleSignedIn);
  const rescheduleWorkout = useApp((state) => state.rescheduleWorkout);
  const allEvents = useClassifiedEvents();

  // The workout's own calendar event must not count as a conflict when moving it.
  const ownEventIds = useMemo(
    () => allEvents.filter((event) => (scheduledId && event.app?.scheduledId === scheduledId) || event.id === existing?.calendar?.eventId).map((event) => event.id),
    [allEvents, scheduledId, existing],
  );
  const events = useMemo(() => allEvents.filter((event) => !ownEventIds.includes(event.id)), [allEvents, ownEventIds]);

  const initialStart = useMemo(
    () => existing?.startMs ?? recommendation?.startMs ?? startMs ?? firstFreeStart(template, prefs, events, nowMs),
    // Only on first render: later changes come from the inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [date, setDate] = useState(dateOfMs(initialStart));
  const [time, setTime] = useState(formatHHMM(minutesOfDay(initialStart)));
  const [duration, setDuration] = useState<number | undefined>(existing ? Math.round((existing.endMs - existing.startMs) / MINUTE) : template.durationMin);
  const [reminder, setReminder] = useState<number | null>(existing ? existing.reminderMin : prefs.calendar.reminderMin);
  const [busy, setBusy] = useState(false);

  const validTime = /^\d{1,2}:\d{2}$/.test(time) && isISODate(date);
  const minutes = Math.max(5, Math.round(duration ?? template.durationMin));
  const start = validTime ? atTime(date, time) : NaN;
  const end = start + minutes * MINUTE;

  const slots = useMemo(() => (isISODate(date) ? findFreeSlots(events, date, prefs, date === todayISO(nowMs) ? nowMs : undefined) : []), [events, date, prefs, nowMs]);

  const checks = useMemo(() => {
    if (!Number.isFinite(start)) return { conflicts: [], tight: [], meal: undefined, outside: false, past: false };
    const interval = { start, end };
    const hard = template.intensity === 'hard' || template.intensity === 'max';
    const windows = windowsForDate(prefs, date);
    return {
      conflicts: conflictsWith(events, interval),
      tight: tightNeighbours(events, interval, prefs),
      meal: hard ? mealTooClose(events, start, prefs.mealGapMin) : undefined,
      outside: !windows.some((span) => start >= span.start && end <= span.end),
      past: start < nowMs - 5 * MINUTE,
    };
  }, [start, end, events, prefs, date, template.intensity, nowMs]);

  const save = async () => {
    if (!Number.isFinite(start) || busy) return;
    setBusy(true);
    try {
      const timed = { ...template, durationMin: minutes };
      if (existing) {
        await rescheduleWorkout(existing.id, { startMs: start, endMs: end, reminderMin: reminder });
        toast(`Moved to ${relativeDayLabel(dateOfMs(start)).toLowerCase()} ${formatTime(start)}.`, { tone: 'success' });
      } else {
        await addToCalendar({ template: timed, startMs: start, endMs: end }, { reminderMin: reminder });
      }
      navigate.back();
    } finally {
      setBusy(false);
    }
  };

  const signedOut = prefs.calendar.mode === 'google' && !googleSignedIn;

  return (
    <Sheet
      title={existing ? 'Move workout' : 'Plan workout'}
      footer={
        <button type="button" className="btn btn--primary" onClick={() => void save()} disabled={!validTime || busy || checks.past}>
          <Icon name={existing ? 'calendar' : 'plus'} size={18} strokeWidth={2.4} />
          {existing ? 'Move' : prefs.calendar.mode === 'google' ? 'Add to Google Calendar' : 'Add to calendar'}
        </button>
      }
    >
      <div className="stack">
        <section className="card flex flex-col gap-2">
          <h3 className="text-[19px] font-bold leading-tight">{template.title}</h3>
          <p className="text-[15px] text-ink-2">{template.summary}</p>
          <WorkoutMeta template={{ ...template, durationMin: minutes }} />
        </section>

        <Group title="When">
          <FieldRow label="Date" htmlFor="schedule-date">
            <input id="schedule-date" className="field-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </FieldRow>
          <FieldRow label="Start" htmlFor="schedule-time">
            <input id="schedule-time" className="field-input" type="time" step={300} value={time} onChange={(event) => setTime(event.target.value)} />
          </FieldRow>
          <div className="row">
            <span className="field__label">Duration</span>
            <span className="ml-auto w-[150px]">
              <Stepper value={duration} onChange={setDuration} step={5} label="minutes" min={5} />
            </span>
          </div>
          <FieldRow label="Reminder" htmlFor="schedule-reminder">
            <ReminderSelect id="schedule-reminder" value={reminder} onChange={setReminder} />
          </FieldRow>
        </Group>

        {validTime ? (
          <p className="px-1 text-[15px] text-ink-2">
            {formatDayLong(date, nowMs)}, {formatTimeRange(start, end)}
          </p>
        ) : null}

        {checks.past ? <Banner tone="warning" title="This time has passed">Pick a later time, or log the workout as done instead.</Banner> : null}
        {checks.conflicts.length ? (
          <Banner tone="warning" title="Overlaps with your calendar">
            {checks.conflicts.map((event) => `“${event.title}” (${formatTimeRange(event.startMs, event.endMs)})`).join(', ')}
          </Banner>
        ) : null}
        {!checks.conflicts.length && checks.tight.length ? (
          <Banner tone="info" title="Little buffer">
            Close to {checks.tight.map((event) => `“${event.title}”`).join(' and ')}. You asked for {prefs.bufferBeforeMin} min before and {prefs.bufferAfterMin} min after appointments.
          </Banner>
        ) : null}
        {checks.meal ? (
          <Banner tone="warning" title="Soon after a meal">
            “{checks.meal.title}” ends less than {Math.round(prefs.mealGapMin / 60)} h before. Hard work goes better with some room after a big meal.
          </Banner>
        ) : null}
        {checks.outside && !checks.conflicts.length && !checks.past ? (
          <p className="hint px-1">Outside your training windows. That is fine; recommendations just won’t use this time by themselves.</p>
        ) : null}

        <section>
          <h3 className="group__title">Free time on this day</h3>
          {slots.length ? (
            <div className="chips chips--wrap">
              {slots.map((slot) => {
                const placed = placeInSlot(slot, minutes, preferredMinutes(prefs, slot.part));
                const fits = Boolean(placed);
                return (
                  <button
                    key={slot.id}
                    type="button"
                    className="chip"
                    style={fits ? { color: 'var(--good)' } : { opacity: 0.55 }}
                    onClick={() => {
                      const target = placed ?? { start: slot.startMs };
                      setTime(formatHHMM(minutesOfDay(target.start)));
                    }}
                  >
                    {formatTimeRange(slot.startMs, slot.endMs)} · {slot.minutes} min
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="hint px-1">No free time inside your training windows on this day.</p>
          )}
        </section>

        {signedOut ? (
          <p className="hint px-1">You are signed out of Google. The workout is saved here and goes into your calendar when you refresh the connection.</p>
        ) : null}
      </div>
    </Sheet>
  );
}
