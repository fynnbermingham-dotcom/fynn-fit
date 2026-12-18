import { useEffect, useMemo } from 'react';
import { addDays, dateOfMs, formatDayMonth, formatTime, formatWeekRange, isoWeekNumber, parseISODate, startOfWeek, todayISO, weekdayName } from '@/domain/dates';
import { LADDERS, ladderLevel } from '@/domain/exercises';
import { formatSplit, wattsFromSplit } from '@/domain/paces';
import { cycleWeekLabel, latestTest, planWeek, SEASON_FOCUS, SEASON_LABEL, weeksSinceTest, type DayRole } from '@/domain/plan';
import { weekToSchedule } from '@/domain/recommend';
import { easyShare, homeStreak, summarizeRange, summarizeWeek, weeklySeries } from '@/domain/stats';
import type { ISODate, Modality } from '@/domain/types';
import { navigate } from '@/state/router';
import { useClassifiedEvents, useCycle, useRecommendInputs, useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { useUi } from '@/state/ui';
import { ModalityIcon } from '@/ui/badges';
import { Legend, Meter, SplitBar, StackedColumns } from '@/ui/charts';
import { Row, Segmented } from '@/ui/controls';
import { formatKm, formatMinutes, MODALITY_COLOR, MODALITY_SHORT } from '@/ui/format';
import { Icon, type IconName } from '@/ui/Icon';
import { PaceTable } from '../sheets/Sheets';

const ROLE_INFO: Record<DayRole, { label: string; icon: IconName }> = {
  quality: { label: 'Quality erg', icon: 'bolt' },
  'strength-easy': { label: 'Strength + easy erg', icon: 'dumbbell' },
  club: { label: 'Club rowing', icon: 'oar' },
  walk: { label: 'Rest or easy walk', icon: 'moon' },
  rest: { label: 'Rest', icon: 'moon' },
};

const SERIES: { key: Modality; label: string; color: string }[] = (['erg', 'calisthenics', 'home', 'club', 'run', 'other'] as const).map((key) => ({
  key,
  label: MODALITY_SHORT[key],
  color: MODALITY_COLOR[key],
}));

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

// ---------------------------------------------------------------------------
// Week
// ---------------------------------------------------------------------------

function WeekTargets({ monday }: { monday: ISODate }) {
  const sessions = useApp((state) => state.sessions);
  const nowMs = useApp((state) => state.nowMs);
  const summary = useMemo(() => summarizeWeek(sessions, monday), [sessions, monday]);
  const streak = useMemo(() => homeStreak(sessions, todayISO(nowMs)), [sessions, nowMs]);
  const share = easyShare(summary);
  const targets = [
    { label: 'Home sessions', value: `${summary.homeSessions} of 2`, ratio: summary.homeSessions / 2 },
    { label: 'Minutes at home', value: `${summary.homeMinutes} of 90`, ratio: summary.homeMinutes / 90 },
    { label: 'Strength', value: `${summary.strengthSessions} of 1`, ratio: summary.strengthSessions },
  ];
  return (
    <section className="card flex flex-col gap-3">
      <div className="card__head">
        <span className="card__title">This week’s targets</span>
        <span className="card__meta">{formatMinutes(summary.minutes)} in total</span>
      </div>
      {targets.map((target) => (
        <div key={target.label} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between text-[15px]">
            <span>{target.label}</span>
            <span className="flex items-center gap-1 font-semibold tabular-nums">
              {target.ratio >= 1 ? <Icon name="check-circle" size={16} className="text-good" /> : null}
              {target.value}
            </span>
          </div>
          <Meter ratio={target.ratio} color={target.ratio >= 1 ? 'var(--good)' : 'var(--tint)'} />
        </div>
      ))}
      <div className="grid grid-cols-3 gap-2 border-t border-separator pt-3 text-center">
        <div>
          <div className="stat__value !text-[20px]">{formatKm(summary.ergMeters)}</div>
          <div className="stat__label">on the erg</div>
        </div>
        <div>
          <div className="stat__value !text-[20px]">{share === undefined ? '–' : percent(share)}</div>
          <div className="stat__label">easy minutes</div>
        </div>
        <div>
          <div className="stat__value !text-[20px]">
            {streak}
            {streak > 0 ? ' 🔥' : ''}
          </div>
          <div className="stat__label">{streak === 1 ? 'week streak' : 'weeks streak'}</div>
        </div>
      </div>
    </section>
  );
}

function WeekDays({ monday }: { monday: ISODate }) {
  const inputs = useRecommendInputs();
  const allSessions = useApp((state) => state.sessions);
  const events = useClassifiedEvents();
  const setTodayDate = useUi((state) => state.setTodayDate);
  const today = todayISO(inputs.nowMs);
  const plans = useMemo(() => planWeek(inputs, monday), [inputs, monday]);

  return (
    <div className="group">
      {plans.map((plan) => {
        const date = plan.date;
        const done = allSessions.filter((session) => session.date === date).sort((a, b) => a.startedAtMs - b.startedAtMs);
        const planned = inputs.scheduled.filter((item) => item.date === date && item.status === 'planned');
        const doneElsewhere = inputs.scheduled.filter((item) => item.date === date && item.status === 'done' && !done.some((session) => session.scheduledId === item.id));
        const calendarWorkouts = events.filter(
          (event) =>
            (event.kind === 'club' || (event.kind === 'fitness' && !event.fitness?.byApp)) &&
            !event.allDay &&
            dateOfMs(event.startMs) === date &&
            !done.some((session) => session.title === event.title || (event.kind === 'club' && session.modality === 'club')),
        );
        const role = ROLE_INFO[plan.role];
        const isToday = date === today;
        const empty = done.length === 0 && planned.length === 0 && doneElsewhere.length === 0 && calendarWorkouts.length === 0;
        const needsPlan = empty && date >= today && (plan.role === 'quality' || plan.role === 'strength-easy');
        return (
          <button
            key={date}
            type="button"
            className="row !items-start"
            onClick={() => {
              setTodayDate(date);
              navigate.tab('today');
            }}
          >
            <span className={`flex w-11 shrink-0 flex-col items-center ${isToday ? 'text-tint-text' : ''}`}>
              <span className="text-[12px] font-semibold uppercase text-ink-3">{weekdayName(plan.weekday).slice(0, 3)}</span>
              <span className="text-[20px] font-semibold tabular-nums">{parseISODate(date).getDate()}</span>
            </span>
            <span className="row__main flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-2">
                <Icon name={role.icon} size={14} />
                {plan.template && plan.role !== 'club' && plan.role !== 'rest' && plan.role !== 'walk' ? plan.template.title : role.label}
                {plan.applied.includes('readiness') || plan.applied.includes('ill') ? ' · adjusted' : ''}
              </span>
              {done.map((session) => (
                <span key={session.id} className="flex items-center gap-1.5 text-[15px]">
                  <Icon name="check-circle" size={16} className="shrink-0 text-good" />
                  <span className="truncate">{session.title}</span>
                  <span className="shrink-0 text-ink-2">· {session.durationMin} min</span>
                </span>
              ))}
              {doneElsewhere.map((item) => (
                <span key={item.id} className="flex items-center gap-1.5 text-[15px]">
                  <Icon name="check-circle" size={16} className="shrink-0 text-good" />
                  <span className="truncate">{item.template.title}</span>
                  <span className="shrink-0 text-ink-2">· done on another day</span>
                </span>
              ))}
              {planned.map((item) => (
                <span key={item.id} className="flex items-center gap-1.5 text-[15px]">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: MODALITY_COLOR[item.template.modality] }} />
                  <span className="truncate">{item.template.title}</span>
                  <span className="shrink-0 text-ink-2">· {formatTime(item.startMs)}</span>
                </span>
              ))}
              {calendarWorkouts.map((event) => (
                <span key={event.id} className="flex items-center gap-1.5 text-[15px] text-ink-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: event.kind === 'club' ? 'var(--club)' : MODALITY_COLOR[event.fitness?.modality ?? 'other'] }} />
                  <span className="truncate">{event.title}</span>
                  <span className="shrink-0">· {formatTime(event.startMs)}</span>
                </span>
              ))}
              {needsPlan ? <span className="text-[14px] text-tint-text">Not planned yet</span> : null}
            </span>
            <Icon name="chevron-right" size={16} className="row__chevron mt-3" strokeWidth={2.4} />
          </button>
        );
      })}
    </div>
  );
}

function WeekView() {
  const nowMs = useApp((state) => state.nowMs);
  const ensureRange = useApp((state) => state.ensureRange);
  const planEnabled = useApp((state) => state.prefs.plan.enabled);
  const stored = useUi((state) => state.plannerMonday);
  const setMonday = useUi((state) => state.setPlannerMonday);
  const inputs = useRecommendInputs();
  const today = todayISO(nowMs);
  const thisMonday = startOfWeek(today);
  const monday = stored ?? thisMonday;
  const { season, cycleWeek } = useCycle(monday);
  const toPlan = useMemo(() => (monday >= thisMonday ? weekToSchedule(inputs, monday) : []), [inputs, monday, thisMonday]);

  useEffect(() => {
    ensureRange(monday);
  }, [monday, ensureRange]);

  return (
    <>
      <div className="flex items-center gap-1">
        <button type="button" className="icon-btn" aria-label="Previous week" onClick={() => setMonday(addDays(monday, -7))}>
          <Icon name="chevron-left" size={20} strokeWidth={2.4} />
        </button>
        <div className="flex-1 text-center">
          <div className="text-[17px] font-semibold">{formatWeekRange(monday)}</div>
          {planEnabled ? (
            <div className="text-[13px] text-ink-2">
              {SEASON_LABEL[season]} · {cycleWeekLabel(cycleWeek)}
            </div>
          ) : null}
        </div>
        <button type="button" className="icon-btn" aria-label="Next week" onClick={() => setMonday(addDays(monday, 7))}>
          <Icon name="chevron-right" size={20} strokeWidth={2.4} />
        </button>
      </div>
      {monday !== thisMonday ? (
        <button type="button" className="link self-center" onClick={() => setMonday(undefined)}>
          Back to this week
        </button>
      ) : null}
      {planEnabled ? <p className="px-1 text-[14px] text-ink-2">{SEASON_FOCUS[season]}</p> : null}
      {toPlan.length ? (
        <button type="button" className="btn btn--primary" onClick={() => navigate.sheet({ name: 'planWeek', monday })}>
          <Icon name="sparkles" size={18} />
          Plan my week ({toPlan.length} {toPlan.length === 1 ? 'session' : 'sessions'})
        </button>
      ) : null}
      <WeekDays monday={monday} />
      <WeekTargets monday={monday} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

function ProgressView() {
  const sessions = useApp((state) => state.sessions);
  const tests = useApp((state) => state.tests);
  const progression = useApp((state) => state.progression);
  const nowMs = useApp((state) => state.nowMs);
  const split = useTwoKSplit();
  const today = todayISO(nowMs);
  const thisMonday = startOfWeek(today);
  const series = useMemo(() => weeklySeries(sessions, thisMonday, 8), [sessions, thisMonday]);
  const last4 = useMemo(() => summarizeRange(sessions, addDays(thisMonday, -21), addDays(thisMonday, 6)), [sessions, thisMonday]);
  const week = series.at(-1);
  const test = latestTest(tests);
  const since = weeksSinceTest(tests, today);
  const recent = sessions.slice(0, 5);
  const chartData = series.map((summary) => ({
    key: summary.monday,
    label: formatDayMonth(summary.monday).split(' ')[0] ?? '',
    title: `Week ${isoWeekNumber(summary.monday)} (${formatWeekRange(summary.monday)})`,
    values: summary.byModality,
  }));
  const eightWeekTotals = SERIES.map((item) => ({ ...item, minutes: series.reduce((sum, summary) => sum + summary.byModality[item.key], 0) }));
  const intensityTotal = last4.easyMinutes + last4.moderateMinutes + last4.hardMinutes;

  return (
    <>
      <section className="card">
        <div className="stat-grid">
          <div className="stat">
            <span className="stat__label">This week</span>
            <span className="stat__value">{formatMinutes(week?.minutes ?? 0)}</span>
            <span className="stat__note">{week?.sessions ?? 0} sessions</span>
          </div>
          <div className="stat">
            <span className="stat__label">Erg this week</span>
            <span className="stat__value">{formatKm(week?.ergMeters ?? 0)}</span>
            <span className="stat__note">{formatKm(last4.ergMeters)} in 4 weeks</span>
          </div>
          <div className="stat">
            <span className="stat__label">Average per week</span>
            <span className="stat__value">{formatMinutes(Math.round(last4.minutes / 4))}</span>
            <span className="stat__note">last 4 weeks</span>
          </div>
          <div className="stat">
            <span className="stat__label">Energy this week</span>
            <span className="stat__value">{(week?.kcal ?? 0).toLocaleString('nl-NL')} kcal</span>
            <span className="stat__note">estimate</span>
          </div>
          {last4.runs > 0 || (week?.runs ?? 0) > 0 ? (
            <div className="stat">
              <span className="stat__label">Running this week</span>
              <span className="stat__value">{formatKm(week?.runMeters ?? 0)}</span>
              <span className="stat__note">
                {formatKm(last4.runMeters)} in 4 weeks · {last4.runs} {last4.runs === 1 ? 'run' : 'runs'}
              </span>
            </div>
          ) : null}
        </div>
      </section>

      <section className="card flex flex-col gap-3">
        <div className="card__head">
          <span className="card__title">Minutes per week</span>
          <span className="card__meta">last 8 weeks</span>
        </div>
        <StackedColumns
          data={chartData}
          series={SERIES}
          format={(value) => `${Math.round(value)} min`}
          label="Training minutes per week by type, last 8 weeks"
        />
        <Legend items={eightWeekTotals.map((item) => ({ key: item.key, label: item.label, color: item.color, value: formatMinutes(item.minutes) }))} />
      </section>

      <section className="card flex flex-col gap-2.5">
        <div className="card__head">
          <span className="card__title">Easy and hard</span>
          <span className="card__meta">last 4 weeks</span>
        </div>
        <SplitBar
          label="Share of easy, moderate and hard minutes"
          parts={[
            { key: 'easy', value: last4.easyMinutes, color: 'color-mix(in srgb, var(--tint) 38%, var(--surface))' },
            { key: 'moderate', value: last4.moderateMinutes, color: 'color-mix(in srgb, var(--tint) 68%, var(--surface))' },
            { key: 'hard', value: last4.hardMinutes, color: 'var(--tint)' },
          ]}
        />
        <p className="text-[14px] text-ink-2">
          {intensityTotal > 0
            ? `${percent(last4.easyMinutes / intensityTotal)} easy · ${percent(last4.moderateMinutes / intensityTotal)} moderate · ${percent(last4.hardMinutes / intensityTotal)} hard. Endurance grows best with about 80% easy.`
            : 'Log a few sessions to see how easy and hard work balance out.'}
        </p>
      </section>

      <section>
        <h3 className="group__title">Erg fitness</h3>
        <div className="group">
          <Row
            icon="trophy"
            label={`2k split ${formatSplit(split)} /500 m`}
            sub={
              test
                ? `${test.kind === '2k' ? '2k test' : '30-minute test'} on ${formatDayMonth(test.date)} · ${Math.round(wattsFromSplit(split))} W${since !== undefined && since >= 8 ? ' · a new test is due' : ''}`
                : undefined
            }
            onClick={() => navigate.push({ name: 'tests' })}
          />
        </div>
        <h3 className="group__title">Your paces</h3>
        <PaceTable split={split} />
      </section>

      <section>
        <h3 className="group__title">Strength levels</h3>
        <div className="group">
          {Object.values(LADDERS).map((ladder) => {
            const level = ladderLevel(ladder.id, progression);
            return (
              <Row
                key={ladder.id}
                label={ladder.name}
                sub={level ? `${level.info.name} · ${level.info.reps ? `${level.info.reps} reps` : `${level.info.holdSec} s`}${level.info.perSide ? ' each side' : ''}` : undefined}
                value={level ? `${level.level + 1}/${ladder.levels.length}` : undefined}
                onClick={() => navigate.push({ name: 'strength' })}
              />
            );
          })}
        </div>
      </section>

      <section>
        <div className="section-head px-1">
          <h3 className="group__title !m-0">Recent sessions</h3>
          <button type="button" className="link" onClick={() => navigate.push({ name: 'history' })}>
            All
          </button>
        </div>
        {recent.length ? (
          <div className="group">
            {recent.map((session) => (
              <button key={session.id} type="button" className="row" onClick={() => navigate.push({ name: 'session', sessionId: session.id })}>
                <ModalityIcon modality={session.modality} size={34} />
                <span className="row__main">
                  <span className="row__label">{session.title}</span>
                  <span className="row__sub" style={{ display: 'block' }}>
                    {formatDayMonth(session.date)} · {session.durationMin} min{session.rpe ? ` · effort ${session.rpe}/10` : ''}
                  </span>
                </span>
                <Icon name="chevron-right" size={16} className="row__chevron" strokeWidth={2.4} />
              </button>
            ))}
          </div>
        ) : (
          <p className="hint px-1">Nothing logged yet. Finish a workout or log one with the play button.</p>
        )}
      </section>
    </>
  );
}

export function PlannerScreen() {
  const view = useUi((state) => state.plannerView);
  const setView = useUi((state) => state.setPlannerView);
  return (
    <main className="screen">
      <div className="screen__inner stack">
        <header className="large-header">
          <div className="large-header__row">
            <h1 className="large-title">Planner</h1>
            <button type="button" className="icon-btn" aria-label="Log a workout" onClick={() => navigate.sheet({ name: 'log' })}>
              <Icon name="plus" size={24} />
            </button>
          </div>
        </header>
        <Segmented
          label="View"
          value={view}
          options={[
            { value: 'week', label: 'Week' },
            { value: 'progress', label: 'Progress' },
          ]}
          onChange={setView}
        />
        {view === 'week' ? <WeekView /> : <ProgressView />}
      </div>
    </main>
  );
}

