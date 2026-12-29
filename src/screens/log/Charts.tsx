/** Looking back: this week's targets, minutes per week, and how much was easy or hard. */
import { useMemo } from 'react';
import { addDays, formatDayMonth, formatWeekRange, isoWeekNumber, startOfWeek, todayISO } from '@/domain/dates';
import { easyShare, homeStreak, summarizeRange, summarizeWeek, weeklySeries } from '@/domain/stats';
import type { ISODate, Modality } from '@/domain/types';
import { useApp } from '@/state/store';
import { Legend, Meter, SplitBar, StackedColumns } from '@/ui/charts';
import { formatKm, formatMinutes, MODALITY_COLOR, MODALITY_SHORT } from '@/ui/format';
import { Icon } from '@/ui/Icon';

const SERIES: { key: Modality; label: string; color: string }[] = (['erg', 'calisthenics', 'home', 'club', 'run', 'other'] as const).map((key) => ({
  key,
  label: MODALITY_SHORT[key],
  color: MODALITY_COLOR[key],
}));

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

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
          <Meter ratio={target.ratio} color={target.ratio >= 1 ? 'var(--good)' : 'var(--series)'} />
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
          </div>
          <div className="stat__label">{streak === 1 ? 'week streak' : 'weeks streak'}</div>
        </div>
      </div>
    </section>
  );
}

export function Charts() {
  const sessions = useApp((state) => state.sessions);
  const nowMs = useApp((state) => state.nowMs);
  const today = todayISO(nowMs);
  const thisMonday = startOfWeek(today);
  const series = useMemo(() => weeklySeries(sessions, thisMonday, 8), [sessions, thisMonday]);
  const last4 = useMemo(() => summarizeRange(sessions, addDays(thisMonday, -21), addDays(thisMonday, 6)), [sessions, thisMonday]);
  const week = series.at(-1);
  const chartData = series.map((summary) => ({
    key: summary.monday,
    label: formatDayMonth(summary.monday).split(' ')[0] ?? '',
    title: `Week ${isoWeekNumber(summary.monday)} (${formatWeekRange(summary.monday)})`,
    values: summary.byModality,
  }));
  const eightWeekTotals = SERIES.map((item) => ({ ...item, minutes: series.reduce((sum, summary) => sum + summary.byModality[item.key], 0) }));
  // Only what you actually did in these weeks gets a colour in the legend.
  const used = eightWeekTotals.filter((item) => item.minutes > 0);
  const intensityTotal = last4.easyMinutes + last4.moderateMinutes + last4.hardMinutes;

  return (
    <>
      <WeekTargets monday={thisMonday} />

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
        </div>
      </section>

      <section className="card flex flex-col gap-3">
        <div className="card__head">
          <span className="card__title">Minutes per week</span>
          <span className="card__meta">last 8 weeks</span>
        </div>
        <StackedColumns
          data={chartData}
          series={used}
          format={(value) => `${Math.round(value)} min`}
          label="Training minutes per week by type, last 8 weeks"
        />
        <Legend items={used.map((item) => ({ key: item.key, label: item.label, color: item.color, value: formatMinutes(item.minutes) }))} />
      </section>

      <section className="card flex flex-col gap-2.5">
        <div className="card__head">
          <span className="card__title">Easy and hard</span>
          <span className="card__meta">last 4 weeks</span>
        </div>
        <SplitBar
          label="Share of easy, moderate and hard minutes"
          parts={[
            { key: 'easy', value: last4.easyMinutes, color: 'var(--cal)' },
            { key: 'moderate', value: last4.moderateMinutes, color: 'var(--erg)' },
            { key: 'hard', value: last4.hardMinutes, color: 'var(--critical)' },
          ]}
        />
        <p className="text-[14px] text-ink-2">
          {intensityTotal > 0
            ? `${percent(last4.easyMinutes / intensityTotal)} easy · ${percent(last4.moderateMinutes / intensityTotal)} moderate · ${percent(last4.hardMinutes / intensityTotal)} hard. Endurance grows best with about 80% easy.`
            : 'Log a few sessions to see how easy and hard work balance out.'}
        </p>
      </section>
    </>
  );
}
