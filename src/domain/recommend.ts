/**
 * The recommendation engine. For a day it combines:
 * 1. the plan (what the day is for, with the readiness, test and recovery rules),
 * 2. the free slots in the calendar,
 * 3. recent training load and muscle-group recovery,
 * 4. equipment and modality preferences,
 * and returns the best time for the plan session plus a few library picks.
 */
import { addDays, atTime, dateOfMs, minutesOfDay, parseHHMM, todayISO } from './dates';
import { libraryTemplates } from './library';
import { planDay, shortQualitySession, strengthEasySession, type DayPlan, type PlanInputs } from './plan';
import { findFreeSlots, mealTooClose, placeInSlot, type Interval } from './slots';
import type {
  ClassifiedEvent,
  CompletedSession,
  Intensity,
  ISODate,
  MuscleGroup,
  ScheduledWorkout,
  TimeSlot,
  WorkoutTemplate,
} from './types';
import { INTENSITY_ORDER } from './types';

export interface Recommendation {
  id: string;
  date: ISODate;
  template: WorkoutTemplate;
  slot: TimeSlot;
  startMs: number;
  endMs: number;
  kind: 'plan' | 'alternative' | 'suggestion';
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
  suggestions: Recommendation[];
  existing: { scheduled?: ScheduledWorkout; event?: ClassifiedEvent; session?: CompletedSession };
  status: DayStatus;
  /** Plain-language explanation when nothing fits. */
  message?: string;
}

export interface RecommendInputs extends PlanInputs {
  events: readonly ClassifiedEvent[];
  scheduled: readonly ScheduledWorkout[];
  customWorkouts: readonly WorkoutTemplate[];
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

/** Intensity of everything on a day: logged, planned, calendar and plan. */
export function dayIntensity(inputs: RecommendInputs, date: ISODate): Intensity | undefined {
  const levels: Intensity[] = [];
  for (const session of inputs.sessions) if (session.date === date) levels.push(session.intensity);
  for (const item of inputs.scheduled) if (item.date === date && item.status !== 'skipped') levels.push(item.template.intensity);
  for (const event of eventsOn(inputs.events, date)) if (event.fitness && !event.fitness.byApp) levels.push(event.fitness.intensity);
  if (levels.length === 0) return undefined;
  return levels.reduce((max, level) => (INTENSITY_ORDER.indexOf(level) > INTENSITY_ORDER.indexOf(max) ? level : max));
}

/** Muscle groups trained with real load on a day. */
function loadedMuscles(inputs: RecommendInputs, date: ISODate): Set<MuscleGroup> {
  const groups = new Set<MuscleGroup>();
  const add = (template: WorkoutTemplate | undefined) => {
    if (!template || template.modality === 'erg' || INTENSITY_ORDER.indexOf(template.intensity) < 2) return;
    for (const group of template.muscleGroups) groups.add(group);
  };
  for (const item of inputs.scheduled) if (item.date === date && item.status !== 'skipped') add(item.template);
  for (const session of inputs.sessions) {
    if (session.date === date && session.modality === 'calisthenics' && INTENSITY_ORDER.indexOf(session.intensity) >= 2) {
      for (const group of ['chest', 'back', 'shoulders', 'arms', 'legs', 'glutes'] as const) groups.add(group);
    }
  }
  return groups;
}

function modalityMinutes(inputs: RecommendInputs, date: ISODate): Record<string, number> {
  const from = addDays(date, -7);
  const totals: Record<string, number> = { erg: 0, calisthenics: 0, home: 0 };
  for (const session of inputs.sessions) {
    if (session.date >= from && session.date < date) totals[session.modality] = (totals[session.modality] ?? 0) + session.durationMin;
  }
  return totals;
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

interface SuggestionContext {
  allowHard: boolean;
  allowModerate: boolean;
  blockedMuscles: Set<MuscleGroup>;
  balance: Record<string, number>;
  restDay: boolean;
  /** Only recovery and mobility work (next to a plan session or on a club day). */
  recoveryOnly?: boolean;
  /** Longest extra that makes sense on the day. */
  maxMinutes?: number;
}

function suggestionScore(template: WorkoutTemplate, slot: TimeSlot, context: SuggestionContext): number | undefined {
  if (template.durationMin > slot.minutes) return undefined;
  if (context.maxMinutes !== undefined && template.durationMin > context.maxMinutes) return undefined;
  if (context.recoveryOnly && !(template.intensity === 'recovery' || template.focus.includes('mobility') || template.focus.includes('recovery'))) return undefined;
  if (isHard(template.intensity) && !context.allowHard) return undefined;
  if (template.intensity === 'moderate' && !context.allowModerate) return undefined;
  const strengthLoad = template.modality !== 'erg' && INTENSITY_ORDER.indexOf(template.intensity) >= 2;
  if (strengthLoad && template.muscleGroups.some((group) => group !== 'core' && context.blockedMuscles.has(group))) return undefined;
  let score = 50;
  // Use most of the slot without cramming it.
  const ideal = slot.minutes * 0.75;
  score += 20 - Math.min(20, Math.abs(ideal - template.durationMin) / 2);
  // Favour the modality done least this week.
  const least = Object.entries(context.balance).sort((a, b) => a[1] - b[1])[0]?.[0];
  if (least && template.modality === least) score += 8;
  if (context.restDay && (template.intensity === 'recovery' || template.focus.includes('mobility'))) score += 12;
  if (template.source === 'custom') score += 3;
  return score;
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
    suggestions: [],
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
      ...plan.notes.filter((note) => note.rule === 'readiness' || note.rule === 'hard-sunday' || note.rule === 'test-due').map((note) => note.text),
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

  // Library picks for the slots that are left.
  const used = result.primary ? [{ start: result.primary.startMs, end: result.primary.endMs }] : [];
  const openSlots = slots
    .map((slot) => {
      const overlap = used.find((item) => item.start < slot.endMs && item.end > slot.startMs);
      if (!overlap) return slot;
      const before = Math.floor((overlap.start - slot.startMs) / 60_000);
      const after = Math.floor((slot.endMs - overlap.end) / 60_000);
      if (Math.max(before, after) < inputs.prefs.minSlotMin) return undefined;
      return before >= after
        ? { ...slot, endMs: overlap.start, minutes: before }
        : { ...slot, startMs: overlap.end, minutes: after };
    })
    .filter((slot): slot is TimeSlot => Boolean(slot));

  const yesterday = addDays(date, -1);
  const tomorrow = addDays(date, 1);
  const neighbourHard =
    isHard(dayIntensity(inputs, yesterday)) ||
    isHard(dayIntensity(inputs, tomorrow)) ||
    isHard(planDay(inputs, yesterday).template?.intensity) ||
    isHard(planDay(inputs, tomorrow).template?.intensity) ||
    inputs.prefs.plan.clubDays.includes(planDay(inputs, tomorrow).weekday);
  const planActive = inputs.prefs.plan.enabled;
  const restDay = planActive && (plan.role === 'rest' || plan.role === 'walk' || plan.role === 'club');
  const planDayBusy = planActive && Boolean(plan.template);
  const context: SuggestionContext = {
    // With the plan on, hard work only happens in the plan session itself.
    allowHard: !planActive && !neighbourHard && !isHard(dayIntensity(inputs, date)),
    allowModerate: !planActive || (!restDay && !planDayBusy) || plan.role === 'walk',
    blockedMuscles: new Set([...loadedMuscles(inputs, yesterday), ...loadedMuscles(inputs, date)]),
    balance: modalityMinutes(inputs, date),
    restDay,
  };
  if (plan.role === 'club') context.allowModerate = false;
  // Extras stay small: the plan already holds the week's training load.
  if (planActive && (planDayBusy || plan.role === 'club')) {
    context.recoveryOnly = true;
    context.maxMinutes = 20;
  } else if (restDay) {
    context.maxMinutes = 30;
  }

  const pool = [
    ...libraryTemplates(date, plan.cycleWeek, inputs.progression, plan.twoKSplitSec).filter((template) => template.source === 'library' || template.plan?.role === 'walk'),
    ...inputs.customWorkouts,
  ].filter(
    (template) =>
      template.equipment.every((item) => inputs.prefs.equipment.includes(item) || item === 'mat') &&
      template.modalities.every((modality) => modality === 'club' || modality === 'other' || (inputs.prefs.modalities as string[]).includes(modality)),
  );

  const picks: Recommendation[] = [];
  for (const slot of openSlots) {
    for (const template of pool) {
      const score = suggestionScore(template, slot, context);
      if (score === undefined) continue;
      const placed = placeInSlot(slot, template.durationMin, preferredStart(inputs, slot));
      if (!placed) continue;
      const reasons = [`Fits your free ${slot.minutes} minutes`];
      if (restDay) reasons.push(plan.role === 'club' ? 'Club day: keep anything extra easy' : 'Rest day in the plan: keep it easy, it is optional');
      if (planDayBusy) reasons.push('Optional extra next to today’s plan session');
      picks.push({
        id: recommendationId(date, template, placed.start),
        date,
        template,
        slot,
        startMs: placed.start,
        endMs: placed.end,
        kind: 'suggestion',
        score,
        reasons,
        warnings: [],
      });
    }
  }
  const seen = new Set<string>();
  result.suggestions = picks
    .sort((a, b) => b.score - a.score || a.startMs - b.startMs)
    .filter((pick) => (seen.has(pick.template.id) ? false : (seen.add(pick.template.id), true)))
    .slice(0, planDayBusy || restDay ? 2 : 3);

  if (result.status === 'rest' && plan.role === 'rest' && !planActive && result.suggestions.length > 0) result.status = 'todo';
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
