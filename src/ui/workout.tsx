/** A workout, block by block. */
import type { WorkoutTemplate } from '@/domain/types';
import { formatClock } from '@/domain/paces';
import { paceText, rateText, stepAmount } from '@/domain/workout';

export function WorkoutSteps({ template, split }: { template: WorkoutTemplate; split: number }) {
  return (
    <ol className="flex flex-col gap-3">
      {template.blocks.map((block) => (
        <li key={block.id} className="card">
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <span className="card__title">{block.title}</span>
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
                    {step.cue ? <div className="mt-0.5 text-[13px] text-ink-2">{step.cue}</div> : null}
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
