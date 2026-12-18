import { formatTime, todayISO } from '@/domain/dates';
import { formatSplit } from '@/domain/paces';
import { cycleWeekFor } from '@/domain/plan';
import { setSoundEnabled } from '@/services/sound';
import { navigate } from '@/state/router';
import { useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { Group, Row, Segmented, Switch } from '@/ui/controls';

export function SettingsScreen() {
  const prefs = useApp((state) => state.prefs);
  const updatePrefs = useApp((state) => state.updatePrefs);
  const googleSignedIn = useApp((state) => state.googleSignedIn);
  const syncedAt = useApp((state) => state.calendar.syncedAt);
  const nowMs = useApp((state) => state.nowMs);
  const split = useTwoKSplit();
  const week = cycleWeekFor(todayISO(nowMs), prefs.plan.cycleStart);

  const calendarValue = prefs.calendar.mode === 'demo' ? 'Demo' : googleSignedIn ? 'Connected' : 'Needs refresh';

  return (
    <main className="screen">
      <div className="screen__inner stack">
        <header className="large-header">
          <h1 className="large-title">Settings</h1>
        </header>

        <Group
          title="Calendar"
          footer={prefs.calendar.mode === 'google' && syncedAt ? `Last updated at ${formatTime(syncedAt)}.` : 'The demo calendar has sample appointments so you can try everything.'}
        >
          <Row icon="calendar" label="Google Calendar" value={calendarValue} onClick={() => navigate.push({ name: 'calendarSettings' })} />
          <Row icon="tag" label="Workout keywords" value={prefs.fitnessKeywords.length ? String(prefs.fitnessKeywords.length) : undefined} onClick={() => navigate.push({ name: 'keywords' })} />
        </Group>

        <Group title="Training">
          <Row icon="target" label="Training plan" value={prefs.plan.enabled ? `Week ${week} of 4` : 'Off'} onClick={() => navigate.push({ name: 'planSettings' })} />
          <Row icon="clock" label="Training times" value={prefs.preferredTime === 'morning' ? 'Mornings' : 'Evenings'} onClick={() => navigate.push({ name: 'times' })} />
          <Row icon="trophy" label="Tests and paces" value={`${formatSplit(split, true)} /500 m`} onClick={() => navigate.push({ name: 'tests' })} />
          <Row icon="dumbbell" label="Strength levels" onClick={() => navigate.push({ name: 'strength' })} />
          <Row icon="home" label="Equipment and workout types" onClick={() => navigate.push({ name: 'equipment' })} />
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
          <h3 className="group__title">Appearance</h3>
          <Segmented
            label="Appearance"
            value={prefs.theme}
            options={[
              { value: 'system', label: 'Automatic' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            onChange={(theme) => void updatePrefs((current) => ({ ...current, theme }))}
          />
        </section>

        <Group>
          <Row icon="phone" label="Install on your iPhone" onClick={() => navigate.push({ name: 'install' })} />
          <Row icon="database" label="Data and backup" onClick={() => navigate.push({ name: 'data' })} />
          <Row icon="info" label="About Fynn Fit" onClick={() => navigate.push({ name: 'about' })} />
        </Group>
      </div>
    </main>
  );
}
