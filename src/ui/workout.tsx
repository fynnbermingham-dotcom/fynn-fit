/** Shared pieces for showing workouts: step lists and recommendation cards. */
import type { ReactNode } from 'react';
import { formatTimeRange } from '@/domain/dates';
import type { Recommendation } from '@/domain/recommend';
import type { WorkoutTemplate } from '@/domain/types';
import { paceText, rateText, stepAmount } from '@/domain/workout';
import { formatClock } from '@/domain/paces';
import { IntensityBadge, ModalityBadge } from './badges';
import { Icon } from './Icon';

const FOCUS_LABEL: Record<string, string> = {
  aerobic: 'Aerobic base',
  threshold: 'Threshold',
  vo2: 'VO2 max',
  'race-pace': 'Race pace',
  sprint: 'Speed',
  strength: 'Strength',
  push: 'Push',
  pull: 'Pull',
  legs: 'Legs',
  core: 'Core',
  mobility: 'Mobility',
  'full-body': 'Full body',
  recovery: 'Recovery',
  test: 'Test',
};

export function focusText(template: WorkoutTemplate): string {
  return template.focus
    .slice(0, 3)
    .map((item) => FOCUS_LABEL[item] ?? item)
    .join(' · ');
}

export function WorkoutMeta({ template }: { template: WorkoutTemplate }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <ModalityBadge modality={template.modality} extra={template.modalities} />
      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-2">
        <Icon name="clock" size={14} strokeWidth={2.2} />
        {template.durationMin} min
      </span>
      <IntensityBadge intensity={template.intensity} />
    </div>
  );
}

export function WorkoutSteps({ template, split, compact }: { template: WorkoutTemplate; split: number; compact?: boolean }) {
  return (
    <ol className="flex flex-col gap-3">
      {template.blocks.map((block) => (
        <li key={block.id} className={compact ? '' : 'card'}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <span className="text-[15px] font-semibold">{block.title}</span>
            {block.rounds > 1 ? (
              <span className="text-[13px] font-semibold text-tint-text">
                {block.rounds} rounds{block.restBetweenRoundsSec ? ` · ${formatClock(block.restBetweenRoundsSec)} rest` : ''}
              </span>
            ) : null}
          </div>
          <ul className="flex flex-col divide-y divide-separator">
            {block.steps.map((step) => {
              const pace = paceText(step.target, split);
              const rate = rateText(step.target?.rate);
              return (
                <li key={step.id} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <div className="text-[15px]">{step.label}</div>
                    {step.cue && !compact ? <div className="mt-0.5 text-[13px] text-ink-2">{step.cue}</div> : null}
                    {pace || rate || step.target?.feel ? (
                      <div className="mt-0.5 text-[13px] font-medium text-ink-2">{[pace, rate].filter(Boolean).join(' · ') || step.target?.feel}</div>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-[15px] font-semibold tabular-nums">{stepAmount(step)}</span>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}

export interface RecommendationCardProps {
  recommendation: Recommendation;
  title?: string;
  onAdd(): void;
  onAdjust(): void;
  onOpen(): void;
  onStart?: () => void;
  busy?: boolean;
  footer?: ReactNode;
}

export function RecommendationCard({ recommendation, title, onAdd, onAdjust, onOpen, onStart, busy, footer }: RecommendationCardProps) {
  const { template } = recommendation;
  return (
    <article className="card flex flex-col gap-3">
      {title ? <div className="text-[13px] font-semibold uppercase tracking-wide text-tint-text">{title}</div> : null}
      <button type="button" className="flex flex-col gap-2 text-left" onClick={onOpen}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[20px] font-bold leading-tight">{template.title}</h3>
            <p className="mt-0.5 text-[15px] text-ink-2">{template.summary}</p>
          </div>
          <Icon name="chevron-right" size={18} className="mt-1 shrink-0 text-ink-3" strokeWidth={2.4} />
        </div>
        <WorkoutMeta template={template} />
        {template.focus.length ? <div className="text-[13px] text-ink-2">Focus: {focusText(template)}</div> : null}
      </button>
      <div className="flex items-center gap-2 rounded-[12px] bg-fill px-3 py-2">
        <Icon name="calendar" size={18} className="text-slot" strokeWidth={2.2} />
        <span className="text-[15px] font-semibold tabular-nums">{formatTimeRange(recommendation.startMs, recommendation.endMs)}</span>
        <span className="text-[13px] text-ink-2">· free {recommendation.slot.minutes} min {recommendation.slot.part}</span>
      </div>
      {recommendation.reasons.length || recommendation.warnings.length ? (
        <ul className="flex flex-col gap-1 text-[13px] text-ink-2">
          {recommendation.reasons.slice(0, 3).map((reason) => (
            <li key={reason} className="flex gap-1.5">
              <Icon name="check" size={14} className="mt-[2px] shrink-0 text-good" strokeWidth={2.6} />
              <span>{reason}</span>
            </li>
          ))}
          {recommendation.warnings.map((warning) => (
            <li key={warning} className="flex gap-1.5">
              <Icon name="warning" size={14} className="mt-[2px] shrink-0 text-warning" strokeWidth={2.4} />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="btn-row">
        <button type="button" className="btn btn--primary" onClick={onAdd} disabled={busy}>
          <Icon name="plus" size={18} strokeWidth={2.6} />
          Add to calendar
        </button>
        <button type="button" className="btn btn--tinted btn--inline" onClick={onAdjust} aria-label="Change the time">
          <Icon name="edit" size={18} />
        </button>
        {onStart ? (
          <button type="button" className="btn btn--tinted btn--inline" onClick={onStart} aria-label="Start now">
            <Icon name="play" size={18} filled />
          </button>
        ) : null}
      </div>
      {footer}
    </article>
  );
}

/** A compact row for a suggestion. */
export function SuggestionRow({ recommendation, onAdd, onOpen }: { recommendation: Recommendation; onAdd(): void; onOpen(): void }) {
  const { template } = recommendation;
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <button type="button" className="min-w-0 flex-1 text-left" onClick={onOpen}>
        <div className="truncate text-[16px] font-semibold">{template.title}</div>
        <div className="truncate text-[13px] text-ink-2">
          {formatTimeRange(recommendation.startMs, recommendation.endMs)} · {template.durationMin} min · {template.summary}
        </div>
      </button>
      <button type="button" className="btn btn--tinted btn--small" onClick={onAdd}>
        Add
      </button>
    </div>
  );
}
