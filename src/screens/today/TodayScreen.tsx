/** Today in the boathouse: the week on the oar rack, today's workout on the board, and the start button. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { addDays, atTime, dateOfMs, formatDayLong, formatTimeRange, relativeDayLabel, todayISO } from '@/domain/dates';
import { changesSinceTest, judgeSession } from '@/domain/adapt';
import { formatSplit } from '@/domain/paces';
import { changeText, latestTest, mainSetText, planDay, wantsNewTest, type DayChange } from '@/domain/plan';
import type { Recommendation } from '@/domain/recommend';
import type { CompletedSession, ISODate, ScheduledWorkout, WorkoutTemplate } from '@/domain/types';
import { boardLines, mainPace } from '@/domain/workout';
import { haptic } from '@/services/haptics';
import { addToCalendar } from '@/state/actions';
import { usePlayer } from '@/state/player';
import { navigate, useRouter } from '@/state/router';
import { useClassifiedEvents, useDayRecommendations, useRecommendInputs, useTrainingSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { useUi } from '@/state/ui';
import { Banner } from '@/ui/controls';
import { FEEL_LABEL, FeelPicker } from '@/ui/fields';
import { formatMeters } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { Sign } from '@/ui/Logo';
import { OarRack } from '@/ui/oars';
import { paceSentence, VERDICT_LABEL } from '@/ui/result';

const DISMISSED_KEY = 'fynnfit.checkin.dismissed';

function dismissedCheckIns(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// The board
// ---------------------------------------------------------------------------

/** A workout chalked up on the board. Tap it for every step. */
function WorkoutBoard({ template, date, scheduledId }: { template: WorkoutTemplate; date: ISODate; scheduledId?: string }) {
  const split = useTrainingSplit();
  const pace = template.modality === 'erg' ? mainPace(template, split) : '';
  return (
    <button type="button" className="board" onClick={() => navigate.push({ name: 'workout', template, date, scheduledId })}>
      <h2 className="board__title">{template.title}</h2>
      <p className="board__sub">
        {template.durationMin} minutes{pace ? `, at ${pace}` : ''}
      </p>
      <span className="board__lines">
        {boardLines(template).map((line, index) => (
          <span key={index} className="board__line">
            <span>{line.label}</span>
            <span>{line.amount}</span>
          </span>
        ))}
      </span>
      <span className="board__more">
        All steps
        <Icon name="chevron-right" size={14} strokeWidth={2.8} />
      </span>
    </button>
  );
}

function sessionFacts(session: CompletedSession): string {
  return [
    `${session.durationMin} ${session.durationMin === 1 ? 'minute' : 'minutes'}`,
    session.erg?.meters ? formatMeters(session.erg.meters) : '',
    session.erg?.splitSec ? `${formatSplit(session.erg.splitSec)} /500 m` : '',
    session.feel ? `felt ${FEEL_LABEL[session.feel].toLowerCase()}` : '',
    session.rpe ? `effort ${session.rpe}/10` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

function DoneBoard({ session }: { session: CompletedSession }) {
  const result = judgeSession(session);
  const pace = session.plan && result ? paceSentence(session.plan, result) : '';
  return (
    <button type="button" className="board" onClick={() => navigate.push({ name: 'session', sessionId: session.id })}>
      <span className="board__stamp">Done</span>
      <h2 className="board__title">{session.title}</h2>
      <p className="board__sub">{sessionFacts(session)}</p>
      {result && result.verdict !== 'not-judged' ? (
        <span className="board__line board__line--result">
          <span>
            {VERDICT_LABEL[result.verdict]}
            {pace ? <small>{pace}</small> : null}
          </span>
        </span>
      ) : null}
    </button>
  );
}

function PlainBoard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="board">
      <h2 className="board__title">{title}</h2>
      <div className="board__sub">{children}</div>
    </section>
  );
}

function StartButton({ template, scheduledId }: { template: WorkoutTemplate; scheduledId?: string }) {
  const running = usePlayer((state) => state.active !== undefined);
  if (running) return null;
  return (
    <button type="button" className="start-btn" onClick={() => navigate.push({ name: 'player', template, scheduledId })}>
      {template.modality === 'erg' ? 'Start rowing' : 'Start workout'}
    </button>
  );
}

// ---------------------------------------------------------------------------
// The plan follows what was rowed
// ---------------------------------------------------------------------------

/** Why a hard erg changed, with the way back to the original. */
function ChangeNote({ change, date }: { change: DayChange; date: ISODate }) {
  const today = useApp((state) => todayISO(state.nowMs));
  const keepOriginal = useApp((state) => state.keepOriginal);
  const word = change.kind === 'light' ? 'lighter' : 'shorter';
  return (
    <section className="card">
      <p className="text-[16px] leading-snug">{change.kept ? `You kept the original workout: ${mainSetText(change.original)}.` : changeText(change, date, today)}</p>
      <button
        type="button"
        className="btn btn--tinted btn--small mt-3"
        onClick={() => {
          haptic('tap');
          void keepOriginal(date, !change.kept);
        }}
      >
        {change.kept ? `Use the ${word} one` : 'Keep the original'}
      </button>
    </section>
  );
}

/** What recent rows changed: the next hard erg, the paces, or nothing. */
function PlanNews() {
  const inputs = useRecommendInputs();
  const undoChange = useApp((state) => state.undoChange);
  const today = todayISO(inputs.nowMs);
  const next = useMemo(() => {
    for (let offset = 1; offset <= 7; offset += 1) {
      const day = planDay(inputs, addDays(today, offset));
      if (day.role === 'quality') return day;
    }
    return undefined;
  }, [inputs, today]);
  const latest = changesSinceTest(inputs.prefs.adapt, latestTest(inputs.tests)).at(-1);
  const recent = latest && latest.date >= addDays(today, -7) ? latest : undefined;
  const testWanted = useMemo(() => wantsNewTest(inputs, today), [inputs, today]);
  return (
    <>
      {recent?.pace && !recent.undone ? (
        <section className="card">
          <p className="text-[16px] leading-snug">
            {recent.pace < 0
              ? 'You keep rowing faster than planned without it feeling too hard, so every pace is now 1 second faster.'
              : 'Your rows keep coming out easier than planned, so every pace is now 1 second slower.'}
          </p>
          <button type="button" className="btn btn--tinted btn--small mt-3" onClick={() => void undoChange(recent.id, true).then(() => toast('Your paces are back to what they were.'))}>
            Keep the original
          </button>
        </section>
      ) : null}
      {recent?.suggest ? (
        <p className="wall-note">Your rows still come out easier than planned. An easy week may help: rest, or set this week to week 4 in Settings, Training plan.</p>
      ) : null}
      {testWanted ? (
        <button type="button" className="link" onClick={() => navigate.push({ name: 'tests' })}>
          You are faster than your last test. Row a new 2k test to set your paces.
        </button>
      ) : null}
      {next?.change ? <ChangeNote change={next.change} date={next.date} /> : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

function PlanTime({ recommendation }: { recommendation: Recommendation }) {
  const [busy, setBusy] = useState(false);
  const google = useApp((state) => state.prefs.calendar.mode === 'google');
  const add = async () => {
    setBusy(true);
    try {
      await addToCalendar(recommendation);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="plan-time">
      <p className="plan-time__text">
        You are free at <strong>{formatTimeRange(recommendation.startMs, recommendation.endMs)}</strong>
      </p>
      <div className="btn-row">
        <button type="button" className="btn btn--dark" onClick={() => void add()} disabled={busy}>
          {google ? 'Add to Google Calendar' : 'Add to calendar'}
        </button>
        <button type="button" className="btn btn--dark btn--inline" onClick={() => navigate.sheet({ name: 'schedule', template: recommendation.template, startMs: recommendation.startMs, recommendation })}>
          Other time
        </button>
      </div>
    </section>
  );
}

function PlannedTime({ item }: { item: ScheduledWorkout }) {
  const place = item.calendar ? (item.calendar.source === 'google' ? 'In Google Calendar' : 'In the demo calendar') : 'Not in your calendar yet';
  return (
    <section className="plan-time plan-time--row">
      <p className="plan-time__text">
        <strong>{formatTimeRange(item.startMs, item.endMs)}</strong>
        <br />
        {place}
      </p>
      <button type="button" className="btn btn--dark btn--inline" onClick={() => navigate.sheet({ name: 'scheduled', scheduledId: item.id })}>
        Change
      </button>
    </section>
  );
}

function CalendarStatus() {
  const mode = useApp((state) => state.prefs.calendar.mode);
  const status = useApp((state) => state.calendar.status);
  const error = useApp((state) => state.calendar.error);
  const hint = useApp((state) => state.prefs.calendar.accountHint);
  const connectGoogle = useApp((state) => state.connectGoogle);
  const refresh = useApp((state) => state.refreshCalendar);
  if (mode === 'demo') {
    return (
      <div className="notice">
        <span>Google Calendar is not connected. Times come from a demo calendar.</span>
        <button type="button" className="btn btn--dark btn--small" onClick={() => navigate.push({ name: 'calendarSettings' })}>
          Connect
        </button>
      </div>
    );
  }
  if (status === 'signed-out') {
    return (
      <div className="notice">
        <span>Google Calendar needs a new sign-in every hour. Your workouts and log keep working.</span>
        <button type="button" className="btn btn--dark btn--small" onClick={() => connectGoogle({ silent: Boolean(hint) })}>
          Reconnect
        </button>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="notice" role="alert">
        <span>Your calendar did not load. {error}</span>
        <button type="button" className="btn btn--dark btn--small" onClick={() => void refresh()}>
          Try again
        </button>
      </div>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Morning check and club check-in
// ---------------------------------------------------------------------------

const MORNING_OPTIONS = [
  { key: 'poorSleep', label: 'Slept badly' },
  { key: 'asthma', label: 'Asthma' },
  { key: 'ill', label: 'Ill' },
] as const;

function MorningCheck({ date }: { date: ISODate }) {
  const entry = useApp((state) => state.readiness.find((item) => item.date === date));
  const setReadiness = useApp((state) => state.setReadiness);
  return (
    <section>
      <h3 className="group__title">Not feeling great this morning?</h3>
      <div className="grid grid-cols-3 gap-2">
        {MORNING_OPTIONS.map(({ key, label }) => {
          const on = Boolean(entry?.[key]);
          return (
            <button
              key={key}
              type="button"
              className="tag-btn"
              aria-pressed={on}
              onClick={() => {
                haptic('tap');
                void setReadiness(date, { [key]: !on });
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Asks once how hard a club session was: a hard Sunday makes the next hard erg lighter. */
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
  const date = dateOfMs(event.startMs);
  const when = date === todayISO(nowMs) ? 'today' : date === addDays(todayISO(nowMs), -1) ? 'yesterday' : `on ${formatDayLong(date, nowMs).split(',')[0]}`;
  return (
    <section className="card">
      <h2 className="card__title">How hard was rowing {when}?</h2>
      <p className="mb-3 mt-1 text-[14px] text-ink-2">A hard session makes the next hard erg shorter or lighter.</p>
      <FeelPicker
        value={undefined}
        onChange={(feel) => {
          if (!feel) return;
          void useApp
            .getState()
            .logSession({
              title: event.title,
              date,
              startedAtMs: event.startMs,
              durationMin: Math.round((event.endMs - event.startMs) / 60_000),
              modality: 'club',
              intensity: feel === 'race' ? 'max' : feel,
              feel,
              source: 'check-in',
            })
            .then(() => toast('Club rowing logged.', { tone: 'success' }));
        }}
      />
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

// ---------------------------------------------------------------------------
// The day
// ---------------------------------------------------------------------------

/** "Threshold erg on Tuesday", the next plan session after a day without one. */
function useNextSession(date: ISODate): string {
  const inputs = useRecommendInputs();
  return useMemo(() => {
    for (let offset = 1; offset <= 7; offset += 1) {
      const day = addDays(date, offset);
      const { template } = planDay(inputs, day);
      if (template) return `${template.title} on ${formatDayLong(day).split(',')[0]}`;
    }
    return '';
  }, [inputs, date]);
}

function Day({ date }: { date: ISODate }) {
  const day = useDayRecommendations(date);
  const nowMs = useApp((state) => state.nowMs);
  const sessions = useApp((state) => state.sessions);
  const next = useNextSession(date);
  const today = todayISO(nowMs);
  const isToday = date === today;
  const { plan, status, primary, existing } = day;
  const logged = sessions.filter((session) => session.date === date);
  const club = useClassifiedEvents().find((event) => event.kind === 'club' && !event.allDay && dateOfMs(event.startMs) === date);

  if (logged.length) {
    return (
      <>
        {logged.map((session) => (
          <DoneBoard key={session.id} session={session} />
        ))}
      </>
    );
  }
  if (status === 'past') {
    return (
      <PlainBoard title="Nothing logged">
        <button type="button" className="link" onClick={() => navigate.sheet({ name: 'log', date, template: plan.template })}>
          Log a workout for this day
        </button>
      </PlainBoard>
    );
  }
  if (existing.scheduled) {
    const item = existing.scheduled;
    return (
      <>
        <WorkoutBoard template={item.template} date={item.date} scheduledId={item.id} />
        {plan.change && item.template.plan?.role === 'quality' ? <ChangeNote change={plan.change} date={date} /> : null}
        {isToday ? <StartButton template={item.template} scheduledId={item.id} /> : null}
        <PlannedTime item={item} />
      </>
    );
  }
  if (status === 'club') {
    return (
      <PlainBoard title="Club rowing">
        {club ? `${formatTimeRange(club.startMs, club.endMs)}. ` : ''}Afterwards, tell the app how hard it was.
      </PlainBoard>
    );
  }
  const template = primary?.template ?? plan.template;
  if (!template) return <PlainBoard title="Rest day">{next ? `Next: ${next}.` : 'Nothing planned.'}</PlainBoard>;

  const notes = plan.notes.filter((note) => note.rule !== 'evening-meal' && note.rule !== 'asthma-warmup');
  return (
    <>
      <WorkoutBoard template={template} date={date} />
      {notes.map((note) => (
        <p key={note.text} className="wall-note">
          {note.text}
        </p>
      ))}
      {plan.change ? <ChangeNote change={plan.change} date={date} /> : null}
      {isToday ? <StartButton template={template} /> : null}
      {primary ? <PlanTime recommendation={primary} /> : null}
      {existing.event ? (
        <p className="wall-note">
          Already in your calendar: {existing.event.title}, {formatTimeRange(existing.event.startMs, existing.event.endMs)}.
        </p>
      ) : null}
      {status === 'no-time' ? <p className="wall-note">Your calendar has no free 30 minutes left on this day.</p> : null}
    </>
  );
}

function RunningWorkout() {
  const active = usePlayer((state) => state.active);
  const playerOpen = useRouter((state) => state.overlays.some((overlay) => !overlay.closing && overlay.kind === 'page' && overlay.route.name === 'player'));
  if (!active || playerOpen) return null;
  return (
    <Banner title="You are still on the water">
      <button type="button" className="btn btn--primary btn--small mt-2" onClick={() => navigate.push({ name: 'player', template: active.template, scheduledId: active.scheduledId })}>
        Back to {active.template.title}
      </button>
    </Banner>
  );
}

export function TodayScreen() {
  const date = useUi((state) => state.todayDate);
  const setDate = useUi((state) => state.setTodayDate);
  const nowMs = useApp((state) => state.nowMs);
  const ensureRange = useApp((state) => state.ensureRange);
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

  const showMorning = date === today && Boolean(day.plan.template) && day.status !== 'done' && nowMs < atTime(today, '23:00');

  return (
    <main className="screen">
      <div className="screen__inner stack">
        <header className="boathouse-header">
          <Sign />
          <button type="button" className="icon-btn" aria-label="Settings" onClick={() => navigate.push({ name: 'settings' })}>
            <Icon name="settings" size={26} />
          </button>
        </header>
        <div className="day-line">
          <h1>{relativeDayLabel(date, nowMs).split(',')[0]}</h1>
          {date === today ? (
            <span>{formatDayLong(date, nowMs)}</span>
          ) : (
            <button type="button" className="link" onClick={() => setDate(today)}>
              Back to today
            </button>
          )}
        </div>
        <OarRack date={date} onSelect={setDate} />
        <RunningWorkout />
        {date === today ? <ClubCheckIn /> : null}
        <Day key={date} date={date} />
        {date === today ? <PlanNews /> : null}
        {showMorning ? <MorningCheck date={date} /> : null}
        <CalendarStatus />
      </div>
    </main>
  );
}
