import { formatDayLong } from '@/domain/dates';
import type { ISODate, WorkoutTemplate } from '@/domain/types';
import { navigate } from '@/state/router';
import { useTrainingSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { Icon } from '@/ui/Icon';
import { Page } from '@/ui/overlay';
import { WorkoutSteps } from '@/ui/workout';

/** Every step of a workout, with your paces filled in. */
export function WorkoutPage({ template: given, date, scheduledId }: { template: WorkoutTemplate; date?: ISODate; scheduledId?: string }) {
  const scheduled = useApp((state) => (scheduledId ? state.scheduled.find((item) => item.id === scheduledId) : undefined));
  const asthma = useApp((state) => state.prefs.athlete.asthma);
  const split = useTrainingSplit();
  // A planned workout shows its snapshot, as it is in the calendar.
  const template = scheduled?.template ?? given;
  const hard = template.intensity === 'hard' || template.intensity === 'max';
  const day = scheduled?.date ?? date;

  return (
    <Page
      title={day ? formatDayLong(day) : 'Workout'}
      footer={
        scheduled?.status === 'done' ? undefined : (
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={() => navigate.push({ name: 'player', template, scheduledId })}>
              <Icon name="play" size={18} filled />
              Start
            </button>
            <button type="button" className="btn btn--dark" onClick={() => navigate.sheet({ name: 'schedule', template, scheduledId: scheduled ? scheduledId : undefined })}>
              {scheduled ? 'Move' : 'Plan'}
            </button>
          </div>
        )
      }
    >
      <section className="px-1">
        <h2 className="font-display text-[32px] leading-tight">{template.title}</h2>
        <p className="mt-1 text-[16px] font-semibold text-ink-2">
          {template.durationMin} minutes: {template.summary}
        </p>
      </section>
      {template.description ? <p className="wall-note">{template.description}</p> : null}
      {hard && asthma ? <p className="wall-note">Keep your reliever inhaler at hand if it is prescribed.</p> : null}
      <WorkoutSteps template={template} split={split} />
    </Page>
  );
}
