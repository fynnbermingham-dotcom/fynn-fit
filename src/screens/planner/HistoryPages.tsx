import { useMemo } from 'react';
import { formatDayLong, formatDayMonth, formatTime, formatWeekRange, startOfWeek } from '@/domain/dates';
import { LADDERS } from '@/domain/exercises';
import { formatClock, formatSplit } from '@/domain/paces';
import { formatRunPace, runPaceSecPerKm } from '@/domain/stats';
import type { CompletedSession } from '@/domain/types';
import { navigate } from '@/state/router';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { IntensityBadge, ModalityBadge, ModalityIcon } from '@/ui/badges';
import { confirmDialog } from '@/ui/confirm';
import { Empty, Group, Row } from '@/ui/controls';
import { formatKm, formatMinutes } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { NavAction, Page } from '@/ui/overlay';

export function HistoryPage() {
  const sessions = useApp((state) => state.sessions);
  const weeks = useMemo(() => {
    const map = new Map<string, CompletedSession[]>();
    for (const session of sessions) {
      const monday = startOfWeek(session.date);
      map.set(monday, [...(map.get(monday) ?? []), session]);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [sessions]);

  return (
    <Page
      title="All sessions"
      action={
        <NavAction onClick={() => navigate.sheet({ name: 'log' })}>
          <Icon name="plus" size={22} />
        </NavAction>
      }
    >
      {weeks.length === 0 ? (
        <Empty emoji="📒" title="Nothing logged yet">
          Finish a workout with the timer, or log one with the plus button.
        </Empty>
      ) : (
        weeks.map(([monday, items]) => (
          <section key={monday}>
            <div className="section-head px-1">
              <h3 className="group__title !m-0">{formatWeekRange(monday)}</h3>
              <span className="text-[13px] text-ink-2">{formatMinutes(items.reduce((sum, item) => sum + item.durationMin, 0))}</span>
            </div>
            <div className="group">
              {items.map((session) => (
                <button key={session.id} type="button" className="row" onClick={() => navigate.push({ name: 'session', sessionId: session.id })}>
                  <ModalityIcon modality={session.modality} size={34} />
                  <span className="row__main">
                    <span className="row__label">{session.title}</span>
                    <span className="row__sub" style={{ display: 'block' }}>
                      {formatDayMonth(session.date)} · {session.durationMin} min
                      {session.erg?.meters ? ` · ${session.erg.meters.toLocaleString('nl-NL')} m` : ''}
                      {session.run?.meters ? ` · ${formatKm(session.run.meters)}` : ''}
                      {session.rpe ? ` · effort ${session.rpe}/10` : ''}
                      {session.demo ? ' · sample' : ''}
                    </span>
                  </span>
                  <Icon name="chevron-right" size={16} className="row__chevron" strokeWidth={2.4} />
                </button>
              ))}
            </div>
          </section>
        ))
      )}
    </Page>
  );
}

const FEEL_TEXT = { easy: 'Easy', moderate: 'Moderate', hard: 'Hard', race: 'All out' } as const;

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
      title={session.title}
      action={
        <NavAction onClick={() => navigate.sheet({ name: 'log', sessionId: session.id })}>
          Edit
        </NavAction>
      }
    >
      <section className="flex flex-col gap-2 px-1">
        <h2 className="text-[26px] font-bold leading-tight">{session.title}</h2>
        <p className="text-[15px] text-ink-2">
          {formatDayLong(session.date)} · {formatTime(session.startedAtMs)}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <ModalityBadge modality={session.modality} extra={session.modalities} />
          <IntensityBadge intensity={session.intensity} />
        </div>
      </section>

      <Group>
        <Row label="Duration" value={formatMinutes(session.durationMin)} />
        {session.feel ? <Row label="Felt" value={FEEL_TEXT[session.feel]} /> : null}
        {session.rpe ? <Row label="Effort" value={`${session.rpe}/10`} /> : null}
        <Row label="Energy (estimate)" value={`${session.kcal} kcal`} />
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
              sub={`${LADDERS[exercise.exerciseId]?.name ?? 'Exercise'} · target ${exercise.target}${exercise.topOfRange ? ' · top of the range ✓' : ''}`}
              value={exercise.rounds.join(' · ')}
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
