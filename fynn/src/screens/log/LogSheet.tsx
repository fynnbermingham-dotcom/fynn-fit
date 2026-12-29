import { useMemo, useState } from 'react';
import { defaultPortion, entryUnitsFor, portionCost, portionNutrients, pricePer100 } from '@/domain/calc';
import { MEAL_LABELS, mealForTime } from '@/domain/dates';
import type { EntrySource, EntryUnit } from '@/domain/types';
import { currencySymbol, formatMoney, formatNumber } from '@/domain/units';
import { haptic } from '@/services/haptics';
import { navigate, type SheetRoute } from '@/state/router';
import { useProduct, useToday } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { Empty, FieldRow, Group, NumberField, Segmented, Stepper } from '@/ui/controls';
import { Avatar } from '@/ui/food';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/overlay';
import { convertQuantity, DateRow, MealPicker, PortionPreview, portionPresets, unitLabel } from './shared';

type LogRoute = Extract<SheetRoute, { name: 'log' }>;

const SOURCE_BY_ORIGIN: Record<NonNullable<LogRoute['origin']>, EntrySource> = {
  barcode: 'barcode',
  'label-scan': 'label-scan',
  manual: 'manual',
};

export function LogSheet({ route }: { route: LogRoute }) {
  const product = useProduct(route.productId);
  const today = useToday();
  const currency = useApp((state) => state.settings.currency);
  const initial = useMemo(() => (product ? defaultPortion(product) : { quantity: 1, unit: 'serving' as EntryUnit }), [product]);
  const [quantity, setQuantity] = useState<number | undefined>(initial.quantity);
  const [unit, setUnit] = useState<EntryUnit>(initial.unit);
  const [meal, setMeal] = useState(route.target?.meal ?? mealForTime());
  const [date, setDate] = useState(route.target?.date ?? today);
  const [cost, setCost] = useState<number | undefined>(undefined);

  if (!product) {
    return (
      <Sheet title="Log food">
        <Empty emoji="🤷" title="This food no longer exists">
          It may have been deleted. Search for it again or create it anew.
        </Empty>
      </Sheet>
    );
  }

  const units = entryUnitsFor(product);
  const amount = quantity ?? 0;
  const amounts = portionNutrients(product, amount, unit);
  const computedCost = portionCost(product, amount, unit);
  const shownCost = cost ?? computedCost;
  const per100 = pricePer100(product);
  const valid = amount > 0;
  const step = unit === 'serving' ? 0.5 : product.serving.size > 0 && product.serving.size < 20 ? 5 : 10;

  const changeUnit = (next: EntryUnit) => {
    setQuantity((current) => (current === undefined ? current : convertQuantity(product, current, unit, next)));
    setUnit(next);
  };

  const log = () => {
    if (!valid) return;
    const entry = useApp.getState().logProduct(product, {
      quantity: amount,
      unit,
      meal,
      date,
      source: SOURCE_BY_ORIGIN[route.origin ?? 'manual'],
      ...(cost !== undefined ? { cost } : {}),
    });
    haptic('success');
    useApp.getState().setSelectedDate(date);
    toast(`${product.name} added to ${MEAL_LABELS[meal].toLowerCase()}`, {
      tone: 'success',
      action: { label: 'Undo', run: () => useApp.getState().deleteEntries([entry.id]) },
    });
    // Coming from a scan: go all the way back to the diary.
    if (route.origin === 'barcode' || route.origin === 'label-scan') {
      navigate.closeAll();
      navigate.tab('today');
    } else {
      navigate.back();
    }
  };

  return (
    <Sheet
      title="Log food"
      full
      trailing={
        <button
          type="button"
          className="text-btn"
          onClick={() => navigate.push({ name: 'product', productId: product.id })}
        >
          Details
        </button>
      }
      footer={
        <button type="button" className="btn btn--primary" onClick={log} disabled={!valid}>
          Add to {MEAL_LABELS[meal].toLowerCase()}
        </button>
      }
    >
      <div className="sheet-section">
        <div className="log-head">
          <Avatar emoji={product.emoji} image={product.image} name={product.name} category={product.category} large />
          <div className="log-head__text">
            <div className="log-head__name">{product.name}</div>
            {product.brand ? <div className="log-head__meta">{product.brand}</div> : null}
          </div>
        </div>

        <section className="portion" aria-label="Portion">
          <Stepper value={quantity} onChange={setQuantity} step={step} label={`Amount in ${unitLabel(product, unit, amount)}`} />
          {units.length > 1 ? (
            <Segmented
              label="Unit"
              value={unit}
              onChange={changeUnit}
              options={units.map((value) => ({ value, label: unitLabel(product, value) }))}
            />
          ) : (
            <p className="hint" style={{ textAlign: 'center' }}>
              Amount in {unitLabel(product, unit, amount)}
            </p>
          )}
          <div className="chips chips--wrap" role="group" aria-label="Common amounts">
            {portionPresets(product, unit).map((preset) => (
              <button
                key={preset}
                type="button"
                className="chip"
                aria-pressed={preset === amount}
                onClick={() => {
                  haptic('tap');
                  setQuantity(preset);
                }}
              >
                {formatNumber(preset, 2)} {unitLabel(product, unit, preset)}
              </button>
            ))}
          </div>
        </section>

        <MealPicker value={meal} onChange={setMeal} />

        <Group
          footer={
            product.price
              ? `Based on ${formatMoney(product.price.amount, currency)} for ${formatNumber(product.price.packageSize, 1)} ${product.price.packageUnit === 'serving' ? 'servings' : product.price.packageUnit}${per100 !== undefined ? ` (${formatMoney(per100, currency)} per 100 ${product.price.packageUnit === 'ml' ? 'ml' : 'g'})` : ''}.`
              : 'No price saved for this food. Type what this portion cost, or add the price you paid to the food.'
          }
        >
          <DateRow value={date} onChange={setDate} />
          <FieldRow label="Cost" unit={currencySymbol(currency)} htmlFor="log-cost">
            <NumberField
              id="log-cost"
              money
              value={cost}
              onChange={setCost}
              label="Cost of this portion"
              placeholder={computedCost !== undefined ? formatNumber(computedCost, 2, 2) : '0'}
            />
          </FieldRow>
        </Group>

        <PortionPreview amounts={amounts} cost={shownCost !== undefined ? formatMoney(shownCost, currency) : undefined} />

        {product.price === undefined ? (
          <button
            type="button"
            className="card__link"
            onClick={() => navigate.push({ name: 'productEdit', productId: product.id })}
          >
            <Icon name="coin" size={18} /> Add a price to this food
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
