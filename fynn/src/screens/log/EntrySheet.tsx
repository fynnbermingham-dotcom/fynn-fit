import { useState } from 'react';
import { entryUnitsFor, portionCost, portionNutrients, rescaleEntry, scaleAmounts } from '@/domain/calc';
import { formatTime, MEAL_LABELS } from '@/domain/dates';
import type { EntryUnit, LoggedEntry } from '@/domain/types';
import { currencySymbol, formatMoney, formatNumber, roundTo } from '@/domain/units';
import { haptic } from '@/services/haptics';
import { navigate } from '@/state/router';
import { useProduct } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { Empty, FieldRow, Group, NumberField, Segmented, Stepper } from '@/ui/controls';
import { Avatar } from '@/ui/food';
import { Sheet } from '@/ui/overlay';
import { convertQuantity, DateRow, MealPicker, PortionPreview, unitLabel } from './shared';

const SOURCE_LABELS: Record<LoggedEntry['source'], string> = {
  manual: 'Logged by hand',
  barcode: 'Logged from a barcode',
  'label-scan': 'Logged from a label scan',
  'meal-scan': 'Logged from a meal photo',
  'quick-add': 'Quick add',
  import: 'Imported (meal from Claude or a backup)',
  demo: 'Demo data',
};

export function EntrySheet({ entryId }: { entryId: string }) {
  const entry = useApp((state) => state.entries.find((item) => item.id === entryId));
  if (!entry) {
    return (
      <Sheet title="Entry">
        <Empty emoji="🗑️" title="This entry was removed" />
      </Sheet>
    );
  }
  return <EntryEditor entry={entry} />;
}

function EntryEditor({ entry }: { entry: LoggedEntry }) {
  const product = useProduct(entry.productId);
  const currency = useApp((state) => state.settings.currency);
  const [quantity, setQuantity] = useState<number | undefined>(entry.quantity);
  const [unit, setUnit] = useState<EntryUnit>(entry.unit);
  const [meal, setMeal] = useState(entry.meal);
  const [date, setDate] = useState(entry.date);
  const [cost, setCost] = useState<number | undefined>(entry.cost);
  const [costEdited, setCostEdited] = useState(false);

  const amount = quantity ?? 0;
  const portionChanged = amount !== entry.quantity || unit !== entry.unit;
  const units: EntryUnit[] = product ? entryUnitsFor(product) : [entry.unit];
  const ratio = entry.quantity > 0 && unit === entry.unit ? amount / entry.quantity : 1;
  const amounts = !portionChanged
    ? entry.nutrients
    : product
      ? portionNutrients(product, amount, unit)
      : scaleAmounts(entry.nutrients, ratio);
  // Follow the portion unless the cost was typed by hand.
  const autoCost = portionChanged
    ? product
      ? portionCost(product, amount, unit)
      : entry.cost !== undefined
        ? roundTo(entry.cost * ratio, 2)
        : undefined
    : entry.cost;
  const shownCost = costEdited ? cost : autoCost;
  const valid = amount > 0;
  const step = unit === 'serving' ? 0.5 : 10;
  const servingSource = product ?? { serving: { size: 0, unit: entry.amountUnit } };

  const save = () => {
    if (!valid) return;
    let updated: LoggedEntry = portionChanged ? rescaleEntry(entry, product, amount, unit) : { ...entry };
    updated = { ...updated, meal, date };
    if (shownCost === undefined) delete updated.cost;
    else updated.cost = roundTo(shownCost, 2);
    useApp.getState().updateEntry(updated);
    haptic('success');
    toast('Entry saved', { tone: 'success' });
    navigate.back();
  };

  const remove = async () => {
    const confirmed = await confirmDialog({
      title: `Delete ${entry.name}?`,
      message: 'It is removed from this day. You can undo this right after.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;
    const removed = useApp.getState().deleteEntries([entry.id]);
    navigate.back();
    toast(`${entry.name} deleted`, {
      action: { label: 'Undo', run: () => useApp.getState().addEntries(removed) },
    });
  };

  return (
    <Sheet
      title="Edit entry"
      full
      footer={
        <div className="btn-row">
          <button type="button" className="btn btn--danger" onClick={() => void remove()}>
            Delete
          </button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={!valid}>
            Save
          </button>
        </div>
      }
    >
      <div className="sheet-section">
        <div className="log-head">
          <Avatar emoji={entry.emoji} image={product?.image} name={entry.name} large />
          <div className="log-head__text">
            <div className="log-head__name">{entry.name}</div>
            <div className="log-head__meta">
              {[entry.brand, `${SOURCE_LABELS[entry.source]} at ${formatTime(entry.loggedAt)}`].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>

        {entry.source === 'quick-add' ? null : (
          <section className="portion" aria-label="Portion">
            <Stepper value={quantity} onChange={setQuantity} step={step} label={`Amount in ${unitLabel(servingSource, unit, amount)}`} />
            {units.length > 1 && product ? (
              <Segmented
                label="Unit"
                value={unit}
                onChange={(next) => {
                  setQuantity((current) => (current === undefined ? current : convertQuantity(product, current, unit, next)));
                  setUnit(next);
                }}
                options={units.map((value) => ({ value, label: unitLabel(product, value) }))}
              />
            ) : (
              <p className="hint" style={{ textAlign: 'center' }}>
                Amount in {unitLabel(servingSource, unit, amount)}
              </p>
            )}
            {!product ? (
              <p className="hint">The food itself was deleted, so the amounts are scaled from what was logged.</p>
            ) : null}
          </section>
        )}

        <MealPicker value={meal} onChange={setMeal} />

        <Group>
          <DateRow value={date} onChange={setDate} />
          <FieldRow label="Cost" unit={currencySymbol(currency)} htmlFor="entry-cost">
            <NumberField
              id="entry-cost"
              money
              value={shownCost}
              onChange={(value) => {
                setCostEdited(true);
                setCost(value);
              }}
              label="Cost of this portion"
              placeholder="0"
            />
          </FieldRow>
        </Group>

        <PortionPreview amounts={amounts} cost={shownCost !== undefined ? formatMoney(shownCost, currency) : undefined} />

        {product ? (
          <button
            type="button"
            className="card__link"
            onClick={() => navigate.push({ name: 'product', productId: product.id })}
          >
            Open {product.name} in your foods
          </button>
        ) : null}
        <p className="hint">
          Logged to {MEAL_LABELS[entry.meal].toLowerCase()} as {formatNumber(entry.quantity, 2)}{' '}
          {unitLabel(servingSource, entry.unit, entry.quantity)}.
        </p>
      </div>
    </Sheet>
  );
}
