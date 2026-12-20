import { useMemo, useState, type ReactNode } from 'react';
import { goalProgress, macroEnergy } from '@/domain/calc';
import { formatShortDate, MEAL_LABELS, type ISODate } from '@/domain/dates';
import { additiveCounts, changeRatio, spendingStats, summarizeRange, topSpending, type RangeSummary } from '@/domain/insights';
import { additiveInfo } from '@/domain/additives';
import { GROUP_LABELS, KJ_PER_KCAL } from '@/domain/nutrients';
import { MEAL_TYPES, type NutrientGroup, type NutrientKey } from '@/domain/types';
import { formatMoney, formatNumber, formatPercent } from '@/domain/units';
import { navigate } from '@/state/router';
import { allNutrientKeys, groupOfKey, useEntriesByDate, useNutrientViews, useToday } from '@/state/selectors';
import { useApp } from '@/state/store';
import { ColumnChart, MeterRow, RankedBars, StackedBar, StatusBadge } from '@/ui/charts';
import { Empty, Segmented } from '@/ui/controls';
import { formatNutrient, formatNutrientNumber, remainingText } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { axisLabel, rangeDates, rangeSubtitle, rangeTitle, RANGE_OPTIONS, shiftAnchor, type RangeKind } from './range';

type GroupFilter = 'all' | NutrientGroup;

const GROUP_FILTERS: { value: GroupFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'macros', label: 'Macros' },
  { value: 'minerals', label: 'Minerals' },
  { value: 'vitamins', label: 'Vitamins' },
  { value: 'custom', label: 'Your own' },
];

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="stat">
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      {note ? <span className="stat__note">{note}</span> : null}
    </div>
  );
}

interface Highlight {
  key: string;
  status: 'ok' | 'near' | 'over' | 'met' | 'none';
  text: string;
}

function highlightsFor(
  summary: RangeSummary,
  previous: RangeSummary,
  keys: readonly NutrientKey[],
  goals: ReturnType<typeof useApp.getState>['goals'],
  label: (key: NutrientKey) => string,
  money: (value: number) => string,
  kind: RangeKind,
): Highlight[] {
  const logged = summary.days.filter((day) => day.entryCount > 0);
  if (logged.length === 0) return [];
  const list: Highlight[] = [];
  for (const key of keys) {
    const goal = goals.nutrients[key];
    if (!goal) continue;
    const statuses = logged.map((day) => goalProgress(day.totals[key] ?? 0, goal).status);
    if (goal.kind === 'limit') {
      const over = statuses.filter((status) => status === 'over').length;
      if (over > 0) {
        list.push({
          key,
          status: 'over',
          text:
            kind === 'day'
              ? `${label(key)} is over your limit.`
              : `${label(key)} was over your limit on ${over} of ${logged.length} logged days.`,
        });
      }
    } else {
      const met = statuses.filter((status) => status === 'met').length;
      if (kind !== 'day' && met > 0) {
        list.push({ key, status: 'met', text: `${label(key)} target met on ${met} of ${logged.length} logged days.` });
      }
    }
  }
  if (kind !== 'day' && summary.cost > 0) {
    const change = changeRatio(summary.cost, previous.cost);
    list.push({
      key: 'spend',
      status: 'none',
      text:
        change === undefined
          ? `You spent ${money(summary.cost)} on food in this period.`
          : `You spent ${money(summary.cost)}, ${formatPercent(Math.abs(change))} ${change >= 0 ? 'more' : 'less'} than the period before.`,
    });
  }
  return list.slice(0, 5);
}

export function InsightsScreen() {
  const today = useToday();
  const [kind, setKind] = useState<RangeKind>('week');
  const [anchor, setAnchor] = useState<ISODate>(today);
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('all');
  const byDate = useEntriesByDate();
  const settings = useApp((state) => state.settings);
  const goals = useApp((state) => state.goals);
  const customNutrients = useApp((state) => state.customNutrients);
  const views = useNutrientViews();

  const dates = useMemo(() => rangeDates(kind, anchor, settings.weekStartsOn), [kind, anchor, settings.weekStartsOn]);
  const previousDates = useMemo(
    () => rangeDates(kind, shiftAnchor(kind, anchor, -1), settings.weekStartsOn),
    [kind, anchor, settings.weekStartsOn],
  );
  const summary = useMemo(() => summarizeRange(dates, byDate), [dates, byDate]);
  const previous = useMemo(() => summarizeRange(previousDates, byDate), [previousDates, byDate]);
  const entries = useMemo(() => dates.flatMap((date) => byDate.get(date) ?? []), [dates, byDate]);
  const spending = useMemo(() => spendingStats(entries, summary.loggedDays), [entries, summary.loggedDays]);
  const topFoods = useMemo(() => topSpending(entries, 5), [entries]);
  const additives = useMemo(() => additiveCounts(entries), [entries]);

  const isDay = kind === 'day';
  const values = isDay ? summary.totals : summary.averages;
  const energyFactor = settings.energyUnit === 'kJ' ? KJ_PER_KCAL : 1;
  const energyGoal = goals.nutrients.energy;
  const money = (value: number) => formatMoney(value, settings.currency);
  const lastDate = dates[dates.length - 1] ?? today;
  const canGoForward = lastDate < today;
  const perDay = isDay ? 'this day' : 'average per logged day';

  const nutrientKeys = useMemo(() => {
    return allNutrientKeys(customNutrients).filter((key) => {
      if (key === 'energy') return false;
      if (groupFilter !== 'all' && groupOfKey(key) !== groupFilter) return false;
      // Net carbs only add something when they differ from carbohydrates
      // (EU labels already leave fibre out of carbohydrates).
      if (key === 'netCarbs' && goals.nutrients.netCarbs === undefined) {
        if (Math.abs((values.netCarbs ?? 0) - (values.carbs ?? 0)) < 0.05) return false;
      }
      return goals.nutrients[key] !== undefined || (values[key] ?? 0) > 0;
    });
  }, [customNutrients, groupFilter, goals.nutrients, values]);

  const highlights = highlightsFor(
    summary,
    previous,
    settings.dashboardNutrients.concat(['protein', 'fiber']),
    goals,
    (key) => views(key).label,
    money,
    kind,
  );

  const macro = macroEnergy(values);

  return (
    <main className="screen tab-screen" aria-label="Insights">
      <div className="screen__inner stack">
        <header className="large-header">
          <div className="large-header__row">
            <h1 className="large-title">Insights</h1>
          </div>
        </header>
        <Segmented
          label="Period"
          value={kind}
          onChange={(next) => {
            setKind(next);
            setAnchor(today);
          }}
          options={RANGE_OPTIONS}
        />
        <div className="period-nav">
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous period"
            onClick={() => setAnchor((current) => shiftAnchor(kind, current, -1))}
          >
            <Icon name="chevron-left" size={24} strokeWidth={2.4} />
          </button>
          <div className="period-nav__label">
            <div className="period-nav__title">{rangeTitle(kind, dates, today)}</div>
            <div className="period-nav__sub">{rangeSubtitle(kind, dates)}</div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Next period"
            disabled={!canGoForward}
            onClick={() => {
              const next = shiftAnchor(kind, anchor, 1);
              setAnchor(next > today ? today : next);
            }}
          >
            <Icon name="chevron-right" size={24} strokeWidth={2.4} />
          </button>
        </div>

        {summary.loggedDays === 0 ? (
          <div className="card">
            <Empty
              emoji="📊"
              title="Nothing logged in this period"
              action={
                <div className="btn-row">
                  <button type="button" className="btn btn--small btn--tinted" onClick={() => navigate.tab('today')}>
                    Log food
                  </button>
                  <button type="button" className="btn btn--small btn--tinted" onClick={() => navigate.push({ name: 'data' })}>
                    Load demo data
                  </button>
                </div>
              }
            >
              Charts and averages appear as soon as you log food.
            </Empty>
          </div>
        ) : (
          <>
            {highlights.length > 0 ? (
              <section className="card" aria-label="Highlights">
                <div className="card__head">
                  <h2 className="card__title">Highlights</h2>
                </div>
                <ul className="highlights">
                  {highlights.map((item) => (
                    <li key={item.key} className="highlight">
                      {item.status === 'over' ? (
                        <StatusBadge status="over" kind="limit" text="" />
                      ) : item.status === 'met' ? (
                        <StatusBadge status="met" kind="target" text="" />
                      ) : (
                        <Icon name="coin" size={16} className="icon--muted" />
                      )}
                      <span>{item.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section className="card" aria-label="Energy">
              <div className="card__head">
                <h2 className="card__title">Energy</h2>
                <span className="card__meta">{perDay}</span>
              </div>
              <div className="stat-grid">
                <Stat
                  label={isDay ? 'Eaten' : 'Average'}
                  value={
                    <>
                      {formatNumber((values.energy ?? 0) * energyFactor, 0)} <small>{settings.energyUnit}</small>
                    </>
                  }
                  note={energyGoal ? `${formatPercent((values.energy ?? 0) / energyGoal.amount)} of your goal` : undefined}
                />
                <Stat
                  label={isDay ? 'Entries' : 'Logged days'}
                  value={isDay ? formatNumber(summary.days[0]?.entryCount ?? 0, 0) : `${summary.loggedDays} of ${dates.length}`}
                />
              </div>
              {!isDay ? (
                <div className="chart-wrap">
                  <ColumnChart
                    label={`Energy per day, ${rangeSubtitle(kind, dates)}`}
                    data={summary.days.map((day) => ({
                      key: day.date,
                      label: axisLabel(kind, day.date),
                      title: formatShortDate(day.date),
                      value: day.entryCount > 0 ? (day.totals.energy ?? 0) * energyFactor : undefined,
                    }))}
                    goal={energyGoal ? energyGoal.amount * energyFactor : undefined}
                    goalKind={energyGoal?.kind}
                    format={(value) => `${formatNumber(value, 0)} ${settings.energyUnit}`}
                    labelEvery={kind === 'month' ? 5 : 1}
                  />
                </div>
              ) : null}
            </section>

            <section className="card" aria-label="Macronutrients">
              <div className="card__head">
                <h2 className="card__title">Macros</h2>
                <span className="card__meta">share of energy</span>
              </div>
              <div className="stack">
                <StackedBar
                  label="Share of energy"
                  parts={[
                    { key: 'protein', label: 'Protein', value: macro.protein, color: 'var(--protein)' },
                    { key: 'carbs', label: 'Carbs', value: macro.carbs, color: 'var(--carbs)' },
                    { key: 'fat', label: 'Fat', value: macro.fat, color: 'var(--fat)' },
                    ...(macro.alcohol > 0
                      ? [{ key: 'alcohol', label: 'Alcohol', value: macro.alcohol, color: 'var(--neutral-mark)' }]
                      : []),
                  ]}
                />
                <div className="meter-list">
                  {(['protein', 'carbs', 'fat', 'fiber'] as const).map((key) => {
                    const view = views(key);
                    const value = values[key] ?? 0;
                    const goal = goals.nutrients[key];
                    const progress = goalProgress(value, goal);
                    const color =
                      key === 'protein' ? 'var(--protein)' : key === 'carbs' ? 'var(--carbs)' : key === 'fat' ? 'var(--fat)' : undefined;
                    return (
                      <MeterRow
                        key={key}
                        label={view.label}
                        color={color}
                        swatch={color !== undefined}
                        value={
                          goal ? (
                            <>
                              <strong>{formatNutrientNumber(view, value)}</strong> / {formatNutrient(view, goal.amount)}
                            </>
                          ) : (
                            <strong>{formatNutrient(view, value)}</strong>
                          )
                        }
                        progress={progress}
                        kind={goal?.kind}
                        note={remainingText(view, progress, goal?.kind)}
                        onClick={() => navigate.push({ name: 'nutrient', nutrient: key })}
                        ariaLabel={`${view.label}: ${formatNutrient(view, value)} ${perDay}`}
                      />
                    );
                  })}
                </div>
              </div>
            </section>

            <section className="card" aria-label="Spending">
              <div className="card__head">
                <h2 className="card__title">Spending</h2>
                <span className="card__meta">{rangeSubtitle(kind, dates)}</span>
              </div>
              <div className="stack">
                <div className="stat-grid">
                  <Stat label="Spent" value={money(spending.total)} />
                  {!isDay ? <Stat label="Per logged day" value={money(spending.averagePerLoggedDay)} /> : null}
                  {spending.costPer1000Kcal !== undefined ? (
                    <Stat label="Per 1,000 kcal" value={money(spending.costPer1000Kcal)} />
                  ) : null}
                  {spending.costPer100gProtein !== undefined ? (
                    <Stat label="Per 100 g protein" value={money(spending.costPer100gProtein)} />
                  ) : null}
                </div>
                {!isDay && spending.total > 0 ? (
                  <ColumnChart
                    label={`Spending per day, ${rangeSubtitle(kind, dates)}`}
                    data={summary.days.map((day) => ({
                      key: day.date,
                      label: axisLabel(kind, day.date),
                      title: formatShortDate(day.date),
                      value: day.entryCount > 0 ? day.cost : undefined,
                    }))}
                    goal={goals.budget.daily}
                    goalKind="limit"
                    format={money}
                    labelEvery={kind === 'month' ? 5 : 1}
                  />
                ) : null}
                {spending.total > 0 ? (
                  <>
                    <h3 className="card__meta">By meal</h3>
                    <RankedBars
                      items={MEAL_TYPES.filter((meal) => spending.byMeal[meal] > 0).map((meal) => ({
                        id: meal,
                        label: MEAL_LABELS[meal],
                        value: (
                          <>
                            <strong>{money(spending.byMeal[meal])}</strong> · {formatPercent(spending.byMeal[meal] / spending.total)}
                          </>
                        ),
                        share: spending.byMeal[meal] / spending.total,
                      }))}
                    />
                    {topFoods.length > 0 ? (
                      <>
                        <h3 className="card__meta">Most spent on</h3>
                        <RankedBars
                          items={topFoods.map((item) => ({
                            id: item.id,
                            label: (
                              <>
                                {item.emoji ? `${item.emoji} ` : ''}
                                {item.name}
                              </>
                            ),
                            value: (
                              <>
                                <strong>{money(item.amount)}</strong> · {item.count}×
                              </>
                            ),
                            share: item.share,
                            onClick: item.productId ? () => navigate.push({ name: 'product', productId: item.productId ?? '' }) : undefined,
                          }))}
                        />
                      </>
                    ) : null}
                  </>
                ) : null}
                {spending.unpricedCount > 0 ? (
                  <p className="hint">
                    {spending.unpricedCount} logged {spending.unpricedCount === 1 ? 'item has' : 'items have'} no price, so
                    the real total is higher. Add prices to your foods to complete the picture.
                  </p>
                ) : null}
              </div>
            </section>

            <section className="card" aria-label="Nutrients">
              <div className="card__head">
                <h2 className="card__title">Nutrients</h2>
                <span className="card__meta">{perDay}</span>
              </div>
              <div className="chips-scroll insights-filter" role="radiogroup" aria-label="Nutrient group">
                {GROUP_FILTERS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className="chip chip--on-surface"
                    role="radio"
                    aria-checked={groupFilter === option.value}
                    onClick={() => setGroupFilter(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {nutrientKeys.length === 0 ? (
                <p className="hint">
                  {groupFilter === 'custom'
                    ? 'No values for your own nutrients in this period. Add them in Settings, then to your foods.'
                    : `No ${groupFilter === 'all' ? '' : `${GROUP_LABELS[groupFilter].toLowerCase()} `}values in this period.`}
                </p>
              ) : (
                <div className="meter-list">
                  {nutrientKeys.map((key) => {
                    const view = views(key);
                    const value = values[key] ?? 0;
                    const goal = goals.nutrients[key];
                    const progress = goalProgress(value, goal);
                    return (
                      <MeterRow
                        key={key}
                        label={view.parent ? `of which ${view.label.toLowerCase()}` : view.label}
                        value={
                          goal ? (
                            <>
                              <strong>{formatNutrientNumber(view, value)}</strong> / {formatNutrient(view, goal.amount)}
                            </>
                          ) : (
                            <strong>{formatNutrient(view, value)}</strong>
                          )
                        }
                        progress={progress}
                        kind={goal?.kind}
                        note={goal ? formatPercent(progress.ratio) : undefined}
                        onClick={() => navigate.push({ name: 'nutrient', nutrient: key })}
                        ariaLabel={`${view.label}: ${formatNutrient(view, value)} ${perDay}${goal ? `, ${formatPercent(progress.ratio)} of ${goal.kind}` : ''}`}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            {additives.length > 0 ? (
              <section className="card" aria-label="Additives">
                <div className="card__head">
                  <h2 className="card__title">Additives</h2>
                  <span className="card__meta">E-numbers in what you logged</span>
                </div>
                <RankedBars
                  items={additives.slice(0, 10).map((item) => {
                    const info = additiveInfo(item.code);
                    return {
                      id: item.code,
                      label: (
                        <>
                          <strong>{item.code}</strong> {info?.name ?? ''}
                        </>
                      ),
                      value: `${item.count}×`,
                      share: item.count / (additives[0]?.count ?? 1),
                    };
                  })}
                />
                <p className="hint" style={{ marginTop: 12 }}>
                  E-numbers are approved additives in the EU. This list shows how often they appear in your food, not
                  whether they are harmful.
                </p>
              </section>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
