/**
 * The recommendation engine. For a day it combines the plan (what the day is
 * for, with the readiness, test and recovery rules) with the free slots in the
 * calendar, and returns the best time for the plan session.
 */
import { addDays, atTime, dateOfMs, minutesOfDay, parseHHMM, todayISO } from './dates';
import { changeText, planDay, shortQualitySession, strengthEasySession, type DayPlan, type PlanInputs } from './plan';
import { findFreeSlots, mealTooClose, placeInSlot, type Interval } from './slots';
import type {
  ClassifiedEvent,
  CompletedSession,
  Intensity,
  ISODate,
  ScheduledWorkout,
  TimeSlot,
  WorkoutTemplate,
} from './types';

export interface Recommendation {
  id: string;
  date: ISODate;
  template: WorkoutTemplate;
  slot: TimeSlot;
  startMs: number;
  endMs: number;
  kind: 'plan' | 'alternative';
  score: number;
  reasons: string[];
  warnings: string[];
}

export type DayStatus = 'todo' | 'planned' | 'done' | 'rest' | 'club' | 'no-time' | 'past';

export interface DayRecommendations {
  date: ISODate;
  plan: DayPlan;
  slots: TimeSlot[];
  primary?: Recommendation;
  alternatives: Recommendation[];
  existing: { scheduled?: ScheduledWorkout; event?: ClassifiedEvent; session?: CompletedSession };
  status: DayStatus;
  /** Plain-language explanation when nothing fits. */
  message?: string;
}

export interface RecommendInputs extends PlanInputs {
  events: readonly ClassifiedEvent[];
  scheduled: readonly ScheduledWorkout[];
  nowMs: number;
}

const PLAN_ROLES = new Set(['quality', 'strength-easy', 'test', 'readiness-easy', 'short']);
const HARD: ReadonlySet<Intensity> = new Set(['hard', 'max']);

const isHard = (intensity: Intensity | undefined) => intensity !== undefined && HARD.has(intensity);

function eventsOn(events: readonly ClassifiedEvent[], date: ISODate): ClassifiedEvent[] {
  return events.filter((event) => dateOfMs(event.startMs) === date || (event.allDay && event.startMs <= atTime(date, '12:00') && event.endMs > atTime(date, '12:00')));
}

/** Planned workouts that are not (yet) visible as calendar events. */
function unsyncedBusy(scheduled: readonly ScheduledWorkout[], events: readonly ClassifiedEvent[], date: ISODate): Interval[] {
  return scheduled
    .filter((item) => item.date === date && item.status !== 'skipped')
    .filter((item) => !events.some((event) => event.app?.scheduledId === item.id || event.id === item.calendar?.eventId))
    .map((item) => ({ start: item.startMs, end: item.endMs }));
}

function preferredStart(inputs: RecommendInputs, slot: TimeSlot): number | undefined {
  if (slot.part === 'morning') return parseHHMM(inputs.prefs.preferredMorningStart);
  if (slot.part === 'evening') return parseHHMM(inputs.prefs.preferredEveningStart);
  return undefined;
}

function recommendationId(date: ISODate, template: WorkoutTemplate, startMs: number): string {
  return `${date}:${template.id}:${startMs}`;
}

/** Puts a plan session in the best slot. */
function placePlanSession(
  inputs: RecommendInputs,
  template: WorkoutTemplate,
  slots: readonly TimeSlot[],
  dayEvents: readonly ClassifiedEvent[],
  reasons: string[],
): Recommendation[] {
  const out: Recommendation[] = [];
  for (const slot of slots) {
    const placed = placeInSlot(slot, template.durationMin, preferredStart(inputs, slot));
    if (!placed) continue;
    let score = 100;
    const why = [...reasons];
    const warnings: string[] = [];
    if (slot.part === inputs.prefs.preferredTime) {
      score += 20;
      why.push(`Your preferred ${slot.part} window`);
    }
    if (isHard(template.intensity)) {
      const meal = mealTooClose(dayEvents, placed.start, inputs.prefs.mealGapMin);
      if (meal) {
        score -= 35;
        warnings.push(`“${meal.title}” ends less than ${Math.round(inputs.prefs.mealGapMin / 60)} h before; leave room after a big meal.`);
      }
    }
    const startMinutes = minutesOfDay(placed.start);
    if (startMinutes >= 20 * 60 + 30) {
      score -= 12;
      warnings.push('A late session can make it harder to fall asleep.');
    }
    if (slot.minutes - template.durationMin >= 10) score += 4;
    out.push({
      id: recommendationId(slot.date, template, placed.start),
      date: slot.date,
      template,
      slot,
      startMs: placed.start,
      endMs: placed.end,
      kind: 'plan',
      score,
      reasons: why,
      warnings,
    });
  }
  return out.sort((a, b) => b.score - a.score || a.startMs - b.startMs);
}

export function recommendDay(inputs: RecommendInputs, date: ISODate): DayRecommendations {
  const plan = planDay(inputs, date);
  const today = todayISO(inputs.nowMs);
  const dayEvents = eventsOn(inputs.events, date);
  const slots = findFreeSlots(
    inputs.events,
    date,
    inputs.prefs,
    date === today ? inputs.nowMs : undefined,
    unsyncedBusy(inputs.scheduled, inputs.events, date),
  );

  const scheduled = inputs.scheduled.find(
    (item) =>
      item.date === date &&
      item.status !== 'skipped' &&
      (item.template.plan ? PLAN_ROLES.has(item.template.plan.role) : item.template.modality === plan.template?.modality),
  );
  const session = inputs.sessions.find(
    (item) => item.date === date && ((item.planRole && PLAN_ROLES.has(item.planRole)) || (plan.template && item.templateId === plan.template.id)),
  );
  const ownFitnessEvent = dayEvents.find((event) => event.kind === 'fitness' && !event.fitness?.byApp);

  const result: DayRecommendations = {
    date,
    plan,
    slots,
    alternatives: [],
    existing: { scheduled, session, event: plan.template && !scheduled ? ownFitnessEvent : undefined },
    status: 'rest',
  };

  if (date < today) {
    result.status = session ? 'done' : 'past';
    return result;
  }

  if (plan.role === 'club') result.status = 'club';

  const needsPlanSession = Boolean(plan.template) && !scheduled && !session && !result.existing.event;
  if (session) result.status = 'done';
  else if (scheduled || result.existing.event) result.status = 'planned';

  if (needsPlanSession && plan.template) {
    const reasons = [
      plan.role === 'quality' ? 'Your quality day in the plan' : 'Your strength + easy day in the plan',
      ...plan.notes.filter((note) => note.rule === 'readiness' || note.rule === 'test-due').map((note) => note.text),
      ...(plan.change && !plan.change.kept ? [changeText(plan.change, date, today)] : []),
    ];
    let options = placePlanSession(inputs, plan.template, slots, dayEvents, reasons);
    if (options.length === 0 && plan.template.plan?.role !== 'readiness-easy') {
      const short =
        plan.role === 'quality'
          ? plan.template.intensity === 'hard' || plan.template.intensity === 'max'
            ? shortQualitySession(plan.season, plan.twoKSplitSec)
            : undefined
          : strengthEasySession(plan.season, plan.cycleWeek, inputs.progression, plan.twoKSplitSec, true);
      if (short) {
        const longest = Math.max(0, ...slots.map((slot) => slot.minutes));
        options = placePlanSession(inputs, short, slots, dayEvents, [
          `Only ${longest} free minutes in your training windows, so this is the shorter version`,
          ...reasons,
        ]);
      }
    }
    const [best, ...rest] = options;
    if (best) {
      result.primary = best;
      result.alternatives = rest
        .filter((option) => option.slot.id !== best.slot.id)
        .slice(0, 2)
        .map((option) => ({ ...option, kind: 'alternative' }));
      // The full session landed outside the preferred part of the day: offer
      // the short version there as well.
      if (best.slot.part !== inputs.prefs.preferredTime && best.template.plan?.role !== 'short') {
        const short =
          plan.role === 'quality' && isHard(plan.template.intensity)
            ? shortQualitySession(plan.season, plan.twoKSplitSec)
            : plan.role === 'strength-easy' && plan.template.plan?.role === 'strength-easy'
              ? strengthEasySession(plan.season, plan.cycleWeek, inputs.progression, plan.twoKSplitSec, true)
              : undefined;
        const preferredSlots = slots.filter((slot) => slot.part === inputs.prefs.preferredTime);
        const option = short ? placePlanSession(inputs, short, preferredSlots, dayEvents, ['Shorter version that fits your preferred time'])[0] : undefined;
        if (option) result.alternatives = [{ ...option, kind: 'alternative' as const }, ...result.alternatives].slice(0, 2);
      }
      result.status = 'todo';
    } else {
      result.status = 'no-time';
      result.message =
        plan.role === 'quality'
          ? 'No free 30 minutes in your training windows today. The plan says: do not move the hard session to Thursday; the hard set waits for next week.'
          : 'No free 30 minutes in your training windows today. Skip it, or do the strength circuit on its own when you have 20 minutes.';
    }
  }

  return result;
}

/** Plan sessions for the rest of the week that still need a time. */
export function weekToSchedule(inputs: RecommendInputs, monday: ISODate): Recommendation[] {
  const today = todayISO(inputs.nowMs);
  const out: Recommendation[] = [];
  for (let index = 0; index < 7; index += 1) {
    const date = addDays(monday, index);
    if (date < today) continue;
    const day = recommendDay(inputs, date);
    if (day.status === 'todo' && day.primary) out.push(day.primary);
  }
  return out;
}
