import { useMemo, useState } from 'react';
import { goalProgress } from '@/domain/calc';
import { formatShortDate } from '@/domain/dates';
import { summarizeRange, topSources } from '@/domain/insights';
import { getNutrient, goalSourceLabel, isCustomKey } from '@/domain/nutrients';
import type { NutrientKey } from '@/domain/types';
import { formatPercent } from '@/domain/units';
import { navigate } from '@/state/router';
import { useEntriesByDate, useNutrientViews, useToday } from '@/state/selectors';
import { useApp } from '@/state/store';
import { ColumnChart, RankedBars, StatusBadge } from '@/ui/charts';
import { Empty, Group, Row, Segmented } from '@/ui/controls';
import { formatNutrient } from '@/ui/format';
import { NavAction, Page } from '@/ui/overlay';
import { axisLabel, rangeDates, rangeSubtitle, type RangeKind } from './range';

export function NutrientDetail({ nutrient }: { nutrient: NutrientKey }) {
  const today = useToday();
  const views = useNutrientViews();
  const view = views(nutrient);
  const byDate = useEntriesByDate();
  const goal = useApp((state) => state.goals.nutrients[nutrient]);
  const weekStartsOn = useApp((state) => state.settings.weekStartsOn);
  const [kind, setKind] = useState<Exclude<RangeKind, 'day'>>('week');

  const dates = useMemo(() => rangeDates(kind, today, weekStartsOn), [kind, today, weekStartsOn]);
  const summary = useMemo(() => summarizeRange(dates, byDate), [dates, byDate]);
  const entries = useMemo(() => dates.flatMap((date) => byDate.get(date) ?? []), [dates, byDate]);
  const sources = useMemo(() => topSources(entries, nutrient, 8), [entries, nutrient]);
  const todayValue = (byDate.get(today) ?? []).length > 0 ? summarizeRange([today], byDate).totals[nutrient] ?? 0 : 0;
  const average = summary.averages[nutrient] ?? 0;
  const logged = summary.days.filter((day) => day.entryCount > 0);
  const statuses = logged.map((day) => goalProgress(day.totals[nutrient] ?? 0, goal).status);
  const overDays = statuses.filter((status) => status === 'over').length;
  const metDays = statuses.filter((status) => status === 'met').length;
  const todayProgress = goalProgress(todayValue, goal);
  const source = isCustomKey(nutrient) ? undefined : getNutrient(nutrient).goalSource;
  const format = (value: number) => formatNutrient(view, value);

  return (
    <Page title={view.label} action={<NavAction onClick={() => navigate.push({ name: 'goals' })}>Goal</NavAction>}>
      <Segmented
        label="Period"
        value={kind}
        onChange={(value) => setKind(value)}
        options={[
          { value: 'week', label: 'This week' },
          { value: 'month', label: 'Last 30 days' },
        ]}
      />

      <section className="card" aria-label={`${view.label} per day`}>
        <div className="stat-grid">
          <div className="stat">
            <span className="stat__label">Today</span>
            <span className="stat__value">{format(todayValue)}</span>
            {goal ? <StatusBadge status={todayProgress.status} kind={goal.kind} /> : null}
          </div>
          <div className="stat">
            <span className="stat__label">Average per logged day</span>
            <span className="stat__value">{format(average)}</span>
            {goal ? <span className="stat__note">{formatPercent(average / goal.amount)} of {goal.kind === 'limit' ? 'limit' : 'target'}</span> : null}
          </div>
        </div>
        <div className="chart-wrap">
          <ColumnChart
            label={`${view.label} per day, ${rangeSubtitle(kind, dates)}`}
            data={summary.days.map((day) => ({
              key: day.date,
              label: axisLabel(kind, day.date),
              title: formatShortDate(day.date),
              value: day.entryCount > 0 ? (day.totals[nutrient] ?? 0) * view.factor : undefined,
            }))}
            goal={goal ? goal.amount * view.factor : undefined}
            goalKind={goal?.kind}
            format={(value) => formatNutrient({ ...view, factor: 1 }, value)}
            labelEvery={kind === 'month' ? 5 : 1}
          />
        </div>
      </section>

      <Group
        title="Your goal"
        footer={goal && source ? `Default from the ${goalSourceLabel(source)}. Change it to suit you.` : undefined}
      >
        {goal ? (
          <>
            <Row label={goal.kind === 'limit' ? 'Daily limit' : 'Daily target'} value={format(goal.amount)} />
            {logged.length > 0 ? (
              <Row
                label={goal.kind === 'limit' ? 'Days over the limit' : 'Days target met'}
                value={`${goal.kind === 'limit' ? overDays : metDays} of ${logged.length}`}
              />
            ) : null}
          </>
        ) : (
          <Row label="No goal set" sub="Add a target or a limit to see progress." />
        )}
        <Row label="Change goal" icon="target" tone="tint" onClick={() => navigate.push({ name: 'goals' })} />
      </Group>

      <section className="card" aria-label="Top sources">
        <div className="card__head">
          <h2 className="card__title">Where it came from</h2>
          <span className="card__meta">{rangeSubtitle(kind, dates)}</span>
        </div>
        {sources.length === 0 ? (
          <Empty title={`No ${view.label.toLowerCase()} logged in this period`} />
        ) : (
          <RankedBars
            items={sources.map((item) => ({
              id: item.id,
              label: (
                <>
                  {item.emoji ? `${item.emoji} ` : ''}
                  {item.name}
                </>
              ),
              value: (
                <>
                  <strong>{format(item.amount)}</strong> · {formatPercent(item.share)}
                </>
              ),
              share: item.share,
              onClick: item.productId ? () => navigate.push({ name: 'product', productId: item.productId ?? '' }) : undefined,
            }))}
          />
        )}
      </section>
    </Page>
  );
}
