/** Build or edit your own workout: blocks of steps with times, distances, reps and paces. */
import { useState } from 'react';
import { ALL_EQUIPMENT, EQUIPMENT_LABEL } from '@/domain/defaults';
import { newId, stepId } from '@/domain/ids';
import { ZONE_LABEL } from '@/domain/paces';
import type { Equipment, Focus, Intensity, LibraryModality, MuscleGroup, PaceZone, StepKind, WorkoutBlock, WorkoutStep, WorkoutTemplate } from '@/domain/types';
import { stepAmount, withComputedDuration } from '@/domain/workout';
import { navigate } from '@/state/router';
import { useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { FieldRow, Group, NumberField, Segmented, Stepper } from '@/ui/controls';
import { ClockField } from '@/ui/fields';
import { Icon } from '@/ui/Icon';
import { NavAction, Page } from '@/ui/overlay';

type AmountKind = 'time' | 'distance' | 'reps' | 'hold';

const KIND_LABEL: Record<StepKind, string> = {
  warmup: 'Warm-up',
  work: 'Work',
  rest: 'Rest',
  cooldown: 'Cool-down',
  exercise: 'Exercise',
  test: 'Test',
};

const FOCUS_OPTIONS: { value: Focus; label: string }[] = [
  { value: 'aerobic', label: 'Aerobic' },
  { value: 'threshold', label: 'Threshold' },
  { value: 'vo2', label: 'VO2' },
  { value: 'sprint', label: 'Speed' },
  { value: 'strength', label: 'Strength' },
  { value: 'push', label: 'Push' },
  { value: 'pull', label: 'Pull' },
  { value: 'legs', label: 'Legs' },
  { value: 'core', label: 'Core' },
  { value: 'mobility', label: 'Mobility' },
  { value: 'full-body', label: 'Full body' },
  { value: 'recovery', label: 'Recovery' },
];

const MUSCLE_OPTIONS: { value: MuscleGroup; label: string }[] = [
  { value: 'chest', label: 'Chest' },
  { value: 'back', label: 'Back' },
  { value: 'shoulders', label: 'Shoulders' },
  { value: 'arms', label: 'Arms' },
  { value: 'core', label: 'Core' },
  { value: 'legs', label: 'Legs' },
  { value: 'glutes', label: 'Glutes' },
];

const INTENSITY_OPTIONS: { value: Intensity; label: string }[] = [
  { value: 'recovery', label: 'Light' },
  { value: 'easy', label: 'Easy' },
  { value: 'moderate', label: 'Mod.' },
  { value: 'hard', label: 'Hard' },
  { value: 'max', label: 'Max' },
];

const MODALITY_OPTIONS: { value: LibraryModality; label: string }[] = [
  { value: 'erg', label: 'Erg' },
  { value: 'calisthenics', label: 'Calisthenics' },
  { value: 'home', label: 'Home' },
];

function amountKind(step: WorkoutStep): AmountKind {
  if (step.distanceM) return 'distance';
  if (step.reps) return 'reps';
  if (step.holdSec) return 'hold';
  return 'time';
}

function newStep(modality: LibraryModality): WorkoutStep {
  return modality === 'erg'
    ? { id: stepId(), kind: 'work', label: 'Row', durationSec: 300, target: { zone: 'zone2', rate: [18, 20] } }
    : { id: stepId(), kind: 'exercise', label: 'Exercise', reps: '10-12' };
}

function newBlock(modality: LibraryModality, index: number): WorkoutBlock {
  return { id: stepId(), title: index === 0 ? 'Main set' : `Block ${index + 1}`, rounds: 1, steps: [newStep(modality)] };
}

function blankTemplate(): WorkoutTemplate {
  return {
    id: newId('c'),
    title: '',
    summary: '',
    modality: 'erg',
    modalities: ['erg'],
    durationMin: 0,
    intensity: 'easy',
    focus: ['aerobic'],
    muscleGroups: ['legs', 'back'],
    equipment: ['erg'],
    blocks: [newBlock('erg', 0)],
    source: 'custom',
  };
}

/** A fresh copy that can be edited without touching the original. */
function draftFrom(template: WorkoutTemplate | undefined): WorkoutTemplate {
  if (!template) return blankTemplate();
  const copy = structuredClone(template);
  if (template.source === 'custom' && template.id) return copy;
  return {
    ...copy,
    id: newId('c'),
    title: `${template.title} (copy)`,
    source: 'custom',
    plan: undefined,
    createdAt: undefined,
    updatedAt: undefined,
    blocks: copy.blocks.map((block) => ({ ...block, id: stepId(), steps: block.steps.map((step) => ({ ...step, id: stepId() })) })),
  };
}

function rateText(rate: readonly [number, number] | undefined): string {
  return rate ? `${rate[0]}-${rate[1]}` : '';
}

function parseRate(text: string): [number, number] | undefined {
  const numbers = text.match(/\d+/g)?.map(Number) ?? [];
  if (numbers.length === 0) return undefined;
  const low = numbers[0] ?? 0;
  const high = numbers[1] ?? low;
  if (low < 10 || high > 50) return undefined;
  return [Math.min(low, high), Math.max(low, high)];
}

function Toggles<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: readonly T[]; onChange(value: T[]): void; label: string }) {
  return (
    <div className="chips chips--wrap" role="group" aria-label={label}>
      {options.map((option) => {
        const on = value.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            className={`chip${on ? ' !bg-tint !text-on-tint' : ' chip--on-surface'}`}
            onClick={() => onChange(on ? value.filter((item) => item !== option.value) : [...value, option.value])}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function StepEditor({
  step,
  modality,
  onChange,
  onRemove,
  onMove,
  first,
  last,
}: {
  step: WorkoutStep;
  modality: LibraryModality;
  onChange(step: WorkoutStep): void;
  onRemove(): void;
  onMove(direction: -1 | 1): void;
  first: boolean;
  last: boolean;
}) {
  const kind = amountKind(step);
  const [rate, setRate] = useState(rateText(step.target?.rate));
  const setAmount = (next: AmountKind) => {
    const base: WorkoutStep = { ...step, durationSec: undefined, distanceM: undefined, reps: undefined, holdSec: undefined };
    if (next === 'time') onChange({ ...base, durationSec: 300 });
    if (next === 'distance') onChange({ ...base, distanceM: 500 });
    if (next === 'reps') onChange({ ...base, reps: '10-12' });
    if (next === 'hold') onChange({ ...base, holdSec: 30 });
  };
  return (
    <div className="flex flex-col gap-2 rounded-[12px] bg-fill p-3">
      <div className="flex items-center gap-2">
        <input
          className="input !min-h-[38px] flex-1"
          value={step.label}
          placeholder="What to do"
          aria-label="Step name"
          onChange={(event) => onChange({ ...step, label: event.target.value })}
        />
        <button type="button" className="icon-btn" aria-label="Move up" disabled={first} onClick={() => onMove(-1)}>
          <Icon name="chevron-up" size={18} />
        </button>
        <button type="button" className="icon-btn" aria-label="Move down" disabled={last} onClick={() => onMove(1)}>
          <Icon name="chevron-down" size={18} />
        </button>
        <button type="button" className="icon-btn text-danger" aria-label="Remove step" onClick={onRemove}>
          <Icon name="trash" size={18} />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <select
          className="select !text-left !text-[15px]"
          aria-label="Step type"
          value={step.kind}
          onChange={(event) => onChange({ ...step, kind: event.target.value as StepKind })}
        >
          {(['warmup', 'work', 'rest', 'cooldown', 'exercise'] as const).map((value) => (
            <option key={value} value={value}>
              {KIND_LABEL[value]}
            </option>
          ))}
        </select>
        <select className="select !text-[15px]" aria-label="Measured in" value={kind} onChange={(event) => setAmount(event.target.value as AmountKind)}>
          <option value="time">Time</option>
          <option value="distance">Distance</option>
          <option value="reps">Reps</option>
          <option value="hold">Hold</option>
        </select>
        <span className="ml-auto flex items-center gap-1 text-[15px]">
          {kind === 'time' ? (
            <ClockField value={step.durationSec} onChange={(value) => onChange({ ...step, durationSec: value ? Math.round(value) : 60 })} label="Duration" />
          ) : null}
          {kind === 'distance' ? (
            <>
              <NumberField
                className="field-input !w-[64px] text-right"
                value={step.distanceM}
                integer
                label="Metres"
                onChange={(value) => onChange({ ...step, distanceM: value ? Math.round(value) : 100 })}
              />
              <span className="text-ink-3">m</span>
            </>
          ) : null}
          {kind === 'reps' ? (
            <input
              className="field-input !w-[72px] text-right"
              value={step.reps ?? ''}
              placeholder="10-12"
              aria-label="Reps"
              inputMode="numeric"
              onChange={(event) => onChange({ ...step, reps: event.target.value.replace(/[^\d-]/g, '') || '1' })}
            />
          ) : null}
          {kind === 'hold' ? (
            <>
              <NumberField
                className="field-input !w-[48px] text-right"
                value={step.holdSec}
                integer
                label="Seconds"
                onChange={(value) => onChange({ ...step, holdSec: value ? Math.round(value) : 10 })}
              />
              <span className="text-ink-3">s</span>
            </>
          ) : null}
        </span>
      </div>
      {kind === 'reps' || kind === 'hold' ? (
        <label className="flex items-center gap-2 text-[14px] text-ink-2">
          <input type="checkbox" checked={Boolean(step.perSide)} onChange={(event) => onChange({ ...step, perSide: event.target.checked || undefined })} />
          Per side
        </label>
      ) : null}
      {modality === 'erg' && (kind === 'time' || kind === 'distance') ? (
        <div className="flex items-center gap-2">
          <select
            className="select !text-left !text-[15px]"
            aria-label="Pace zone"
            value={step.target?.zone ?? ''}
            onChange={(event) => {
              const zone = (event.target.value || undefined) as PaceZone | undefined;
              onChange({ ...step, target: { ...step.target, zone } });
            }}
          >
            <option value="">No pace</option>
            {(['zone2', 'threshold', 'vo2', 'race'] as const).map((zone) => (
              <option key={zone} value={zone}>
                {ZONE_LABEL[zone]}
              </option>
            ))}
          </select>
          <span className="ml-auto flex items-center gap-1 text-[15px] text-ink-2">
            rate
            <input
              className="field-input !w-[64px] text-right"
              value={rate}
              placeholder="18-20"
              aria-label="Stroke rate"
              inputMode="numeric"
              onChange={(event) => {
                setRate(event.target.value);
                onChange({ ...step, target: { ...step.target, rate: parseRate(event.target.value) } });
              }}
            />
          </span>
        </div>
      ) : null}
      <input
        className="input !min-h-[38px] !text-[15px]"
        value={step.cue ?? ''}
        placeholder="Tip (optional)"
        aria-label="Tip"
        onChange={(event) => onChange({ ...step, cue: event.target.value || undefined })}
      />
      <div className="text-[13px] text-ink-3">{stepAmount(step)}</div>
    </div>
  );
}

export function BuilderPage({ template }: { template?: WorkoutTemplate }) {
  const saveCustomWorkout = useApp((state) => state.saveCustomWorkout);
  const split = useTwoKSplit();
  const [draft, setDraft] = useState(() => draftFrom(template));
  const [dirty, setDirty] = useState(false);
  const editing = Boolean(template && template.source === 'custom' && template.id);
  const modality = (['erg', 'calisthenics', 'home'] as const).includes(draft.modality as LibraryModality) ? (draft.modality as LibraryModality) : 'home';
  const computed = withComputedDuration(draft, split);

  const update = (change: (current: WorkoutTemplate) => WorkoutTemplate) => {
    setDraft((current) => change(current));
    setDirty(true);
  };
  const updateBlock = (blockIndex: number, change: (block: WorkoutBlock) => WorkoutBlock) =>
    update((current) => ({ ...current, blocks: current.blocks.map((block, index) => (index === blockIndex ? change(block) : block)) }));

  const stepCount = draft.blocks.reduce((sum, block) => sum + block.steps.length, 0);
  const canSave = draft.title.trim().length > 0 && stepCount > 0;

  const leave = async () => {
    if (dirty && !(await confirmDialog({ title: 'Discard your changes?', confirmLabel: 'Discard', destructive: true }))) return;
    navigate.back();
  };

  const save = async () => {
    if (!canSave) return;
    const clean: WorkoutTemplate = {
      ...computed,
      title: draft.title.trim(),
      summary: draft.summary.trim() || `${computed.durationMin} min ${modality === 'erg' ? 'on the erg' : modality === 'calisthenics' ? 'strength' : 'at home'}`,
      modalities: [draft.modality, ...draft.modalities.filter((item) => item !== draft.modality)],
      equipment: modality === 'erg' && !draft.equipment.includes('erg') ? ['erg', ...draft.equipment] : draft.equipment,
      source: 'custom',
    };
    await saveCustomWorkout(clean);
    toast(editing ? 'Workout saved.' : 'Added to your library.', { tone: 'success' });
    navigate.back();
  };

  return (
    <Page
      title={editing ? 'Edit workout' : 'New workout'}
      backLabel="Cancel"
      onBack={() => void leave()}
      action={
        <NavAction onClick={() => void save()} disabled={!canSave}>
          Save
        </NavAction>
      }
    >
      <Group>
        <FieldRow label="Name" htmlFor="builder-title">
          <input id="builder-title" className="field-input" value={draft.title} placeholder="Saturday steady state" onChange={(event) => update((current) => ({ ...current, title: event.target.value }))} />
        </FieldRow>
        <FieldRow label="Summary" htmlFor="builder-summary">
          <input
            id="builder-summary"
            className="field-input"
            value={draft.summary}
            placeholder="Optional one-liner"
            onChange={(event) => update((current) => ({ ...current, summary: event.target.value }))}
          />
        </FieldRow>
      </Group>

      <section className="flex flex-col gap-3">
        <Segmented
          label="Type"
          value={modality}
          options={MODALITY_OPTIONS}
          onChange={(value) =>
            update((current) => ({
              ...current,
              modality: value,
              modalities: [value],
              equipment: value === 'erg' ? Array.from(new Set<Equipment>(['erg', ...current.equipment])) : current.equipment.filter((item) => item !== 'erg'),
            }))
          }
        />
        <Segmented label="Intensity" value={draft.intensity} options={INTENSITY_OPTIONS} onChange={(value) => update((current) => ({ ...current, intensity: value }))} />
      </section>

      <section>
        <h3 className="group__title">Focus</h3>
        <Toggles label="Focus" options={FOCUS_OPTIONS} value={draft.focus} onChange={(focus) => update((current) => ({ ...current, focus }))} />
      </section>
      <section>
        <h3 className="group__title">Muscles under real load</h3>
        <Toggles label="Muscles" options={MUSCLE_OPTIONS} value={draft.muscleGroups} onChange={(muscleGroups) => update((current) => ({ ...current, muscleGroups }))} />
        <p className="group__footer">Used to keep 48 hours between hard sessions for the same muscles.</p>
      </section>
      <section>
        <h3 className="group__title">Equipment</h3>
        <Toggles
          label="Equipment"
          options={ALL_EQUIPMENT.map((item) => ({ value: item, label: EQUIPMENT_LABEL[item] }))}
          value={draft.equipment}
          onChange={(equipment) => update((current) => ({ ...current, equipment }))}
        />
      </section>

      {draft.blocks.map((block, blockIndex) => (
        <section key={block.id} className="card flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <input
              className="input !min-h-[38px] flex-1 font-semibold"
              value={block.title}
              aria-label="Block name"
              onChange={(event) => updateBlock(blockIndex, (current) => ({ ...current, title: event.target.value }))}
            />
            <button
              type="button"
              className="icon-btn text-danger"
              aria-label="Remove block"
              disabled={draft.blocks.length === 1}
              onClick={() => update((current) => ({ ...current, blocks: current.blocks.filter((_, index) => index !== blockIndex) }))}
            >
              <Icon name="trash" size={18} />
            </button>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[15px]">Rounds</span>
            <span className="w-[150px]">
              <Stepper value={block.rounds} onChange={(value) => updateBlock(blockIndex, (current) => ({ ...current, rounds: Math.max(1, Math.round(value ?? 1)) }))} step={1} min={1} label="rounds" />
            </span>
          </div>
          {block.rounds > 1 ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[15px]">Rest between rounds</span>
              <ClockField
                value={block.restBetweenRoundsSec}
                onChange={(value) => updateBlock(blockIndex, (current) => ({ ...current, restBetweenRoundsSec: value ? Math.round(value) : undefined }))}
                label="Rest between rounds"
              />
            </div>
          ) : null}
          {block.steps.map((step, stepIndex) => (
            <StepEditor
              key={step.id}
              step={step}
              modality={modality}
              first={stepIndex === 0}
              last={stepIndex === block.steps.length - 1}
              onChange={(next) => updateBlock(blockIndex, (current) => ({ ...current, steps: current.steps.map((item, index) => (index === stepIndex ? next : item)) }))}
              onRemove={() => updateBlock(blockIndex, (current) => ({ ...current, steps: current.steps.filter((_, index) => index !== stepIndex) }))}
              onMove={(direction) =>
                updateBlock(blockIndex, (current) => {
                  const steps = [...current.steps];
                  const target = stepIndex + direction;
                  const moved = steps[stepIndex];
                  const other = steps[target];
                  if (!moved || !other) return current;
                  steps[stepIndex] = other;
                  steps[target] = moved;
                  return { ...current, steps };
                })
              }
            />
          ))}
          <button type="button" className="btn btn--tinted btn--small" onClick={() => updateBlock(blockIndex, (current) => ({ ...current, steps: [...current.steps, newStep(modality)] }))}>
            <Icon name="plus" size={16} strokeWidth={2.6} />
            Add step
          </button>
        </section>
      ))}

      <button type="button" className="btn btn--tinted" onClick={() => update((current) => ({ ...current, blocks: [...current.blocks, newBlock(modality, current.blocks.length)] }))}>
        <Icon name="layers" size={18} />
        Add block
      </button>

      <p className="hint px-1">
        About {computed.durationMin} min in total. Erg paces follow your 2k split, so they stay right after every test.
      </p>
    </Page>
  );
}
