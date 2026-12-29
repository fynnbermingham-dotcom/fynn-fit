/** The smaller sheets: welcome, planned workout, test, plan week. */
import { useMemo, useState } from 'react';
import { formatDayShort, formatTimeRange, todayISO, weekdayName } from '@/domain/dates';
import { formatPaceRange, formatSplit, twoKSplitFromTest, wattsFromSplit, zonePace, ZONE_LABEL } from '@/domain/paces';
import { weekToSchedule } from '@/domain/recommend';
import type { ISODate, PaceZone, TestKind, WorkoutTemplate } from '@/domain/types';
import { haptic } from '@/services/haptics';
import { addToCalendar } from '@/state/actions';
import { navigate } from '@/state/router';
import { useRecommendInputs, useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { Banner, Empty, FieldRow, Group, NumberField, Row, Segmented, Switch } from '@/ui/controls';
import { ClockField } from '@/ui/fields';
import { Icon } from '@/ui/Icon';
import { Logo } from '@/ui/Logo';
import { Sheet } from '@/ui/overlay';

/** Closes the sheet, then opens the player. */
function startWorkout(template: WorkoutTemplate, scheduledId?: string) {
  navigate.back();
  navigate.push({ name: 'player', template, scheduledId });
}

// ---------------------------------------------------------------------------
// Welcome (first launch)
// ---------------------------------------------------------------------------

export function WelcomeSheet() {
  const updatePrefs = useApp((state) => state.updatePrefs);
  const loadSampleData = useApp((state) => state.loadSampleData);
  const hasSample = useApp((state) => state.sessions.some((session) => session.demo));
  const [sample, setSample] = useState(true);
  const [busy, setBusy] = useState(false);

  const finish = async (next?: 'google') => {
    if (busy) return;
    setBusy(true);
    try {
      await updatePrefs((prefs) => ({ ...prefs, onboarded: true }));
      if (sample && !hasSample) await loadSampleData();
      haptic('success');
      navigate.back();
      if (next === 'google') navigate.push({ name: 'calendarSettings' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Welcome"
      full
      dismissible={false}
      footer={
        <div className="flex flex-col gap-2">
          <button type="button" className="btn btn--primary" onClick={() => void finish()} disabled={busy}>
            Start with the demo calendar
          </button>
          <button type="button" className="btn btn--tinted" onClick={() => void finish('google')} disabled={busy}>
            Connect Google Calendar
          </button>
        </div>
      }
    >
      <div className="stack">
        <div className="flex flex-col items-center gap-3 pt-2 text-center">
          <Logo size={84} />
          <h2 className="font-display text-[34px] leading-tight">Hoes!</h2>
          <p className="max-w-[320px] text-[17px] text-ink-2">Today’s workout, a timer that takes you out on the water, and a logbook. Two sessions a week, planned around your Google Calendar.</p>
        </div>
        <Group footer="So the log and the charts have something to show. Remove them any time in Settings › Data and backup.">
          <Row label="Add 6 weeks of sample workouts">
            <Switch checked={sample} onChange={setSample} label="Add sample workouts" />
          </Row>
        </Group>
        <p className="hint px-1 text-center">Everything stays on this device. Google Calendar takes a one-time setup; the demo calendar works right away.</p>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// A planned workout
// ---------------------------------------------------------------------------

export function ScheduledSheet({ scheduledId }: { scheduledId: string }) {
  const item = useApp((state) => state.scheduled.find((entry) => entry.id === scheduledId));
  const mode = useApp((state) => state.prefs.calendar.mode);
  const googleSignedIn = useApp((state) => state.googleSignedIn);
  const removeScheduled = useApp((state) => state.removeScheduled);
  const connectGoogle = useApp((state) => state.connectGoogle);
  const syncOutbox = useApp((state) => state.syncOutbox);
  const hint = useApp((state) => state.prefs.calendar.accountHint);
  const nowMs = useApp((state) => state.nowMs);

  if (!item) {
    return (
      <Sheet title="Planned workout">
        <Empty title="This workout is no longer planned." />
      </Sheet>
    );
  }

  const done = item.status === 'done';
  const inCalendar = item.calendar && item.calendar.source === mode;
  const remove = async () => {
    const ok = await confirmDialog({
      title: 'Remove this workout?',
      message: inCalendar ? 'It is also removed from your calendar.' : undefined,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    await removeScheduled(item.id);
    toast('Workout removed.');
    navigate.back();
  };

  return (
    <Sheet title={done ? 'Done' : 'Planned workout'}>
      <div className="stack">
        <section className="card flex flex-col gap-2">
          <div className="text-[13px] font-bold" style={{ color: done ? 'var(--good)' : 'var(--tint-text)' }}>
            {formatDayShort(item.date)} · {formatTimeRange(item.startMs, item.endMs)}
          </div>
          <h3 className="card__title">{item.template.title}</h3>
          <p className="text-[15px] text-ink-2">{item.template.durationMin} minutes: {item.template.summary}</p>
          <div className="text-[13px] text-ink-2">
            {inCalendar
              ? `In your ${item.calendar?.source === 'google' ? 'Google Calendar' : 'demo calendar'}${item.reminderMin !== null ? `, reminder ${item.reminderMin === 0 ? 'at the start' : `${item.reminderMin} min before`}` : ''}.`
              : 'Not in your calendar yet.'}
          </div>
        </section>

        {!done ? (
          <button type="button" className="btn btn--primary" onClick={() => startWorkout(item.template, item.id)}>
            <Icon name="play" size={18} filled />
            Start workout
          </button>
        ) : null}

        <Group>
          <Row
            icon="list"
            label="Workout details"
            onClick={() => {
              navigate.back();
              navigate.push({ name: 'workout', template: item.template, date: item.date, scheduledId: item.id });
            }}
          />
          {done && item.sessionId ? (
            <Row
              icon="check-circle"
              label="Logged session"
              onClick={() => {
                navigate.back();
                navigate.push({ name: 'session', sessionId: item.sessionId ?? '' });
              }}
            />
          ) : null}
          {!done ? (
            <Row
              icon="clock"
              label="Move"
              onClick={() => {
                navigate.back();
                navigate.sheet({ name: 'schedule', template: item.template, scheduledId: item.id });
              }}
            />
          ) : null}
          {!done ? (
            <Row
              icon="check"
              label="Log as done without the timer"
              onClick={() => {
                navigate.back();
                navigate.sheet({ name: 'log', template: item.template, scheduledId: item.id });
              }}
            />
          ) : null}
          {!inCalendar && !done && item.endMs > nowMs ? (
            <Row
              icon="refresh"
              label={mode === 'google' && !googleSignedIn ? 'Sign in to Google to add it' : 'Add to the calendar now'}
              onClick={() => {
                if (mode === 'google' && !googleSignedIn) {
                  connectGoogle({ silent: Boolean(hint) });
                  return;
                }
                void syncOutbox().then((count) => toast(count ? 'Added to your calendar.' : 'Could not add it yet.', { tone: count ? 'success' : 'info' }));
              }}
            />
          ) : null}
          {item.calendar?.htmlLink ? (
            <a className="row" href={item.calendar.htmlLink} target="_blank" rel="noreferrer">
              <span className="row__icon">
                <Icon name="external" size={18} />
              </span>
              <span className="row__main">
                <span className="row__label">Open in Google Calendar</span>
              </span>
            </a>
          ) : null}
        </Group>
        <Group>
          <Row icon="trash" label="Remove" tone="danger" plain onClick={() => void remove()} />
        </Group>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// A new 2k or 30-minute result
// ---------------------------------------------------------------------------

const ZONES: PaceZone[] = ['zone2', 'threshold', 'vo2', 'race'];

export function PaceTable({ split }: { split: number }) {
  return (
    <div className="group">
      {ZONES.map((zone) => (
        <div key={zone} className="row">
          <span className="row__main">
            <span className="row__label">{ZONE_LABEL[zone]}</span>
          </span>
          <span className="row__value tabular-nums">{formatPaceRange(zonePace(split, zone))} /500 m</span>
        </div>
      ))}
    </div>
  );
}

export function AddTestSheet() {
  const addTest = useApp((state) => state.addTest);
  const nowMs = useApp((state) => state.nowMs);
  const current = useTwoKSplit();
  const [kind, setKind] = useState<TestKind>('2k');
  const [date, setDate] = useState<ISODate>(todayISO(nowMs));
  const [time, setTime] = useState<number | undefined>(undefined);
  const [meters, setMeters] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const timeSec = kind === '30min' ? 1800 : time;
  const distance = kind === '2k' ? 2000 : meters;
  const split = timeSec && distance ? twoKSplitFromTest(kind, timeSec, distance) : undefined;

  const save = async () => {
    if (!timeSec || !distance || busy) return;
    setBusy(true);
    try {
      const test = await addTest({ date, kind, timeSec, meters: Math.round(distance) });
      toast(`Saved. Paces now come from a ${formatSplit(test.twoKSplitSec)} 2k split.`, { tone: 'success' });
      navigate.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="New test result"
      footer={
        <button type="button" className="btn btn--primary" onClick={() => void save()} disabled={!split || busy}>
          Save result
        </button>
      }
    >
      <div className="stack">
        <Segmented
          label="Test"
          value={kind}
          options={[
            { value: '2k', label: '2000 m' },
            { value: '30min', label: '30 minutes' },
          ]}
          onChange={(value) => setKind(value)}
        />
        <Group>
          <FieldRow label="Date" htmlFor="test-date">
            <input id="test-date" className="field-input" type="date" max={todayISO(nowMs)} value={date} onChange={(event) => setDate(event.target.value)} />
          </FieldRow>
          {kind === '2k' ? (
            <FieldRow label="Time">
              <ClockField value={time} onChange={setTime} label="2k time" tenths />
            </FieldRow>
          ) : (
            <FieldRow label="Distance" unit="m">
              <NumberField value={meters} onChange={setMeters} label="Metres in 30 minutes" integer />
            </FieldRow>
          )}
        </Group>
        {split ? (
          <>
            <p className="px-1 text-[15px]">
              2k split <strong>{formatSplit(split)}</strong> /500 m · {Math.round(wattsFromSplit(split))} W
              <span className="text-ink-2"> (was {formatSplit(current)})</span>
            </p>
            <PaceTable split={split} />
            {kind === '30min' ? <p className="hint px-1">A 30-minute result is converted to a 2k split with Paul’s law (about 5 s per 500 m for each doubling of distance), so it is an estimate.</p> : null}
          </>
        ) : (
          <p className="hint px-1">Every training pace comes from this result: zone 2 is your 2k split + 20–27 s, threshold + 10–13 s, VO2 + 4–7 s.</p>
        )}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Plan the rest of the week in one go
// ---------------------------------------------------------------------------

export function PlanWeekSheet({ monday }: { monday: ISODate }) {
  const inputs = useRecommendInputs();
  const list = useMemo(() => weekToSchedule(inputs, monday), [inputs, monday]);
  const [initial] = useState(() => list);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(list.map((item) => item.id)));
  const [busy, setBusy] = useState(false);
  const mode = useApp((state) => state.prefs.calendar.mode);
  const clubDays = useApp((state) => state.prefs.plan.clubDays)
    .slice()
    .sort((a, b) => a - b)
    .map((day) => weekdayName(day))
    .join(' and ');

  const chosen = initial.filter((item) => selected.has(item.id));

  const save = async () => {
    if (busy || chosen.length === 0) return;
    setBusy(true);
    try {
      for (const item of chosen) await addToCalendar(item, { quiet: true });
      toast(`${chosen.length} workout${chosen.length === 1 ? '' : 's'} added to your ${mode === 'google' ? 'Google Calendar' : 'calendar'}.`, { tone: 'success' });
      navigate.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Plan my week"
      footer={
        initial.length ? (
          <button type="button" className="btn btn--primary" onClick={() => void save()} disabled={busy || chosen.length === 0}>
            <Icon name="plus" size={18} strokeWidth={2.6} />
            Add {chosen.length} to calendar
          </button>
        ) : undefined
      }
    >
      {initial.length === 0 ? (
        <Empty title="Nothing left to plan">
          The plan sessions for this week are planned or done, or there is no free time left for them.
        </Empty>
      ) : (
        <div className="stack">
          <p className="px-1 text-[15px] text-ink-2">The plan’s sessions for the rest of the week, each in the best free time. Untick what you don’t want.</p>
          <div className="group">
            {initial.map((item) => {
              const on = selected.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  className="row"
                  aria-pressed={on}
                  onClick={() => {
                    haptic('tap');
                    setSelected((current) => {
                      const next = new Set(current);
                      if (next.has(item.id)) next.delete(item.id);
                      else next.add(item.id);
                      return next;
                    });
                  }}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${on ? 'bg-tint-fill text-on-tint' : 'border-2 border-separator'}`}
                    aria-hidden="true"
                  >
                    {on ? <Icon name="check" size={14} strokeWidth={3} /> : null}
                  </span>
                  <span className="row__main">
                    <span className="row__label">
                      {formatDayShort(item.date)} · {formatTimeRange(item.startMs, item.endMs)}
                    </span>
                    <span className="row__sub" style={{ display: 'block' }}>
                      {item.template.title} · {item.template.durationMin} min
                      {item.warnings.length ? ` · ⚠︎ ${item.warnings[0]}` : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {clubDays.length ? <Banner tone="info">Club rowing on {clubDays} stays as it is in your calendar.</Banner> : null}
        </div>
      )}
    </Sheet>
  );
}
