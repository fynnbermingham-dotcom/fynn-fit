import { currencySymbol } from '@/domain/units';
import { resolveProvider } from '@/services/ai';
import { AI_SCANNING_ENABLED } from '@/services/features';
import { isStandalone } from '@/services/platform';
import { navigate } from '@/state/router';
import { useApp } from '@/state/store';
import { Group, Row } from '@/ui/controls';

/** Only unusual storage is worth a word here; the normal case says nothing. */
const STORAGE_WARNINGS = { indexeddb: undefined, localstorage: 'Basic storage', memory: 'Not saved' } as const;

export function SettingsScreen() {
  const settings = useApp((state) => state.settings);
  const products = useApp((state) => state.products.length);
  const entries = useApp((state) => state.entries.length);
  const customCount = useApp((state) => state.customNutrients.length);
  const storageKind = useApp((state) => state.storageKind);
  const provider = resolveProvider(settings);

  return (
    <main className="screen tab-screen" aria-label="Settings">
      <div className="screen__inner stack">
        <header className="large-header">
          <div className="large-header__row">
            <h1 className="large-title">Settings</h1>
          </div>
        </header>

        <Group title="Goals">
          <Row label="Daily goals & budget" icon="target" onClick={() => navigate.push({ name: 'goals' })} />
          <Row
            label="Watch list on Today"
            icon="list"
            value={`${settings.dashboardNutrients.length}`}
            onClick={() => navigate.push({ name: 'dashboard' })}
          />
          <Row
            label="Your own nutrients"
            icon="flask"
            value={`${customCount}`}
            onClick={() => navigate.push({ name: 'customNutrients' })}
          />
        </Group>

        <Group title="Preferences">
          <Row
            label="Units & appearance"
            icon="ruler"
            value={`${settings.energyUnit} · ${currencySymbol(settings.currency)}`}
            onClick={() => navigate.push({ name: 'units' })}
          />
          {AI_SCANNING_ENABLED ? (
            <Row
              label="Scanning"
              icon="receipt"
              value={provider.live ? 'AI on' : 'Demo mode'}
              onClick={() => navigate.push({ name: 'ai' })}
            />
          ) : (
            <Row label="Meal from Claude" icon="receipt" onClick={() => navigate.push({ name: 'importMeal' })} />
          )}
        </Group>

        <Group title="Your data">
          <Row
            label="Export, import & backup"
            icon="database"
            value={STORAGE_WARNINGS[storageKind]}
            onClick={() => navigate.push({ name: 'data' })}
          />
        </Group>

        <Group title="Help">
          <Row
            label="Add to Home Screen"
            icon="phone"
            value={isStandalone() ? 'Installed' : undefined}
            onClick={() => navigate.push({ name: 'install' })}
          />
          <Row label="About Chapsels" icon="info" onClick={() => navigate.push({ name: 'about' })} />
        </Group>

        <p className="settings-footer">
          Chapsels {__APP_VERSION__} · {products} foods · {entries} diary entries
        </p>
      </div>
    </main>
  );
}
