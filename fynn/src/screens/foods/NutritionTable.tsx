import { NUTRIENTS, KJ_PER_KCAL, SALT_PER_SODIUM } from '@/domain/nutrients';
import type { NutrientAmounts, NutrientId } from '@/domain/types';
import { formatAmount, formatWithUnit } from '@/domain/units';
import { useApp } from '@/state/store';
import { useNutrientViews } from '@/state/selectors';

export interface NutritionColumn {
  label: string;
  amounts: NutrientAmounts | undefined;
}

interface TableRow {
  key: string;
  name: string;
  sub: boolean;
  values: (string | undefined)[];
}

/** A nutrition table like the one on a package, with one or two columns. */
export function NutritionTable({ columns }: { columns: readonly NutritionColumn[] }) {
  const views = useNutrientViews();
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const sodiumDisplay = useApp((state) => state.settings.sodiumDisplay);
  const rows: TableRow[] = [];
  const valueOf = (amounts: NutrientAmounts | undefined, id: NutrientId) => amounts?.values[id];

  for (const definition of NUTRIENTS) {
    const id = definition.id;
    const raw = columns.map((column) => valueOf(column.amounts, id));
    if (raw.every((value) => value === undefined)) continue;
    if (id === 'netCarbs') {
      // EU labels already list available carbohydrates; only show net carbs when it differs.
      const carbs = columns.map((column) => valueOf(column.amounts, 'carbs'));
      if (raw.every((value, index) => value === undefined || Math.abs(value - (carbs[index] ?? value)) < 0.05)) continue;
    }
    const view = views(id);
    const format = (value: number | undefined, factor: number, unit: string) =>
      value === undefined ? undefined : formatWithUnit(value * factor, unit);

    if (id === 'energy') {
      const primary = energyUnit === 'kJ' ? { factor: KJ_PER_KCAL, unit: 'kJ' } : { factor: 1, unit: 'kcal' };
      const secondary = energyUnit === 'kJ' ? { factor: 1, unit: 'kcal' } : { factor: KJ_PER_KCAL, unit: 'kJ' };
      rows.push({ key: 'energy', name: 'Energy', sub: false, values: raw.map((value) => format(value, primary.factor, primary.unit)) });
      rows.push({ key: 'energy-2', name: `in ${secondary.unit}`, sub: true, values: raw.map((value) => format(value, secondary.factor, secondary.unit)) });
      continue;
    }
    if (id === 'sodium') {
      const asSalt = (value: number | undefined) => format(value, SALT_PER_SODIUM / 1000, 'g');
      const asSodium = (value: number | undefined) => format(value, 1, 'mg');
      if (sodiumDisplay === 'salt') {
        rows.push({ key: 'salt', name: 'Salt', sub: false, values: raw.map(asSalt) });
        rows.push({ key: 'sodium', name: 'as sodium', sub: true, values: raw.map(asSodium) });
      } else {
        rows.push({ key: 'sodium', name: 'Sodium', sub: false, values: raw.map(asSodium) });
        rows.push({ key: 'salt', name: 'as salt', sub: true, values: raw.map(asSalt) });
      }
      continue;
    }
    const sub = definition.parent !== undefined;
    rows.push({
      key: id,
      name: sub ? `of which ${view.label.toLowerCase()}` : view.label,
      sub,
      values: raw.map((value) => format(value, view.factor, view.unit)),
    });
  }

  const customIds = new Map<string, { name: string; unit: string }>();
  for (const column of columns) {
    for (const item of column.amounts?.custom ?? []) customIds.set(item.id, { name: item.name, unit: item.unit });
  }
  for (const [id, info] of customIds) {
    rows.push({
      key: `custom-${id}`,
      name: info.name,
      sub: false,
      values: columns.map((column) => {
        const item = column.amounts?.custom.find((entry) => entry.id === id);
        return item ? `${formatAmount(item.amount)} ${info.unit}`.trim() : undefined;
      }),
    });
  }

  if (rows.length === 0) {
    return <p className="hint">No nutrition values yet. Edit the food to add them.</p>;
  }

  return (
    <div className="group nutri" role="table" aria-label="Nutrition">
      <div className="nutri__head" role="row">
        <span className="sr-only" role="columnheader">
          Nutrient
        </span>
        {columns.map((column) => (
          <span key={column.label} role="columnheader">
            {column.label}
          </span>
        ))}
      </div>
      {rows.map((row) => (
        <div key={row.key} className={`nutri__row${row.sub ? ' nutri__row--sub' : ''}`} role="row">
          <span className="nutri__name" role="rowheader">
            {row.name}
          </span>
          <span className="nutri__values">
            {row.values.map((value, index) => (
              <span
                key={columns[index]?.label ?? index}
                className={`nutri__value${row.sub ? ' nutri__value--muted' : ''}`}
                role="cell"
              >
                {value ?? '–'}
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}
