/** How a planned workout reads in a calendar. */
import type { Modality, ScheduledWorkout, UserFitnessPreferences } from '@/domain/types';
import { templateToText } from '@/domain/workout';
import type { EventDraft } from './provider';

export const MODALITY_EMOJI: Record<Modality, string> = {
  erg: '🚣',
  calisthenics: '💪',
  home: '🧘',
  club: '🚣',
  run: '🏃',
  other: '🏅',
};

export function eventTitle(item: ScheduledWorkout, prefs: UserFitnessPreferences, done = false): string {
  const { template } = item;
  const emoji = prefs.calendar.emojiTitles ? `${MODALITY_EMOJI[template.modality]} ` : '';
  const check = done ? '✓ ' : '';
  return `${check}${emoji}${template.title} · ${template.summary}`;
}

export function eventDraft(item: ScheduledWorkout, prefs: UserFitnessPreferences, twoKSplitSec: number, extra: { done?: boolean; kcal?: number } = {}): EventDraft {
  const text = templateToText(item.template, twoKSplitSec);
  return {
    title: eventTitle(item, prefs, extra.done),
    description: `${text}\n\nPlanned with Fynn Fit.`,
    startMs: item.startMs,
    endMs: item.endMs,
    reminderMin: item.reminderMin,
    app: {
      scheduledId: item.id,
      templateId: item.template.id,
      modality: item.template.modality,
      intensity: item.template.intensity,
      done: extra.done ?? false,
      kcal: extra.kcal,
    },
  };
}
