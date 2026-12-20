import { useState } from 'react';
import { MEAL_LABELS } from '@/domain/dates';
import { newId } from '@/domain/ids';
import { KJ_PER_KCAL } from '@/domain/nutrients';
import type { LoggedEntry, NutrientAmounts } from '@/domain/types';
import { currencySymbol, roundTo } from '@/domain/units';
import { haptic } from '@/services/haptics';
import { navigate, type LogTarget } from '@/state/router';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { FieldRow, Group, NumberField } from '@/ui/controls';
import { Sheet } from '@/ui/overlay';
import { DateRow, MealPicker } from './shared';

/** Log calories (and optionally macros and a price) without a food. */
export function QuickAddSheet({ target }: { target: LogTarget }) {
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const currency = useApp((state) => state.settings.currency);
  const [name, setName] = useState('');
  const [energy, setEnergy] = useState<number | undefined>(undefined);
  const [protein, setProtein] = useState<number | undefined>(undefined);
  const [carbs, setCarbs] = useState<number | undefined>(undefined);
  const [fat, setFat] = useState<number | undefined>(undefined);
  const [cost, setCost] = useState<number | undefined>(undefined);
  const [meal, setMeal] = useState(target.meal);
  const [date, setDate] = useState(target.date);
  const valid = (energy ?? 0) > 0 || (cost ?? 0) > 0;

  const add = () => {
    if (!valid) return;
    const values: NutrientAmounts['values'] = {};
    if (energy !== undefined) values.energy = roundTo(energyUnit === 'kJ' ? energy / KJ_PER_KCAL : energy, 2);
    if (protein !== undefined) values.protein = protein;
    if (carbs !== undefined) {
      values.carbs = carbs;
      values.netCarbs = carbs;
    }
    if (fat !== undefined) values.fat = fat;
    const entry: LoggedEntry = {
      id: newId(),
      date,
      meal,
      loggedAt: new Date().toISOString(),
      name: name.trim() || 'Quick add',
      emoji: '⚡️',
      quantity: 1,
      unit: 'serving',
      amount: 0,
      amountUnit: 'g',
      nutrients: { values, custom: [] },
      source: 'quick-add',
      ...(cost !== undefined ? { cost: roundTo(cost, 2) } : {}),
    };
    useApp.getState().addEntries([entry]);
    useApp.getState().setSelectedDate(date);
    haptic('success');
    toast(`Added to ${MEAL_LABELS[meal].toLowerCase()}`, {
      tone: 'success',
      action: { label: 'Undo', run: () => useApp.getState().deleteEntries([entry.id]) },
    });
    navigate.back();
  };

  return (
    <Sheet
      title="Quick add"
      footer={
        <button type="button" className="btn btn--primary" onClick={add} disabled={!valid}>
          Add to {MEAL_LABELS[meal].toLowerCase()}
        </button>
      }
    >
      <div className="sheet-section">
        <p className="hint">For a meal out or anything you only know the calories or the price of.</p>
        <Group>
          <div className="row">
            <input
              className="input input--plain"
              type="text"
              placeholder="Name (optional)"
              aria-label="Name"
              value={name}
              maxLength={80}
              enterKeyHint="next"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <FieldRow label="Energy" unit={energyUnit} htmlFor="quick-energy">
            <NumberField id="quick-energy" value={energy} onChange={setEnergy} label={`Energy in ${energyUnit}`} decimals={0} />
          </FieldRow>
          <FieldRow label="Protein" unit="g" htmlFor="quick-protein">
            <NumberField id="quick-protein" value={protein} onChange={setProtein} label="Protein in grams" />
          </FieldRow>
          <FieldRow label="Carbohydrates" unit="g" htmlFor="quick-carbs">
            <NumberField id="quick-carbs" value={carbs} onChange={setCarbs} label="Carbohydrates in grams" />
          </FieldRow>
          <FieldRow label="Fat" unit="g" htmlFor="quick-fat">
            <NumberField id="quick-fat" value={fat} onChange={setFat} label="Fat in grams" />
          </FieldRow>
          <FieldRow label="Cost" unit={currencySymbol(currency)} htmlFor="quick-cost">
            <NumberField id="quick-cost" money value={cost} onChange={setCost} label="Cost" />
          </FieldRow>
        </Group>
        <MealPicker value={meal} onChange={setMeal} />
        <Group>
          <DateRow value={date} onChange={setDate} />
        </Group>
      </div>
    </Sheet>
  );
}
