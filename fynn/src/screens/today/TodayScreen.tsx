import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AI_SCANNING_ENABLED } from '@/services/features';
import { defaultPortion, goalProgress, macroEnergy } from '@/domain/calc';
import {
  addDays,
  formatDayLabel,
  formatLongDate,
  formatWeekdayNarrow,
  fromISODate,
  isISODate,
  MEAL_LABELS,
  mealForTime,
  weekDays,
  type ISODate,
} from '@/domain/dates';
import { groupByMeal, summarizeRange } from '@/domain/insights';
import { KJ_PER_KCAL } from '@/domain/nutrients';
import { MEAL_TYPES, type FoodProduct, type MealType, type NutrientKey } from '@/domain/types';
import { formatMoney, formatNumber } from '@/domain/units';
import { backupDue, snoozeBackupReminder } from '@/services/backupReminder';
import { isEmbedded, isIOS, isStandalone, prefersReducedMotion } from '@/services/platform';
import { navigate } from '@/state/router';
import {
  useDayEntries,
  useDaySummary,
  useEntriesByDate,
  useNutrientViews,
  useProductMap,
  useToday,
} from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { CalorieRing, Meter, MeterRow, StatusBadge } from '@/ui/charts';
import { Banner, Segmented } from '@/ui/controls';
import { Avatar, EntryRow } from '@/ui/food';
import { formatNutrient, formatNutrientNumber, remainingText } from '@/ui/format';
import { Icon } from '@/ui/Icon';

const MACROS = [
  { key: 'protein', label: 'Protein', color: 'var(--protein)' },
  { key: 'carbs', label: 'Carbs', color: 'var(--carbs)' },
  { key: 'fat', label: 'Fat', color: 'var(--fat)' },
] as const;

const INSTALL_HINT_KEY = 'fynn.installHintDismissed';

/** Logs a product with its default portion and offers Undo. */
export function quickLog(product: FoodProduct, meal: MealType, date: ISODate): void {
  const portion = defaultPortion(product);
  const entry = useApp.getState().logProduct(product, { ...portion, meal, date, source: 'manual' });
  toast(`${product.name} added to ${MEAL_LABELS[meal].toLowerCase()}`, {
    tone: 'success',
    action: { label: 'Undo', run: () => useApp.getState().deleteEntries([entry.id]) },
  });
}

// ---------------------------------------------------------------------------
// Header with day navigation and a week strip
// ---------------------------------------------------------------------------

function DayHeader({ date, today }: { date: ISODate; today: ISODate }) {
  const setDate = useApp((state) => state.setSelectedDate);
  const weekStartsOn = useApp((state) => state.settings.weekStartsOn);
  const byDate = useEntriesByDate();
  const days = weekDays(date, weekStartsOn);
  const label = formatDayLabel(date, today);
  const relative = label === 'Today' || label === 'Yesterday' || label === 'Tomorrow';

  return (
    <header className="large-header">
      <div className="large-header__row">
        <h1 className="large-title">
          {date === today ? (
            label
          ) : (
            <button type="button" onClick={() => setDate(today)} aria-label={`${label}. Go to today`}>
              {label}
            </button>
          )}
        </h1>
        <div className="date-nav">
          <button type="button" className="icon-btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
            <Icon name="chevron-left" size={24} strokeWidth={2.4} />
          </button>
          <label className="icon-btn date-picker" aria-label="Pick a day">
            <Icon name="today" size={22} />
            <input
              type="date"
              value={date}
              max={today}
              onChange={(event) => {
                const value = event.target.value;
                if (isISODate(value) && value <= today) setDate(value);
              }}
            />
          </label>
          <button
            type="button"
            className="icon-btn"
            aria-label="Next day"
            disabled={date >= today}
            onClick={() => setDate(addDays(date, 1))}
          >
            <Icon name="chevron-right" size={24} strokeWidth={2.4} />
          </button>
        </div>
      </div>
      <p className="large-header__sub">{relative ? formatLongDate(date) : fromISODate(date).getFullYear()}</p>
      <div className="week-strip" role="group" aria-label="This week">
        {days.map((day) => {
          const future = day > today;
          const logged = (byDate.get(day)?.length ?? 0) > 0;
          const classes = ['week-day'];
          if (day === today) classes.push('week-day--today');
          if (logged) classes.push('week-day--logged');
          if (future) classes.push('week-day--future');
          return (
            <button
              key={day}
              type="button"
              className={classes.join(' ')}
              aria-pressed={day === date}
              aria-label={`${formatLongDate(day)}${logged ? ', has entries' : ''}`}
              disabled={future}
              onClick={() => setDate(day)}
            >
              <span aria-hidden="true">{formatWeekdayNarrow(day)}</span>
              <span className="week-day__num" aria-hidden="true">
                {fromISODate(day).getDate()}
              </span>
              <span className="week-day__dot" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </header>
  );
}

// ---------------------------------------------------------------------------
// Energy ring, macros and the day's spend
// ---------------------------------------------------------------------------

function HeroCard({ date }: { date: ISODate }) {
  const summary = useDaySummary(date);
  const goals = useApp((state) => state.goals);
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const currency = useApp((state) => state.settings.currency);
  const views = useNutrientViews();

  const factor = energyUnit === 'kJ' ? KJ_PER_KCAL : 1;
  const consumedKcal = summary.totals.energy ?? 0;
  const goalKcal = goals.nutrients.energy?.amount;
  const macro = macroEnergy(summary.totals);
  const segments = [
    { key: 'protein', label: 'Protein', value: macro.protein, color: 'var(--protein)' },
    { key: 'carbs', label: 'Carbs', value: macro.carbs, color: 'var(--carbs)' },
    { key: 'fat', label: 'Fat', value: macro.fat, color: 'var(--fat)' },
    { key: 'alcohol', label: 'Alcohol', value: macro.alcohol, color: 'var(--neutral-mark)' },
  ];

  return (
    <section className="card" aria-label="Energy and macros">
      <div className="hero">
        <CalorieRing
          consumed={consumedKcal * factor}
          goal={goalKcal !== undefined ? goalKcal * factor : undefined}
          unit={energyUnit}
          segments={segments}
        />
        <div className="hero__stats">
          <div>
            <div className="hero-stat__label">Eaten</div>
            <div className="hero-stat__value">
              {formatNumber(consumedKcal * factor, 0)} <small>{energyUnit}</small>
            </div>
          </div>
          <div>
            <div className="hero-stat__label">Daily goal</div>
            {goalKcal !== undefined ? (
              <div className="hero-stat__value">
                {formatNumber(goalKcal * factor, 0)} <small>{energyUnit}</small>
              </div>
            ) : (
              <button type="button" className="card__link" onClick={() => navigate.push({ name: 'goals' })}>
                Set a goal
              </button>
            )}
          </div>
          <div>
            <div className="hero-stat__label">Spent</div>
            <div className="hero-stat__value">{formatMoney(summary.cost, currency)}</div>
          </div>
        </div>
      </div>
      <div className="hero__macros">
        {MACROS.map((item) => {
          const key: NutrientKey = item.key;
          const view = views(key);
          const value = summary.totals[key] ?? 0;
          const goal = goals.nutrients[key];
          const progress = goalProgress(value, goal);
          const over = progress.status === 'over';
          return (
            <button
              key={item.key}
              type="button"
              className="macro"
              onClick={() => navigate.push({ name: 'nutrient', nutrient: key })}
              aria-label={`${item.label}: ${formatNutrient(view, value)}${goal ? ` of ${formatNutrient(view, goal.amount)}` : ''}. ${remainingText(view, progress, goal?.kind)}`}
            >
              <span className="macro__label">
                <span className="swatch" style={{ '--swatch': item.color } as CSSProperties} />
                {item.label}
              </span>
              <span className="macro__value">
                {formatNutrientNumber(view, value)}
                {goal ? <small> / {formatNutrient(view, goal.amount)}</small> : <small> {view.unit}</small>}
              </span>
              <Meter
                ratio={goal ? progress.ratio : 0}
                color={over ? 'var(--critical)' : item.color}
                thin
                showLimit={goal?.kind === 'limit'}
              />
              <span className="macro__note">
                {over ? (
                  <StatusBadge status="over" kind="limit" text={`${formatNutrient(view, progress.over)} over`} />
                ) : progress.status === 'met' ? (
                  <StatusBadge status="met" kind="target" />
                ) : (
                  remainingText(view, progress, goal?.kind)
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Meals: segmented tabs plus a swipeable pager
// ---------------------------------------------------------------------------

function MealsCard({ date, meal, onMealChange }: { date: ISODate; meal: MealType; onMealChange(meal: MealType): void }) {
  const entries = useDayEntries(date);
  const summary = useDaySummary(date);
  const products = useProductMap();
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const currency = useApp((state) => state.settings.currency);
  const groups = useMemo(() => groupByMeal(entries), [entries]);
  const pager = useRef<HTMLDivElement>(null);
  const pages = useRef<(HTMLDivElement | null)[]>([]);
  const scrollTarget = useRef<number | undefined>(undefined);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const index = MEAL_TYPES.indexOf(meal);
  const factor = energyUnit === 'kJ' ? KJ_PER_KCAL : 1;

  // Keep the pager on the selected meal (also after a re-render or rotation).
  useLayoutEffect(() => {
    const element = pager.current;
    if (!element) return;
    const left = index * element.clientWidth;
    if (Math.abs(element.scrollLeft - left) > 2 && scrollTarget.current === undefined) {
      element.scrollTo({ left, behavior: 'auto' });
    }
  }, [index]);

  // The pager is as tall as the visible page.
  useLayoutEffect(() => {
    const page = pages.current[index];
    if (!page) return;
    const update = () => setHeight(page.offsetHeight);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(page);
    return () => observer.disconnect();
  }, [index, entries]);

  const select = (next: MealType) => {
    const element = pager.current;
    const nextIndex = MEAL_TYPES.indexOf(next);
    onMealChange(next);
    if (!element) return;
    scrollTarget.current = nextIndex;
    element.scrollTo({ left: nextIndex * element.clientWidth, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const onScroll = () => {
    const element = pager.current;
    if (!element || element.clientWidth === 0) return;
    const position = element.scrollLeft / element.clientWidth;
    const nearest = Math.round(position);
    if (scrollTarget.current !== undefined) {
      // A tab was tapped: ignore the pages passed on the way.
      if (Math.abs(position - scrollTarget.current) < 0.02) scrollTarget.current = undefined;
      return;
    }
    const next = MEAL_TYPES[nearest];
    if (next && next !== meal) onMealChange(next);
  };

  return (
    <section className="card card--flush" aria-label="Meals">
      <div className="meals__head">
        <Segmented
          label="Meal"
          value={meal}
          onChange={select}
          options={MEAL_TYPES.map((value) => ({ value, label: MEAL_LABELS[value] }))}
        />
      </div>
      <div
        ref={pager}
        className="meal-pager"
        style={height !== undefined ? { height } : undefined}
        onScroll={onScroll}
        onPointerDown={() => {
          scrollTarget.current = undefined;
        }}
      >
        {MEAL_TYPES.map((type, pageIndex) => {
          const items = groups[type];
          const energy = summary.energyByMeal[type] * factor;
          const cost = summary.costByMeal[type];
          return (
            <div
              key={type}
              ref={(element) => {
                pages.current[pageIndex] = element;
              }}
              className="meal-page"
              role="group"
              aria-label={MEAL_LABELS[type]}
              aria-hidden={type !== meal}
              inert={type !== meal}
            >
              {items.length > 0 ? (
                <>
                  <div className="meal-page__summary">
                    <span>
                      <strong>
                        {formatNumber(energy, 0)} {energyUnit}
                      </strong>{' '}
                      · {items.length} {items.length === 1 ? 'item' : 'items'}
                    </span>
                    {cost > 0 ? <span>{formatMoney(cost, currency)}</span> : null}
                  </div>
                  <div>
                    {items.map((entry) => {
                      const product = entry.productId ? products.get(entry.productId) : undefined;
                      return (
                        <EntryRow
                          key={entry.id}
                          entry={entry}
                          energyUnit={energyUnit}
                          currency={currency}
                          servingLabel={product?.serving.label}
                          image={product?.image}
                          onOpen={() => navigate.sheet({ name: 'entry', entryId: entry.id })}
                        />
                      );
                    })}
                  </div>
                </>
              ) : (
                <p className="meal-page__empty">Nothing logged for {MEAL_LABELS[type].toLowerCase()} yet.</p>
              )}
              <div className="meal-page__add">
                <button
                  type="button"
                  className="btn btn--tinted"
                  onClick={() => navigate.sheet({ name: 'addFood', target: { meal: type, date } })}
                >
                  <Icon name="plus" size={20} strokeWidth={2.4} />
                  Add to {MEAL_LABELS[type].toLowerCase()}
                </button>
                <button
                  type="button"
                  className="btn btn--tinted btn--inline"
                  aria-label={`Scan food for ${MEAL_LABELS[type].toLowerCase()}`}
                  onClick={() => navigate.push({ name: 'scan', target: { meal: type, date } })}
                >
                  <Icon name="scan" size={22} strokeWidth={2.2} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// One-tap re-logging of recent and favourite foods
// ---------------------------------------------------------------------------

function QuickLogRow({ date, meal }: { date: ISODate; meal: MealType }) {
  const products = useApp((state) => state.products);
  const suggestions = useMemo(() => {
    const favorites = products.filter((product) => product.favorite);
    const recent = products
      .filter((product) => product.lastLoggedAt && !product.favorite)
      .sort((a, b) => (b.lastLoggedAt ?? '').localeCompare(a.lastLoggedAt ?? ''));
    return [...favorites, ...recent].slice(0, 14);
  }, [products]);

  if (suggestions.length === 0) return null;
  return (
    <section aria-label="Log again" className="stack stack--tight">
      <div className="section-head">
        <h2 className="section-title">Log again</h2>
        <span className="card__meta">to {MEAL_LABELS[meal].toLowerCase()}</span>
      </div>
      <div className="chips-scroll">
        {suggestions.map((product) => (
          <button
            key={product.id}
            type="button"
            className="quick-chip"
            onClick={() => quickLog(product, meal, date)}
            aria-label={`Log ${product.name} to ${MEAL_LABELS[meal].toLowerCase()}`}
          >
            <Avatar emoji={product.emoji} image={product.image} name={product.name} />
            <span className="quick-chip__name">{product.name}</span>
            <Icon name="plus" size={16} strokeWidth={2.6} className="quick-chip__plus" />
          </button>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Watch list: minerals, salt and other nutrients chosen in Settings
// ---------------------------------------------------------------------------

function WatchListCard({ date }: { date: ISODate }) {
  const summary = useDaySummary(date);
  const keys = useApp((state) => state.settings.dashboardNutrients);
  const goals = useApp((state) => state.goals);
  const views = useNutrientViews();
  return (
    <section className="card" aria-label="Watch list">
      <div className="card__head">
        <h2 className="card__title">Watch list</h2>
        <button type="button" className="card__link" onClick={() => navigate.push({ name: 'dashboard' })}>
          Edit
        </button>
      </div>
      {keys.length === 0 ? (
        <p className="hint">Pick the nutrients you want to keep an eye on, such as salt, sugars or calcium.</p>
      ) : (
        <div className="meter-list">
          {keys.map((key) => {
            const view = views(key);
            const value = summary.totals[key] ?? 0;
            const goal = goals.nutrients[key];
            const progress = goalProgress(value, goal);
            const note = remainingText(view, progress, goal?.kind);
            return (
              <MeterRow
                key={key}
                label={view.label}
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
                note={note}
                onClick={() => navigate.push({ name: 'nutrient', nutrient: key })}
                ariaLabel={`${view.label}: ${formatNutrient(view, value)}${goal ? ` of ${formatNutrient(view, goal.amount)}` : ''}. ${note}`}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Spending
// ---------------------------------------------------------------------------

function SpendingCard({ date }: { date: ISODate }) {
  const summary = useDaySummary(date);
  const byDate = useEntriesByDate();
  const budget = useApp((state) => state.goals.budget);
  const currency = useApp((state) => state.settings.currency);
  const weekStartsOn = useApp((state) => state.settings.weekStartsOn);
  const today = useToday();
  const weekDates = useMemo(() => weekDays(date, weekStartsOn), [date, weekStartsOn]);
  const week = useMemo(() => summarizeRange(weekDates, byDate), [weekDates, byDate]);
  const dayLabel = formatDayLabel(date, today);
  const weekLabel = weekDates.includes(today) ? 'This week' : 'That week';
  const dayProgress = goalProgress(summary.cost, budget.daily ? { amount: budget.daily, kind: 'limit' } : undefined);
  const weekProgress = goalProgress(week.cost, budget.weekly ? { amount: budget.weekly, kind: 'limit' } : undefined);
  const money = (value: number) => formatMoney(value, currency);
  const budgetNote = (progress: typeof dayProgress) =>
    progress.status === 'none' ? '' : progress.over > 0 ? `${money(progress.over)} over` : `${money(progress.remaining)} left`;

  return (
    <section className="card" aria-label="Spending">
      <div className="card__head">
        <h2 className="card__title">Spending</h2>
        <button type="button" className="card__link" onClick={() => navigate.tab('insights')}>
          Details
        </button>
      </div>
      <div className="spend">
        {budget.daily ? (
          <MeterRow
            label={dayLabel}
            value={
              <>
                <strong>{money(summary.cost)}</strong> / {money(budget.daily)}
              </>
            }
            progress={dayProgress}
            kind="limit"
            note={budgetNote(dayProgress)}
            ariaLabel={`Spent ${money(summary.cost)} of a ${money(budget.daily)} daily budget`}
          />
        ) : null}
        {budget.weekly ? (
          <MeterRow
            label={weekLabel}
            value={
              <>
                <strong>{money(week.cost)}</strong> / {money(budget.weekly)}
              </>
            }
            progress={weekProgress}
            kind="limit"
            note={budgetNote(weekProgress)}
            ariaLabel={`Spent ${money(week.cost)} of a ${money(budget.weekly)} weekly budget`}
          />
        ) : null}
        {!budget.daily && !budget.weekly ? (
          <div className="spend__numbers">
            <div className="stat">
              <span className="stat__label">{dayLabel}</span>
              <span className="stat__value">{money(summary.cost)}</span>
            </div>
            <div className="stat">
              <span className="stat__label">{weekLabel}</span>
              <span className="stat__value">{money(week.cost)}</span>
            </div>
          </div>
        ) : null}
        {summary.unpricedCount > 0 ? (
          <p className="hint">
            {summary.unpricedCount === 1 ? '1 item has' : `${summary.unpricedCount} items have`} no price yet. Add the
            price you paid to a food and every portion is costed automatically.
          </p>
        ) : null}
        {!budget.daily && !budget.weekly ? (
          <button type="button" className="card__link" onClick={() => navigate.push({ name: 'goals' })}>
            Set a food budget
          </button>
        ) : null}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Notices
// ---------------------------------------------------------------------------

function DemoNotice() {
  const hasDemo = useApp((state) => state.entries.some((entry) => entry.demo === true));
  if (!hasDemo) return null;
  return (
    <div className="demo-strip" role="note">
      <Icon name="sparkles" size={18} className="demo-strip__icon" />
      <p className="demo-strip__text">
        <strong>Demo data.</strong> Two weeks of example meals. Removing it keeps your own entries.
      </p>
      <button
        type="button"
        className="btn btn--small btn--tinted"
        aria-label="Remove demo data"
        onClick={() => {
          const removed = useApp.getState().removeDemoData();
          toast(`Removed ${removed} demo entries`, { tone: 'success' });
        }}
      >
        Remove
      </button>
    </div>
  );
}

function BackupNotice() {
  const entries = useApp((state) => state.entries);
  const [hidden, setHidden] = useState(false);
  const real = entries.filter((entry) => entry.demo !== true);
  let first: string | undefined;
  for (const entry of real) if (first === undefined || entry.loggedAt < first) first = entry.loggedAt;
  if (hidden || !backupDue({ firstEntryAt: first, entryCount: real.length })) return null;
  return (
    <Banner
      tone="info"
      title="Time for a backup"
      action={
        <div className="btn-row">
          <button type="button" className="btn btn--small btn--tinted" onClick={() => navigate.push({ name: 'data' })}>
            Back up now
          </button>
          <button
            type="button"
            className="btn btn--small btn--plain"
            onClick={() => {
              snoozeBackupReminder();
              setHidden(true);
            }}
          >
            Later
          </button>
        </div>
      }
    >
      Your diary lives only on this phone. Save a backup file to iCloud Drive or Files every couple of weeks.
    </Banner>
  );
}

function InstallNotice() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(INSTALL_HINT_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (hidden || !isIOS() || isStandalone() || isEmbedded()) return null;
  return (
    <Banner
      tone="info"
      title="Add Fynn to your Home Screen"
      action={
        <div className="btn-row">
          <button type="button" className="btn btn--small btn--tinted" onClick={() => navigate.push({ name: 'install' })}>
            Show me how
          </button>
          <button
            type="button"
            className="btn btn--small btn--plain"
            onClick={() => {
              setHidden(true);
              try {
                localStorage.setItem(INSTALL_HINT_KEY, '1');
              } catch {
                // Not remembered; the hint simply shows again next time.
              }
            }}
          >
            Not now
          </button>
        </div>
      }
    >
      It then opens full screen like an app. Do this before you start logging: Safari and the Home Screen app keep
      separate data.
    </Banner>
  );
}

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------

export function TodayScreen() {
  const today = useToday();
  const date = useApp((state) => state.selectedDate);
  const setDate = useApp((state) => state.setSelectedDate);
  const [meal, setMeal] = useState<MealType>(() => mealForTime());
  const previousToday = useRef(today);

  // After midnight, follow the new day if the old "today" was showing.
  useEffect(() => {
    if (previousToday.current !== today) {
      if (useApp.getState().selectedDate === previousToday.current) setDate(today);
      previousToday.current = today;
    }
  }, [today, setDate]);

  return (
    <main className="screen tab-screen" aria-label="Today">
      <div className="screen__inner stack">
        <DayHeader date={date} today={today} />
        <InstallNotice />
        <BackupNotice />
        <DemoNotice />
        <HeroCard date={date} />
        <div className={AI_SCANNING_ENABLED ? 'quick-actions' : 'quick-actions quick-actions--4'}>
          <button
            type="button"
            className="quick-action"
            onClick={() => navigate.sheet({ name: 'addFood', target: { meal, date } })}
          >
            <Icon name="search" size={24} />
            <span className="quick-action__label">Search food</span>
          </button>
          <button type="button" className="quick-action" onClick={() => navigate.push({ name: 'scan', target: { meal, date } })}>
            <Icon name="barcode" size={24} />
            <span className="quick-action__label">Scan</span>
          </button>
          {AI_SCANNING_ENABLED ? null : (
            <button
              type="button"
              className="quick-action"
              onClick={() => navigate.push({ name: 'importMeal', target: { meal, date } })}
            >
              <Icon name="sparkles" size={24} />
              <span className="quick-action__label">From Claude</span>
            </button>
          )}
          <button
            type="button"
            className="quick-action"
            onClick={() => navigate.sheet({ name: 'quickAdd', target: { meal, date } })}
          >
            <Icon name="bolt" size={24} />
            <span className="quick-action__label">Quick add</span>
          </button>
        </div>
        <MealsCard date={date} meal={meal} onMealChange={setMeal} />
        <QuickLogRow date={date} meal={meal} />
        <WatchListCard date={date} />
        <SpendingCard date={date} />
      </div>
    </main>
  );
}
