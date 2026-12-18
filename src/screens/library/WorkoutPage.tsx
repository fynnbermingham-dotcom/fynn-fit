import { useMemo } from 'react';
import { EQUIPMENT_LABEL } from '@/domain/defaults';
import { formatDayLong } from '@/domain/dates';
import { formatSplit } from '@/domain/paces';
import { cycleWeekLabel, SEASON_LABEL } from '@/domain/plan';
import type { ISODate, WorkoutTemplate } from '@/domain/types';
import { plannedDistance, templateToText } from '@/domain/workout';
import { navigate } from '@/state/router';
import { useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast, toastError } from '@/state/toast';
import { actionSheet, confirmDialog } from '@/ui/confirm';
import { formatKm } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { NavAction, Page } from '@/ui/overlay';
import { focusText, WorkoutMeta, WorkoutSteps } from '@/ui/workout';
import { missingEquipment } from './LibraryScreen';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function LibraryWorkoutPage({ template: given, date, scheduledId }: { template: WorkoutTemplate; date?: ISODate; scheduledId?: string }) {
  const custom = useApp((state) => (given.source === 'custom' ? state.customWorkouts.find((item) => item.id === given.id) : undefined));
  const deleteCustomWorkout = useApp((state) => state.deleteCustomWorkout);
  const owned = useApp((state) => state.prefs.equipment);
  const scheduled = useApp((state) => (scheduledId ? state.scheduled.find((item) => item.id === scheduledId) : undefined));
  const split = useTwoKSplit();
  // A custom workout shows its latest saved version; a planned one its snapshot.
  const template = scheduled?.template ?? custom ?? given;
  const missing = missingEquipment(template, owned);
  const hasPaces = useMemo(() => template.blocks.some((block) => block.steps.some((step) => step.target?.zone)), [template]);
  const distance = plannedDistance(template);
  const isCustom = template.source === 'custom';

  const more = () => {
    actionSheet({
      title: template.title,
      actions: [
        ...(isCustom ? [{ label: 'Edit', run: () => navigate.push({ name: 'builder', template }) }] : []),
        { label: isCustom ? 'Duplicate' : 'Duplicate and edit', run: () => navigate.push({ name: 'builder', template: { ...template, id: '', source: 'library' } }) },
        {
          label: 'Copy as text',
          run: () => {
            void copyText(templateToText(template, split)).then((ok) => (ok ? toast('Copied.') : toastError('Copying is not allowed here.')));
          },
        },
        ...(isCustom
          ? [
              {
                label: 'Delete',
                destructive: true,
                run: () => {
                  void confirmDialog({ title: `Delete “${template.title}”?`, confirmLabel: 'Delete', destructive: true }).then(async (ok) => {
                    if (!ok) return;
                    await deleteCustomWorkout(template.id);
                    toast('Workout deleted.');
                    navigate.back();
                  });
                },
              },
            ]
          : []),
      ],
    });
  };

  return (
    <Page
      title={template.title}
      action={
        <NavAction onClick={more}>
          <Icon name="more" size={22} />
        </NavAction>
      }
      footer={
        <div className="btn-row">
          <button type="button" className="btn btn--primary" onClick={() => navigate.push({ name: 'player', template, scheduledId })}>
            <Icon name="play" size={18} filled />
            Start
          </button>
          <button
            type="button"
            className="btn btn--tinted"
            onClick={() => navigate.sheet({ name: 'schedule', template, scheduledId: scheduled?.status === 'planned' ? scheduledId : undefined })}
          >
            <Icon name="calendar" size={18} />
            {scheduled?.status === 'planned' ? 'Move' : 'Plan'}
          </button>
        </div>
      }
    >
      <section className="flex flex-col gap-2 px-1">
        <h2 className="text-[26px] font-bold leading-tight">{template.title}</h2>
        <p className="text-[17px] text-ink-2">{template.summary}</p>
        <WorkoutMeta template={template} />
        {template.focus.length ? <p className="text-[14px] text-ink-2">Focus: {focusText(template)}</p> : null}
        {template.plan?.season && template.plan.cycleWeek ? (
          <p className="text-[14px] text-ink-2">
            Training plan · {SEASON_LABEL[template.plan.season]} · {cycleWeekLabel(template.plan.cycleWeek)}
          </p>
        ) : null}
        {scheduled ? (
          <p className="text-[14px] font-medium text-tint-text">
            {scheduled.status === 'done' ? 'Done' : 'Planned'} · {formatDayLong(scheduled.date)}
          </p>
        ) : date ? (
          <p className="text-[14px] text-ink-2">For {formatDayLong(date)}</p>
        ) : null}
      </section>

      {template.description ? <p className="card text-[15px] leading-snug">{template.description}</p> : null}

      <div className="flex flex-wrap gap-1.5 px-1">
        {template.equipment.map((item) => (
          <span
            key={item}
            className={`rounded-full px-2.5 py-1 text-[13px] font-medium ${missing.includes(item) ? 'bg-danger-soft text-danger' : 'bg-fill text-ink-2'}`}
          >
            {EQUIPMENT_LABEL[item]}
            {missing.includes(item) ? ' (missing)' : ''}
          </span>
        ))}
      </div>

      {hasPaces ? (
        <p className="hint px-1">
          Paces come from your 2k split of {formatSplit(split)} /500 m.{' '}
          <button type="button" className="link" onClick={() => navigate.push({ name: 'tests' })}>
            Tests and paces
          </button>
        </p>
      ) : null}

      <WorkoutSteps template={template} split={split} />

      {distance > 0 ? <p className="hint px-1">Planned rowing in distance steps: {formatKm(distance)}.</p> : null}
    </Page>
  );
}
