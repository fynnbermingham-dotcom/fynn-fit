import { useEffect, useMemo, useState } from 'react';
import {
  addDays,
  dateOfMs,
  daysBetween,
  formatDayLong,
  formatTime,
  formatTimeRange,
  parseISODate,
  relativeDayLabel,
  startOfWeek,
  todayISO,
  weekDays,
  weekdayOf,
  weekdayShort,
} from '@/domain/dates';
import { cycleWeekLabel, SEASON_LABEL } from '@/domain/plan';
import type { Recommendation } from '@/domain/recommend';
import type { ClassifiedEvent, ISODate, ScheduledWorkout, TimeSlot } from '@/domain/types';
import { haptic } from '@/services/haptics';
import { usePlayer } from '@/state/player';
import { navigate, useRouter } from '@/state/router';
import { useClassifiedEvents, useCycle, useDayRecommendations } from '@/state/selectors';
import { useApp } from '@/state/store';
import { addToCalendar } from '@/state/actions';
import { toast } from '@/state/toast';
import { useUi } from '@/state/ui';
import { ModalityIcon } from '@/ui/badges';
import { Banner, Spinner } from '@/ui/controls';
import { formatKm, MODALITY_COLOR } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { RecommendationCard, SuggestionRow, WorkoutMeta } from '@/ui/workout';

const DISMISSED_KEY = 'fynnfit.checkin.dismissed';

function dismissedCheckIns(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

function WeekStrip({ date, onSelect }: { date: ISODate; onSelect(date: ISODate): void }) {
  const monday = startOfWeek(date);
  const today = todayISO(useApp((state) => state.nowMs));
  const sessions = useApp((state) => state.sessions);
  const scheduled = useApp((state) => state.scheduled);
  return (
    <div className="flex items-center gap-1">
      <button type="button" className="icon-btn" aria-label="Previous week" onClick={() => onSelect(addDays(date, -7))}>
        <Icon name="chevron-left" size={20} strokeWidth={2.4} />
      </button>
      <div className="grid flex-1 grid-cols-7 gap-1">
        {weekDays(monday).map((day) => {
          const selected = day === date;
          const done = sessions.some((session) => session.date === day);
          const planned = !done && scheduled.some((item) => item.date === day && item.status === 'planned');
          return (
            <button
              key={day}
              type="button"
              onClick={() => onSelect(day)}
              aria-pressed={selected}
              aria-label={formatDayLong(day)}
              className="flex flex-col items-center gap-0.5 py-1"
            >
              <span className="text-[11px] font-semibold uppercase text-ink-3">{weekdayShort(weekdayOf(day)).slice(0, 2)}</span>
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-full text-[17px] font-semibold tabular-nums ${
                  selected ? 'bg-tint text-on-tint' : day === today ? 'text-tint-text' : 'text-ink'
                }`}
              >
                {parseISODate(day).getDate()}
              </span>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: done ? 'var(--good)' : planned ? 'var(--tint)' : 'transparent' }} />
            </button>
          );
        })}
      </div>
      <button type="button" className="icon-btn" aria-label="Next week" onClick={() => onSelect(addDays(date, 7))}>
        <Icon name="chevron-right" size={20} strokeWidth={2.4} />
      </button>
    </div>
  );
}

function ResumeBanner() {
  const active = usePlayer((state) => state.active);
  const playerOpen = useRouter((state) => state.overlays.some((overlay) => !overlay.closing && overlay.kind === 'page' && overlay.route.name === 'player'));
  if (!active || playerOpen) return null;
  return (
    <Banner
      tone="info"
      title="Workout in progress"
      action={
        <button type="button" className="btn btn--primary btn--small" onClick={() => navigate.push({ name: 'player', template: active.template, scheduledId: active.scheduledId })}>
          <Icon name="play" size={16} filled />
          Resume
        </button>
      }
    >
      “{active.template.title}” is still running.
    </Banner>
  );
}

function CalendarStatusBanner() {
  const mode = useApp((state) => state.prefs.calendar.mode);
  const calendar = useApp((state) => state.calendar);
  const hint = useApp((state) => state.prefs.calendar.accountHint);
  const connectGoogle = useApp((state) => state.connectGoogle);
  const refresh = useApp((state) => state.refreshCalendar);
  if (mode === 'demo') {
    return (
      <Banner tone="demo" title="Demo calendar">
        Sample appointments and club sessions, so you can try everything. Connect your Google Calendar in{' '}
        <button type="button" className="font-semibold text-tint-text" onClick={() => navigate.push({ name: 'calendarSettings' })}>
          Settings
        </button>
        .
      </Banner>
    );
  }
  if (calendar.status === 'signed-out') {
    return (
      <Banner
        tone="warning"
        title="Calendar needs a refresh"
        action={
          <button type="button" className="btn btn--tinted btn--small" onClick={() => connectGoogle({ silent: Boolean(hint) })}>
            Refresh from Google
          </button>
        }
      >
        {calendar.syncedAt ? `Showing your calendar as of ${formatTime(calendar.syncedAt)} on ${relativeDayLabel(dateOfMs(calendar.syncedAt)).toLowerCase()}.` : 'Sign in to Google to see your appointments.'}{' '}
        Google keeps the connection for one hour at a time.
      </Banner>
    );
  }
  if (calendar.status === 'error') {
    return (
      <Banner
        tone="error"
        title="Could not load your calendar"
        action={
          <button type="button" className="btn btn--tinted btn--small" onClick={() => void refresh()}>
            Try again
          </button>
        }
      >
        {calendar.error}
      </Banner>
    );
  }
  return null;
}

function ReadinessCard({ date }: { date: ISODate }) {
  const entry = useApp((state) => state.readiness.find((item) => item.date === date));
  const setReadiness = useApp((state) => state.setReadiness);
  const options = [
    { key: 'poorSleep', label: 'Slept badly' },
    { key: 'asthma', label: 'Asthma symptoms' },
    { key: 'ill', label: 'Feeling ill' },
  ] as const;
  return (
    <section className="card">
      <div className="card__head">
        <span className="card__title">How do you feel this morning?</span>
        <span className="card__meta">Tap what applies</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = Boolean(entry?.[option.key]);
          return (
            <button
              key={option.key}
              type="button"
              aria-pressed={on}
              onClick={() => {
                haptic('tap');
                void setReadiness(date, { [option.key]: !on });
              }}
              className={`rounded-full px-3.5 py-2 text-[15px] font-medium ${on ? 'bg-warning text-black' : 'bg-fill text-ink'}`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[13px] text-ink-2">
        {entry && (entry.poorSleep || entry.asthma || entry.ill)
          ? 'Thanks. Today becomes an easy session; the hard set waits for next week.'
          : 'All good? Then leave these off and train as planned.'}
      </p>
    </section>
  );
}

function ClubCheckIn() {
  const events = useClassifiedEvents();
  const sessions = useApp((state) => state.sessions);
  const nowMs = useApp((state) => state.nowMs);
  const [dismissed, setDismissed] = useState(dismissedCheckIns);
  const event = useMemo(
    () =>
      events
        .filter((item) => item.kind === 'club' && item.endMs < nowMs && nowMs - item.endMs < 3 * 86_400_000)
        .filter((item) => !sessions.some((session) => session.date === dateOfMs(item.startMs) && session.modality === 'club'))
        .filter((item) => !dismissed.includes(item.id))
        .at(-1),
    [events, sessions, nowMs, dismissed],
  );
  if (!event) return null;
  const day = relativeDayLabel(dateOfMs(event.startMs)).toLowerCase();
  return (
    <section className="card">
      <div className="card__title">How hard was “{event.title}” {day.startsWith('yesterday') ? 'yesterday' : `on ${day}`}?</div>
      <p className="mt-1 text-[13px] text-ink-2">A hard Sunday makes Tuesday lighter. One tap logs it.</p>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {(['easy', 'moderate', 'hard', 'race'] as const).map((feel) => (
          <button
            key={feel}
            type="button"
            className="btn btn--tinted btn--small !w-full !px-1 capitalize"
            onClick={() => {
              haptic('success');
              void useApp
                .getState()
                .logSession({
                  title: event.title,
                  date: dateOfMs(event.startMs),
                  startedAtMs: event.startMs,
                  durationMin: Math.round((event.endMs - event.startMs) / 60_000),
                  modality: 'club',
                  intensity: feel === 'race' ? 'max' : feel,
                  feel,
                  source: 'check-in',
                })
                .then(() => toast('Club session logged.', { tone: 'success' }));
            }}
          >
            {feel}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="link mt-1"
        onClick={() => {
          const next = [...dismissed, event.id].slice(-40);
          localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
          setDismissed(next);
        }}
      >
        I didn’t go
      </button>
    </section>
  );
}

function ScheduledCard({ item }: { item: ScheduledWorkout }) {
  const done = item.status === 'done';
  return (
    <article className="card flex flex-col gap-3">
      <div className="text-[13px] font-semibold uppercase tracking-wide" style={{ color: done ? 'var(--good)' : 'var(--tint-text)' }}>
        {done ? 'Done' : 'Planned'} · {formatTimeRange(item.startMs, item.endMs)}
        {item.calendar ? ` · in ${item.calendar.source === 'google' ? 'Google Calendar' : 'demo calendar'}` : ' · not in your calendar yet'}
      </div>
      <button type="button" className="flex flex-col gap-2 text-left" onClick={() => navigate.push({ name: 'workout', template: item.template, date: item.date, scheduledId: item.id })}>
        <h3 className="text-[20px] font-bold leading-tight">{item.template.title}</h3>
        <p className="text-[15px] text-ink-2">{item.template.summary}</p>
        <WorkoutMeta template={item.template} />
      </button>
      {!done ? (
        <div className="btn-row">
          <button type="button" className="btn btn--primary" onClick={() => navigate.push({ name: 'player', template: item.template, scheduledId: item.id })}>
            <Icon name="play" size={18} filled />
            Start workout
          </button>
          <button type="button" className="btn btn--tinted btn--inline" aria-label="More options" onClick={() => navigate.sheet({ name: 'scheduled', scheduledId: item.id })}>
            <Icon name="more" size={20} />
          </button>
        </div>
      ) : null}
    </article>
  );
}

function PlanSection({ date }: { date: ISODate }) {
  const day = useDayRecommendations(date);
  const [busy, setBusy] = useState(false);
  const sessions = useApp((state) => state.sessions);
  const planEnabled = useApp((state) => state.prefs.plan.enabled);
  const { plan, status, primary, alternatives, existing } = day;

  const add = async (recommendation: Recommendation) => {
    setBusy(true);
    try {
      await addToCalendar(recommendation);
    } finally {
      setBusy(false);
    }
  };

  const notes = plan.notes.filter((note) => note.rule !== 'evening-meal' || (primary?.slot.part ?? 'morning') === 'evening');

  let body: React.ReactNode = null;
  if (status === 'todo' && primary) {
    body = (
      <RecommendationCard
        recommendation={primary}
        title={primary.kind === 'plan' ? (plan.role === 'quality' ? 'Your quality session' : plan.role === 'strength-easy' ? 'Strength + easy erg' : 'Recommended') : 'Recommended'}
        busy={busy}
        onAdd={() => void add(primary)}
        onAdjust={() => navigate.sheet({ name: 'schedule', template: primary.template, startMs: primary.startMs, recommendation: primary })}
        onOpen={() => navigate.push({ name: 'workout', template: primary.template, date })}
        onStart={date === todayISO() ? () => navigate.push({ name: 'player', template: primary.template }) : undefined}
      />
    );
  } else if ((status === 'planned' || status === 'done') && existing.scheduled) {
    body = <ScheduledCard item={existing.scheduled} />;
  } else if (status === 'planned' && existing.event) {
    body = (
      <Banner tone="success" title="Already in your calendar">
        “{existing.event.title}” at {formatTimeRange(existing.event.startMs, existing.event.endMs)} counts as today’s session.
      </Banner>
    );
  } else if (status === 'done' && existing.session) {
    const session = existing.session;
    body = (
      <button type="button" className="card flex items-center gap-3 text-left" onClick={() => navigate.push({ name: 'session', sessionId: session.id })}>
        <Icon name="check-circle" size={28} className="text-good" />
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-semibold">Done: {session.title}</span>
          <span className="block text-[13px] text-ink-2">
            {session.durationMin} min{session.rpe ? ` · effort ${session.rpe}/10` : ''}
            {session.erg?.meters ? ` · ${session.erg.meters} m` : ''}
            {session.run?.meters ? ` · ${formatKm(session.run.meters)}` : ''}
          </span>
        </span>
        <Icon name="chevron-right" size={16} className="text-ink-3" strokeWidth={2.4} />
      </button>
    );
  } else if (status === 'no-time') {
    body = <Banner tone="warning" title="No time for the plan session">{day.message}</Banner>;
  } else if (status === 'club') {
    body = (
      <section className="card flex items-center gap-3">
        <ModalityIcon modality="club" size={40} />
        <div>
          <div className="text-[17px] font-semibold">Club day</div>
          <div className="text-[13px] text-ink-2">Row with the club as planned. Afterwards, log how hard it was.</div>
        </div>
      </section>
    );
  } else if (status === 'past') {
    const loggedAny = sessions.some((session) => session.date === date);
    body = loggedAny ? null : (
      <section className="card flex items-center justify-between gap-3">
        <span className="text-[15px] text-ink-2">Nothing logged on this day.</span>
        <button type="button" className="btn btn--tinted btn--small" onClick={() => navigate.sheet({ name: 'log', date })}>
          Log a workout
        </button>
      </section>
    );
  } else if (planEnabled) {
    body = (
      <section className="card flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-fill text-ink-2" aria-hidden="true">
          <Icon name="moon" size={22} />
        </span>
        <div>
          <div className="text-[17px] font-semibold">{plan.role === 'walk' ? 'Rest, or a 20-minute walk' : 'Rest day'}</div>
          <div className="text-[13px] text-ink-2">Recovery is where the training sinks in. Anything extra stays easy.</div>
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {body}
      {notes.length && (status === 'todo' || status === 'no-time') ? (
        <ul className="flex flex-col gap-1.5 px-1 text-[13px] text-ink-2">
          {notes.map((note) => (
            <li key={note.text} className="flex gap-1.5">
              <Icon name={note.tone === 'warning' ? 'warning' : 'info'} size={14} className={`mt-[2px] shrink-0 ${note.tone === 'warning' ? 'text-warning' : 'text-tint'}`} strokeWidth={2.4} />
              <span>{note.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {status === 'todo' && alternatives.length ? (
        <section>
          <h3 className="group__title">Other options</h3>
          <div className="group">
            {alternatives.map((option) => (
              <SuggestionRow
                key={option.id}
                recommendation={option}
                onAdd={() => void add(option)}
                onOpen={() => navigate.push({ name: 'workout', template: option.template, date })}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

type TimelineItem =
  | { kind: 'event'; at: number; event: ClassifiedEvent }
  | { kind: 'slot'; at: number; slot: TimeSlot; recommendation?: Recommendation }
  | { kind: 'scheduled'; at: number; item: ScheduledWorkout };

function eventColor(event: ClassifiedEvent): string {
  if (event.kind === 'club') return 'var(--club)';
  if (event.kind === 'fitness') return MODALITY_COLOR[event.fitness?.modality ?? 'other'];
  if (event.kind === 'meal') return 'var(--warning)';
  return 'var(--neutral-mark)';
}

function Timeline({ date }: { date: ISODate }) {
  const events = useClassifiedEvents();
  const day = useDayRecommendations(date);
  const scheduled = useApp((state) => state.scheduled);
  const calendarStatus = useApp((state) => state.calendar.status);
  const items = useMemo<TimelineItem[]>(() => {
    const out: TimelineItem[] = [];
    const ofDay = events.filter((event) => !event.allDay && dateOfMs(event.startMs) === date);
    for (const event of ofDay) out.push({ kind: 'event', at: event.startMs, event });
    for (const item of scheduled) {
      if (item.date !== date) continue;
      if (ofDay.some((event) => event.app?.scheduledId === item.id || event.id === item.calendar?.eventId)) continue;
      out.push({ kind: 'scheduled', at: item.startMs, item });
    }
    for (const slot of day.slots) {
      const recommendation = day.primary && day.primary.slot.id === slot.id ? day.primary : undefined;
      out.push({ kind: 'slot', at: slot.startMs, slot, recommendation });
    }
    return out.sort((a, b) => a.at - b.at);
  }, [events, scheduled, day, date]);
  const allDay = events.filter((event) => event.allDay && dateOfMs(event.startMs) <= date && dateOfMs(event.endMs - 1) >= date);

  return (
    <section className="flex flex-col gap-2">
      <div className="section-head px-1">
        <h2 className="section-title">Your day</h2>
        {calendarStatus === 'loading' ? <Spinner label="Loading calendar" /> : null}
      </div>
      {allDay.length ? (
        <div className="flex flex-wrap gap-1.5 px-1">
          {allDay.map((event) => (
            <span key={event.id} className="rounded-full bg-fill px-2.5 py-1 text-[13px] font-medium text-ink-2">
              {event.title}
            </span>
          ))}
        </div>
      ) : null}
      {items.length === 0 ? (
        <p className="px-1 text-[15px] text-ink-2">Nothing in your calendar and no free time in your training windows on this day.</p>
      ) : (
        <ol className="rail flex flex-col gap-2">
          {items.map((item) => {
            if (item.kind === 'slot') {
              const { slot, recommendation } = item;
              return (
                <li key={`slot-${slot.id}`} className="relative">
                  <span className="rail__time">{formatTime(slot.startMs)}</span>
                  <span className="rail__dot" style={{ background: 'var(--slot)' }} />
                  <div className="slot-card rounded-[14px] px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15px] font-semibold text-good">Open · {slot.minutes} min</span>
                      <span className="text-[13px] tabular-nums text-ink-2">{formatTimeRange(slot.startMs, slot.endMs)}</span>
                    </div>
                    <div className="mt-0.5 text-[13px] text-ink-2">
                      {recommendation
                        ? `Recommended: ${recommendation.template.title} at ${formatTime(recommendation.startMs)}`
                        : `Room for a ${slot.bucket}-minute session`}
                    </div>
                  </div>
                </li>
              );
            }
            if (item.kind === 'scheduled') {
              const { item: workout } = item;
              return (
                <li key={`sched-${workout.id}`} className="relative">
                  <span className="rail__time">{formatTime(workout.startMs)}</span>
                  <span className="rail__dot" style={{ background: MODALITY_COLOR[workout.template.modality] }} />
                  <button type="button" className="card w-full !py-2.5 text-left" onClick={() => navigate.sheet({ name: 'scheduled', scheduledId: workout.id })}>
                    <div className="text-[15px] font-semibold">
                      {workout.status === 'done' ? '✓ ' : ''}
                      {workout.template.title}
                    </div>
                    <div className="text-[13px] text-ink-2">
                      {formatTimeRange(workout.startMs, workout.endMs)} · {workout.calendar ? 'planned' : 'not in your calendar yet'}
                    </div>
                  </button>
                </li>
              );
            }
            const { event } = item;
            const color = eventColor(event);
            const fitness = event.kind === 'fitness' || event.kind === 'club';
            return (
              <li key={`event-${event.id}`} className="relative">
                <span className="rail__time">{formatTime(event.startMs)}</span>
                <span className="rail__dot" style={{ background: color }} />
                <button
                  type="button"
                  className="card flex w-full items-center gap-3 !py-2.5 text-left"
                  style={fitness ? { boxShadow: `inset 3px 0 0 ${color}` } : undefined}
                  onClick={() => navigate.sheet({ name: 'event', eventId: event.id })}
                >
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[15px] ${fitness ? 'font-semibold' : 'font-medium'}`}>
                      {event.app?.done ? '✓ ' : ''}
                      {event.title}
                    </span>
                    <span className="block text-[13px] text-ink-2">
                      {formatTimeRange(event.startMs, event.endMs)}
                      {event.kind === 'club' ? ' · club rowing' : event.kind === 'fitness' ? (event.fitness?.byApp ? ' · planned workout' : ' · workout') : event.kind === 'meal' ? ' · meal' : ''}
                      {!event.busy ? ' · free' : ''}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Suggestions({ date }: { date: ISODate }) {
  const day = useDayRecommendations(date);
  if (day.suggestions.length === 0 || day.status === 'past') return null;
  return (
    <section>
      <h3 className="group__title">{day.plan.role === 'rest' || day.plan.role === 'walk' ? 'Optional and easy' : 'More ideas for your free time'}</h3>
      <div className="group">
        {day.suggestions.map((option) => (
          <SuggestionRow
            key={option.id}
            recommendation={option}
            onAdd={() => void addToCalendar(option)}
            onOpen={() => navigate.push({ name: 'workout', template: option.template, date })}
          />
        ))}
      </div>
    </section>
  );
}

export function TodayScreen() {
  const date = useUi((state) => state.todayDate);
  const setDate = useUi((state) => state.setTodayDate);
  const nowMs = useApp((state) => state.nowMs);
  const ensureRange = useApp((state) => state.ensureRange);
  const refresh = useApp((state) => state.refreshCalendar);
  const loading = useApp((state) => state.calendar.status === 'loading');
  const planEnabled = useApp((state) => state.prefs.plan.enabled);
  const { season, cycleWeek } = useCycle(date);
  const today = todayISO(nowMs);
  const day = useDayRecommendations(date);

  // A new day started while the app was open.
  const [lastToday, setLastToday] = useState(today);
  if (lastToday !== today) {
    setLastToday(today);
    if (date === lastToday) setDate(today);
  }

  useEffect(() => {
    ensureRange(date);
  }, [date, ensureRange]);

  const showReadiness = date === today && planEnabled && (day.plan.role === 'quality' || day.plan.role === 'strength-easy') && day.status !== 'done';
  const offset = daysBetween(today, date);

  return (
    <main className="screen">
      <div className="screen__inner stack">
        <header className="large-header">
          <div className="large-header__row">
            <h1 className="large-title">{relativeDayLabel(date, nowMs).split(',')[0]}</h1>
            <div className="flex items-center gap-1">
              {offset !== 0 ? (
                <button type="button" className="btn btn--tinted btn--small" onClick={() => setDate(today)}>
                  Today
                </button>
              ) : null}
              <button type="button" className="icon-btn" aria-label="Refresh calendar" onClick={() => void refresh()} disabled={loading}>
                {loading ? <Spinner /> : <Icon name="refresh" size={22} />}
              </button>
            </div>
          </div>
          <p className="large-header__sub">
            {formatDayLong(date, nowMs)}
            {planEnabled ? ` · ${SEASON_LABEL[season]} · ${cycleWeekLabel(cycleWeek)}` : ''}
          </p>
        </header>
        <WeekStrip date={date} onSelect={setDate} />
        <ResumeBanner />
        <CalendarStatusBanner />
        {date === today ? <ClubCheckIn /> : null}
        {showReadiness ? <ReadinessCard date={date} /> : null}
        <PlanSection date={date} />
        <Timeline date={date} />
        <Suggestions date={date} />
      </div>
    </main>
  );
}
