import { getNutrient, goalSourceLabel, GROUP_LABELS, isCustomKey } from '@/domain/nutrients';
import type { GoalKind, NutrientGoal, NutrientGroup, NutrientKey } from '@/domain/types';
import { currencySymbol } from '@/domain/units';
import { haptic } from '@/services/haptics';
import { GROUP_ORDER, keysByGroup, useNutrientViews } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { FieldRow, Group, NumberField } from '@/ui/controls';
import { Page } from '@/ui/overlay';

function GoalRow({ nutrientKey }: { nutrientKey: NutrientKey }) {
  const views = useNutrientViews();
  const view = views(nutrientKey);
  const goal = useApp((state) => state.goals.nutrients[nutrientKey]);
  const fallbackKind: GoalKind = isCustomKey(nutrientKey) ? 'limit' : (getNutrient(nutrientKey).defaultGoal?.kind ?? 'target');
  const kind = goal?.kind ?? fallbackKind;
  const set = (next: NutrientGoal | undefined) => useApp.getState().setGoal(nutrientKey, next);
  const id = `goal-${nutrientKey.replace(/[^a-z0-9]/gi, '-')}`;

  return (
    <div className={`row goal-row${view.parent ? ' goal-row--sub' : ''}`}>
      <label className="goal-row__name" htmlFor={id}>
        {view.label}
      </label>
      <button
        type="button"
        className={`goal-kind goal-kind--${kind}`}
        aria-label={`${view.label}: ${kind === 'limit' ? 'a daily limit, stay below it' : 'a daily target, reach it'}. Tap to switch.`}
        onClick={() => {
          haptic('tap');
          const nextKind: GoalKind = kind === 'limit' ? 'target' : 'limit';
          if (goal) set({ ...goal, kind: nextKind });
          else toast('Type an amount first');
        }}
      >
        {kind === 'limit' ? 'Limit' : 'Target'}
      </button>
      <span className="field goal-row__field">
        <NumberField
          id={id}
          value={goal ? goal.amount * view.factor : undefined}
          onChange={(shown) => set(shown === undefined || shown <= 0 ? undefined : { amount: shown / view.factor, kind })}
          label={`${view.label} daily ${kind} in ${view.unit}`}
          placeholder="–"
          decimals={view.unit === 'kcal' || view.unit === 'kJ' ? 0 : 2}
        />
        <span className="field__unit">{view.unit}</span>
      </span>
    </div>
  );
}

export function GoalsPage() {
  const customNutrients = useApp((state) => state.customNutrients);
  const budget = useApp((state) => state.goals.budget);
  const currency = useApp((state) => state.settings.currency);
  const groups = keysByGroup(customNutrients);

  const reset = async () => {
    const confirmed = await confirmDialog({
      title: 'Reset goals to the defaults?',
      message: 'Energy, macros, salt, vitamins and minerals go back to the EU reference intakes. Your budget stays.',
      confirmLabel: 'Reset',
      destructive: true,
    });
    if (!confirmed) return;
    useApp.getState().resetGoals();
    toast('Goals reset', { tone: 'success' });
  };

  return (
    <Page title="Goals & budget">
      <p className="hint">
        A <strong>target</strong> is an amount to reach (protein, fibre, vitamins). A <strong>limit</strong> is an amount to
        stay under (salt, sugars, saturated fat). Leave a field empty to have no goal. Defaults follow the EU reference
        intakes for an average adult.
      </p>

      <Group title="Food budget" footer="Shown on Today and in Insights. Leave empty for no budget.">
        <FieldRow label="Per day" unit={currencySymbol(currency)} htmlFor="budget-daily">
          <NumberField
            id="budget-daily"
            money
            value={budget.daily}
            onChange={(daily) => useApp.getState().setBudget({ ...budget, daily })}
            label="Daily food budget"
            placeholder="–"
          />
        </FieldRow>
        <FieldRow label="Per week" unit={currencySymbol(currency)} htmlFor="budget-weekly">
          <NumberField
            id="budget-weekly"
            money
            value={budget.weekly}
            onChange={(weekly) => useApp.getState().setBudget({ ...budget, weekly })}
            label="Weekly food budget"
            placeholder="–"
          />
        </FieldRow>
      </Group>

      {GROUP_ORDER.map((group: NutrientGroup) => {
        const keys = groups[group];
        if (keys.length === 0) return null;
        return (
          <Group
            key={group}
            title={group === 'custom' ? 'Your own nutrients' : GROUP_LABELS[group]}
            footer={
              group === 'macros'
                ? `Energy and macros: ${goalSourceLabel('eu-ri')} (2,000 kcal). Fibre and added sugars: common guidelines.`
                : group === 'custom'
                  ? 'Caffeine defaults to a 400 mg limit (EFSA, healthy adults).'
                  : undefined
            }
          >
            {keys.map((key) => (
              <GoalRow key={key} nutrientKey={key} />
            ))}
          </Group>
        );
      })}

      <button type="button" className="btn btn--danger" onClick={() => void reset()}>
        Reset to the defaults
      </button>
    </Page>
  );
}
