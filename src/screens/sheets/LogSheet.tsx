/**
 * Log a workout: after the player, for a planned workout done without the
 * timer, for anything done elsewhere, or to edit an earlier entry.
 */
import { useMemo, useState } from 'react';
import { intensityFromFeel } from '@/domain/calories';
import { atTime, dateOfMs, formatHHMM, isISODate, minutesOfDay, todayISO } from '@/domain/dates';
import { formatSplit, splitFromTime, twoKSplitFromTest, wattsFromSplit, zonePace, formatPaceRange } from '@/domain/paces';
import type { Feel, ISODate, Modality, TestKind, WorkoutTemplate } from '@/domain/types';
import { plannedDistance } from '@/domain/workout';
import { formatRunPace, runPaceSecPerKm } from '@/domain/stats';
import { haptic } from '@/services/haptics';
import type { PlayerResult } from '@/state/player';
import { navigate } from '@/state/router';
import { useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { FieldRow, Group, NumberField, Segmented, Stepper } from '@/ui/controls';
import { ClockField, FeelPicker, RpePicker } from '@/ui/fields';
import { MODALITY_SHORT } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/overlay';

/** The name of a workout logged without one. */
const DEFAULT_TITLE: Record<Modality, string> = {
  erg: 'Erg',
  calisthenics: 'Strength',
  home: 'Home workout',
  club: 'Club rowing',
  run: 'Run',
  other: 'Workout',
};

const MODALITY_OPTIONS = (['erg', 'calisthenics', 'club', 'other'] as const).map((value) => ({ value, label: MODALITY_SHORT[value] }));

export interface LogSheetProps {
  template?: WorkoutTemplate;
  scheduledId?: string;
  result?: PlayerResult;
  date?: ISODate;
  sessionId?: string;
}

function testKindOf(template: WorkoutTemplate | undefined): TestKind | undefined {
  if (template?.plan?.role !== 'test') return undefined;
  return template.id.endsWith('30min') ? '30min' : '2k';
}

export function LogSheet({ template: givenTemplate, scheduledId, result, date: givenDate, sessionId }: LogSheetProps) {
  const existing = useApp((state) => (sessionId ? state.sessions.find((item) => item.id === sessionId) : undefined));
  const scheduled = useApp((state) => (scheduledId ? state.scheduled.find((item) => item.id === scheduledId) : undefined));
  const nowMs = useApp((state) => state.nowMs);
  const logSession = useApp((state) => state.logSession);
  const updateSession = useApp((state) => state.updateSession);
  const split = useTwoKSplit();
  const template = result?.template ?? givenTemplate ?? scheduled?.template;
  const today = todayISO(nowMs);

  const initial = useMemo(() => {
    const durationMin = existing?.durationMin ?? (result ? Math.max(1, Math.round(result.activeSec / 60)) : (template?.durationMin ?? 30));
    const startMs =
      existing?.startedAtMs ??
      result?.startedAtMs ??
      scheduled?.startMs ??
      (givenDate && givenDate !== today ? atTime(givenDate, '07:00') : Math.max(atTime(today, '00:00'), nowMs - durationMin * 60_000));
    return { durationMin, startMs };
    // Computed once when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [title, setTitle] = useState(existing?.title ?? template?.title ?? '');
  const [modality, setModality] = useState<Modality>(existing?.modality ?? template?.modality ?? 'erg');
  const [date, setDate] = useState<ISODate>(existing?.date ?? dateOfMs(initial.startMs));
  const [time, setTime] = useState(formatHHMM(minutesOfDay(initial.startMs)));
  const [duration, setDuration] = useState<number | undefined>(initial.durationMin);
  const [feel, setFeel] = useState<Feel | undefined>(existing?.feel);
  const [rpe, setRpe] = useState<number | undefined>(existing?.rpe);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const planned = template ? plannedDistance(template) : 0;
  const [meters, setMeters] = useState<number | undefined>(existing?.erg?.meters ?? (planned > 0 ? planned : undefined));
  const [ergTime, setErgTime] = useState<number | undefined>(existing?.erg?.timeSec);
  const [rate, setRate] = useState<number | undefined>(existing?.erg?.rate);
  const testKind = existing?.test?.kind ?? testKindOf(template);
  const [testTime, setTestTime] = useState<number | undefined>(existing?.test?.timeSec ?? (testKind === '30min' ? 1800 : undefined));
  const [testMeters, setTestMeters] = useState<number | undefined>(existing?.test?.meters ?? (testKind === '2k' ? 2000 : undefined));
  const [runKm, setRunKm] = useState<number | undefined>(existing?.run?.meters ? existing.run.meters / 1000 : undefined);
  const [runTime, setRunTime] = useState<number | undefined>(existing?.run?.timeSec);
  const [busy, setBusy] = useState(false);

  const modalities = template?.modalities ?? existing?.modalities ?? [modality];
  const isRun = modality === 'run';
  const showErg = !isRun && (modality === 'erg' || modalities.includes('erg'));
  const runMeters = runKm && runKm > 0 ? Math.round(runKm * 1000) : undefined;
  const runPace = runPaceSecPerKm(runMeters, runTime);
  const changeRunTime = (value: number | undefined) => {
    setRunTime(value);
    // The running time is the best guess for the session length.
    if (value && value > 0) setDuration(Math.max(1, Math.round(value / 60)));
  };
  const averageSplit = meters && ergTime ? splitFromTime(ergTime, meters) : undefined;
  const testSplit = testKind && testTime && testMeters ? twoKSplitFromTest(testKind, testTime, testMeters) : undefined;
  const freeForm = !template || Boolean(existing);

  const save = async () => {
    if (busy) return;
    const startedAtMs = isISODate(date) && /^\d{1,2}:\d{2}$/.test(time) ? atTime(date, time) : initial.startMs;
    const durationMin = Math.max(1, Math.round(duration ?? initial.durationMin));
    const intensity = feel ? intensityFromFeel(feel) : (existing?.intensity ?? template?.intensity ?? 'moderate');
    const erg = showErg && (meters || ergTime || rate)
      ? {
          meters: meters ? Math.round(meters) : undefined,
          timeSec: ergTime,
          splitSec: averageSplit,
          rate: rate ? Math.round(rate) : undefined,
          watts: averageSplit ? Math.round(wattsFromSplit(averageSplit)) : undefined,
        }
      : undefined;
    const run = isRun && (runMeters || runTime) ? { meters: runMeters, timeSec: runTime } : undefined;
    const test = testKind && testTime && testMeters ? { kind: testKind, timeSec: testTime, meters: Math.round(testMeters) } : undefined;
    setBusy(true);
    try {
      if (existing) {
        await updateSession({
          ...existing,
          title: title.trim() || existing.title,
          modality,
          modalities: existing.modalities.includes(modality) ? existing.modalities : [modality, ...existing.modalities.filter((item) => item !== modality)],
          date: dateOfMs(startedAtMs),
          startedAtMs,
          durationMin,
          intensity,
          feel,
          rpe,
          notes: notes.trim() || undefined,
          erg,
          run,
        });
        toast('Changes saved.', { tone: 'success' });
        navigate.back();
        return;
      }
      const outcome = await logSession({
        title: title.trim() || template?.title || DEFAULT_TITLE[modality],
        date: dateOfMs(startedAtMs),
        startedAtMs,
        durationMin,
        modality,
        modalities: template ? template.modalities : [modality],
        intensity,
        feel,
        rpe,
        notes,
        templateId: template?.id,
        scheduledId: scheduledId ?? result?.scheduledId,
        planRole: template?.plan?.role,
        erg,
        run,
        test,
        source: result ? 'timer' : 'manual',
      });
      haptic('success');
      const parts = [`Logged. About ${outcome.session.kcal} kcal.`];
      if (outcome.test) parts.push(`New 2k pace ${formatSplit(outcome.test.twoKSplitSec)} /500 m: every pace is updated.`);
      toast(parts.join(' '), { tone: 'success', duration: outcome.test ? 6000 : 3000 });
      navigate.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={existing ? 'Edit workout' : 'Log workout'}
      full
      footer={
        <button type="button" className="btn btn--primary" onClick={() => void save()} disabled={busy}>
          <Icon name="check" size={18} strokeWidth={2.6} />
          {existing ? 'Save changes' : 'Save workout'}
        </button>
      }
    >
      <div className="stack">
        {result ? (
          <section className="card flex items-center gap-3">
            <div>
              <div className="card__title">Back at the boathouse</div>
              <div className="text-[13px] text-ink-2">
                {template?.title} · {Math.max(1, Math.round(result.activeSec / 60))} min · {result.completedSteps} of {result.totalSteps} steps
              </div>
            </div>
          </section>
        ) : null}

        <Group title="Workout">
          {freeForm ? (
            <FieldRow label="Name" htmlFor="log-title">
              <input
                id="log-title"
                className="field-input"
                value={title}
                placeholder={DEFAULT_TITLE[modality]}
                onChange={(event) => setTitle(event.target.value)}
                autoComplete="off"
              />
            </FieldRow>
          ) : (
            <div className="row">
              <span className="row__main">
                <span className="row__label">{template?.title}</span>
                <span className="row__sub" style={{ display: 'block' }}>
                  {template?.summary}
                </span>
              </span>
            </div>
          )}
          {freeForm ? (
            <div className="px-4 py-3">
              <Segmented label="Type" value={modality} options={MODALITY_OPTIONS.some((option) => option.value === existing?.modality) || !existing ? MODALITY_OPTIONS : [...MODALITY_OPTIONS.slice(0, 3), { value: existing.modality, label: MODALITY_SHORT[existing.modality] }]} onChange={(value) => setModality(value)} />
            </div>
          ) : null}
          <FieldRow label="Date" htmlFor="log-date">
            <input id="log-date" className="field-input" type="date" max={today} value={date} onChange={(event) => setDate(event.target.value)} />
          </FieldRow>
          <FieldRow label="Start" htmlFor="log-time">
            <input id="log-time" className="field-input" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
          </FieldRow>
          <div className="row">
            <span className="field__label">Minutes</span>
            <span className="ml-auto w-[150px]">
              <Stepper value={duration} onChange={setDuration} step={5} label="minutes" min={1} />
            </span>
          </div>
        </Group>

        {isRun ? (
          <Group
            title="Run"
            footer={runPace ? `Average pace ${formatRunPace(runPace)}` : 'Type the distance and time from your watch or phone. The pace follows.'}
          >
            <FieldRow label="Distance" unit="km">
              <NumberField value={runKm} onChange={setRunKm} label="Distance in kilometres" decimals={2} />
            </FieldRow>
            <FieldRow label="Running time">
              <ClockField value={runTime} onChange={changeRunTime} label="Running time" />
            </FieldRow>
          </Group>
        ) : null}

        <section className="card flex flex-col gap-3">
          <div className="card__title">How did it feel?</div>
          <FeelPicker value={feel} onChange={setFeel} />
          <RpePicker value={rpe} onChange={setRpe} />
        </section>

        {testKind ? (
          <Group
            title={testKind === '2k' ? '2k test result' : '30-minute test result'}
            footer={
              testSplit
                ? `2k split ${formatSplit(testSplit)} /500 m → zone 2 ${formatPaceRange(zonePace(testSplit, 'zone2'))}, threshold ${formatPaceRange(zonePace(testSplit, 'threshold'))}. Now: ${formatSplit(split)}.`
                : 'Your result resets every training pace in the app.'
            }
          >
            {testKind === '2k' ? (
              <FieldRow label="Time for 2000 m">
                <ClockField value={testTime} onChange={setTestTime} label="Test time" tenths />
              </FieldRow>
            ) : (
              <FieldRow label="Metres in 30 min" unit="m">
                <NumberField value={testMeters} onChange={setTestMeters} label="Metres" integer />
              </FieldRow>
            )}
          </Group>
        ) : null}

        {showErg && !testKind ? (
          <Group
            title="Erg monitor"
            footer={averageSplit ? `Average ${formatSplit(averageSplit)} /500 m · ${Math.round(wattsFromSplit(averageSplit))} W` : 'Optional: copy the totals from the monitor.'}
          >
            <FieldRow label="Distance" unit="m">
              <NumberField value={meters} onChange={setMeters} label="Distance in metres" integer />
            </FieldRow>
            <FieldRow label="Rowing time">
              <ClockField value={ergTime} onChange={setErgTime} label="Rowing time" />
            </FieldRow>
            <FieldRow label="Stroke rate" unit="spm">
              <NumberField value={rate} onChange={setRate} label="Average stroke rate" integer />
            </FieldRow>
          </Group>
        ) : null}

        <Group title="Notes">
          <div className="p-3">
            <textarea
              className="textarea"
              value={notes}
              placeholder="Anything worth remembering: sleep, asthma, how the last interval went…"
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </Group>
      </div>
    </Sheet>
  );
}
