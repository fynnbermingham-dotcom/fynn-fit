/**
 * Log a workout: after the player, for a planned workout done without the
 * timer, for anything done elsewhere, or to edit an earlier entry.
 */
import { useMemo, useState } from 'react';
import { isShort, judge, lengthRatio, plannedWork } from '@/domain/adapt';
import { intensityFromFeel } from '@/domain/calories';
import { kgText, nextSet, storedSets, weightedSet, type RepsLeft } from '@/domain/exercises';
import { atTime, dateOfMs, formatHHMM, isISODate, minutesOfDay, todayISO } from '@/domain/dates';
import { formatSplit, isPlausibleSplit, splitFromTime, twoKSplitFromTest, wattsFromSplit, zonePace, formatPaceRange } from '@/domain/paces';
import { planDay } from '@/domain/plan';
import { flattenTimeline } from '@/domain/workout';
import type { ClubFeedback, ErgResult, Feel, ISODate, Modality, PlanChange, StopReason, TestKind, WorkoutTemplate } from '@/domain/types';
import { formatRunPace, runPaceSecPerKm } from '@/domain/stats';
import { haptic } from '@/services/haptics';
import type { PlayerResult } from '@/state/player';
import { navigate } from '@/state/router';
import { useRecommendInputs, useTrainingSplit, useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { FieldRow, Group, NumberField, Row, Segmented, Stepper, Switch } from '@/ui/controls';
import { ClubFields } from '@/ui/club';
import { cleanClub } from '@/ui/clubText';
import { ChoicePicker, ClockField, FeelPicker, RpePicker } from '@/ui/fields';
import { MODALITY_SHORT } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/overlay';
import { liveResult, STOP_LABEL, VERDICT_LABEL } from '@/ui/result';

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

const STOP_OPTIONS = (['time', 'hard', 'unwell'] as const).map((value) => ({ value, label: STOP_LABEL[value] }));

const LEFT_OPTIONS = (['0-1', '2-3', '4+'] as const).map((value) => ({ value, label: value === '4+' ? '4 or more' : value.replace('-', '–') }));

/** What to do next time without dumbbells. */
const LEFT_TIP: Record<RepsLeft, string> = {
  '0-1': 'That is close to your limit. Next time, stop 2 or 3 reps earlier or take the easier version.',
  '2-3': 'Just right. Do the same next time.',
  '4+': 'Next time, take 3 seconds to go down in each rep.',
};

export interface LogSheetProps {
  template?: WorkoutTemplate;
  scheduledId?: string;
  result?: PlayerResult;
  date?: ISODate;
  sessionId?: string;
}

function changeToast(change: PlanChange): string {
  if (change.pace) return `Every pace is now 1 second ${change.pace < 0 ? 'faster' : 'slower'}.`;
  return change.shorter ? 'The next hard erg gets shorter.' : '';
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
  const setWeights = useApp((state) => state.setWeights);
  const progression = useApp((state) => state.progression);
  const split = useTwoKSplit();
  const trainingSplit = useTrainingSplit();
  const planInputs = useRecommendInputs();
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
  const [meters, setMeters] = useState<number | undefined>(existing?.erg?.meters);
  const [ergTime, setErgTime] = useState<number | undefined>(existing?.erg?.timeSec);
  const [rate, setRate] = useState<number | undefined>(existing?.erg?.rate);
  const [hardSplit, setHardSplit] = useState<number | undefined>(existing?.erg?.hardSplitSec);
  const [pieces, setPieces] = useState<number | undefined>(existing?.erg?.piecesDone);
  const [stop, setStop] = useState<StopReason | undefined>(existing?.erg?.stop);
  const [asPlanned, setAsPlanned] = useState(!existing);
  const testKind = existing?.test?.kind ?? testKindOf(template);
  const [testTime, setTestTime] = useState<number | undefined>(existing?.test?.timeSec ?? (testKind === '30min' ? 1800 : undefined));
  const [testMeters, setTestMeters] = useState<number | undefined>(existing?.test?.meters ?? (testKind === '2k' ? 2000 : undefined));
  const [runKm, setRunKm] = useState<number | undefined>(existing?.run?.meters ? existing.run.meters / 1000 : undefined);
  const [runTime, setRunTime] = useState<number | undefined>(existing?.run?.timeSec);
  const [club, setClub] = useState<ClubFeedback>(existing?.club ?? {});
  /** The answer per exercise with a weight, or one for the whole circuit. */
  const [repsLeft, setRepsLeft] = useState<Record<string, RepsLeft | undefined>>({});
  /** Weights typed by hand for next time; the others follow from the answer. */
  const [typedWeights, setTypedWeights] = useState<Record<string, number | undefined>>({});
  const [busy, setBusy] = useState(false);

  const isRun = modality === 'run';
  const runMeters = runKm && runKm > 0 ? Math.round(runKm * 1000) : undefined;
  const runPace = runPaceSecPerKm(runMeters, runTime);
  const changeRunTime = (value: number | undefined) => {
    setRunTime(value);
    // The running time is the best guess for the session length.
    if (value && value > 0) setDuration(Math.max(1, Math.round(value / 60)));
  };
  const averageSplit = meters && ergTime ? splitFromTime(ergTime, meters) : undefined;

  // Typed in by hand, on a day with the same kind of workout in the plan: offer to compare the two.
  const dayTemplate = useMemo(() => {
    if (template || existing?.plan || (modality !== 'erg' && modality !== 'calisthenics') || !isISODate(date)) return undefined;
    if (planInputs.sessions.some((item) => item.date === date && item.id !== existing?.id && item.plan)) return undefined;
    const planned = planInputs.scheduled.find((item) => item.date === date && item.status === 'planned' && item.template.modality === modality)?.template ?? planDay(planInputs, date).template;
    return planned?.modality === modality && planned.plan?.role !== 'test' ? planned : undefined;
  }, [template, existing, modality, date, planInputs]);
  const source = template ?? (asPlanned ? dayTemplate : undefined);
  const plan = existing?.plan ?? (source ? plannedWork(source, trainingSplit) : undefined);
  const modalities = source?.modalities ?? existing?.modalities ?? [modality];
  const showErg = !isRun && (modality === 'erg' || modalities.includes('erg'));
  // After the timer, only the exercises that were reached.
  const reached = result && new Set(flattenTimeline(result.template, trainingSplit).slice(0, result.completedSteps).map((item) => item.step.exerciseId));
  const exercises = existing ? [] : (source?.blocks.flatMap((block) => block.steps).filter((step) => step.exerciseId && (!reached || reached.has(step.exerciseId))) ?? []);
  const weighted = exercises.filter((step, index) => exercises.findIndex((item) => item.exerciseId === step.exerciseId) === index).flatMap((step) => {
    const id = step.exerciseId;
    const set = weightedSet(id, progression);
    if (!id || !set) return [];
    const next = nextSet(set, repsLeft[id], /-(gap|lighter)/.test(source?.id ?? ''));
    return [{ id, set, name: step.label, target: `${set.reps} reps`, next: { ...next, kg: typedWeights[id] ?? next.kg } }];
  });
  const intervals = plan !== undefined && plan.type !== 'easy';
  /** On a strength day the feel and the monitor are about the easy row only. */
  const rowAfterStrength = plan?.type === 'easy' && modality === 'calisthenics';
  const changeErgTime = (value: number | undefined) => {
    setErgTime(value);
    if (value && value >= 60 && plan?.type === 'easy' && !rowAfterStrength && !result) setDuration(Math.round(value / 60));
  };
  const typed: ErgResult = {
    meters: meters ? Math.round(meters) : undefined,
    timeSec: ergTime,
    splitSec: averageSplit,
    rate: rate ? Math.round(rate) : undefined,
    watts: averageSplit ? Math.round(wattsFromSplit(averageSplit)) : undefined,
    hardSplitSec: intervals ? hardSplit : undefined,
    piecesDone: intervals && pieces !== undefined ? Math.min(plan.pieces, Math.round(pieces)) : undefined,
  };
  const short = plan !== undefined && isShort(lengthRatio(plan, typed));
  if (short) typed.stop = stop;
  const outcomeNow = plan ? judge(plan, typed, feel) : undefined;
  const oddSplit = [averageSplit, typed.hardSplitSec].some((value) => value && !isPlausibleSplit(value));
  const testSplit = testKind && testTime && testMeters ? twoKSplitFromTest(testKind, testTime, testMeters) : undefined;
  const plannedItem = !template && source ? planInputs.scheduled.find((item) => item.date === date && item.status === 'planned' && item.template.id === source.id) : undefined;
  const freeForm = !template || Boolean(existing);

  const save = async () => {
    if (busy) return;
    const startedAtMs = isISODate(date) && /^\d{1,2}:\d{2}$/.test(time) ? atTime(date, time) : initial.startMs;
    const durationMin = Math.max(1, Math.round(duration ?? initial.durationMin), showErg && ergTime ? Math.round(ergTime / 60) : 0);
    const intensity = feel && !rowAfterStrength ? intensityFromFeel(feel) : (existing?.intensity ?? source?.intensity ?? 'moderate');
    const erg = showErg && !testKind && Object.values(typed).some((value) => value !== undefined) ? typed : undefined;
    const run = isRun && (runMeters || runTime) ? { meters: runMeters, timeSec: runTime } : undefined;
    const test = testKind && testTime && testMeters ? { kind: testKind, timeSec: testTime, meters: Math.round(testMeters) } : undefined;
    setBusy(true);
    try {
      if (existing) {
        const change = await updateSession({
          ...existing,
          ...(existing.plan || !plan ? {} : { plan, planRole: source?.plan?.role, templateId: source?.id }),
          title: title.trim() || existing.title,
          modality,
          modalities: source && !existing.plan ? source.modalities : existing.modalities.includes(modality) ? existing.modalities : [modality, ...existing.modalities.filter((item) => item !== modality)],
          date: dateOfMs(startedAtMs),
          startedAtMs,
          durationMin,
          intensity,
          feel,
          rpe,
          notes: notes.trim() || undefined,
          erg: testKind ? existing.erg : erg,
          run,
          club: modality === 'club' ? cleanClub(club) : undefined,
        });
        toast(['Changes saved.', change ? changeToast(change) : ''].filter(Boolean).join(' '), { tone: 'success', duration: change ? 6000 : 3000 });
        navigate.back();
        return;
      }
      const outcome = await logSession({
        title: title.trim() || source?.title || DEFAULT_TITLE[modality],
        date: dateOfMs(startedAtMs),
        startedAtMs,
        durationMin,
        modality,
        modalities: source ? source.modalities : [modality],
        intensity,
        feel,
        rpe,
        notes,
        templateId: source?.id,
        scheduledId: scheduledId ?? result?.scheduledId ?? plannedItem?.id,
        planRole: source?.plan?.role,
        plan,
        erg,
        run,
        test,
        club: modality === 'club' ? cleanClub(club) : undefined,
        exercises: weighted.length ? weighted.map(({ id, set, name, target }) => ({ exerciseId: id, name, level: 0, rounds: [], target, topOfRange: false, weightKg: set.kg })) : undefined,
        source: result ? 'timer' : 'manual',
      });
      if (weighted.length) await setWeights(storedSets(Object.fromEntries(weighted.map(({ id, next }) => [id, next]))));
      haptic('success');
      const verdict = outcomeNow && outcomeNow.verdict !== 'not-judged' ? ` ${VERDICT_LABEL[outcomeNow.verdict]}.` : '';
      const parts = [`Logged.${verdict} About ${outcome.session.kcal} kcal.`];
      if (outcome.change) parts.push(changeToast(outcome.change));
      if (outcome.test) parts.push(`New 2k pace ${formatSplit(outcome.test.twoKSplitSec)} /500 m: every pace is updated.`);
      toast(parts.join(' '), { tone: 'success', duration: outcome.test || outcome.change ? 6000 : 3000 });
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

        {dayTemplate ? (
          <Group>
            <Row label={`This was the planned ${dayTemplate.title.toLowerCase().replace('vo2', 'VO2')}`} sub={dayTemplate.summary}>
              <Switch checked={asPlanned} onChange={setAsPlanned} label="Compare with the plan" />
            </Row>
          </Group>
        ) : null}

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

        {exercises.length ? (
          <section className="card flex flex-col gap-4">
            <div>
              <div className="card__title">How many more reps could you have done?</div>
              <div className="text-[13px] text-ink-2">{weighted.length ? 'In the last set of each exercise. Did you miss the target? Choose 0–1.' : 'In the last round of strength.'}</div>
            </div>
            {weighted.map(({ id, set, name, next }) => (
              <div key={id} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[15px] font-semibold">{name}</span>
                  <span className="shrink-0 text-[13px] text-ink-2">today {set.reps} × {kgText(id, set.kg)}</span>
                </div>
                <ChoicePicker<RepsLeft> label={`${name}, reps left`} options={LEFT_OPTIONS} value={repsLeft[id]} onChange={(left) => setRepsLeft((current) => ({ ...current, [id]: left }))} />
                <div className="flex items-center gap-1 text-[15px]">
                  <span className="mr-auto">Next time {next.reps} reps with</span>
                  <NumberField className="field-input !w-[56px] !flex-none text-right" value={next.kg} onChange={(value) => setTypedWeights((current) => ({ ...current, [id]: value }))} label={`${name}, kg next time`} decimals={1} />
                  <span className="text-ink-2">kg</span>
                </div>
              </div>
            ))}
            {weighted.length ? null : <ChoicePicker<RepsLeft> label="Reps left" options={LEFT_OPTIONS} value={repsLeft.all} onChange={(all) => setRepsLeft({ all })} />}
            {repsLeft.all && !weighted.length ? <p className="text-[15px]">{LEFT_TIP[repsLeft.all]}</p> : null}
          </section>
        ) : null}

        {showErg && !testKind && intervals ? (
          <Group title="Hard pieces" footer={outcomeNow ? liveResult(plan, outcomeNow) : undefined}>
            <FieldRow label="Average split" unit="/500 m">
              <ClockField value={hardSplit} onChange={setHardSplit} label="Split of the hard pieces" tenths />
            </FieldRow>
            <FieldRow label="Pieces done" unit={`of ${plan.pieces}`}>
              <NumberField value={pieces} onChange={setPieces} label="Pieces done" placeholder={String(plan.pieces)} integer />
            </FieldRow>
          </Group>
        ) : null}

        {showErg && !testKind ? (
          <Group
            title={intervals ? 'Whole session' : rowAfterStrength ? 'Easy row' : 'Erg monitor'}
            footer={
              intervals
                ? 'Optional. Distance and time give a better energy estimate.'
                : plan && outcomeNow
                  ? liveResult(plan, outcomeNow)
                  : averageSplit
                    ? `Average ${formatSplit(averageSplit)} /500 m, about ${Math.round(wattsFromSplit(averageSplit))} W.`
                    : 'Optional: copy the totals from the monitor.'
            }
          >
            <FieldRow label="Distance" unit="m">
              <NumberField value={meters} onChange={setMeters} label="Distance in metres" integer />
            </FieldRow>
            <FieldRow label="Rowing time">
              <ClockField value={ergTime} onChange={changeErgTime} label="Rowing time" />
            </FieldRow>
            <FieldRow label="Stroke rate" unit="spm">
              <NumberField value={rate} onChange={setRate} label="Average stroke rate" integer />
            </FieldRow>
          </Group>
        ) : null}

        {oddSplit ? (
          <p className="hint px-1" role="alert">
            That split looks wrong. Check the numbers from the monitor.
          </p>
        ) : null}

        {short && showErg && !testKind ? (
          <section className="card flex flex-col gap-3">
            <div className="card__title">Why was it shorter?</div>
            <ChoicePicker<StopReason> label="Why it was shorter" options={STOP_OPTIONS} value={stop} onChange={setStop} />
          </section>
        ) : null}

        <section className="card flex flex-col gap-3">
          <div className="card__title">{rowAfterStrength ? 'How did the easy row feel?' : 'How did it feel?'}</div>
          <FeelPicker value={feel} onChange={setFeel} />
          <RpePicker value={rpe} onChange={setRpe} />
          {modality === 'club' ? <ClubFields value={club} onChange={setClub} /> : null}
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
