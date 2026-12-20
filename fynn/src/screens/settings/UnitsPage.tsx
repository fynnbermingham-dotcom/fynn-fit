import { CURRENCY_OPTIONS } from '@/domain/defaults';
import { currencySymbol } from '@/domain/units';
import { useApp } from '@/state/store';
import { Group, Segmented, Switch } from '@/ui/controls';
import { Page } from '@/ui/overlay';

export function UnitsPage() {
  const settings = useApp((state) => state.settings);
  const update = useApp((state) => state.updateSettings);

  return (
    <Page title="Units & appearance">
      <Group title="Energy" footer="1 kcal = 4.184 kJ. European labels show both.">
        <div className="row">
          <Segmented
            label="Energy unit"
            value={settings.energyUnit}
            onChange={(energyUnit) => update({ energyUnit })}
            options={[
              { value: 'kcal', label: 'Kilocalories (kcal)' },
              { value: 'kJ', label: 'Kilojoules (kJ)' },
            ]}
          />
        </div>
      </Group>

      <Group title="Salt" footer="European labels show salt in grams; US labels show sodium in milligrams. Salt = sodium × 2.5.">
        <div className="row">
          <Segmented
            label="Salt or sodium"
            value={settings.sodiumDisplay}
            onChange={(sodiumDisplay) => update({ sodiumDisplay })}
            options={[
              { value: 'salt', label: 'Salt (g)' },
              { value: 'sodium', label: 'Sodium (mg)' },
            ]}
          />
        </div>
      </Group>

      <Group title="New foods" footer="US and Canadian labels count fibre inside carbohydrates. This sets the default for foods you create; each food can be changed.">
        <div className="row">
          <Segmented
            label="Label style"
            value={settings.labelRegion}
            onChange={(labelRegion) => update({ labelRegion })}
            options={[
              { value: 'eu', label: 'EU labels' },
              { value: 'us', label: 'US labels' },
            ]}
          />
        </div>
      </Group>

      <Group title="Money & calendar">
        <label className="row">
          <span className="row__main">
            <span className="row__label">Currency</span>
          </span>
          <select
            className="select"
            value={settings.currency}
            onChange={(event) => update({ currency: event.target.value })}
            aria-label="Currency"
          >
            {CURRENCY_OPTIONS.map((code) => (
              <option key={code} value={code}>
                {code} ({currencySymbol(code)})
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <span className="row__main">
            <span className="row__label">Week starts on</span>
          </span>
          <Segmented
            label="Week starts on"
            value={settings.weekStartsOn === 1 ? 'monday' : 'sunday'}
            onChange={(value) => update({ weekStartsOn: value === 'monday' ? 1 : 0 })}
            options={[
              { value: 'monday', label: 'Monday' },
              { value: 'sunday', label: 'Sunday' },
            ]}
          />
        </div>
      </Group>

      <Group title="Appearance">
        <div className="row">
          <Segmented
            label="Theme"
            value={settings.theme}
            onChange={(theme) => update({ theme })}
            options={[
              { value: 'system', label: 'Automatic' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </div>
        <div className="row">
          <span className="row__main">
            <span className="row__label">Haptic feedback</span>
            <span className="row__sub" style={{ display: 'block' }}>
              Small taps when you log or switch
            </span>
          </span>
          <Switch checked={settings.haptics} onChange={(haptics) => update({ haptics })} label="Haptic feedback" />
        </div>
      </Group>
    </Page>
  );
}
