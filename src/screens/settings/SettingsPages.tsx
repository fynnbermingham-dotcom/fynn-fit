import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatTime, todayISO, WEEKDAY_NAMES, weekdayName } from '@/domain/dates';
import { cycleStartFor, cycleWeekFor, SEASON_FOCUS, SEASON_LABEL, SEASON_MONTHS } from '@/domain/plan';
import type { CycleWeek, Season, TimeWindow, UserFitnessPreferences, Weekday } from '@/domain/types';
import { appOrigin, looksLikeClientId, redirectUri } from '@/services/google/auth';
import { readFileText, saveFile } from '@/services/files';
import { formatBytes, isIOS, isStandalone, isStoragePersistent, requestPersistentStorage, storageUsage } from '@/services/platform';
import { sessionsToCsv, suiteActivityFile } from '@/services/share/suite';
import type { AppData } from '@/services/storage';
import { validateStoredData } from '@/services/storage/validate';
import { navigate } from '@/state/router';
import { useApp } from '@/state/store';
import { toast, toastError } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { Banner, FieldRow, Group, NumberField, Row, Segmented, Stepper, Switch } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Logo } from '@/ui/Logo';
import { Page } from '@/ui/overlay';
import { ReminderSelect } from '../sheets/ScheduleSheet';

type Prefs = UserFitnessPreferences;

function usePrefs() {
  const prefs = useApp((state) => state.prefs);
  const updatePrefs = useApp((state) => state.updatePrefs);
  const update = (change: (prefs: Prefs) => Prefs) => void updatePrefs(change);
  return [prefs, update] as const;
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied.');
  } catch {
    toastError('Copying is not allowed here. Select the text and copy it by hand.');
  }
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="row">
      <span className="row__main">
        <span className="row__label">{label}</span>
        <span className="row__sub selectable break-all font-mono text-[13px]" style={{ display: 'block' }}>
          {value}
        </span>
      </span>
      <button type="button" className="btn btn--tinted btn--small" onClick={() => void copy(value)}>
        Copy
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Google Calendar
// ---------------------------------------------------------------------------

export function CalendarSettingsPage() {
  const [prefs, update] = usePrefs();
  const calendar = useApp((state) => state.calendar);
  const googleSignedIn = useApp((state) => state.googleSignedIn);
  const connectGoogle = useApp((state) => state.connectGoogle);
  const disconnectGoogle = useApp((state) => state.disconnectGoogle);
  const switchToDemoCalendar = useApp((state) => state.switchToDemoCalendar);
  const refreshCalendar = useApp((state) => state.refreshCalendar);
  const [clientId, setClientId] = useState(prefs.calendar.clientId);
  const setLogReminder = useApp((state) => state.setLogReminder);
  const reminders = Object.entries(prefs.calendar.logReminderEvents);
  // The setup steps are only in the way once they are done.
  const clientSaved = looksLikeClientId(prefs.calendar.clientId);
  const [setupOpen, setSetupOpen] = useState(false);
  const google = prefs.calendar.mode === 'google';
  const validId = looksLikeClientId(clientId);
  const writable = calendar.calendars.filter((item) => item.accessRole === 'owner' || item.accessRole === 'writer');
  const primary = calendar.calendars.find((item) => item.primary);
  const readIds = prefs.calendar.readCalendarIds.map((id) => (id === 'primary' && primary ? primary.id : id));

  const saveClientId = (value: string) => {
    const trimmed = value.trim();
    if (trimmed === prefs.calendar.clientId) return;
    update((current) => ({ ...current, calendar: { ...current.calendar, clientId: trimmed } }));
  };

  const connect = () => {
    saveClientId(clientId);
    if (!looksLikeClientId(clientId)) {
      toastError('That does not look like a client ID. It ends in .apps.googleusercontent.com.');
      return;
    }
    // Make sure the new ID is stored before leaving the app for Google.
    void useApp
      .getState()
      .updatePrefs((current) => ({ ...current, calendar: { ...current.calendar, clientId: clientId.trim() } }))
      .then(() => connectGoogle());
  };

  const setup = (
    <>
      <Group
        title="1. OAuth client ID"
        footer={
          <>
            Create it once in Google Cloud (free). The setup guide walks you through it in about ten minutes. {clientId && !validId ? 'This does not look like a client ID yet.' : ''}
          </>
        }
      >
        <div className="px-4 py-3">
          <input
            className="input font-mono !text-[14px]"
            value={clientId}
            placeholder="1234567890-abc123.apps.googleusercontent.com"
            aria-label="OAuth client ID"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => setClientId(event.target.value)}
            onBlur={() => saveClientId(clientId)}
          />
        </div>
      </Group>

      <Group title="2. Addresses to enter in Google Cloud" footer="Use exactly these, from the address you installed the app from. Each web address needs its own entry.">
        <CopyRow label="Authorized JavaScript origins" value={appOrigin()} />
        <CopyRow label="Authorized redirect URIs" value={redirectUri()} />
      </Group>
    </>
  );

  return (
    <Page title="Google Calendar">
      <section className="card flex items-center gap-3">
        <span className={`flex h-11 w-11 items-center justify-center rounded-[12px] ${google && googleSignedIn ? 'bg-good text-white' : 'bg-tint-soft text-tint-text'}`}>
          <Icon name="calendar" size={24} />
        </span>
        <div className="min-w-0">
          <div className="text-[17px] font-semibold">
            {!google ? 'Using the demo calendar' : googleSignedIn ? 'Connected to Google Calendar' : 'Google Calendar needs a refresh'}
          </div>
          <div className="truncate text-[13px] text-ink-2">
            {google
              ? `${prefs.calendar.accountHint || 'Google account'}${calendar.syncedAt ? ` · updated ${formatTime(calendar.syncedAt)}` : ''}`
              : 'Sample appointments, club sessions and workouts'}
          </div>
        </div>
      </section>

      {google ? (
        <div className="btn-row">
          {googleSignedIn ? (
            <button type="button" className="btn btn--tinted" onClick={() => void refreshCalendar()}>
              <Icon name="refresh" size={18} />
              Refresh now
            </button>
          ) : (
            <button type="button" className="btn btn--primary" onClick={() => connectGoogle({ silent: Boolean(prefs.calendar.accountHint) })}>
              Sign in again
            </button>
          )}
          <button
            type="button"
            className="btn btn--tinted"
            onClick={() =>
              void confirmDialog({
                title: 'Disconnect Google Calendar?',
                message: 'Hoes! goes back to the demo calendar. Workouts already in Google Calendar stay there.',
                confirmLabel: 'Disconnect',
                destructive: true,
              }).then((ok) => (ok ? disconnectGoogle() : undefined))
            }
          >
            Disconnect
          </button>
        </div>
      ) : null}

      {clientSaved ? (
        <details className="setup" open={setupOpen} onToggle={(event) => setSetupOpen(event.currentTarget.open)}>
          <summary>Google Cloud setup</summary>
          <div className="stack">{setup}</div>
        </details>
      ) : (
        setup
      )}

      {!google || !googleSignedIn ? (
        <button type="button" className="btn btn--primary" onClick={connect} disabled={!clientId.trim()}>
          <Icon name="calendar" size={18} />
          {google ? 'Connect with another account' : 'Connect Google Calendar'}
        </button>
      ) : null}
      {google ? (
        <button type="button" className="link self-center" onClick={() => void switchToDemoCalendar()}>
          Switch to the demo calendar
        </button>
      ) : null}

      {google && calendar.calendars.length ? (
        <>
          <Group title="Calendars to check for appointments" footer="Busy events in these calendars block time. Workouts in them count towards your training load.">
            {calendar.calendars.map((item) => (
              <Row key={item.id} label={item.name} sub={item.primary ? 'Main calendar' : item.accessRole === 'reader' || item.accessRole === 'freeBusyReader' ? 'Read only' : undefined}>
                <Switch
                  checked={readIds.includes(item.id)}
                  label={item.name}
                  onChange={(on) =>
                    update((current) => {
                      const ids = current.calendar.readCalendarIds.map((id) => (id === 'primary' && primary ? primary.id : id));
                      const next = on ? [...ids, item.id] : ids.filter((id) => id !== item.id);
                      return { ...current, calendar: { ...current.calendar, readCalendarIds: Array.from(new Set(next)) } };
                    })
                  }
                />
              </Row>
            ))}
          </Group>
          <Group title="Add new workouts to">
            <div className="row">
              <select
                className="select !text-left"
                aria-label="Calendar for new workouts"
                value={prefs.calendar.writeCalendarId === 'primary' && primary ? primary.id : prefs.calendar.writeCalendarId}
                onChange={(event) => update((current) => ({ ...current, calendar: { ...current.calendar, writeCalendarId: event.target.value } }))}
              >
                {writable.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          </Group>
        </>
      ) : null}

      <Group title="New workouts in your calendar">
        <FieldRow label="Reminder" htmlFor="calendar-reminder">
          <ReminderSelect
            id="calendar-reminder"
            value={prefs.calendar.reminderMin}
            onChange={(reminderMin) => update((current) => ({ ...current, calendar: { ...current.calendar, reminderMin } }))}
          />
        </FieldRow>
        <Row label="Mark as done (✓) after logging">
          <Switch checked={prefs.calendar.markDone} label="Mark as done" onChange={(markDone) => update((current) => ({ ...current, calendar: { ...current.calendar, markDone } }))} />
        </Row>
        <Row
          label="Remind me to log rowing"
          sub={
            reminders.length
              ? reminders.map(([day, item]) => `${weekdayName(Number(day) as Weekday)} at ${item.time}`).join(', ')
              : 'Every week, right after club rowing ends. Works once Google Calendar is connected.'
          }
        >
          <Switch checked={prefs.calendar.logReminder} label="Remind me to log rowing" onChange={(on) => void setLogReminder(on)} />
        </Row>
        <Row label="Emoji in titles (🚣 💪 🧘)">
          <Switch checked={prefs.calendar.emojiTitles} label="Emoji in titles" onChange={(emojiTitles) => update((current) => ({ ...current, calendar: { ...current.calendar, emojiTitles } }))} />
        </Row>
      </Group>

      <p className="hint px-1">
        Hoes! asks Google for two permissions: to read your calendars and to add or change events. It only changes the workouts and reminders it created. The sign-in lasts an hour at a time and is kept on this device only; nothing goes through another server.
      </p>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Training times
// ---------------------------------------------------------------------------

function WindowGroup({ title, value, onChange, footer }: { title: string; value: TimeWindow; onChange(value: TimeWindow): void; footer?: ReactNode }) {
  return (
    <Group title={title} footer={footer}>
      <Row label="Use for training">
        <Switch checked={value.enabled} label={title} onChange={(enabled) => onChange({ ...value, enabled })} />
      </Row>
      {value.enabled ? (
        <>
          <FieldRow label="From">
            <input className="field-input" type="time" step={300} value={value.start} onChange={(event) => event.target.value && onChange({ ...value, start: event.target.value })} />
          </FieldRow>
          <FieldRow label="Finished by">
            <input className="field-input" type="time" step={300} value={value.end} onChange={(event) => event.target.value && onChange({ ...value, end: event.target.value })} />
          </FieldRow>
        </>
      ) : null}
    </Group>
  );
}

function MinutesRow({ label, value, onChange, step = 5, min = 0 }: { label: string; value: number; onChange(value: number): void; step?: number; min?: number }) {
  return (
    <div className="row">
      <span className="field__label">{label}</span>
      <span className="ml-auto w-[150px]">
        <Stepper value={value} onChange={(next) => onChange(Math.max(min, Math.round(next ?? min)))} step={step} label={label} min={min} />
      </span>
    </div>
  );
}

export function TimesPage() {
  const [prefs, update] = usePrefs();
  return (
    <Page title="Training times">
      <p className="px-1 text-[15px] text-ink-2">Recommendations only use free time inside these windows.</p>
      <WindowGroup
        title="Weekday mornings"
        value={prefs.windows.weekdayMorning}
        onChange={(weekdayMorning) => update((current) => ({ ...current, windows: { ...current.windows, weekdayMorning } }))}
        footer="Longer build-week sessions start a little earlier so they still finish on time."
      />
      <WindowGroup title="Weekday evenings" value={prefs.windows.weekdayEvening} onChange={(weekdayEvening) => update((current) => ({ ...current, windows: { ...current.windows, weekdayEvening } }))} />
      <WindowGroup title="Weekends" value={prefs.windows.weekend} onChange={(weekend) => update((current) => ({ ...current, windows: { ...current.windows, weekend } }))} />

      <Group title="Preference">
        <div className="px-4 py-3">
          <Segmented
            label="Preferred time"
            value={prefs.preferredTime}
            options={[
              { value: 'morning', label: 'Mornings' },
              { value: 'evening', label: 'Evenings' },
            ]}
            onChange={(preferredTime) => update((current) => ({ ...current, preferredTime }))}
          />
        </div>
        <FieldRow label="Morning start">
          <input className="field-input" type="time" step={300} value={prefs.preferredMorningStart} onChange={(event) => event.target.value && update((current) => ({ ...current, preferredMorningStart: event.target.value }))} />
        </FieldRow>
        <FieldRow label="Evening start">
          <input className="field-input" type="time" step={300} value={prefs.preferredEveningStart} onChange={(event) => event.target.value && update((current) => ({ ...current, preferredEveningStart: event.target.value }))} />
        </FieldRow>
      </Group>

      <Group title="Buffers" footer="Time kept free around appointments, the shortest gap worth a workout, and the distance between a meal and hard work.">
        <MinutesRow label="Before appointments" value={prefs.bufferBeforeMin} onChange={(bufferBeforeMin) => update((current) => ({ ...current, bufferBeforeMin }))} />
        <MinutesRow label="After appointments" value={prefs.bufferAfterMin} onChange={(bufferAfterMin) => update((current) => ({ ...current, bufferAfterMin }))} />
        <MinutesRow label="Shortest slot" value={prefs.minSlotMin} min={10} onChange={(minSlotMin) => update((current) => ({ ...current, minSlotMin }))} />
        <MinutesRow label="After a meal" value={prefs.mealGapMin} step={15} onChange={(mealGapMin) => update((current) => ({ ...current, mealGapMin }))} />
      </Group>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Training plan
// ---------------------------------------------------------------------------

function WeekdaySelect({ value, onChange, label }: { value: Weekday; onChange(value: Weekday): void; label: string }) {
  return (
    <select className="select" aria-label={label} value={value} onChange={(event) => onChange(Number(event.target.value) as Weekday)}>
      {WEEKDAY_NAMES.map((name, index) => (
        <option key={name} value={index + 1}>
          {name}
        </option>
      ))}
    </select>
  );
}

const SEASONS: Season[] = ['winter', 'preseason', 'summer'];

export function PlanSettingsPage() {
  const [prefs, update] = usePrefs();
  const nowMs = useApp((state) => state.nowMs);
  const today = todayISO(nowMs);
  const week = cycleWeekFor(today, prefs.plan.cycleStart);
  const plan = prefs.plan;
  const setPlan = (change: Partial<Prefs['plan']>) => update((current) => ({ ...current, plan: { ...current.plan, ...change } }));

  return (
    <Page title="Training plan">
      <Group title="This week is" footer="Weeks 1 to 3 build up, week 4 is lighter. Tests fall in a light week.">
        <div className="px-4 py-3">
          <Segmented
            label="Week of the cycle"
            value={String(week) as '1' | '2' | '3' | '4'}
            options={[
              { value: '1', label: 'Week 1' },
              { value: '2', label: 'Week 2' },
              { value: '3', label: 'Week 3' },
              { value: '4', label: 'Light' },
            ]}
            onChange={(value) => setPlan({ cycleStart: cycleStartFor(today, Number(value) as CycleWeek) })}
          />
        </div>
      </Group>

      <Group title="Days">
        <FieldRow label="Quality erg">
          <WeekdaySelect label="Quality day" value={plan.qualityDay} onChange={(qualityDay) => setPlan({ qualityDay })} />
        </FieldRow>
        <FieldRow label="Strength + easy erg">
          <WeekdaySelect label="Strength day" value={plan.strengthDay} onChange={(strengthDay) => setPlan({ strengthDay })} />
        </FieldRow>
      </Group>

      <Group
        title="Strength training"
        footer={
          plan.shoulderWork
            ? 'With dumbbells you do deadlifts, split squats and rows with weights, and the app sets the reps and the weight for next time. Buying them? Take a pair you can adjust in steps of 2 kg or less. 2 to 20 kg each is fine to start; a pair you can extend to 30 kg lasts longer.'
            : 'Off: legs and core only, 5 more minutes of easy rowing and no tests. Turn it on only when daily life, sleeping and rowing have been pain-free for 2 weeks. The dumbbell exercises wait for it too.'
        }
      >
        <Row label="Shoulder exercises" sub="Push-ups, rows, band pull-aparts, side planks">
          <Switch checked={plan.shoulderWork} onChange={(shoulderWork) => setPlan({ shoulderWork })} label="Shoulder exercises" />
        </Row>
        <Row label="I have dumbbells">
          <Switch checked={prefs.equipment.includes('dumbbells')} onChange={(on) => update((current) => ({ ...current, equipment: [...current.equipment.filter((item) => item !== 'dumbbells'), ...(on ? (['dumbbells'] as const) : [])] }))} label="I have dumbbells" />
        </Row>
      </Group>
      {plan.shoulderWork ? null : (
        <div className="wall-note">
          <p>
            Sore shoulder? Keep moving your arm, but skip what hurts, and tell your coach. If rowing hurts, stop: no erg and no club that day. See your GP or physio if it isn’t easing after 2 weeks, gets worse or keeps you awake.
          </p>
          <p className="mt-2">
            Get help the same day for sudden or very bad pain, an arm you can’t move, a changed shape or bad swelling, lasting pins and needles or numbness, an arm that is hot or cold, pain after a fall, or feeling feverish or ill. With chest pain or trouble breathing: call 112.
          </p>
        </div>
      )}

      <Group title="Club rowing" footer="Club days are never planned over; a hard club session makes the next quality day lighter.">
        <div className="chips chips--wrap px-4 py-3">
          {([1, 2, 3, 4, 5, 6, 7] as const).map((day) => {
            const on = plan.clubDays.includes(day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={on}
                className={`chip${on ? ' !bg-tint-fill !text-on-tint' : ' chip--on-surface'}`}
                onClick={() => setPlan({ clubDays: on ? plan.clubDays.filter((item) => item !== day) : [...plan.clubDays, day].sort((a, b) => a - b) })}
              >
                {weekdayName(day).slice(0, 3)}
              </button>
            );
          })}
        </div>
      </Group>

      <Group title="Fitness test">
        <div className="px-4 py-3">
          <Segmented
            label="Test"
            value={plan.testKind}
            options={[
              { value: '2k', label: '2k test' },
              { value: '30min', label: '30-minute test' },
            ]}
            onChange={(testKind) => setPlan({ testKind })}
          />
        </div>
      </Group>

      <section className="card flex flex-col gap-3">
        <div className="card__title">How the plan works</div>
        <p className="text-[15px] text-ink-2">
          One hard erg session a week on {weekdayName(plan.qualityDay)}, strength plus easy erg on {weekdayName(plan.strengthDay)}, club rowing as usual. The hard set changes with the season:
        </p>
        <ul className="flex flex-col gap-2">
          {SEASONS.map((season) => (
            <li key={season} className="text-[15px]">
              <span className="font-semibold">{SEASON_LABEL[season]}</span> <span className="text-ink-2">({SEASON_MONTHS[season]})</span>
              <div className="text-[14px] text-ink-2">{SEASON_FOCUS[season]}</div>
            </li>
          ))}
        </ul>
        <p className="text-[14px] text-ink-2">
          Rules: hard club rowing on Friday → two easy weeks at home without strength, then a normal week. Another hard row → the next strength training becomes an easy row. A harder row than planned, or a hard Sunday → a shorter or lighter {weekdayName(plan.qualityDay)}. The daily check can make a day shorter, easy or a rest day; a missed hard set never moves to another day. Three rows the same way → every pace moves 1 second. A test every 8–10 weeks resets every pace.
        </p>
      </section>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Body and health
// ---------------------------------------------------------------------------

export function AthletePage() {
  const [prefs, update] = usePrefs();
  const athlete = prefs.athlete;
  const setAthlete = (change: Partial<Prefs['athlete']>) => update((current) => ({ ...current, athlete: { ...current.athlete, ...change } }));
  return (
    <Page title="Body and health">
      <Group footer="Weight is used for the energy estimate of each session.">
        <FieldRow label="Weight" unit="kg">
          <NumberField value={athlete.weightKg} onChange={(value) => value && setAthlete({ weightKg: value })} label="Weight in kg" decimals={1} />
        </FieldRow>
        <FieldRow label="Height" unit="cm">
          <NumberField value={athlete.heightCm} onChange={(value) => value && setAthlete({ heightCm: value })} label="Height in cm" integer />
        </FieldRow>
      </Group>
      <Group footer="Adds the surges in the warm-up before hard work and a reminder to keep your reliever inhaler at hand, if one is prescribed.">
        <Row label="Asthma">
          <Switch checked={athlete.asthma} label="Asthma" onChange={(asthma) => setAthlete({ asthma })} />
        </Row>
      </Group>
      <p className="hint px-1">Hoes! gives training suggestions, not medical advice. Check with your doctor if anything feels wrong.</p>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Data and backup
// ---------------------------------------------------------------------------

const BACKUP_APP = 'fynn-fit';

function backupName(kind: string, extension: string): string {
  return `fynn-fit-${kind}-${todayISO()}.${extension}`;
}

export function DataPage() {
  const storeKind = useApp((state) => state.storeKind);
  const sessions = useApp((state) => state.sessions);
  const scheduled = useApp((state) => state.scheduled);
  const exportData = useApp((state) => state.exportData);
  const importData = useApp((state) => state.importData);
  const loadSampleData = useApp((state) => state.loadSampleData);
  const removeSampleData = useApp((state) => state.removeSampleData);
  const resetAll = useApp((state) => state.resetAll);
  const fileInput = useRef<HTMLInputElement>(null);
  const [persistent, setPersistent] = useState<boolean | undefined>(undefined);
  const [usage, setUsage] = useState<string | undefined>(undefined);
  const samples = sessions.filter((session) => session.demo).length;

  useEffect(() => {
    void isStoragePersistent().then(setPersistent);
    void storageUsage().then((result) => setUsage(result ? formatBytes(result.usedBytes) : undefined));
  }, []);

  const exportBackup = async () => {
    const data = exportData();
    const content = JSON.stringify({ app: BACKUP_APP, version: 1, exportedAt: new Date().toISOString(), data }, null, 1);
    try {
      await saveFile(backupName('backup', 'json'), content, 'application/json');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toastError('Could not save the backup.');
    }
  };

  const importBackup = async (file: File) => {
    try {
      const parsed = JSON.parse(await readFileText(file)) as { app?: unknown; data?: unknown };
      if (parsed.app !== BACKUP_APP || typeof parsed.data !== 'object' || parsed.data === null) {
        toastError('This is not a Hoes! backup.');
        return;
      }
      const stored = validateStoredData(parsed.data as Record<string, unknown>);
      const ok = await confirmDialog({
        title: 'Replace everything with this backup?',
        message: `${stored.sessions.length} sessions and ${stored.scheduled.length} planned workouts. What is on this device now is replaced.`,
        confirmLabel: 'Replace',
        destructive: true,
      });
      if (!ok) return;
      await importData({ ...stored, prefs: stored.prefs as AppData['prefs'], progression: stored.progression ?? {} });
      toast('Backup restored.', { tone: 'success' });
    } catch {
      toastError('Could not read this file.');
    }
  };

  return (
    <Page title="Data and backup">
      <Group footer={`Stored on this device${usage ? ` (${usage})` : ''}, in ${storeKind === 'indexeddb' ? 'the browser database' : storeKind === 'localstorage' ? 'browser storage' : 'memory only: nothing is saved'}.${persistent === false ? ' The browser may clear it when space runs low; installing the app on your Home Screen protects it.' : ''}`}>
        <Row label="Logged sessions" value={String(sessions.length)} />
        <Row label="Planned workouts" value={String(scheduled.length)} />
      </Group>
      {persistent === false ? (
        <button type="button" className="btn btn--tinted" onClick={() => void requestPersistentStorage().then(setPersistent)}>
          Ask the browser to keep the data
        </button>
      ) : null}

      <Group title="Backup" footer="Each Home Screen app keeps its own storage. Use a backup to move to another phone or web address.">
        <Row icon="export" label="Save a backup" onClick={() => void exportBackup()} />
        <Row icon="import" label="Restore a backup" onClick={() => fileInput.current?.click()} />
      </Group>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void importBackup(file);
        }}
      />

      <Group title="Share" footer="The activities file holds date, minutes and estimated kcal per session, for Chapsels, the food tracker. Workouts in Google Calendar carry the same information.">
        <Row icon="share" label="Workouts as a spreadsheet (CSV)" onClick={() => void saveFile(backupName('workouts', 'csv'), sessionsToCsv(sessions), 'text/csv;charset=utf-8').catch(() => undefined)} />
        <Row
          icon="flame"
          label="Activities for Chapsels (kcal)"
          onClick={() => void saveFile(backupName('activities', 'json'), JSON.stringify(suiteActivityFile(sessions), null, 1), 'application/json').catch(() => undefined)}
        />
      </Group>

      <Group title="Sample data">
        {samples ? (
          <Row label={`Remove ${samples} sample sessions`} tone="danger" plain onClick={() => void removeSampleData().then(() => toast('Sample sessions removed.'))} />
        ) : (
          <Row label="Add 6 weeks of sample sessions" tone="tint" plain onClick={() => void loadSampleData().then(() => toast('Sample sessions added.'))} />
        )}
      </Group>

      <Group>
        <Row
          label="Erase everything"
          tone="danger"
          plain
          onClick={() =>
            void confirmDialog({
              title: 'Erase all Hoes! data on this device?',
              message: 'Sessions, plans, settings and the Google sign-in are removed. Events already in Google Calendar stay there.',
              confirmLabel: 'Erase',
              destructive: true,
            }).then(async (ok) => {
              if (!ok) return;
              await resetAll();
              toast('Everything erased.');
              navigate.closeAll();
            })
          }
        />
      </Group>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Install
// ---------------------------------------------------------------------------

export function InstallPage() {
  const standalone = isStandalone();
  const ios = isIOS();
  return (
    <Page title="Install">
      {standalone ? (
        <Banner tone="success" title="Installed">
          Hoes! runs from your Home Screen, full screen and offline.
        </Banner>
      ) : null}
      <section className="card flex flex-col gap-3">
        <div className="card__title">{ios ? 'Add to your iPhone’s Home Screen' : 'Install the app'}</div>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-[15px]">
          {ios ? (
            <>
              <li>Open this page in Safari.</li>
              <li>
                Tap the Share button <Icon name="share" size={15} className="inline align-[-2px]" />.
              </li>
              <li>Choose “Add to Home Screen”, then “Add”.</li>
              <li>Open Hoes! from the new icon.</li>
            </>
          ) : (
            <>
              <li>Open this page in Chrome or Edge.</li>
              <li>Choose “Install app” in the address bar or the menu.</li>
            </>
          )}
        </ol>
      </section>
      <p className="hint px-1">
        Each web address keeps its own data. Install from the address you will keep using, and use the same address in Google Cloud. Updates arrive by themselves; Hoes! asks before it reloads.
      </p>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// About
// ---------------------------------------------------------------------------

export function AboutPage() {
  return (
    <Page title="About">
      <section className="flex flex-col items-center gap-2 py-2 text-center">
        <Logo size={64} />
        <h2 className="font-display text-[30px]">Hoes!</h2>
        <p className="text-[14px] text-ink-2">Version {__APP_VERSION__} · made next to Chapsels</p>
      </section>
      <section className="card flex flex-col gap-2 text-[15px]">
        <p>Hoes! plans one hard erg and one strength session a week around your calendar and your club rowing.</p>
        <p className="text-ink-2">
          Paces come from your 2k split (zone 2 +20–27 s, threshold +10–13 s, VO2 +4–7 s, race −2 to +1 s per 500 m). Watts use Concept2’s formula; 30-minute tests are converted with Paul’s law. Energy is an estimate from MET values.
        </p>
      </section>
      <Group title="Privacy">
        <Row icon="lock" label="Your data stays on this device" sub="No account, no tracking, no AI service." />
        <Row icon="calendar" label="Google Calendar only when you connect it" sub="Straight from this device to Google; it changes only the workouts it created." />
      </Group>
    </Page>
  );
}

