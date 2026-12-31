/**
 * The daily check: everything that can affect a workout or how you feel, and
 * what each answer does. One tap says all is well; otherwise you tap what is off.
 */
import { addDays } from './dates';
import type { CompletedSession, ISODate, Readiness, ReadinessTag, SoreArea, SoreLevel } from './types';

/**
 * What an answer does to a training day:
 * - stop: no training, and see a doctor (112 when it is severe)
 * - rest: no training
 * - easy: 30 minutes of easy rowing at most
 * - hard-only: no hard erg, and less strength; an easy row stays
 * - small: two of these together make the workout a bit lighter
 * - advice: only a tip
 */
type Effect = 'stop' | 'rest' | 'easy' | 'hard-only' | 'small' | 'advice';

interface TagInfo {
  label: string;
  /** In the summary: "Slept badly, stressed". */
  text: string;
  effect: Effect;
  tip?: string;
}

export const TAGS: Record<ReadinessTag, TagInfo> = {
  poorSleep: { label: 'Slept 6 hours or less', text: 'slept badly', effect: 'hard-only' },
  veryTired: { label: 'Very tired', text: 'very tired', effect: 'hard-only' },
  tired: { label: 'A bit tired', text: 'a bit tired', effect: 'small', tip: 'Start easy and decide after the warm-up.' },
  stress: { label: 'Stressed', text: 'stressed', effect: 'small', tip: 'An easy start often helps.' },
  lowMood: { label: 'Low mood', text: 'low mood', effect: 'advice', tip: 'Go easy on yourself today.' },
  noMotivation: { label: 'No motivation', text: 'no motivation', effect: 'advice', tip: 'Do ten minutes, then decide.' },
  busy: { label: 'Busy day', text: 'busy day', effect: 'advice', tip: 'Short and easy beats nothing.' },
  chestPain: {
    label: 'Chest pain, fainting or breathless at rest',
    text: 'chest pain, fainting or breathless at rest',
    effect: 'stop',
    tip: 'Call 112 now if it is severe, does not go away, or you passed out. Otherwise call your GP today, and do not train until they say it is fine.',
  },
  ill: {
    label: 'Fever, aching all over or chesty cough',
    text: 'ill',
    effect: 'rest',
    tip: 'No training or hard cycling. See your GP if you have a fever or chest symptoms, get worse, or stay ill for over a week.',
  },
  cold: { label: 'Head cold', text: 'head cold', effect: 'easy', tip: 'Stop as soon as it feels worse.' },
  asthma: { label: 'Asthma symptoms', text: 'asthma symptoms', effect: 'rest', tip: 'Use your reliever as prescribed.' },
  pain: { label: 'Pain that is sharp or changes how you move', text: 'sharp pain', effect: 'rest', tip: 'Rest today and see how it is tomorrow.' },
  stomach: { label: 'Vomiting or diarrhoea', text: 'vomiting or diarrhoea', effect: 'rest', tip: 'Rest, and take small sips.' },
  headache: { label: 'Headache', text: 'headache', effect: 'small', tip: 'Drink something first; stop if it gets worse.' },
  hayFever: { label: 'Hay fever', text: 'hay fever', effect: 'advice', tip: 'Close the window and keep your inhaler near.' },
  hot: { label: 'Hot room', text: 'hot room', effect: 'advice', tip: 'Open a window, use a fan and drink.' },
  hungry: { label: 'Ate too little', text: 'ate too little', effect: 'small', tip: 'Eat something small first.' },
  bigMeal: { label: 'Big meal', text: 'big meal', effect: 'advice', tip: 'Wait about two hours before a hard erg.' },
  thirsty: { label: 'Drank too little', text: 'drank too little', effect: 'small', tip: 'Drink a glass of water first.' },
  alcohol: { label: 'Alcohol yesterday', text: 'alcohol yesterday', effect: 'small', tip: 'Drink water and keep it easy if you feel off.' },
};

export const TAG_GROUPS: readonly { title: string; tags: readonly ReadinessTag[] }[] = [
  { title: 'Sleep and head', tags: ['poorSleep', 'veryTired', 'tired', 'stress', 'headache', 'lowMood', 'noMotivation', 'busy'] },
  { title: 'Food, drink and room', tags: ['hungry', 'thirsty', 'alcohol', 'bigMeal', 'hot', 'hayFever'] },
  { title: 'Not well', tags: ['cold', 'asthma', 'stomach', 'pain', 'ill', 'chestPain'] },
];

export const SORE_AREAS: readonly { area: SoreArea; label: string; text: string }[] = [
  { area: 'legs', label: 'Legs', text: 'legs' },
  { area: 'back', label: 'Back', text: 'back' },
  { area: 'arms', label: 'Arms, chest, shoulders', text: 'arms, chest or shoulders' },
  { area: 'core', label: 'Core', text: 'core' },
];

/** The strength exercises that load each part of the body. */
export const LOADS: Record<SoreArea, readonly string[]> = {
  legs: ['split-squat', 'hinge', 'calf-raise', 'db-split-squat', 'rdl'],
  back: ['row', 'row-easy', 'hinge', 'pull-apart', 'rdl', 'db-row', 'db-split-squat'],
  arms: ['db-split-squat', 'push', 'row', 'push-easy', 'push-floor', 'row-easy', 'pull-apart', 'side-plank', 'db-row'],
  core: ['push', 'push-easy', 'push-floor', 'side-plank', 'dead-bug'],
};

export function readinessFor(readiness: readonly Readiness[], date: ISODate): Readiness | undefined {
  return readiness.find((entry) => entry.date === date);
}

/** The first three have had their own field since version 1, and backups hold them that way. */
export function hasTag(entry: Readiness | undefined, tag: ReadinessTag): boolean {
  if (!entry) return false;
  if (tag === 'poorSleep' || tag === 'ill' || tag === 'asthma') return entry[tag] === true;
  return entry.tags?.includes(tag) ?? false;
}

export function withTag(entry: Readiness | undefined, tag: ReadinessTag, on: boolean): Partial<Readiness> {
  if (tag === 'asthma') return { asthma: on, asthmaGone: undefined };
  if (tag === 'ill') return { ill: on, recovered: undefined };
  if (tag === 'poorSleep') return { poorSleep: on };
  const others = (entry?.tags ?? []).filter((item) => item !== tag);
  return { tags: on ? [...others, tag] : others, ...(tag === 'chestPain' || tag === 'stomach' ? { recovered: undefined } : {}) };
}

export function tagsOf(entry: Readiness | undefined): ReadinessTag[] {
  return TAG_GROUPS.flatMap((group) => group.tags).filter((tag) => hasTag(entry, tag));
}

export function soreAreas(entry: Readiness | undefined, level: SoreLevel): SoreArea[] {
  return SORE_AREAS.map((item) => item.area).filter((area) => entry?.sore?.[area] === level);
}

// --- Being ill lasts longer than a day ----------------------------------------

type Illness = 'chestPain' | 'ill' | 'stomach';

/** Days without training after the symptoms are gone, then easy sessions before anything hard. */
const RETURN: Record<Illness, { restDays: number; easySessions: number }> = {
  chestPain: { restDays: 0, easySessions: 0 },
  ill: { restDays: 7, easySessions: 2 },
  stomach: { restDays: 2, easySessions: 1 },
};

export interface Health {
  illness: Illness;
  since: ISODate;
  /** ill: symptoms not over yet. rest: the days after them. easy: the first sessions back. */
  phase: 'ill' | 'rest' | 'easy';
  /** First day on which training is fine again. */
  trainFrom?: ISODate;
  easySessions: number;
}

const illnessOf = (entry: Readiness): Illness | undefined => {
  if (hasTag(entry, 'chestPain')) return 'chestPain';
  if (hasTag(entry, 'ill') || (hasTag(entry, 'cold') && hasTag(entry, 'asthma'))) return 'ill';
  return hasTag(entry, 'stomach') ? 'stomach' : undefined;
};

/** What an illness still means on `date`. It lasts until "symptoms gone" is tapped, however many days that takes. */
export function healthOn(readiness: readonly Readiness[], sessions: readonly CompletedSession[], date: ISODate): Health | undefined {
  // Answers from before the daily check were about one day only.
  const entries = readiness.filter((entry) => entry.checked && entry.date <= date).sort((a, b) => a.date.localeCompare(b.date));
  let state: { illness: Illness; since: ISODate; over?: ISODate; cleared?: boolean } | undefined;
  for (const entry of entries) {
    const illness = illnessOf(entry);
    if (illness) {
      const serious = state && !state.over && (state.illness === 'chestPain' || (state.illness === 'ill' && illness === 'stomach'));
      state = state && !state.over ? { illness: serious ? state.illness : illness, since: state.since } : { illness, since: entry.date };
    }
    if (entry.recovered && state) state = { ...state, over: entry.date, cleared: entry.recovered === 'cleared' };
  }
  if (!state) return undefined;
  const { illness, since } = state;
  const { restDays, easySessions } = RETURN[illness];
  if (!state.over) return { illness, since, phase: 'ill', easySessions };
  const trainFrom = addDays(state.over, state.cleared ? 0 : restDays);
  if (date < trainFrom) return { illness, since, phase: 'rest', trainFrom, easySessions };
  const back = sessions.filter((session) => session.date >= trainFrom && session.date < date).length;
  return back < easySessions ? { illness, since, phase: 'easy', trainFrom, easySessions } : undefined;
}

export type DayLoad = 'rest' | 'easy' | 'lighter' | 'normal';

/** What the answers do to a hard erg, a strength day or an easy row. */
export function dayLoad(entry: Readiness | undefined, kind: 'hard' | 'strength' | 'easy'): DayLoad {
  const tags = tagsOf(entry);
  const has = (tag: ReadinessTag) => tags.includes(tag);
  if (has('chestPain') || has('ill') || has('stomach') || has('pain') || (has('asthma') && (has('cold') || !entry?.asthmaGone))) return 'rest';
  if (has('cold') || has('asthma')) return 'easy';
  const very = soreAreas(entry, 2);
  if (kind !== 'strength' && (very.includes('legs') || very.includes('back'))) return 'easy';
  if (kind === 'easy') return 'normal';
  if (has('poorSleep') || has('veryTired')) return kind === 'hard' ? 'easy' : 'lighter';
  const small = tags.filter((tag) => TAGS[tag].effect === 'small').length + (soreAreas(entry, 1).length ? 1 : 0);
  return small >= 2 ? 'lighter' : 'normal';
}

const list = (words: readonly string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? ''));

export const areaText = (areas: readonly SoreArea[]) => list(areas.map((area) => SORE_AREAS.find((item) => item.area === area)?.text ?? area));

/** "Slept badly, very sore legs", or "All good". Empty before the check is filled in. */
export function checkSummary(entry: Readiness | undefined): string {
  const very = soreAreas(entry, 2);
  const aBit = soreAreas(entry, 1);
  const parts = [
    ...tagsOf(entry).map((tag) => TAGS[tag].text),
    ...(very.length ? [`very sore ${areaText(very)}`] : []),
    ...(aBit.length ? [`a bit sore ${areaText(aBit)}`] : []),
    ...(entry?.note?.trim() ? [entry.note.trim()] : []),
  ].join(', ');
  if (parts) return parts.charAt(0).toUpperCase() + parts.slice(1);
  return entry?.checked ? 'All good' : '';
}

const daysWith = (readiness: readonly Readiness[], tag: ReadinessTag, date: ISODate, days: number): number =>
  readiness.filter((entry) => entry.date > addDays(date, -days) && entry.date <= date && hasTag(entry, tag)).length;

/** Tips for the answers of `date`, the most serious first. */
export function checkTips(readiness: readonly Readiness[], date: ISODate): string[] {
  const entry = readinessFor(readiness, date);
  const order: Effect[] = ['stop', 'rest', 'easy', 'hard-only', 'small', 'advice'];
  const tips = tagsOf(entry)
    .sort((a, b) => order.indexOf(TAGS[a].effect) - order.indexOf(TAGS[b].effect))
    .flatMap((tag) => {
      if (tag === 'asthma' && !entry?.asthmaGone) return 'Use your reliever as prescribed. If the symptoms do not go away completely, rest and call your GP today.';
      if (tag === 'pain' && lastChecksWith(readiness, 'pain', date) >= 3) return 'This is the third check in a row with pain: see your GP or a physio.';
      if (tag === 'lowMood' && daysWith(readiness, 'lowMood', date, 14) >= 8) return 'Your mood has been low on most days for two weeks. Talk to someone you trust or your GP.';
      return TAGS[tag].tip ?? [];
    });
  if (hasTag(entry, 'asthma') && daysWith(readiness, 'asthma', date, 7) > 2) tips.unshift('You had asthma symptoms more than twice this week. Make an appointment with your GP.');
  if (soreAreas(entry, 2).includes('arms')) tips.push('Row easy if pulling hurts.');
  else if (soreAreas(entry, 1).length) tips.push('Warm up five minutes longer.');
  return tips.slice(0, 3);
}

/** How many of the latest checks in a row had this answer. */
function lastChecksWith(readiness: readonly Readiness[], tag: ReadinessTag, date: ISODate): number {
  const checks = readiness.filter((entry) => entry.date <= date && entry.checked).sort((a, b) => b.date.localeCompare(a.date));
  const end = checks.findIndex((entry) => !hasTag(entry, tag));
  return end === -1 ? checks.length : end;
}
