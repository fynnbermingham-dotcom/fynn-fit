import { useMemo } from 'react';
import { judgeSession } from '@/domain/adapt';
import { formatDayLong, formatDayMonth, formatTime, formatWeekRange, startOfWeek } from '@/domain/dates';
import { LADDERS } from '@/domain/exercises';
import { formatClock, formatSplit } from '@/domain/paces';
import { formatRunPace, runPaceSecPerKm } from '@/domain/stats';
import type { CompletedSession } from '@/domain/types';
import { navigate } from '@/state/router';
import { useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { useUi } from '@/state/ui';
import { CLUB_PARTS, CLUB_WENT } from '@/ui/clubText';
import { confirmDialog } from '@/ui/confirm';
import { Empty, Group, Row, Segmented } from '@/ui/controls';
import { Digits } from '@/ui/Digits';
import { FEEL_LABEL } from '@/ui/fields';
import { formatKm, formatMeters, formatMinutes } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { Blade, oarForModality } from '@/ui/oars';
import { NavAction, Page } from '@/ui/overlay';
import { ResultGroup } from '@/ui/result';
import { Charts } from './Charts';

function Sessions() {
  const sessions = useApp((state) => state.sessions);
  const weeks = useMemo(() => {
    const map = new Map<string, CompletedSession[]>();
    for (const session of sessions) {
      const monday = startOfWeek(session.date);
      map.set(monday, [...(map.get(monday) ?? []), session]);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [sessions]);

  if (weeks.length === 0) {
    return <Empty title="The logbook is empty">Finish a workout with the timer, or log one with the plus button.</Empty>;
  }
  return weeks.map(([monday, items]) => (
    <section key={monday}>
      <div className="section-head">
        <h2 className="group__title">{formatWeekRange(monday)}</h2>
        <span className="group__title">{formatMinutes(items.reduce((sum, item) => sum + item.durationMin, 0))}</span>
      </div>
      <div className="group">
        {items.map((session) => (
          <button key={session.id} type="button" className="row" onClick={() => navigate.push({ name: 'session', sessionId: session.id })}>
            <Blade kind={oarForModality(session.modality)} />
            <span className="row__main">
              <span className="row__label">{session.title}</span>
              <span className="row__sub" style={{ display: 'block' }}>
                {[
                  formatDayMonth(session.date),
                  `${session.durationMin} min`,
                  session.erg?.meters ? formatMeters(session.erg.meters) : '',
                  session.run?.meters ? formatKm(session.run.meters) : '',
                  session.rpe ? `effort ${session.rpe}/10` : session.feel ? FEEL_LABEL[session.feel].toLowerCase() : '',
                  session.demo ? 'sample' : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </span>
            <Icon name="chevron-right" size={16} className="row__chevron" strokeWidth={2.4} />
          </button>
        ))}
      </div>
    </section>
  ));
}

export function LogScreen() {
  const view = useUi((state) => state.logView);
  const setView = useUi((state) => state.setLogView);
  const split = useTwoKSplit();
  return (
    <main className="screen">
      <div className="screen__inner stack">
        <header className="large-header">
          <div className="large-header__row">
            <h1 className="large-title">Log</h1>
            <button type="button" className="icon-btn" aria-label="Log a workout" onClick={() => navigate.sheet({ name: 'log' })}>
              <Icon name="plus" size={26} strokeWidth={2.4} />
            </button>
          </div>
        </header>
        <Segmented
          label="View"
          value={view}
          options={[
            { value: 'sessions', label: 'Sessions' },
            { value: 'charts', label: 'Charts' },
          ]}
          onChange={setView}
        />
        <button type="button" className="pace-plate" onClick={() => navigate.push({ name: 'tests' })}>
          <span>
            <span className="pace-plate__label">Your 2k</span>
            <Digits value={formatClock(split * 4)} />
          </span>
          <span className="pace-plate__more">
            Tests and paces
            <Icon name="chevron-right" size={16} strokeWidth={2.6} />
          </span>
        </button>
        {view === 'sessions' ? <Sessions /> : <Charts />}
      </div>
    </main>
  );
}

export function SessionPage({ sessionId }: { sessionId: string }) {
  const session = useApp((state) => state.sessions.find((item) => item.id === sessionId));
  const deleteSession = useApp((state) => state.deleteSession);

  if (!session) {
    return (
      <Page title="Session">
        <Empty title="This session was deleted." />
      </Page>
    );
  }

  const result = judgeSession(session);

  const remove = async () => {
    const ok = await confirmDialog({
      title: 'Delete this session?',
      message: session.test ? 'Its test result is deleted too, and your paces go back to the previous result.' : undefined,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await deleteSession(session.id);
    toast('Session deleted.');
    navigate.back();
  };

  return (
    <Page
      title={formatDayMonth(session.date)}
      action={
        <NavAction onClick={() => navigate.sheet({ name: 'log', sessionId: session.id })}>
          Edit
        </NavAction>
      }
    >
      <section className="flex flex-col gap-2 px-1">
        <h2 className="font-display text-[32px] leading-tight">{session.title}</h2>
        <p className="text-[15px] text-ink-2">
          {formatDayLong(session.date)}, {formatTime(session.startedAtMs)}
        </p>
      </section>

      {session.plan && result ? <ResultGroup plan={session.plan} session={session} result={result} /> : null}

      <Group>
        <Row label="Duration" value={formatMinutes(session.durationMin)} />
        {session.feel && !session.plan ? <Row label="Felt" value={FEEL_LABEL[session.feel]} /> : null}
        {session.rpe ? <Row label="Effort" value={`${session.rpe}/10`} /> : null}
        {session.club?.parts?.length ? (
          <Row label="Did" value={CLUB_PARTS.filter((part) => session.club?.parts?.includes(part.value)).map((part) => part.label).join(', ')} />
        ) : null}
        {session.club?.went ? <Row label="Went" value={CLUB_WENT.find((item) => item.value === session.club?.went)?.label} /> : null}
        <Row label="Energy" value={`about ${session.kcal} kcal`} />
      </Group>

      {session.erg ? (
        <Group title="Erg">
          {session.erg.meters ? <Row label="Distance" value={`${session.erg.meters.toLocaleString('nl-NL')} m`} /> : null}
          {session.erg.timeSec ? <Row label="Rowing time" value={formatClock(session.erg.timeSec)} /> : null}
          {session.erg.splitSec ? <Row label="Average split" value={`${formatSplit(session.erg.splitSec)} /500 m`} /> : null}
          {session.erg.watts ? <Row label="Average power" value={`${session.erg.watts} W`} /> : null}
          {session.erg.rate ? <Row label="Stroke rate" value={`${session.erg.rate} spm`} /> : null}
        </Group>
      ) : null}

      {session.run && (session.run.meters || session.run.timeSec) ? (
        <Group title="Run">
          {session.run.meters ? <Row label="Distance" value={formatKm(session.run.meters)} /> : null}
          {session.run.timeSec ? <Row label="Running time" value={formatClock(session.run.timeSec)} /> : null}
          {runPaceSecPerKm(session.run.meters, session.run.timeSec) ? (
            <Row label="Average pace" value={formatRunPace(runPaceSecPerKm(session.run.meters, session.run.timeSec) ?? 0)} />
          ) : null}
        </Group>
      ) : null}

      {session.test ? (
        <Group title="Test">
          <Row label={session.test.kind === '2k' ? '2k time' : '30-minute distance'} value={session.test.kind === '2k' ? formatClock(session.test.timeSec, true) : `${session.test.meters.toLocaleString('nl-NL')} m`} />
        </Group>
      ) : null}

      {session.exercises?.length ? (
        <Group title="Strength">
          {session.exercises.map((exercise) => (
            <Row
              key={exercise.exerciseId}
              label={exercise.name}
              sub={`${LADDERS[exercise.exerciseId]?.name ?? 'Exercise'}, target ${exercise.target}`}
              value={exercise.weightKg ? `${exercise.weightKg.toLocaleString('nl-NL')} kg` : exercise.rounds.join(' · ')}
            />
          ))}
        </Group>
      ) : null}

      {session.notes ? (
        <Group title="Notes">
          <p className="whitespace-pre-wrap px-4 py-3 text-[15px]">{session.notes}</p>
        </Group>
      ) : null}

      <Group footer={session.demo ? 'Sample data from the welcome screen.' : session.source === 'timer' ? 'Logged with the workout timer.' : undefined}>
        <Row icon="trash" label="Delete session" tone="danger" plain onClick={() => void remove()} />
      </Group>
    </Page>
  );
}
