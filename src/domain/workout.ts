/**
 * Workout helpers: building templates, how long they take, how a step reads
 * and the flat list of steps the workout player walks through.
 */
import { LADDERS, ladderLevel, topOfRange } from './exercises';
import { formatClock, formatPaceRange, timeForDistance, ZONE_LABEL, zonePace } from './paces';
import type {
  Equipment,
  Focus,
  Intensity,
  Modality,
  MuscleGroup,
  PlanRole,
  Progression,
  CycleWeek,
  Season,
  StepKind,
  StepTarget,
  TemplateSource,
  WorkoutBlock,
  WorkoutStep,
  WorkoutTemplate,
} from './types';

/** The 2k split used before any test is known: 7:51 → 1:57.75 per 500 m. */
export const DEFAULT_TWO_K_SPLIT = 117.75;

export type StepDef = Omit<WorkoutStep, 'id'> & { id?: string };
export interface BlockDef {
  title: string;
  rounds?: number;
  restBetweenRoundsSec?: number;
  steps: StepDef[];
}

export interface TemplateDef {
  id: string;
  title: string;
  summary: string;
  description?: string;
  modality: Modality;
  modalities?: Modality[];
  intensity: Intensity;
  focus: Focus[];
  muscleGroups?: MuscleGroup[];
  equipment?: Equipment[];
  blocks: BlockDef[];
  source?: TemplateSource;
  plan?: { role: PlanRole; season?: Season; cycleWeek?: CycleWeek; light?: boolean };
  /** Fixed length in minutes; otherwise worked out from the steps. */
  durationMin?: number;
}

// --- Step shorthands --------------------------------------------------------

export const row = (
  minutes: number,
  zone: StepTarget['zone'],
  rate?: readonly [number, number],
  label?: string,
  kind: StepKind = 'work',
): StepDef => ({
  kind,
  label: label ?? (zone ? `${ZONE_LABEL[zone]} row` : 'Row'),
  durationSec: Math.round(minutes * 60),
  target: { zone, rate },
});

export const rowSeconds = (
  seconds: number,
  zone: StepTarget['zone'],
  rate?: readonly [number, number],
  label?: string,
  kind: StepKind = 'work',
): StepDef => ({ kind, label: label ?? 'Row', durationSec: seconds, target: { zone, rate } });

export const rowDistance = (
  meters: number,
  zone: StepTarget['zone'],
  rate?: readonly [number, number],
  label?: string,
  paceOffsetSec?: number,
): StepDef => ({
  kind: 'work',
  label: label ?? `${meters} m`,
  distanceM: meters,
  target: { zone, rate, paceOffsetSec },
});

export const rest = (seconds: number, label = 'Easy paddle'): StepDef => ({
  kind: 'rest',
  label,
  durationSec: seconds,
  target: { feel: 'Very light' },
});

export const timed = (label: string, seconds: number, kind: StepKind = 'work', cue?: string): StepDef => ({
  kind,
  label,
  durationSec: seconds,
  cue,
});

export const reps = (label: string, target: string, cue?: string, perSide?: boolean): StepDef => ({
  kind: 'exercise',
  label,
  reps: target,
  cue,
  perSide,
});

export const hold = (label: string, seconds: number, cue?: string, perSide?: boolean): StepDef => ({
  kind: 'exercise',
  label,
  holdSec: seconds,
  cue,
  perSide,
});

/** A progression exercise at the athlete's current level. */
export function ladderStep(ladderId: string, progression: Progression): StepDef {
  const found = ladderLevel(ladderId, progression);
  const ladder = LADDERS[ladderId];
  if (!found || !ladder) return { kind: 'exercise', label: ladderId };
  const { info } = found;
  return {
    kind: 'exercise',
    label: info.name,
    reps: info.reps,
    holdSec: info.holdSec,
    perSide: info.perSide,
    cue: info.cue,
    exerciseId: ladderId,
  };
}

/** Standard asthma-friendly warm-up for any hard erg session: 9′ easy, then 3 × 20″ surges. */
export function hardWarmup(minutes = 12): BlockDef[] {
  return [
    {
      title: 'Warm-up',
      steps: [row(minutes - 3, 'zone2', [18, 22], 'Easy row, build gradually', 'warmup')],
    },
    {
      title: 'Warm-up surges',
      rounds: 3,
      steps: [
        { ...rowSeconds(20, 'race', [26, 30], 'Surge', 'warmup'), cue: 'Short and sharp: opens the airways before the main set.' },
        rowSeconds(40, 'zone2', [18, 20], 'Easy', 'warmup'),
      ],
    },
  ];
}

export function coolDown(minutes = 5): BlockDef {
  return { title: 'Cool-down', steps: [row(minutes, 'zone2', [18, 20], 'Easy row', 'cooldown')] };
}

// --- Durations --------------------------------------------------------------

const SECONDS_PER_REP = 2.5;
const EXERCISE_SETUP_SEC = 20;

export function stepDurationSec(step: WorkoutStep | StepDef, twoKSplitSec = DEFAULT_TWO_K_SPLIT): number {
  if (step.durationSec) return step.durationSec;
  if (step.distanceM) {
    const zone = step.target?.zone ?? 'zone2';
    const pace = zonePace(twoKSplitSec, zone, step.target?.paceOffsetSec ?? 0);
    return timeForDistance(step.distanceM, (pace.fast + pace.slow) / 2);
  }
  const sides = step.perSide ? 2 : 1;
  if (step.holdSec) return step.holdSec * sides + EXERCISE_SETUP_SEC;
  if (step.reps) return topOfRange(step.reps) * SECONDS_PER_REP * sides + EXERCISE_SETUP_SEC;
  return 0;
}

export function blockDurationSec(block: WorkoutBlock | BlockDef, twoKSplitSec = DEFAULT_TWO_K_SPLIT): number {
  const rounds = Math.max(1, block.rounds ?? 1);
  const perRound = block.steps.reduce((sum, step) => sum + stepDurationSec(step, twoKSplitSec), 0);
  return perRound * rounds + (block.restBetweenRoundsSec ?? 0) * (rounds - 1);
}

export function templateDurationSec(
  template: Pick<WorkoutTemplate, 'blocks'> | { blocks: BlockDef[] },
  twoKSplitSec = DEFAULT_TWO_K_SPLIT,
): number {
  return (template.blocks as (WorkoutBlock | BlockDef)[]).reduce(
    (sum, block) => sum + blockDurationSec(block, twoKSplitSec),
    0,
  );
}

/** Turns a definition into a template with stable ids and a length in minutes. */
export function buildTemplate(def: TemplateDef, twoKSplitSec = DEFAULT_TWO_K_SPLIT): WorkoutTemplate {
  const blocks: WorkoutBlock[] = def.blocks.map((block, blockIndex) => ({
    id: `${def.id}-b${blockIndex}`,
    title: block.title,
    rounds: Math.max(1, block.rounds ?? 1),
    restBetweenRoundsSec: block.restBetweenRoundsSec,
    steps: block.steps.map((step, stepIndex) => ({ ...step, id: step.id ?? `${def.id}-b${blockIndex}-s${stepIndex}` })),
  }));
  const minutes = def.durationMin ?? Math.max(1, Math.round(templateDurationSec({ blocks }, twoKSplitSec) / 60));
  const equipment = new Set<Equipment>(def.equipment ?? []);
  if (def.modality === 'erg' || def.modalities?.includes('erg')) equipment.add('erg');
  return {
    id: def.id,
    title: def.title,
    summary: def.summary,
    description: def.description,
    modality: def.modality,
    modalities: def.modalities ?? [def.modality],
    durationMin: minutes,
    intensity: def.intensity,
    focus: def.focus,
    muscleGroups: def.muscleGroups ?? [],
    equipment: [...equipment],
    blocks,
    source: def.source ?? 'library',
    plan: def.plan,
  };
}

/** Recomputes the length after an edit (custom builder). */
export function withComputedDuration(template: WorkoutTemplate, twoKSplitSec = DEFAULT_TWO_K_SPLIT): WorkoutTemplate {
  const seconds = templateDurationSec(template, twoKSplitSec);
  return { ...template, durationMin: Math.max(1, Math.round(seconds / 60)) };
}

// --- Text -------------------------------------------------------------------

export function rateText(rate: readonly [number, number] | undefined): string {
  if (!rate) return '';
  return rate[0] === rate[1] ? `rate ${rate[0]}` : `rate ${rate[0]}–${rate[1]}`;
}

export function paceText(target: StepTarget | undefined, twoKSplitSec: number): string {
  if (!target?.zone) return '';
  return `${formatPaceRange(zonePace(twoKSplitSec, target.zone, target.paceOffsetSec ?? 0))} /500 m`;
}

/** What to do in the step, such as "8:00 · 2:08–2:11 /500 m · rate 22–24". */
export function stepAmount(step: WorkoutStep | StepDef): string {
  const sides = step.perSide ? ' per side' : '';
  if (step.durationSec) return formatClock(step.durationSec);
  if (step.distanceM) return `${step.distanceM} m`;
  if (step.holdSec) return `${step.holdSec} s${sides}`;
  if (step.reps) return `${step.reps} reps${sides}`;
  return '';
}

export function stepDetail(step: WorkoutStep | StepDef, twoKSplitSec: number): string {
  const parts = [paceText(step.target, twoKSplitSec), rateText(step.target?.rate), step.target?.feel ?? ''];
  return parts.filter(Boolean).join(' · ');
}

/** Plain-text description for a calendar event. */
export function templateToText(template: WorkoutTemplate, twoKSplitSec: number): string {
  const lines: string[] = [`${template.summary} · ${template.durationMin} min`, ''];
  for (const block of template.blocks) {
    const header = block.rounds > 1 ? `${block.title} (${block.rounds}×)` : block.title;
    lines.push(header);
    for (const step of block.steps) {
      const detail = stepDetail(step, twoKSplitSec);
      lines.push(`• ${step.label}: ${stepAmount(step)}${detail ? ` · ${detail}` : ''}`);
    }
    if (block.rounds > 1 && block.restBetweenRoundsSec) {
      lines.push(`  ${formatClock(block.restBetweenRoundsSec)} rest between rounds`);
    }
    lines.push('');
  }
  if (template.description) lines.push(template.description, '');
  return lines.join('\n').trim();
}

// --- Player timeline ----------------------------------------------------------

export interface TimelineStep {
  index: number;
  blockTitle: string;
  round: number;
  rounds: number;
  kind: StepKind;
  label: string;
  /** Countdown length; undefined for steps finished with a tap. */
  durationSec?: number;
  /** Expected time, shown for steps finished with a tap. */
  estimateSec: number;
  step: WorkoutStep;
  /** Rest between rounds, added by the player. */
  roundRest?: boolean;
}

/** The workout as the player walks through it, rounds unrolled. */
export function flattenTimeline(template: WorkoutTemplate, twoKSplitSec: number): TimelineStep[] {
  const out: TimelineStep[] = [];
  for (const block of template.blocks) {
    for (let round = 1; round <= block.rounds; round += 1) {
      for (const step of block.steps) {
        const timedStep = Boolean(step.durationSec) || Boolean(step.holdSec && !step.perSide);
        out.push({
          index: out.length,
          blockTitle: block.title,
          round,
          rounds: block.rounds,
          kind: step.kind,
          label: step.label,
          durationSec: step.durationSec ?? (timedStep ? step.holdSec : undefined),
          estimateSec: stepDurationSec(step, twoKSplitSec),
          step,
        });
      }
      if (round < block.rounds && block.restBetweenRoundsSec) {
        out.push({
          index: out.length,
          blockTitle: block.title,
          round,
          rounds: block.rounds,
          kind: 'rest',
          label: 'Rest',
          durationSec: block.restBetweenRoundsSec,
          estimateSec: block.restBetweenRoundsSec,
          step: { id: `${block.id}-rest-${round}`, kind: 'rest', label: 'Rest', durationSec: block.restBetweenRoundsSec },
          roundRest: true,
        });
      }
    }
  }
  return out;
}

/** Total metres planned on the erg, for distance steps only. */
export function plannedDistance(template: WorkoutTemplate): number {
  return template.blocks.reduce(
    (sum, block) => sum + block.rounds * block.steps.reduce((inner, step) => inner + (step.distanceM ?? 0), 0),
    0,
  );
}
