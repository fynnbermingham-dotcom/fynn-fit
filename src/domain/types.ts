/**
 * The data model of Hoes!. Everything the app stores or exchanges with a
 * calendar is described here; screens and services only use these types.
 */

/** A calendar day in local time, `YYYY-MM-DD`. */
export type ISODate = string;
/** An ISO 8601 timestamp, for audit fields. */
export type ISODateTime = string;
/** Monday = 1 … Sunday = 7 (ISO weekday). */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/**
 * How a workout is done. `club` is a session at the rowing club; `run` is a
 * run, logged as an extra outside the plan; `other` is any other sport.
 */
export type Modality = 'erg' | 'calisthenics' | 'home' | 'club' | 'run' | 'other';
/** The modalities the library and the recommender work with. */
export const LIBRARY_MODALITIES = ['erg', 'calisthenics', 'home'] as const;
export type LibraryModality = (typeof LIBRARY_MODALITIES)[number];

export type Intensity = 'recovery' | 'easy' | 'moderate' | 'hard' | 'max';
export const INTENSITY_ORDER: readonly Intensity[] = ['recovery', 'easy', 'moderate', 'hard', 'max'];

/** Erg pace zones, all derived from the 2k split. */
export type PaceZone = 'zone2' | 'steady' | 'threshold' | 'vo2' | 'race';

export type Focus =
  | 'aerobic'
  | 'threshold'
  | 'vo2'
  | 'race-pace'
  | 'sprint'
  | 'strength'
  | 'push'
  | 'pull'
  | 'legs'
  | 'core'
  | 'mobility'
  | 'full-body'
  | 'recovery'
  | 'test';

export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'legs' | 'glutes';

export type Equipment = 'erg' | 'mat' | 'bands' | 'chair' | 'table' | 'pullup-bar' | 'dumbbells' | 'kettlebell';

export type Season = 'winter' | 'preseason' | 'summer';
export type CycleWeek = 1 | 2 | 3 | 4;

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------

export interface StepTarget {
  zone?: PaceZone;
  /** Stroke rate range in strokes per minute. */
  rate?: readonly [number, number];
  /** Plain words, such as "easy, can talk in full sentences". */
  feel?: string;
  /** Offset from the zone pace, seconds per 500 m (for "2k +3 s"). */
  paceOffsetSec?: number;
}

export type StepKind = 'warmup' | 'work' | 'rest' | 'cooldown' | 'exercise' | 'test';

export interface WorkoutStep {
  id: string;
  kind: StepKind;
  label: string;
  /** A timed step. */
  durationSec?: number;
  /** A distance step on the erg. */
  distanceM?: number;
  /** A rep target such as "15-20" or "10". */
  reps?: string;
  /** A hold in seconds (planks). */
  holdSec?: number;
  /** Reps or holds are per side or per leg. */
  perSide?: boolean;
  /** The progression ladder this exercise belongs to. */
  exerciseId?: string;
  target?: StepTarget;
  cue?: string;
  /** Short surges inside the step, for example 3 × 20 s in a warm-up. */
  surges?: { count: number; seconds: number };
}

export interface WorkoutBlock {
  id: string;
  title: string;
  /** How often the steps repeat (rounds or sets). */
  rounds: number;
  /** Rest after each round except the last, in seconds. */
  restBetweenRoundsSec?: number;
  steps: WorkoutStep[];
}

export type TemplateSource = 'plan' | 'library' | 'custom';

/** What a plan session is for. */
export type PlanRole = 'quality' | 'strength-easy' | 'test' | 'readiness-easy' | 'easy' | 'walk' | 'mobility' | 'short';

export interface WorkoutTemplate {
  id: string;
  title: string;
  /** One line, such as "3 × 8′ threshold, 2′ rest". */
  summary: string;
  description?: string;
  /** Main modality, used for the badge colour. */
  modality: Modality;
  /** Every modality in the session, main one first. */
  modalities: Modality[];
  durationMin: number;
  intensity: Intensity;
  focus: Focus[];
  muscleGroups: MuscleGroup[];
  equipment: Equipment[];
  blocks: WorkoutBlock[];
  source: TemplateSource;
  plan?: { role: PlanRole; season?: Season; cycleWeek?: CycleWeek; light?: boolean; /** Changed because of recent rows. */ change?: 'shorter' | 'light'; /** Changed by the daily check, so it says nothing about fitness. */ byCheck?: boolean };
  createdAt?: ISODateTime;
  updatedAt?: ISODateTime;
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

export type CalendarSource = 'google' | 'demo';

export interface CalendarInfo {
  id: string;
  name: string;
  primary: boolean;
  /** `owner` and `writer` can receive new events. */
  accessRole: 'owner' | 'writer' | 'reader' | 'freeBusyReader';
  color?: string;
}

/** Fields Hoes! stores on the events it creates. */
export interface AppEventInfo {
  scheduledId?: string;
  templateId?: string;
  modality?: Modality;
  intensity?: Intensity;
  done?: boolean;
  kcal?: number;
  /** Set on the weekly "log your rowing" reminder: the weekday it belongs to. */
  logReminder?: Weekday;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  source: CalendarSource;
  title: string;
  description?: string;
  location?: string;
  /** Start and end as epoch milliseconds. All-day events run from local midnight to local midnight. */
  startMs: number;
  endMs: number;
  allDay: boolean;
  /** False for events marked "free" (transparent) or declined. */
  busy: boolean;
  htmlLink?: string;
  recurring?: boolean;
  /** The id of the whole series, for one event of a recurring series. */
  seriesId?: string;
  app?: AppEventInfo;
}

/** What an event means for training. */
export type EventKind = 'appointment' | 'fitness' | 'club' | 'meal';

export interface ClassifiedEvent extends CalendarEvent {
  kind: EventKind;
  /** For fitness and club events. */
  fitness?: { modality: Modality; intensity: Intensity; byApp: boolean };
}

export type DayPart = 'morning' | 'midday' | 'evening';
export type SlotBucket = 20 | 30 | 45 | 60;

/** A free stretch of time inside a training window. */
export interface TimeSlot {
  id: string;
  date: ISODate;
  startMs: number;
  endMs: number;
  minutes: number;
  part: DayPart;
  /** The largest standard length that fits: 20, 30, 45 or 60 minutes. */
  bucket: SlotBucket;
}

// ---------------------------------------------------------------------------
// Planning and logging
// ---------------------------------------------------------------------------

export type ScheduledStatus = 'planned' | 'done' | 'skipped';

export interface CalendarLink {
  source: CalendarSource;
  calendarId: string;
  eventId: string;
  htmlLink?: string;
}

export interface ScheduledWorkout {
  id: string;
  /** A snapshot of the workout as planned, with paces filled in. */
  template: WorkoutTemplate;
  date: ISODate;
  startMs: number;
  endMs: number;
  status: ScheduledStatus;
  /** Minutes before the start, or null for no reminder. */
  reminderMin: number | null;
  calendar?: CalendarLink;
  sessionId?: string;
  /** The workout changed while the calendar could not be reached: its event still shows the old one. */
  eventStale?: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** Why a row ended early. */
export type StopReason = 'time' | 'hard' | 'unwell';

export interface ErgResult {
  meters?: number;
  timeSec?: number;
  /** Average split, seconds per 500 m. */
  splitSec?: number;
  /** Average stroke rate. */
  rate?: number;
  watts?: number;
  /** Average split of the hard pieces only, without the rest in between. */
  hardSplitSec?: number;
  piecesDone?: number;
  stop?: StopReason;
}

/** What the plan asked for, kept with the session so later changes to the plan do not alter the comparison. */
export interface PlannedWork {
  type: 'easy' | 'threshold' | 'vo2' | 'race';
  /** The planned range, seconds per 500 m. */
  fast: number;
  slow: number;
  pieces: number;
  pieceSec?: number;
  pieceMeters?: number;
  /** False when the row says nothing about fitness, such as in a light week. */
  counts: boolean;
  /** It was already shortened because of earlier rows. */
  shortened?: boolean;
}

/** A run, typed in afterwards. Pace is derived, never stored. */
export interface RunResult {
  meters?: number;
  timeSec?: number;
}

export interface ExerciseResult {
  exerciseId: string;
  name: string;
  level: number;
  /** Reps, or seconds for holds, for each round. */
  rounds: number[];
  /** The target as shown, such as "15-20". */
  target: string;
  topOfRange: boolean;
  /** With dumbbells, in each hand where two are used. */
  weightKg?: number;
}

/** How hard a session really felt. */
export type Feel = 'easy' | 'moderate' | 'hard' | 'race';

export type TestKind = '2k' | '30min';

export interface CompletedSession {
  id: string;
  date: ISODate;
  startedAtMs: number;
  durationMin: number;
  title: string;
  modality: Modality;
  modalities: Modality[];
  intensity: Intensity;
  feel?: Feel;
  /** Rate of perceived exertion, 1–10. */
  rpe?: number;
  notes?: string;
  templateId?: string;
  scheduledId?: string;
  planRole?: PlanRole;
  plan?: PlannedWork;
  erg?: ErgResult;
  run?: RunResult;
  exercises?: ExerciseResult[];
  test?: { kind: TestKind; timeSec: number; meters: number };
  club?: ClubFeedback;
  /** Estimated energy use, for sharing with a nutrition tracker. */
  kcal: number;
  source: 'timer' | 'manual' | 'check-in';
  /** Sample data from the welcome screen. */
  demo?: boolean;
  createdAt: ISODateTime;
}

export interface TestResult {
  id: string;
  date: ISODate;
  kind: TestKind;
  timeSec: number;
  meters: number;
  /** The 2k split this result stands for, seconds per 500 m. Pace zones come from it. */
  twoKSplitSec: number;
  sessionId?: string;
  demo?: boolean;
  /** When it was entered. Missing on the starting value and on results from before version 2. */
  createdAt?: string;
}

export interface Readiness {
  date: ISODate;
  poorSleep: boolean;
  ill: boolean;
  asthma: boolean;
  /** Everything else that was off that day. */
  tags?: ReadinessTag[];
  /** Muscle soreness per part of the body: 1 is a bit, 2 is very sore. */
  sore?: Partial<Record<SoreArea, SoreLevel>>;
  note?: string;
  /** Asthma symptoms went away completely after the reliever. */
  asthmaGone?: boolean;
  /** Tapped when an illness is over, or when a GP said that training is fine again. */
  recovered?: 'gone' | 'cleared';
  /** The daily check was answered, also when all was good. */
  checked?: boolean;
  /** No club rowing on this club day. */
  noClub?: boolean;
  /** The shorter, slightly faster home erg instead of the long easy one. */
  shortErg?: boolean;
  /** Two hours in the evening instead of the normal strength day. */
  longEvening?: boolean;
  updatedAt: ISODateTime;
}

export type ReadinessTag =
  | 'poorSleep'
  | 'veryTired'
  | 'tired'
  | 'stress'
  | 'lowMood'
  | 'noMotivation'
  | 'busy'
  | 'ill'
  | 'chestPain'
  | 'cold'
  | 'asthma'
  | 'pain'
  | 'headache'
  | 'stomach'
  | 'hayFever'
  | 'hot'
  | 'hungry'
  | 'bigMeal'
  | 'thirsty'
  | 'alcohol';

export type SoreArea = 'legs' | 'back' | 'arms' | 'core';
export type SoreLevel = 1 | 2;

export type ClubPart = 'water' | 'erg' | 'strength' | 'yoga' | 'technique' | 'steady' | 'intervals' | 'race';

/** What a club session was like. */
export interface ClubFeedback {
  parts?: ClubPart[];
  went?: 'good' | 'okay' | 'bad';
}

/** Current level on each strength progression ladder, or the weight in kg of an exercise with dumbbells. */
export type Progression = Record<string, number>;

export interface TimeWindow {
  enabled: boolean;
  /** `HH:MM`, local time. */
  start: string;
  end: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface LogReminderEvent {
  calendarId: string;
  eventId: string;
  /** `HH:MM`, local time. */
  time: string;
}

export interface CalendarPreferences {
  mode: CalendarSource;
  /** OAuth client ID from Google Cloud, pasted in Settings. */
  clientId: string;
  /** The Google account last used, for silent sign-in. */
  accountHint: string;
  readCalendarIds: string[];
  writeCalendarId: string;
  /** Default reminder in minutes, or null for none. */
  reminderMin: number | null;
  /** Update the calendar event when a workout is logged as done. */
  markDone: boolean;
  /** Start event titles with an emoji for the modality. */
  emojiTitles: boolean;
  /** Put a weekly reminder in Google Calendar to log club rowing, right after it ends. */
  logReminder: boolean;
  /** The reminder series made so far, by weekday. */
  logReminderEvents: Partial<Record<Weekday, LogReminderEvent>>;
}

/** A change the app made because rows kept going the same way. */
export interface PlanChange {
  id: string;
  at: ISODateTime;
  date: ISODate;
  /** Seconds per 500 m added to every pace. */
  pace: -1 | 0 | 1;
  /** The next hard erg gets shorter. */
  shorter: boolean;
  suggest?: 'easy-week';
  /** The person kept the original. */
  undone?: boolean;
}

export interface PlanAdaptation {
  changes: PlanChange[];
  /** Days on which the original workout stays, by choice. */
  keep: ISODate[];
}

export interface UserFitnessPreferences {
  version: 1;
  onboarded: boolean;
  athlete: {
    weightKg: number;
    heightCm: number;
    maxPullUps?: number;
    maxPushUps?: number;
    asthma: boolean;
  };
  plan: {
    /** Follow the periodized hard/easy plan. Off: library suggestions only. */
    enabled: boolean;
    /** Monday of week 1 of the 4-week cycle. */
    cycleStart: ISODate;
    qualityDay: Weekday;
    strengthDay: Weekday;
    clubDays: Weekday[];
    testKind: TestKind;
    /** Strength training may push, pull, lean and carry. Off: legs and core only. */
    shoulderWork: boolean;
  };
  /** How the plan follows what was really rowed. */
  adapt: PlanAdaptation;
  windows: { weekdayMorning: TimeWindow; weekdayEvening: TimeWindow; weekend: TimeWindow };
  preferredTime: 'morning' | 'evening';
  preferredMorningStart: string;
  preferredEveningStart: string;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  minSlotMin: number;
  /** Minutes to leave between a meal and a hard session. */
  mealGapMin: number;
  equipment: Equipment[];
  modalities: LibraryModality[];
  /** Extra words that mark an event as a workout. */
  fitnessKeywords: string[];
  /** Manual corrections, by event id. */
  eventOverrides: Record<string, EventKind>;
  calendar: CalendarPreferences;
  sound: boolean;
  haptics: boolean;
  theme: ThemePreference;
}
