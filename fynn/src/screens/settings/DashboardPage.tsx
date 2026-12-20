import { DEFAULT_DASHBOARD_NUTRIENTS, GROUP_LABELS } from '@/domain/nutrients';
import type { NutrientKey } from '@/domain/types';
import { haptic } from '@/services/haptics';
import { GROUP_ORDER, keysByGroup, useNutrientViews } from '@/state/selectors';
import { useApp } from '@/state/store';
import { Group } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Page } from '@/ui/overlay';

const MAX_SHOWN = 12;

export function DashboardPage() {
  const shown = useApp((state) => state.settings.dashboardNutrients);
  const customNutrients = useApp((state) => state.customNutrients);
  const goals = useApp((state) => state.goals.nutrients);
  const views = useNutrientViews();
  const groups = keysByGroup(customNutrients);
  const save = (dashboardNutrients: NutrientKey[]) => {
    haptic('tap');
    useApp.getState().updateSettings({ dashboardNutrients });
  };
  const move = (index: number, direction: -1 | 1) => {
    const next = [...shown];
    const target = index + direction;
    const item = next[index];
    const other = next[target];
    if (item === undefined || other === undefined) return;
    next[index] = other;
    next[target] = item;
    save(next);
  };

  return (
    <Page title="Watch list">
      <p className="hint">
        These nutrients get a meter on the Today screen, with a warning when you get close to a limit. Energy and the
        three macros are always shown.
      </p>

      <Group title="On the Today screen" footer={shown.length >= MAX_SHOWN ? `Up to ${MAX_SHOWN} nutrients.` : undefined}>
        {shown.length === 0 ? (
          <div className="row">
            <span className="row__main">
              <span className="row__sub">Nothing yet. Add nutrients below.</span>
            </span>
          </div>
        ) : (
          shown.map((key, index) => (
            <div key={key} className="row">
              <span className="row__main">
                <span className="row__label">{views(key).label}</span>
                {goals[key] ? (
                  <span className="row__sub" style={{ display: 'block' }}>
                    {goals[key]?.kind === 'limit' ? 'Limit' : 'Target'} set
                  </span>
                ) : (
                  <span className="row__sub" style={{ display: 'block' }}>
                    No goal yet
                  </span>
                )}
              </span>
              <button
                type="button"
                className="icon-btn icon-btn--neutral"
                aria-label={`Move ${views(key).label} up`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <Icon name="chevron-up" size={20} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--neutral"
                aria-label={`Move ${views(key).label} down`}
                disabled={index === shown.length - 1}
                onClick={() => move(index, 1)}
              >
                <Icon name="chevron-down" size={20} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${views(key).label}`}
                onClick={() => save(shown.filter((item) => item !== key))}
              >
                <Icon name="minus" size={20} strokeWidth={2.6} className="icon--critical" />
              </button>
            </div>
          ))
        )}
      </Group>

      {GROUP_ORDER.map((group) => {
        const keys = groups[group].filter((key) => !shown.includes(key) && key !== 'energy');
        if (keys.length === 0) return null;
        return (
          <Group key={group} title={`Add from ${group === 'custom' ? 'your own nutrients' : GROUP_LABELS[group].toLowerCase()}`}>
            {keys.map((key) => (
              <button
                key={key}
                type="button"
                className="row"
                disabled={shown.length >= MAX_SHOWN}
                onClick={() => save([...shown, key])}
              >
                <span className="row__main">
                  <span className="row__label">{views(key).label}</span>
                </span>
                <Icon name="plus" size={20} strokeWidth={2.6} className="icon--tint" />
              </button>
            ))}
          </Group>
        );
      })}

      <button type="button" className="btn btn--tinted" onClick={() => save([...DEFAULT_DASHBOARD_NUTRIENTS])}>
        Restore the default list
      </button>
    </Page>
  );
}
