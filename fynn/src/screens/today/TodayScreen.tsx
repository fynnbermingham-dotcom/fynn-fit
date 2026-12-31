import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AI_SCANNING_ENABLED } from '@/services/features';
import { BREAKFAST_ID, currentBreakfast, hasStandardBreakfast } from '@/data/standardBreakfast';
import { defaultPortion, defaultPortionEnergy, goalProgress } from '@/domain/calc';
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
import { describeRecipe } from '@/domain/recipe';
import { MEAL_TYPES, type FoodProduct, type MealType, type NutrientKey } from '@/domain/types';
import { formatMoney, formatNumber } from '@/domain/units';
import { backupDue, snoozeBackupReminder } from '@/services/backupReminder';
import { haptic } from '@/services/haptics';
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
import { ownMeals } from '@/screens/meals/MyMealsPage';
import { toast } from '@/state/toast';
import { KitchenScale, MeterRow, SauceBottle } from '@/ui/charts';
import { Banner, Segmented } from '@/ui/controls';
import { Hatch, ReceiptLine } from '@/ui/food';
import { formatNutrient, formatNutrientNumber, remainingText } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { Sign } from '@/ui/Logo';

const MACROS = [
  { key: 'protein', label: 'Protein', color: 'var(--protein)' },
  { key: 'carbs', label: 'Carbs', color: 'var(--carbs)' },
  { key: 'fat', label: 'Fat', color: 'var(--fat)' },
] as const;

const EMPTY_MEAL: Record<MealType, string> = {
  breakfast: 'No breakfast on the bill yet.',
  lunch: 'No lunch on the bill yet.',
  dinner: 'No dinner on the bill yet.',
  snacks: 'No snacks on the bill. For now.',
};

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
        <Sign />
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
      <div className="today-title">
        <h1 className="large-title">
          {date === today ? (
            label
          ) : (
            <button type="button" onClick={() => setDate(today)} aria-label={`${label}. Go to today`}>
              {label}
            </button>
          )}
        </h1>
        <p className="large-header__sub">{relative ? formatLongDate(date) : fromISODate(date).getFullYear()}</p>
      </div>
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
            </button>
          );
        })}
      </div>
    </header>
  );
}

// ---------------------------------------------------------------------------
// The kitchen scale, the day's totals and the macro bottles
// ---------------------------------------------------------------------------

function ScalePanel({ date }: { date: ISODate }) {
  const summary = useDaySummary(date);
  const goals = useApp((state) => state.goals);
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const currency = useApp((state) => state.settings.currency);
  const views = useNutrientViews();

  const factor = energyUnit === 'kJ' ? KJ_PER_KCAL : 1;
  const consumed = (summary.totals.energy ?? 0) * factor;
  const goalKcal = goals.nutrients.energy?.amount;
  const goal = goalKcal !== undefined ? goalKcal * factor : undefined;

  return (
    <section aria-label="Energy and macros">
      <KitchenScale consumed={consumed} goal={goal} unit={energyUnit} />
      <div className="scale-line">
        {goal !== undefined ? (
          <span>
            {formatNumber(consumed, 0)} of {formatNumber(goal, 0)} {energyUnit} eaten
          </span>
        ) : (
          <button type="button" className="card__link" onClick={() => navigate.push({ name: 'goals' })}>
            Set a daily goal
          </button>
        )}
        <span>{formatMoney(summary.cost, currency)} spent</span>
      </div>
      <div className="bottles">
        {MACROS.map((item) => {
          const key: NutrientKey = item.key;
          const view = views(key);
          const value = summary.totals[key] ?? 0;
          const goal = goals.nutrients[key];
          const progress = goalProgress(value, goal);
          const over = progress.status === 'over';
          const note = !goal
            ? 'no goal set'
            : over
              ? `${formatNumber(progress.over, 0)} g over`
              : progress.status === 'met'
                ? 'target met'
                : `${formatNumber(progress.remaining, 0)} g ${goal.kind === 'limit' ? 'left' : 'to go'}`;
          return (
            <button
              key={item.key}
              type="button"
              className="macro"
              onClick={() => navigate.push({ name: 'nutrient', nutrient: key })}
              aria-label={`${item.label}: ${formatNutrient(view, value)}${goal ? ` of ${formatNutrient(view, goal.amount)}` : ''}. ${remainingText(view, progress, goal?.kind)}`}
            >
              <SauceBottle ratio={goal ? progress.ratio : 0} over={over} color={item.color} />
              <span>
                <span className="macro__label">{item.label}</span>
                <span className="macro__value">{formatNumber(value, 0)} g</span>
                <span className="macro__note">{note}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Meals: a receipt per meal in a swipeable pager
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
    <section aria-label="Meals">
      <div className="meals__head">
        <Segmented
          tabs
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
              <div className="receipt">
                {items.length > 0 ? (
                  <>
                    <div className="receipt__line receipt__line--head">
                      <span>
                        {items.length} {items.length === 1 ? 'item' : 'items'}
                      </span>
                      <span>{energyUnit}</span>
                      <span>paid</span>
                    </div>
                    {items.map((entry) => (
                      <ReceiptLine
                        key={entry.id}
                        entry={entry}
                        energyUnit={energyUnit}
                        currency={currency}
                        servingLabel={entry.productId ? products.get(entry.productId)?.serving.label : undefined}
                        onOpen={() => navigate.sheet({ name: 'entry', entryId: entry.id })}
                      />
                    ))}
                    <div className="receipt__line receipt__line--total">
                      <span>Total</span>
                      <span>{formatNumber(energy, 0)}</span>
                      <span>{cost > 0 ? formatMoney(cost, currency) : '–'}</span>
                    </div>
                  </>
                ) : (
                  <p className="receipt__empty">
                    {EMPTY_MEAL[type]}
                  </p>
                )}
              </div>
              <div className="meal-page__add">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => navigate.sheet({ name: 'addFood', target: { meal: type, date } })}
                >
                  <Icon name="plus" size={20} strokeWidth={2.4} />
                  Add to {MEAL_LABELS[type].toLowerCase()}
                </button>
                <button
                  type="button"
                  className="btn btn--primary btn--inline"
                  aria-label={`Scan food for ${MEAL_LABELS[type].toLowerCase()}`}
                  onClick={() => navigate.push({ name: 'scan', target: { meal: type, date } })}
                >
                  <Icon name="barcode" size={24} strokeWidth={2.2} />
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
// Standard meals: the breakfast and the user's own, each in one tap
// ---------------------------------------------------------------------------

function MyMeals({ date }: { date: ISODate }) {
  const products = useApp((state) => state.products);
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const entries = useDayEntries(date);
  const added = hasStandardBreakfast(entries);
  const { breakfast, meals } = useMemo(
    () => ({
      breakfast: currentBreakfast(products.find((product) => product.id === BREAKFAST_ID)),
      meals: ownMeals(products),
    }),
    [products],
  );
  const energy = (product: FoodProduct) =>
    `${formatNumber((defaultPortionEnergy(product) ?? 0) * (energyUnit === 'kJ' ? KJ_PER_KCAL : 1), 0)} ${energyUnit}`;

  const add = (product: FoodProduct, meal: MealType) => {
    haptic('success');
    quickLog(product, meal, date);
  };
  const addBreakfast = () => {
    const state = useApp.getState();
    const saved = state.products.includes(breakfast);
    add(saved ? breakfast : state.saveProduct(breakfast), 'breakfast');
  };

  return (
    <section aria-label="My meals" className="stack stack--tight">
      <div className="section-head">
        <h2 className="section-title">My meals</h2>
        <button type="button" className="card__link" onClick={() => navigate.push({ name: 'myMeals' })}>
          Edit
        </button>
      </div>
      <button type="button" className="breakfast-btn" disabled={added} onClick={addBreakfast}>
        <span className="breakfast-btn__emoji" aria-hidden="true">
          {breakfast.emoji ?? '🥣'}
        </span>
        <span className="breakfast-btn__text">
          <span className="breakfast-btn__title">{added ? 'Breakfast added' : 'Add breakfast'}</span>
          <span className="breakfast-btn__meta">
            {[energy(breakfast), breakfast.recipe ? describeRecipe(breakfast.recipe.items) : undefined].filter(Boolean).join(' · ')}
          </span>
        </span>
        <Icon name={added ? 'check' : 'plus'} size={24} strokeWidth={2.6} />
      </button>
      <div className="my-meals">
        {meals.map((product) => (
          <button
            key={product.id}
            type="button"
            className="breakfast-btn breakfast-btn--small"
            aria-label={`Add ${product.name} to ${MEAL_LABELS[product.recipe.meal].toLowerCase()}`}
            onClick={() => add(product, product.recipe.meal)}
          >
            <span className="breakfast-btn__emoji" aria-hidden="true">
              {product.emoji ?? '🍽️'}
            </span>
            <span className="breakfast-btn__text">
              <span className="breakfast-btn__title">{product.name}</span>
              <span className="breakfast-btn__meta">{energy(product)}</span>
            </span>
          </button>
        ))}
        <button
          type="button"
          className="breakfast-btn breakfast-btn--small breakfast-btn--new"
          onClick={() => navigate.push({ name: 'mealEdit' })}
        >
          <Icon name="plus" size={22} strokeWidth={2.6} />
          <span className="breakfast-btn__title">New meal</span>
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// One-tap re-logging of recent and favourite foods
// ---------------------------------------------------------------------------

function QuickLogRow({ date, meal }: { date: ISODate; meal: MealType }) {
  const products = useApp((state) => state.products);
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const suggestions = useMemo(() => {
    // Standard meals have buttons of their own.
    const others = products.filter((product) => product.id !== BREAKFAST_ID && !product.recipe);
    const favorites = others.filter((product) => product.favorite);
    const recent = others
      .filter((product) => product.lastLoggedAt && !product.favorite)
      .sort((a, b) => (b.lastLoggedAt ?? '').localeCompare(a.lastLoggedAt ?? ''));
    return [...favorites, ...recent].slice(0, 14);
  }, [products]);

  if (suggestions.length === 0) return null;
  return (
    <section aria-label="Grab again" className="stack stack--tight">
      <div className="section-head">
        <h2 className="section-title">Grab again</h2>
        <span className="section-note">adds to {MEAL_LABELS[meal].toLowerCase()}</span>
      </div>
      <div className="chips-scroll">
        <div className="wall wall--strip">
          {suggestions.map((product) => (
            <Hatch
              key={product.id}
              product={product}
              energyUnit={energyUnit}
              openLabel={`Log ${product.name} to ${MEAL_LABELS[meal].toLowerCase()}`}
              onOpen={() => {
                haptic('success');
                quickLog(product, meal, date);
              }}
            />
          ))}
        </div>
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
      <Icon name="info" size={20} className="demo-strip__icon" />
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
      title="Add Chapsels to your Home Screen"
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
        <ScalePanel date={date} />
        <MyMeals date={date} />
        <QuickLogRow date={date} meal={meal} />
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
              <Icon name="receipt" size={24} />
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
        <WatchListCard date={date} />
        <SpendingCard date={date} />
      </div>
    </main>
  );
}
