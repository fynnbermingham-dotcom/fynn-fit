/** The training week: what each day is for, and one button to put it in the calendar. */
import { useEffect, useMemo } from 'react';
import { addDays, dateOfMs, daysBetween, formatTime, formatWeekRange, parseISODate, startOfWeek, todayISO, weekdayName } from '@/domain/dates';
import { fridayBlock, planWeek, type DayPlan } from '@/domain/plan';
import { weekToSchedule } from '@/domain/recommend';
import type { ISODate } from '@/domain/types';
import { navigate } from '@/state/router';
import { useClassifiedEvents, useRecommendInputs } from '@/state/selectors';
import { useApp } from '@/state/store';
import { useUi } from '@/state/ui';
import { Icon } from '@/ui/Icon';
import { Blade, oarForModality, oarForRole } from '@/ui/oars';

function DayRow({ plan }: { plan: DayPlan }) {
  const { date } = plan;
  const nowMs = useApp((state) => state.nowMs);
  const session = useApp((state) => state.sessions.find((item) => item.date === date));
  const planned = useApp((state) => state.scheduled.find((item) => item.date === date && item.status === 'planned'));
  const noClub = plan.applied.includes('no-club');
  const event = useClassifiedEvents().find(
    (item) => !(noClub && item.kind === 'club') && (item.kind === 'club' || (item.kind === 'fitness' && !item.fitness?.byApp)) && !item.allDay && dateOfMs(item.startMs) === date,
  );
  const setTodayDate = useUi((state) => state.setTodayDate);
  const today = todayISO(nowMs);

  let kind = plan.template ? oarForModality(plan.template.modality) : oarForRole(plan.role);
  let title = plan.restToday ? 'Rest' : plan.template?.title ?? (plan.role === 'club' ? 'Club rowing' : 'Rest');
  let sub = '';
  if (session) {
    kind = oarForModality(session.modality);
    title = session.title;
    sub = `Done, ${session.durationMin} min`;
  } else if (planned) {
    kind = oarForModality(planned.template.modality);
    title = planned.template.title;
    sub = `${formatTime(planned.startMs)}, ${planned.template.durationMin} min`;
  } else if (event) {
    kind = oarForModality(event.fitness?.modality ?? 'other');
    title = event.kind === 'club' ? 'Club rowing' : event.title;
    sub = formatTime(event.startMs);
  } else if (plan.template) {
    sub = date < today ? 'Not logged' : `${plan.template.durationMin} min, no time picked yet`;
  }

  if (plan.change && !plan.change.kept && !session && date >= today) {
    const how = plan.change.kind === 'easy' ? 'easy after a hard row' : `${plan.change.kind === 'light' ? 'lighter' : 'shorter'} than the plan`;
    sub = `${sub.replace(', no time picked yet', '')}, ${how}`;
  }

  return (
    <button
      type="button"
      className={`week-row${date === today ? ' week-row--today' : ''}`}
      onClick={() => {
        setTodayDate(date);
        navigate.tab('today');
      }}
    >
      <span className="week-row__day">
        <span>{weekdayName(plan.weekday).slice(0, 3)}</span>
        <span className="week-row__number">{parseISODate(date).getDate()}</span>
      </span>
      <span className="week-row__oar">{kind ? <Blade kind={kind} size={42} /> : null}</span>
      <span className={`week-row__main${kind ? '' : ' week-row__main--rest'}`}>
        <span className="week-row__title">{title}</span>
        {sub ? <span className="week-row__sub">{sub}</span> : null}
      </span>
      {session ? <Icon name="check" size={22} strokeWidth={3.2} className="text-good" /> : <Icon name="chevron-right" size={16} className="row__chevron" strokeWidth={2.4} />}
    </button>
  );
}

export function WeekScreen() {
  const nowMs = useApp((state) => state.nowMs);
  const ensureRange = useApp((state) => state.ensureRange);
  const google = useApp((state) => state.prefs.calendar.mode === 'google');
  const stored = useUi((state) => state.weekMonday);
  const setMonday = useUi((state) => state.setWeekMonday);
  const inputs = useRecommendInputs();
  const thisMonday = startOfWeek(todayISO(nowMs));
  const monday: ISODate = stored ?? thisMonday;
  const plans = useMemo(() => planWeek(inputs, monday), [inputs, monday]);
  const cycleWeek = plans[0]?.cycleWeek ?? 1;
  const block = fridayBlock(inputs, monday);
  const toPlan = useMemo(() => (monday >= thisMonday ? weekToSchedule(inputs, monday) : []), [inputs, monday, thisMonday]);

  useEffect(() => {
    ensureRange(monday);
  }, [monday, ensureRange]);

  return (
    <main className="screen">
      <div className="screen__inner stack">
        <header className="large-header">
          <div className="large-header__row">
            <h1 className="large-title">{formatWeekRange(monday)}</h1>
            <div className="flex">
              <button type="button" className="icon-btn" aria-label="Previous week" onClick={() => setMonday(addDays(monday, -7))}>
                <Icon name="chevron-left" size={24} strokeWidth={2.6} />
              </button>
              <button type="button" className="icon-btn" aria-label="Next week" onClick={() => setMonday(addDays(monday, 7))}>
                <Icon name="chevron-right" size={24} strokeWidth={2.6} />
              </button>
            </div>
          </div>
          <p className="large-header__sub">
            {block?.easy ? `Easy week ${daysBetween(block.friday, monday) < 7 ? 1 : 2} of 2` : block ? 'Normal week' : cycleWeek === 4 ? 'Light week' : `Build week ${cycleWeek} of 3`}
            {monday !== thisMonday ? (
              <button type="button" className="link ml-3" onClick={() => setMonday(undefined)}>
                Back to this week
              </button>
            ) : null}
          </p>
        </header>
        <div className="group">
          {plans.map((plan) => (
            <DayRow key={plan.date} plan={plan} />
          ))}
        </div>
        {toPlan.length ? (
          <button type="button" className="btn btn--primary" onClick={() => navigate.sheet({ name: 'planWeek', monday })}>
            Plan {toPlan.length === 1 ? '1 workout' : `${toPlan.length} workouts`} in {google ? 'Google Calendar' : 'the calendar'}
          </button>
        ) : null}
      </div>
    </main>
  );
}
