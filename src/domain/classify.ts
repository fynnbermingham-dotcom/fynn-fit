/**
 * Tells workouts apart from other appointments, by keywords (English and
 * Dutch), the user's own tags, events this app created and manual
 * corrections.
 */
import type { CalendarEvent, ClassifiedEvent, EventKind, Intensity, Modality, UserFitnessPreferences } from './types';

function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

const FITNESS_PATTERNS: readonly RegExp[] = [
  /\bwork ?-?outs?\b/,
  /\bgym\b/,
  /\brow(s|ing)?\b/,
  /\broei/,
  /\bergo(meter)?\b/,
  /^erg$/,
  /\berg (session|workout|training|test|row|rowing|piece|intervals?)\b/,
  /\b(on|op) (the|de) erg\b/,
  /\b(run|runs|running|jog|jogging)\b/,
  /\bhardlo/,
  /\bparkrun\b/,
  /\btraining(en)?\b/,
  /\btrainen\b/,
  /\byoga\b/,
  /\bpilates\b/,
  /\bfitness\b/,
  /\bswim(ming)?\b/,
  /\bzwem/,
  /\bcycl(ing|e)\b/,
  /\bfiets(en|tocht)\b/,
  /\bspinning\b/,
  /\bhiit\b/,
  /\bcalisthenics\b/,
  /\bcrossfit\b/,
  /\bkracht/,
  /\bstrength\b/,
  /\bsport(en|school)?\b/,
  /\bbootcamp\b/,
  /\bpadel\b/,
  /\btennis\b/,
  /\bhockey\b/,
  /\bvoetbal\b/,
  /\bboulder/,
  /\bklimmen\b/,
  /\bouting\b/,
  /\bregatta\b/,
  /\bmarathon\b/,
];

const NOT_FITNESS: readonly RegExp[] = [/\bdry run\b/, /\brun[- ]through\b/, /\bfire drill\b/];

const CLUB_PATTERNS: readonly RegExp[] = [/\brow(s|ing)?\b/, /\broei/, /\bouting\b/, /\bregatta\b/, /\bclub\b/, /\bvereniging\b/, /\bscull/];
const ERG_PATTERNS: readonly RegExp[] = [
  /\bergo(meter)?\b/,
  /^erg$/,
  /\berg (session|workout|training|test|row|rowing|piece|intervals?)\b/,
  /\b(on|op) (the|de) erg\b/,
  /\bindoor row/,
];
const RUN_PATTERNS: readonly RegExp[] = [/\b(run|runs|running|jog|jogging)\b/, /\bhardlo/, /\bparkrun\b/];
const STRENGTH_PATTERNS: readonly RegExp[] = [/\bgym\b/, /\bkracht/, /\bstrength\b/, /\bcalisthenics\b/, /\bcrossfit\b/];
const HOME_PATTERNS: readonly RegExp[] = [/\byoga\b/, /\bpilates\b/, /\bmobility\b/, /\bstretch/];
const RACE_PATTERNS: readonly RegExp[] = [/\brace\b/, /\bregatta\b/, /\bwedstrijd/, /\bhead of\b/, /\bhead race\b/, /\btime trial\b/, /\b2k test\b/];
const EASY_PATTERNS: readonly RegExp[] = [/\bouting\b/, /\beasy\b/, /\brustig\b/, /\btoer/];
const MEAL_PATTERNS: readonly RegExp[] = [/\bdinner\b/, /\bdiner\b/, /\bavondeten\b/, /\beten\b/, /\betentje\b/, /\blunch\b/, /\bbrunch\b/, /\brestaurant\b/, /\bbbq\b/, /\bbarbecue\b/];

const any = (patterns: readonly RegExp[], text: string) => patterns.some((pattern) => pattern.test(text));

export function looksLikeFitness(title: string, customKeywords: readonly string[] = []): boolean {
  const text = normalise(title);
  if (any(NOT_FITNESS, text)) return false;
  if (customKeywords.some((keyword) => keyword.trim() && text.includes(normalise(keyword.trim())))) return true;
  return any(FITNESS_PATTERNS, text);
}

export function looksLikeMeal(title: string): boolean {
  return any(MEAL_PATTERNS, normalise(title));
}

export function looksLikeRace(title: string): boolean {
  return any(RACE_PATTERNS, normalise(title));
}

function guessModality(text: string, club: boolean): Modality {
  if (club) return 'club';
  if (any(ERG_PATTERNS, text)) return 'erg';
  if (any(RUN_PATTERNS, text)) return 'run';
  if (any(STRENGTH_PATTERNS, text)) return 'calisthenics';
  if (any(HOME_PATTERNS, text)) return 'home';
  return 'other';
}

function guessIntensity(text: string): Intensity {
  if (any(RACE_PATTERNS, text)) return 'hard';
  if (any(EASY_PATTERNS, text) || any(HOME_PATTERNS, text)) return 'easy';
  return 'moderate';
}

export function classifyEvent(event: CalendarEvent, prefs: Pick<UserFitnessPreferences, 'fitnessKeywords' | 'eventOverrides'>): ClassifiedEvent {
  const override: EventKind | undefined = prefs.eventOverrides[event.id];
  const text = normalise(`${event.title}`);

  if (event.app?.scheduledId || event.app?.templateId) {
    return {
      ...event,
      kind: 'fitness',
      fitness: { modality: event.app.modality ?? 'erg', intensity: event.app.intensity ?? 'moderate', byApp: true },
    };
  }

  // The app's own "log your rowing" reminder is not rowing.
  if (event.app?.logReminder) return { ...event, kind: 'appointment', busy: false };

  const fitness = override ? override === 'fitness' || override === 'club' : looksLikeFitness(event.title, prefs.fitnessKeywords);
  if (fitness) {
    const club = override ? override === 'club' : any(CLUB_PATTERNS, text) && !any(ERG_PATTERNS, text);
    return {
      ...event,
      kind: club ? 'club' : 'fitness',
      fitness: { modality: guessModality(text, club), intensity: guessIntensity(text), byApp: false },
    };
  }
  if (override === 'meal' || (!override && looksLikeMeal(event.title))) return { ...event, kind: 'meal' };
  return { ...event, kind: 'appointment' };
}

export function classifyEvents(
  events: readonly CalendarEvent[],
  prefs: Pick<UserFitnessPreferences, 'fitnessKeywords' | 'eventOverrides'>,
): ClassifiedEvent[] {
  return events.map((event) => classifyEvent(event, prefs)).sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
}
