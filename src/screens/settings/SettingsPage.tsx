import { formatTime, todayISO, weekdayName } from '@/domain/dates';
import { formatSplit } from '@/domain/paces';
import { cycleWeekFor } from '@/domain/plan';
import { isStandalone } from '@/services/platform';
import { setSoundEnabled } from '@/services/sound';
import { navigate } from '@/state/router';
import { useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { Group, Row, Segmented, Switch } from '@/ui/controls';
import { Page } from '@/ui/overlay';

export function SettingsPage() {
  const prefs = useApp((state) => state.prefs);
  const updatePrefs = useApp((state) => state.updatePrefs);
  const googleSignedIn = useApp((state) => state.googleSignedIn);
  const syncedAt = useApp((state) => state.calendar.syncedAt);
  const nowMs = useApp((state) => state.nowMs);
  const split = useTwoKSplit();
  const week = cycleWeekFor(todayISO(nowMs), prefs.plan.cycleStart);
  const google = prefs.calendar.mode === 'google';

  return (
    <Page title="Settings">
      <Group footer={google && syncedAt ? `Calendar last read at ${formatTime(syncedAt)}.` : undefined}>
        <Row
          icon="calendar"
          label="Google Calendar"
          value={!google ? 'Not connected' : googleSignedIn ? 'Connected' : 'Reconnect'}
          onClick={() => navigate.push({ name: 'calendarSettings' })}
        />
        <Row
          icon="target"
          label="Training plan"
          value={`${weekdayName(prefs.plan.qualityDay).slice(0, 3)} + ${weekdayName(prefs.plan.strengthDay).slice(0, 3)}, week ${week} of 4`}
          onClick={() => navigate.push({ name: 'planSettings' })}
        />
        <Row icon="clock" label="Training times" value={prefs.preferredTime === 'morning' ? 'Mornings' : 'Evenings'} onClick={() => navigate.push({ name: 'times' })} />
        <Row icon="trophy" label="Tests and paces" value={`2k ${formatSplit(split, true)}`} onClick={() => navigate.push({ name: 'tests' })} />
        <Row icon="heart" label="Body and health" onClick={() => navigate.push({ name: 'athlete' })} />
      </Group>

      <Group title="During workouts">
        <Row label="Beeps">
          <Switch
            checked={prefs.sound}
            label="Beeps"
            onChange={(sound) => {
              setSoundEnabled(sound);
              void updatePrefs((current) => ({ ...current, sound }));
            }}
          />
        </Row>
        <Row label="Vibration">
          <Switch checked={prefs.haptics} label="Vibration" onChange={(haptics) => void updatePrefs((current) => ({ ...current, haptics }))} />
        </Row>
      </Group>

      <section>
        <h3 className="group__title">Lights in the boathouse</h3>
        <Segmented
          label="Appearance"
          value={prefs.theme}
          options={[
            { value: 'system', label: 'Like iPhone' },
            { value: 'light', label: 'Day' },
            { value: 'dark', label: 'Night' },
          ]}
          onChange={(theme) => void updatePrefs((current) => ({ ...current, theme }))}
        />
      </section>

      <Group>
        <Row icon="database" label="Data and backup" onClick={() => navigate.push({ name: 'data' })} />
        {isStandalone() ? null : <Row icon="phone" label="Install on your iPhone" onClick={() => navigate.push({ name: 'install' })} />}
        <Row icon="info" label="About Hoes!" onClick={() => navigate.push({ name: 'about' })} />
      </Group>
    </Page>
  );
}
