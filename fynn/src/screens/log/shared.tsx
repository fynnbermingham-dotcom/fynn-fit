import type { CSSProperties } from 'react';
import { goalProgress } from '@/domain/calc';
import { formatShortDate, isISODate, MEAL_LABELS, type ISODate } from '@/domain/dates';
import { KJ_PER_KCAL } from '@/domain/nutrients';
import { MEAL_TYPES, type EntryUnit, type FoodProduct, type MealType, type NutrientAmounts, type NutrientKey } from '@/domain/types';
import { formatNumber, formatPercent, roundTo } from '@/domain/units';
import { useNutrientViews, useToday } from '@/state/selectors';
import { useApp } from '@/state/store';
import { Segmented } from '@/ui/controls';
import { formatNutrient } from '@/ui/format';
import { Icon } from '@/ui/Icon';

export const MEAL_OPTIONS = MEAL_TYPES.map((value) => ({ value, label: MEAL_LABELS[value] }));

export function MealPicker({ value, onChange }: { value: MealType; onChange(meal: MealType): void }) {
  return <Segmented label="Meal" value={value} onChange={onChange} options={MEAL_OPTIONS} />;
}

/** A row that shows the day and opens the system date picker. */
export function DateRow({ value, onChange }: { value: ISODate; onChange(date: ISODate): void }) {
  const today = useToday();
  const label = value === today ? 'Today' : formatShortDate(value);
  return (
    <label className="row date-row">
      <span className="row__icon">
        <Icon name="today" size={18} />
      </span>
      <span className="row__main">
        <span className="row__label">Day</span>
      </span>
      <span className="row__value">{label}</span>
      <Icon name="chevron-right" size={16} className="row__chevron" strokeWidth={2.4} />
      <input
        className="date-row__input"
        type="date"
        aria-label="Day"
        value={value}
        max={today}
        onChange={(event) => {
          const next = event.target.value;
          if (isISODate(next) && next <= today) onChange(next);
        }}
      />
    </label>
  );
}

/** "slice", "g", "ml" for a unit choice. */
export function unitLabel(product: Pick<FoodProduct, 'serving'>, unit: EntryUnit, quantity = 1): string {
  if (unit !== 'serving') return unit;
  const label = product.serving.label?.trim();
  if (!label) return quantity === 1 ? 'serving' : 'servings';
  // "1 slice" -> "slice"
  return label.replace(/^\d+([.,]\d+)?\s*(x|×)?\s*/i, '') || label;
}

/** Converts a quantity when the unit changes, so the portion stays the same. */
export function convertQuantity(product: Pick<FoodProduct, 'serving'>, quantity: number, from: EntryUnit, to: EntryUnit): number {
  if (from === to) return quantity;
  const size = product.serving.size;
  if (from === 'serving' && size > 0) return roundTo(quantity * size, 1);
  if (to === 'serving' && size > 0) return roundTo(quantity / size, 2);
  return quantity;
}

/** Handy portion presets for the chosen unit. */
export function portionPresets(product: Pick<FoodProduct, 'serving'>, unit: EntryUnit): number[] {
  if (unit === 'serving') return [0.5, 1, 1.5, 2, 3];
  const presets = new Set([50, 100, 150, 200, 250]);
  if (product.serving.size > 0 && product.serving.unit === unit) presets.add(roundTo(product.serving.size, 1));
  return [...presets].sort((a, b) => a - b);
}

const PREVIEW_KEYS: { key: NutrientKey; color?: string }[] = [
  { key: 'protein', color: 'var(--protein)' },
  { key: 'carbs', color: 'var(--carbs)' },
  { key: 'fat', color: 'var(--fat)' },
  { key: 'sugars' },
  { key: 'saturatedFat' },
  { key: 'sodium' },
  { key: 'fiber' },
];

/** Energy and the main nutrients of a portion, with the share of each daily goal. */
export function PortionPreview({ amounts, cost }: { amounts: NutrientAmounts; cost?: string }) {
  const views = useNutrientViews();
  const goals = useApp((state) => state.goals.nutrients);
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const kcal = amounts.values.energy ?? 0;
  const energyGoal = goals.energy;
  return (
    <section className="card preview" aria-label="This portion">
      <div className="preview__energy">
        <span className="preview__kcal">
          {formatNumber(energyUnit === 'kJ' ? kcal * KJ_PER_KCAL : kcal, 0)}
          <small>{energyUnit}</small>
        </span>
        <span className="card__meta">
          {energyGoal ? `${formatPercent(goalProgress(kcal, energyGoal).ratio)} of daily goal` : null}
          {cost ? `${energyGoal ? ' · ' : ''}${cost}` : null}
        </span>
      </div>
      <div className="preview__grid">
        {PREVIEW_KEYS.map(({ key, color }) => {
          const view = views(key);
          const value = key === 'netCarbs' ? amounts.values.netCarbs : (amounts.values as Record<string, number | undefined>)[key];
          const goal = goals[key];
          return (
            <div key={key} className="preview__item">
              <div className="preview__label">
                {color ? <span className="swatch" style={{ '--swatch': color } as CSSProperties} /> : null}
                {view.label}
              </div>
              <div className="preview__value">{value === undefined ? '–' : formatNutrient(view, value)}</div>
              {goal && value !== undefined ? (
                <div className="preview__share">{formatPercent(value / goal.amount)} of {goal.kind === 'limit' ? 'limit' : 'goal'}</div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
