/** A workout, block by block. */
import { LADDERS, todaysSet } from '@/domain/exercises';
import type { WorkoutTemplate } from '@/domain/types';
import { formatClock } from '@/domain/paces';
import { paceText, rateText, stepAmount } from '@/domain/workout';
import { useApp } from '@/state/store';

export function WorkoutSteps({ template, split }: { template: WorkoutTemplate; split: number }) {
  const progression = useApp((state) => state.progression);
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
              const exercise = step.exerciseId ? LADDERS[step.exerciseId] : undefined;
              const today = todaysSet(step.exerciseId, progression);
              return (
                <li key={step.id} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <div className="text-[15px]">{step.label}</div>
                    {today ? <div className="mt-0.5 text-[15px] font-semibold text-ink">{today.weight}</div> : null}
                    {step.cue ? <div className="mt-0.5 text-[13px] text-ink-2">{step.cue}</div> : null}
                    {exercise ? (
                      <div className="mt-1 text-[13px] text-ink-2">
                        <span className="font-semibold">Avoid:</span> {exercise.avoid}
                        <br />
                        <span className="font-semibold">Easier:</span> {exercise.easier}
                      </div>
                    ) : null}
                    {pace || rate || step.target?.feel ? (
                      <div className="mt-0.5 text-[13px] font-medium text-ink-2">{[pace, rate].filter(Boolean).join(' · ') || step.target?.feel}</div>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-[15px] font-semibold tabular-nums">{stepAmount(today ? { ...step, reps: today.reps } : step)}</span>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}
