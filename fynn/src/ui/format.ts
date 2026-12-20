/**
 * Small presentation helpers shared by the screens. Amounts are stored in
 * canonical units (kcal, mg sodium, ...); a `NutrientView` says how to show
 * them with the user's unit choices.
 */
import type { GoalProgress, GoalStatus } from '@/domain/calc';
import { KJ_PER_KCAL as KJ_FACTOR, type NutrientView } from '@/domain/nutrients';
import type { EnergyUnit, GoalKind, LoggedEntry, NutrientGoal } from '@/domain/types';
import { formatAmount, formatNumber, formatPercent, formatWithUnit } from '@/domain/units';

/** The amount to show for a canonical amount. */
export function shown(view: NutrientView, canonical: number | undefined): number | undefined {
  return canonical === undefined ? undefined : canonical * view.factor;
}

/** "12.5 g", "1,240 kcal", "3.1 g" (salt from sodium). */
export function formatNutrient(view: NutrientView, canonical: number | undefined): string {
  return formatWithUnit(shown(view, canonical), view.unit);
}

/** The same without the unit. */
export function formatNutrientNumber(view: NutrientView, canonical: number | undefined): string {
  return formatAmount(shown(view, canonical), view.unit);
}

/** Energy in the chosen unit, rounded to whole numbers. */
export function energyNumber(kcal: number | undefined, unit: EnergyUnit): string {
  if (kcal === undefined || !Number.isFinite(kcal)) return '–';
  return formatNumber(unit === 'kJ' ? kcal * KJ_FACTOR : kcal, 0);
}

export function formatEnergy(kcal: number | undefined, unit: EnergyUnit): string {
  const text = energyNumber(kcal, unit);
  return text === '–' ? text : `${text} ${unit}`;
}

export function entryEnergy(entry: LoggedEntry): number {
  return entry.nutrients.values.energy ?? 0;
}

/** Words for a goal status. Always shown next to an icon, never colour alone. */
export function statusText(status: GoalStatus, kind: GoalKind | undefined): string {
  switch (status) {
    case 'over':
      return 'Over limit';
    case 'near':
      return 'Near limit';
    case 'met':
      return 'Target met';
    case 'ok':
      return kind === 'limit' ? 'Within limit' : 'Below target';
    default:
      return 'No goal';
  }
}

/** "1.2 of 6 g", "45% of target" style summaries for meters. */
export function goalSummary(view: NutrientView, value: number, goal: NutrientGoal | undefined): string {
  if (!goal) return formatNutrient(view, value);
  return `${formatNutrientNumber(view, value)} / ${formatNutrient(view, goal.amount)}`;
}

/** "760 g left", "1.3 g over", "Target met". */
export function remainingText(view: NutrientView, progress: GoalProgress, kind: GoalKind | undefined): string {
  if (progress.status === 'none') return '';
  if (progress.over > 0 && kind === 'limit') return `${formatNutrient(view, progress.over)} over`;
  if (progress.status === 'met') return kind === 'target' && progress.over > 0 ? `${formatPercent(progress.ratio)} of target` : 'Target met';
  return `${formatNutrient(view, progress.remaining)} ${kind === 'limit' ? 'left' : 'to go'}`;
}

/** CSS colour for a meter, by job: status for limits, identity otherwise. */
/**
 * Bar colour for a goal meter. Rows with an identity colour (the macros) keep
 * it, so blue always means protein, and only turn red once over a limit. Other
 * rows use the series colour, with amber near a limit and red over it. Every
 * status also has an icon and a label next to the bar, never colour alone.
 */
export function meterColor(status: GoalStatus, kind: GoalKind | undefined, identity?: string): string {
  if (kind === 'limit' && status === 'over') return 'var(--critical)';
  if (identity) return identity;
  if (kind === 'limit' && status === 'near') return 'var(--warning)';
  return 'var(--series)';
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(count, 0)} ${count === 1 ? singular : plural}`;
}
