import { useMemo, useState } from 'react';
import { addToTotals, scaleAmounts } from '@/domain/calc';
import { MEAL_LABELS, mealForTime, todayISO } from '@/domain/dates';
import { newId } from '@/domain/ids';
import { KJ_PER_KCAL } from '@/domain/nutrients';
import type { CustomNutrientAmount, FoodProduct, LoggedEntry, NutrientAmounts, NutrientTotals } from '@/domain/types';
import { currencySymbol, formatNumber, roundTo } from '@/domain/units';
import type { MealItemDraft } from '@/services/ai';
import { AI_SCANNING_ENABLED } from '@/services/features';
import { haptic } from '@/services/haptics';
import { navigate, type PageRoute } from '@/state/router';
import { useApp, blankProduct } from '@/state/store';
import { toast } from '@/state/toast';
import { DateRow, MealPicker } from '@/screens/log/shared';
import { confirmDialog } from '@/ui/confirm';
import { Banner, FieldRow, Group, NumberField, Stepper, Switch } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Page } from '@/ui/overlay';

type MealReviewRoute = Extract<PageRoute, { name: 'mealReview' }>;

interface ItemState {
  draft: MealItemDraft;
  name: string;
  amount: number | undefined;
  included: boolean;
}

const CONFIDENCE_LABEL = { high: 'Clear', medium: 'Estimate', low: 'Rough guess' } as const;

function scaled(item: ItemState) {
  const ratio = item.draft.amount > 0 && item.amount !== undefined ? item.amount / item.draft.amount : 1;
  return scaleAmounts(item.draft.nutrients, ratio);
}

/** Adds up the amounts of several items, for a meal saved as one food. */
function sumAmounts(list: readonly NutrientAmounts[]): NutrientAmounts {
  const values: NutrientAmounts['values'] = {};
  const custom: CustomNutrientAmount[] = [];
  for (const amounts of list) {
    for (const [key, amount] of Object.entries(amounts.values) as [keyof NutrientAmounts['values'], number | undefined][]) {
      if (amount === undefined) continue;
      values[key] = roundTo((values[key] ?? 0) + amount, 4);
    }
    for (const item of amounts.custom) {
      const existing = custom.find((entry) => entry.id === item.id);
      if (existing) existing.amount = roundTo(existing.amount + item.amount, 4);
      else custom.push({ ...item });
    }
  }
  return { values, custom };
}

export function MealReviewScreen({ route }: { route: MealReviewRoute }) {
  const { scan } = route;
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const currency = useApp((state) => state.settings.currency);
  const settings = useApp((state) => state.settings);
  const [items, setItems] = useState<ItemState[]>(() =>
    scan.items.map((draft) => ({ draft, name: draft.name, amount: draft.amount, included: true })),
  );
  const [meal, setMeal] = useState(route.target?.meal ?? mealForTime());
  const [date, setDate] = useState(route.target?.date ?? todayISO());
  const [cost, setCost] = useState<number | undefined>(route.cost);
  const [saveFoods, setSaveFoods] = useState(false);
  const [saveMeal, setSaveMeal] = useState(route.saveAsMeal ?? false);
  const [mealName, setMealName] = useState(scan.mealName || 'Meal');
  const fromChat = route.origin === 'import';
  const energyFactor = energyUnit === 'kJ' ? KJ_PER_KCAL : 1;

  const totals = useMemo(() => {
    const sum: NutrientTotals = {};
    for (const item of items) if (item.included) addToTotals(sum, scaled(item));
    return sum;
  }, [items]);
  const included = items.filter((item) => item.included && (item.amount ?? 0) > 0);

  const patch = (index: number, change: Partial<ItemState>) =>
    setItems((current) => current.map((item, position) => (position === index ? { ...item, ...change } : item)));

  const log = () => {
    if (included.length === 0) return;
    const state = useApp.getState();
    if (scan.newCustomNutrients.length) state.ensureCustomNutrients(scan.newCustomNutrients);
    const totalEnergy = included.reduce((sum, item) => sum + (scaled(item).values.energy ?? 0), 0);
    const now = new Date().toISOString();
    const source = fromChat ? 'import' : 'meal-scan';

    if (saveMeal) {
      // The whole meal becomes one favourite food: next time it is one tap.
      if (saveFoods) {
        for (const item of included) {
          const amount = item.amount ?? item.draft.amount;
          if (amount <= 0) continue;
          const per100 = scaleAmounts(scaled(item), 100 / amount);
          const { netCarbs: _net, ...values } = per100.values;
          state.saveProduct(
            blankProduct(settings, {
              name: item.name.trim() || item.draft.name,
              source: 'meal-scan',
              nutrients: { basis: item.draft.unit === 'ml' ? 'per100ml' : 'per100g', values, custom: per100.custom },
              serving: { size: roundTo(amount, 1), unit: item.draft.unit, label: item.draft.portion || undefined },
              carbsIncludeFiber: false,
            }),
          );
        }
      }
      const total = sumAmounts(included.map(scaled));
      const { netCarbs: _netTotal, ...values } = total.values;
      const weight = included.reduce((sum, item) => sum + (item.amount ?? item.draft.amount), 0);
      const units = new Set(included.map((item) => item.draft.unit));
      const name = mealName.trim() || scan.mealName || 'Meal';
      const existing = state.products.find(
        (product) =>
          product.source === 'meal-scan' &&
          product.nutrients.basis === 'perServing' &&
          product.name.trim().toLowerCase() === name.toLowerCase(),
      );
      const fields: Partial<FoodProduct> = {
        name,
        emoji: '🍽️',
        source: 'meal-scan',
        nutrients: { basis: 'perServing', values, custom: total.custom },
        serving: { size: roundTo(weight, 1), unit: units.size === 1 && units.has('ml') ? 'ml' : 'g', label: '1 meal' },
        carbsIncludeFiber: false,
        favorite: true,
        notes: included.map((item) => `${item.name.trim() || item.draft.name}: ${roundTo(item.amount ?? item.draft.amount, 1)} ${item.draft.unit}`).join('\n'),
        ...(route.photo ? { image: route.photo } : {}),
      };
      const product = state.saveProduct(existing ? { ...existing, ...fields } : blankProduct(settings, fields));
      const entry = state.logProduct(product, {
        quantity: 1,
        unit: 'serving',
        meal,
        date,
        source,
        ...(cost !== undefined ? { cost: roundTo(cost, 2) } : {}),
      });
      state.setSelectedDate(date);
      haptic('success');
      toast(`${name} logged to ${MEAL_LABELS[meal].toLowerCase()} and ${existing ? 'updated in' : 'saved to'} favourites`, {
        tone: 'success',
        action: { label: 'Undo', run: () => useApp.getState().deleteEntries([entry.id]) },
      });
      navigate.closeAll();
      navigate.tab('today');
      return;
    }

    const entries: LoggedEntry[] = included.map((item) => {
      const nutrients = scaled(item);
      const amount = item.amount ?? item.draft.amount;
      let productId: string | undefined;
      if (saveFoods && amount > 0) {
        // Keep the estimate as a food (per 100 g/ml) for later re-logging.
        const per100 = scaleAmounts(nutrients, 100 / amount);
        const { netCarbs: _net, ...values } = per100.values;
        const product: FoodProduct = blankProduct(settings, {
          name: item.name.trim() || item.draft.name,
          source: 'meal-scan',
          nutrients: { basis: item.draft.unit === 'ml' ? 'per100ml' : 'per100g', values, custom: per100.custom },
          serving: { size: roundTo(amount, 1), unit: item.draft.unit, label: item.draft.portion || undefined },
          carbsIncludeFiber: false,
          ...(route.photo ? { image: route.photo } : {}),
        });
        productId = state.saveProduct(product).id;
      }
      const share = totalEnergy > 0 ? (nutrients.values.energy ?? 0) / totalEnergy : 1 / included.length;
      const entry: LoggedEntry = {
        id: newId(),
        date,
        meal,
        loggedAt: now,
        name: item.name.trim() || item.draft.name,
        quantity: roundTo(amount, 1),
        unit: item.draft.unit,
        amount: roundTo(amount, 1),
        amountUnit: item.draft.unit,
        nutrients,
        source,
        emoji: '🍽️',
        ...(productId ? { productId } : {}),
        ...(cost !== undefined ? { cost: roundTo(cost * share, 2) } : {}),
      };
      return entry;
    });
    state.addEntries(entries);
    state.setSelectedDate(date);
    haptic('success');
    toast(`Logged ${entries.length} ${entries.length === 1 ? 'item' : 'items'} to ${MEAL_LABELS[meal].toLowerCase()}`, {
      tone: 'success',
      action: { label: 'Undo', run: () => useApp.getState().deleteEntries(entries.map((entry) => entry.id)) },
    });
    navigate.closeAll();
    navigate.tab('today');
  };

  const leave = async () => {
    const discard = await confirmDialog({
      title: 'Discard this meal?',
      message: 'Nothing has been logged yet.',
      confirmLabel: 'Discard',
      destructive: true,
    });
    if (discard) navigate.back();
  };

  return (
    <Page
      title="Check the meal"
      backLabel="Cancel"
      onBack={() => void leave()}
      footer={
        <button type="button" className="btn btn--primary" onClick={log} disabled={included.length === 0}>
          {saveMeal
            ? `Log meal to ${MEAL_LABELS[meal].toLowerCase()}`
            : `Log ${included.length} ${included.length === 1 ? 'item' : 'items'} to ${MEAL_LABELS[meal].toLowerCase()}`}
        </button>
      }
    >
      {route.photo ? <img className="meal-photo" src={route.photo} alt="Your meal" /> : null}

      <div className="meal-summary">
        <h2 className="section-title">{scan.mealName || 'Your meal'}</h2>
        <p className="meal-summary__total">
          <strong>{formatNumber((totals.energy ?? 0) * energyFactor, 0)}</strong> {energyUnit} in total ·{' '}
          {included.length} of {items.length} {items.length === 1 ? 'item' : 'items'} included
        </p>
      </div>

      {scan.demo && AI_SCANNING_ENABLED ? (
        <Banner
          tone="demo"
          title="Demo result"
          action={
            <button type="button" className="btn btn--small btn--tinted" onClick={() => navigate.push({ name: 'ai' })}>
              Set up AI scanning
            </button>
          }
        >
          This is a built-in example, not an estimate of your photo. Add an API key in Settings to estimate real meals.
        </Banner>
      ) : (
        <Banner tone="info" title={fromChat ? 'Estimated by Claude from your photo' : 'These are estimates'}>
          Portions from a photo are approximate. Adjust the amounts so they match what you ate.
        </Banner>
      )}
      {scan.warnings.length ? (
        <Banner tone="warning" title="Worth a look">
          <ul className="bullet-list">
            {scan.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Banner>
      ) : null}
      {scan.notes ? <p className="hint">{scan.notes}</p> : null}

      {items.map((item, index) => {
        const amounts = scaled(item);
        return (
          <section
            key={item.draft.id}
            className={`card meal-item${item.included ? '' : ' meal-item--off'}`}
            aria-label={item.name}
          >
            <div className="meal-item__head">
              <input
                className="input input--plain meal-item__name"
                type="text"
                aria-label="Food name"
                value={item.name}
                maxLength={80}
                onChange={(event) => patch(index, { name: event.target.value })}
              />
              <Switch checked={item.included} onChange={(checked) => patch(index, { included: checked })} label={`Include ${item.name}`} />
            </div>
            <div className="meal-item__meta">
              <span>{item.draft.portion}</span>
              <span className="meal-item__confidence">
                <Icon
                  name={item.draft.confidence === 'high' ? 'check-circle' : 'info'}
                  size={14}
                  className={item.draft.confidence === 'low' ? 'icon--warning' : 'icon--muted'}
                />
                {CONFIDENCE_LABEL[item.draft.confidence]}
              </span>
            </div>
            {item.included ? (
              <>
                <div className="meal-item__amount">
                  <Stepper
                    value={item.amount}
                    onChange={(amount) => patch(index, { amount })}
                    step={item.draft.amount >= 100 ? 25 : 10}
                    label={`Amount of ${item.name} in ${item.draft.unit}`}
                  />
                  <span className="meal-item__unit">{item.draft.unit}</span>
                </div>
                <div className="meal-item__nutrients">
                  <span>
                    <strong>{formatNumber((amounts.values.energy ?? 0) * energyFactor, 0)}</strong> {energyUnit}
                  </span>
                  <span>P {formatNumber(amounts.values.protein ?? 0, 1)} g</span>
                  <span>C {formatNumber(amounts.values.carbs ?? 0, 1)} g</span>
                  <span>F {formatNumber(amounts.values.fat ?? 0, 1)} g</span>
                </div>
              </>
            ) : null}
          </section>
        );
      })}

      <MealPicker value={meal} onChange={setMeal} />
      <Group footer={saveMeal ? 'Optional. Next time, change the cost when you log the meal.' : 'Optional. The cost is spread over the items by their calories.'}>
        <DateRow value={date} onChange={setDate} />
        <FieldRow label="What it cost" unit={currencySymbol(currency)} htmlFor="meal-cost">
          <NumberField id="meal-cost" money value={cost} onChange={setCost} label="Cost of the meal" />
        </FieldRow>
        <div className="row">
          <span className="row__main">
            <span className="row__label">Save as a meal for next time</span>
            <span className="row__sub" style={{ display: 'block' }}>
              Logs it as one item and keeps it in your favourites
            </span>
          </span>
          <Switch checked={saveMeal} onChange={setSaveMeal} label="Save the whole meal as a favourite for next time" />
        </div>
        {saveMeal ? (
          <FieldRow label="Name of the meal" htmlFor="meal-name">
            <input
              id="meal-name"
              className="input input--plain"
              type="text"
              maxLength={80}
              value={mealName}
              onChange={(event) => setMealName(event.target.value)}
            />
          </FieldRow>
        ) : null}
        <div className="row">
          <span className="row__main">
            <span className="row__label">Save the items as foods too</span>
            <span className="row__sub" style={{ display: 'block' }}>
              For one-tap logging later
            </span>
          </span>
          <Switch checked={saveFoods} onChange={setSaveFoods} label="Also save these items to your foods" />
        </div>
      </Group>
      {fromChat ? (
        <p className="attribution">Estimated by Claude in your chat. AI can make mistakes; check the amounts.</p>
      ) : !scan.demo ? (
        <p className="attribution">Estimated by {scan.model}. AI can make mistakes; check the amounts.</p>
      ) : null}
    </Page>
  );
}
