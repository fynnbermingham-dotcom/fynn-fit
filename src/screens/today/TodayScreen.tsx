/** Today in the boathouse: the week on the oar rack, the daily check, today's workout on the board, and the start button. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { addDays, atTime, dateOfMs, formatDayLong, formatTimeRange, relativeDayLabel, todayISO, weekdayOf } from '@/domain/dates';
import { changesSinceTest, isHardFeel, judgeSession } from '@/domain/adapt';
import { formatSplit } from '@/domain/paces';
import { changeText, fridayBlock, latestTest, mainSetText, planDay, readinessFor, wantsNewTest, type DayChange } from '@/domain/plan';
import { recommendDay, type Recommendation } from '@/domain/recommend';
import type { ClassifiedEvent, ClubFeedback, CompletedSession, Feel, ISODate, ScheduledWorkout, WorkoutTemplate } from '@/domain/types';
import { boardLines, mainPace } from '@/domain/workout';
import { haptic } from '@/services/haptics';
import { addToCalendar } from '@/state/actions';
import { usePlayer } from '@/state/player';
import { navigate, useRouter } from '@/state/router';
import { useClassifiedEvents, useDayRecommendations, useRecommendInputs, useTrainingSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { useUi } from '@/state/ui';
import { ClubFields } from '@/ui/club';
import { cleanClub } from '@/ui/clubText';
import { Banner, Stepper } from '@/ui/controls';
import { FEEL_LABEL, FeelPicker } from '@/ui/fields';
import { formatMeters } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { Sign } from '@/ui/Logo';
import { OarRack } from '@/ui/oars';
import { paceSentence, VERDICT_LABEL } from '@/ui/result';
import { DailyCheck } from './DailyCheck';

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
  const word = change.kind === 'easy' ? 'easy' : change.kind === 'light' ? 'lighter' : 'shorter';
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
  const changed = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, index) => planDay(inputs, addDays(today, index + 1))).flatMap((day) => (day.change ? [{ date: day.date, change: day.change }] : []));
    // One card is enough to say that these weeks are easy.
    const known = planDay(inputs, today).change?.easyNumber !== undefined;
    return days.filter((day, index) => day.change.easyNumber === undefined || (!known && index === 0));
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
      {changed.map((day) => (
        <ChangeNote key={day.date} change={day.change} date={day.date} />
      ))}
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
// Club check-in
// ---------------------------------------------------------------------------

/** What club rowing was like: one tap for how hard, the rest is optional. */
function ClubForm({ date, event }: { date: ISODate; event?: ClassifiedEvent }) {
  const nowMs = useApp((state) => state.nowMs);
  const setReadiness = useApp((state) => state.setReadiness);
  const [feel, setFeel] = useState<Feel | undefined>();
  const [club, setClub] = useState<ClubFeedback>({});
  const [minutes, setMinutes] = useState<number | undefined>(event ? Math.round((event.endMs - event.startMs) / 60_000) : 90);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const today = todayISO(nowMs);
  const when = date === today ? 'today' : date === addDays(today, -1) ? 'yesterday' : `on ${formatDayLong(date, nowMs).split(',')[0]}`;
  const save = async () => {
    if (!feel || busy) return;
    setBusy(true);
    const durationMin = Math.max(1, Math.round(minutes ?? 90));
    try {
      await useApp.getState().logSession({
        title: event?.title ?? 'Club rowing',
        date,
        startedAtMs: event?.startMs ?? Math.min(atTime(date, '09:00'), nowMs - durationMin * 60_000),
        durationMin,
        modality: 'club',
        intensity: feel === 'race' ? 'max' : feel,
        feel,
        notes,
        club: cleanClub(club),
        source: 'check-in',
      });
      const block = isHardFeel(feel) ? fridayBlock(useApp.getState(), addDays(date, 1)) : undefined;
      toast(block?.friday === date ? 'Logged. Your next 4 home trainings are easy rowing.' : 'Club rowing logged.', { tone: 'success' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <h2 className="card__title">How hard was rowing {when}?</h2>
      <div className="mt-3 flex flex-col gap-4">
        <FeelPicker value={feel} onChange={setFeel} />
        <p className="text-[14px] leading-snug text-ink-2">Hard: for 15 minutes or more in total, you could only say a few words at a time.</p>
        {feel ? (
          <>
            <ClubFields value={club} onChange={setClub} />
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold">Minutes</span>
              <span className="w-[150px]">
                <Stepper value={minutes} onChange={setMinutes} step={5} label="minutes" min={1} />
              </span>
            </div>
            <textarea className="textarea" aria-label="Notes" value={notes} placeholder="Anything else? The boat, the coach, what to work on…" onChange={(change) => setNotes(change.target.value)} />
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void save()}>
              Save
            </button>
          </>
        ) : null}
      </div>
      <button
        type="button"
        className="link mt-2"
        onClick={() => {
          haptic('tap');
          void setReadiness(date, { noClub: true });
        }}
      >
        {date === today ? 'I didn’t row. Give me an erg at home' : 'I didn’t row'}
      </button>
    </section>
  );
}

/** Asks about a club session of the last days that was not logged yet. Today's club day has its own card. */
function ClubCheckIn() {
  const events = useClassifiedEvents();
  const sessions = useApp((state) => state.sessions);
  const readiness = useApp((state) => state.readiness);
  const nowMs = useApp((state) => state.nowMs);
  const [dismissed] = useState(dismissedCheckIns);
  const today = todayISO(nowMs);
  const event = useMemo(
    () =>
      events
        .filter((item) => item.kind === 'club' && item.endMs < nowMs && nowMs - item.endMs < 3 * 86_400_000)
        .filter((item) => !sessions.some((session) => session.date === dateOfMs(item.startMs) && session.modality === 'club'))
        .filter((item) => !dismissed.includes(item.id) && !readinessFor(readiness, dateOfMs(item.startMs))?.noClub)
        .at(-1),
    [events, sessions, readiness, nowMs, dismissed],
  );
  const clubDays = useApp((state) => state.prefs.plan.clubDays);
  if (!event) return null;
  const date = dateOfMs(event.startMs);
  if (date === today && clubDays.includes(weekdayOf(date)) && !sessions.some((session) => session.date === date)) return null;
  return <ClubForm key={event.id} date={date} event={event} />;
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

function NoClubButton({ date }: { date: ISODate }) {
  const setReadiness = useApp((state) => state.setReadiness);
  return (
    <button
      type="button"
      className="btn btn--dark"
      onClick={() => {
        haptic('tap');
        void setReadiness(date, { noClub: true });
      }}
    >
      No club rowing? Erg at home
    </button>
  );
}

/** At home on a club day: the long easy row, or a shorter one with a little more effort. */
function HomeErgChoice({ date }: { date: ISODate }) {
  const entry = useApp((state) => readinessFor(state.readiness, date));
  const setReadiness = useApp((state) => state.setReadiness);
  return (
    <div className="btn-row">
      <button
        type="button"
        className="btn btn--dark"
        onClick={() => {
          haptic('tap');
          void setReadiness(date, { shortErg: !entry?.shortErg });
        }}
      >
        {entry?.shortErg ? 'Back to 60 easy minutes' : 'Shorter: 45, a bit faster'}
      </button>
      <button type="button" className="btn btn--dark btn--inline" onClick={() => void setReadiness(date, { noClub: false, shortErg: false })}>
        Club rowing is on
      </button>
    </div>
  );
}

/** Two easy hours on the erg in the evening instead of the normal Thursday, or back. A planned workout moves along. */
function LongEveningChoice({ date, chosen, item }: { date: ISODate; chosen: boolean; item?: ScheduledWorkout }) {
  const inputs = useRecommendInputs();
  const choose = async () => {
    haptic('tap');
    const { setReadiness, rescheduleWorkout } = useApp.getState();
    await setReadiness(date, { longEvening: !chosen });
    if (!item) return;
    const day = recommendDay(
      {
        ...inputs,
        readiness: useApp.getState().readiness,
        scheduled: inputs.scheduled.filter((other) => other.id !== item.id),
        events: inputs.events.filter((event) => event.app?.scheduledId !== item.id && event.id !== item.calendar?.eventId),
      },
      date,
    );
    const minutes = day.plan.template?.durationMin ?? item.template.durationMin;
    const startMs = day.primary?.startMs ?? atTime(date, chosen ? inputs.prefs.preferredMorningStart : inputs.prefs.preferredEveningStart);
    await rescheduleWorkout(item.id, { startMs, endMs: startMs + minutes * 60_000, reminderMin: item.reminderMin });
    toast(`Moved to ${formatTimeRange(startMs, startMs + minutes * 60_000)}.`, { tone: 'success' });
  };
  return (
    <button type="button" className="btn btn--dark" onClick={() => void choose()}>
      {chosen ? 'Back to the normal workout' : 'Evening free? Row 2 easy hours'}
    </button>
  );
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

  const notes = plan.notes.filter((note) => note.rule !== 'evening-meal' && note.rule !== 'asthma-warmup');
  const wallNotes = notes.map((note) => (
    <p key={note.text} className="wall-note">
      {note.text}
    </p>
  ));
  const noClub = plan.role === 'club' && plan.applied.includes('no-club');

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
    if (plan.role === 'club' && !plan.template) return <ClubForm date={date} event={club} />;
    return (
      <PlainBoard title="Nothing logged">
        <button type="button" className="link" onClick={() => navigate.sheet({ name: 'log', date, template: plan.template })}>
          Log a workout for this day
        </button>
      </PlainBoard>
    );
  }
  if (plan.restToday) {
    return (
      <>
        <PlainBoard title="Rest today">{plan.notes[0]?.text}</PlainBoard>
        {existing.scheduled ? <PlannedTime item={existing.scheduled} /> : null}
      </>
    );
  }
  if (existing.scheduled) {
    const item = existing.scheduled;
    return (
      <>
        <WorkoutBoard template={item.template} date={item.date} scheduledId={item.id} />
        {wallNotes}
        {plan.change && item.template.plan?.role !== 'short' ? <ChangeNote change={plan.change} date={date} /> : null}
        {noClub ? <HomeErgChoice date={date} /> : null}
        {plan.long && item.template.plan?.role !== 'short' ? <LongEveningChoice date={date} chosen={plan.long === 'chosen'} item={item} /> : null}
        {isToday ? <StartButton template={item.template} scheduledId={item.id} /> : null}
        <PlannedTime item={item} />
      </>
    );
  }
  if (status === 'club') {
    const over = isToday && (!club || club.endMs < nowMs);
    return (
      <>
        <PlainBoard title="Club rowing">
          {club ? `${formatTimeRange(club.startMs, club.endMs)}. ` : ''}
          {over ? 'Tell the app how it was.' : 'Afterwards, tell the app how it was.'}
        </PlainBoard>
        {wallNotes}
        {over ? <ClubForm date={date} event={club} /> : <NoClubButton date={date} />}
      </>
    );
  }
  const template = primary?.template ?? plan.template;
  if (!template) return <PlainBoard title="Rest day">{next ? `Next: ${next}.` : 'Nothing planned.'}</PlainBoard>;

  return (
    <>
      <WorkoutBoard template={template} date={date} />
      {wallNotes}
      {plan.change ? <ChangeNote change={plan.change} date={date} /> : null}
      {noClub ? <HomeErgChoice date={date} /> : null}
      {plan.long && !existing.event ? <LongEveningChoice date={date} chosen={plan.long === 'chosen'} /> : null}
      {isToday ? <StartButton template={template} /> : null}
      {primary ? <PlanTime recommendation={primary} /> : null}
      {existing.event ? (
        <p className="wall-note">
          Already in your calendar: {existing.event.title}, {formatTimeRange(existing.event.startMs, existing.event.endMs)}.
        </p>
      ) : null}
      {status === 'no-time' ? <p className="wall-note">Your calendar has no free {plan.long === 'chosen' ? '2 hours in the evening' : '30 minutes left'} on this day.</p> : null}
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

  // A new day started while the app was open.
  const [lastToday, setLastToday] = useState(today);
  if (lastToday !== today) {
    setLastToday(today);
    if (date === lastToday) setDate(today);
  }

  useEffect(() => {
    ensureRange(date);
  }, [date, ensureRange]);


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
        {date === today ? <DailyCheck key={`check-${date}`} date={date} /> : null}
        {date === today ? <ClubCheckIn /> : null}
        <Day key={date} date={date} />
        {date === today ? <PlanNews /> : null}
        <CalendarStatus />
      </div>
    </main>
  );
}
