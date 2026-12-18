/**
 * The built-in workout library: ergometer, calisthenics and home sessions.
 * The plan's own sessions are added with the athlete's current paces and
 * strength levels by `libraryTemplates`.
 */
import {
  qualitySession,
  readinessEasySession,
  seasonFor,
  strengthEasySession,
  testSession,
  walkSession,
} from './plan';
import {
  buildTemplate,
  coolDown,
  hardWarmup,
  hold,
  reps,
  rest,
  row,
  rowDistance,
  rowSeconds,
  timed,
  DEFAULT_TWO_K_SPLIT,
  type TemplateDef,
} from './workout';
import type { CycleWeek, ISODate, Progression, WorkoutTemplate } from './types';

const ERG: TemplateDef[] = [
  {
    id: 'erg-easy-20',
    title: 'Easy row',
    summary: '20′ zone 2, rate 18–20',
    modality: 'erg',
    intensity: 'easy',
    focus: ['aerobic', 'recovery'],
    muscleGroups: ['legs', 'back'],
    blocks: [{ title: 'Easy row', steps: [row(20, 'zone2', [18, 20], 'Zone 2 row')] }],
  },
  {
    id: 'erg-steady-30',
    title: 'Steady state',
    summary: '30′ zone 2 with a rate change every 10′',
    modality: 'erg',
    intensity: 'easy',
    focus: ['aerobic'],
    muscleGroups: ['legs', 'back'],
    blocks: [
      {
        title: 'Steady state',
        steps: [row(10, 'zone2', [18, 18], 'Rate 18'), row(10, 'zone2', [20, 20], 'Rate 20'), row(10, 'zone2', [18, 18], 'Rate 18')],
      },
    ],
  },
  {
    id: 'erg-steady-45',
    title: 'Long steady',
    summary: '45′ zone 2, rate 18–20',
    modality: 'erg',
    intensity: 'easy',
    focus: ['aerobic'],
    muscleGroups: ['legs', 'back'],
    blocks: [{ title: 'Steady state', steps: [row(45, 'zone2', [18, 20], 'Zone 2 row')] }],
  },
  {
    id: 'erg-steady-60',
    title: 'Endurance hour',
    summary: '3 × 20′ zone 2 at rate 18, 20, 22',
    modality: 'erg',
    intensity: 'easy',
    focus: ['aerobic'],
    muscleGroups: ['legs', 'back'],
    blocks: [
      {
        title: 'Steady state',
        steps: [row(20, 'zone2', [18, 18], 'Rate 18'), row(20, 'zone2', [20, 20], 'Rate 20'), row(20, 'zone2', [22, 22], 'Rate 22')],
      },
    ],
  },
  {
    id: 'erg-rate-ladder',
    title: 'Rate ladder',
    summary: '4 × 5′ climbing the rate: 18, 20, 22, 24',
    description: 'Keep the power steady while the rate climbs; it trains a smooth, connected stroke.',
    modality: 'erg',
    intensity: 'moderate',
    focus: ['aerobic', 'threshold'],
    muscleGroups: ['legs', 'back'],
    blocks: [
      { title: 'Warm-up', steps: [row(8, 'zone2', [18, 20], 'Easy row', 'warmup')] },
      {
        title: 'Ladder',
        steps: [
          row(5, 'zone2', [18, 18], 'Rate 18'),
          row(5, 'zone2', [20, 20], 'Rate 20'),
          row(5, 'threshold', [22, 22], 'Rate 22'),
          row(5, 'threshold', [24, 24], 'Rate 24'),
        ],
      },
      coolDown(4),
    ],
  },
  {
    id: 'erg-power-tens',
    title: 'Power tens',
    summary: '25′ easy with 10 × 10 hard strokes',
    description: 'Sharp leg drive for 10 strokes every 2 minutes; everything else stays easy.',
    modality: 'erg',
    intensity: 'moderate',
    focus: ['aerobic', 'sprint'],
    muscleGroups: ['legs', 'back'],
    blocks: [
      { title: 'Warm-up', steps: [row(5, 'zone2', [18, 20], 'Easy row', 'warmup')] },
      { title: 'Power tens', rounds: 10, steps: [rowSeconds(20, 'race', [26, 30], '10 hard strokes'), rowSeconds(100, 'zone2', [18, 20], 'Easy')] },
      coolDown(3),
    ],
  },
  {
    id: 'erg-threshold-2x10',
    title: 'Threshold express',
    summary: '2 × 10′ threshold, 2′ rest',
    modality: 'erg',
    intensity: 'hard',
    focus: ['threshold'],
    muscleGroups: ['legs', 'back', 'core'],
    blocks: [...hardWarmup(), { title: 'Main set', rounds: 2, restBetweenRoundsSec: 120, steps: [row(10, 'threshold', [22, 24], 'Threshold')] }, coolDown(4)],
  },
  {
    id: 'erg-500-repeats',
    title: '500 m repeats',
    summary: '6 × 500 m race pace, 2′ rest',
    modality: 'erg',
    intensity: 'hard',
    focus: ['race-pace', 'vo2'],
    muscleGroups: ['legs', 'back', 'core'],
    blocks: [...hardWarmup(), { title: 'Main set', rounds: 6, restBetweenRoundsSec: 120, steps: [rowDistance(500, 'race', [30, 34], '500 m')] }, coolDown(5)],
  },
  {
    id: 'erg-pyramid',
    title: 'Pyramid',
    summary: '1-2-3-4-3-2-1′ hard, 1′ easy between',
    modality: 'erg',
    intensity: 'hard',
    focus: ['vo2', 'threshold'],
    muscleGroups: ['legs', 'back', 'core'],
    blocks: [
      ...hardWarmup(),
      {
        title: 'Pyramid',
        steps: [
          row(1, 'vo2', [26, 28], '1′ hard'),
          rest(60),
          row(2, 'vo2', [26, 28], '2′ hard'),
          rest(60),
          row(3, 'threshold', [24, 26], '3′ hard'),
          rest(60),
          row(4, 'threshold', [24, 26], '4′ hard'),
          rest(60),
          row(3, 'threshold', [24, 26], '3′ hard'),
          rest(60),
          row(2, 'vo2', [26, 28], '2′ hard'),
          rest(60),
          row(1, 'vo2', [26, 28], '1′ hard'),
        ],
      },
      coolDown(5),
    ],
  },
  {
    id: 'erg-tabata',
    title: 'Erg Tabata',
    summary: '8 × 20″ all out, 10″ easy',
    description: 'Very hard. Only on a fresh day, never the day before or after another hard session.',
    modality: 'erg',
    intensity: 'max',
    focus: ['sprint', 'vo2'],
    muscleGroups: ['legs', 'back', 'core'],
    blocks: [
      ...hardWarmup(),
      { title: 'Tabata', rounds: 8, steps: [rowSeconds(20, 'race', [32, 36], 'All out'), rowSeconds(10, undefined, undefined, 'Easy', 'rest')] },
      coolDown(5),
    ],
  },
];

const CALISTHENICS: TemplateDef[] = [
  {
    id: 'cal-push-pull-core',
    title: 'Push, pull & core',
    summary: '3 rounds: push-ups, rows, pike push-ups, hollow hold',
    modality: 'calisthenics',
    intensity: 'moderate',
    focus: ['strength', 'push', 'pull', 'core'],
    muscleGroups: ['chest', 'back', 'shoulders', 'arms', 'core'],
    equipment: ['mat', 'bands'],
    blocks: [
      { title: 'Warm-up', steps: [timed('Arm circles and cat-cow', 120, 'warmup'), timed('Band pull-aparts, easy', 60, 'warmup')] },
      {
        title: 'Circuit',
        rounds: 3,
        restBetweenRoundsSec: 90,
        steps: [
          reps('Push-ups', '12-20', 'Stop 2 reps before failure.'),
          reps('Band rows', '12-15', 'Squeeze the shoulder blades.'),
          reps('Pike push-ups', '8-12', 'Hips high; head towards the floor between the hands.'),
          reps('Band face pulls', '15', 'Pull to the forehead, elbows high.'),
          hold('Hollow hold', 30, 'Lower back pressed to the floor.'),
        ],
      },
    ],
  },
  {
    id: 'cal-legs',
    title: 'Legs & glutes',
    summary: '3 rounds: split squats, bridges, lunges, wall sit',
    modality: 'calisthenics',
    intensity: 'moderate',
    focus: ['strength', 'legs'],
    muscleGroups: ['legs', 'glutes', 'core'],
    equipment: ['mat', 'chair'],
    blocks: [
      { title: 'Warm-up', steps: [timed('Leg swings and bodyweight squats', 180, 'warmup')] },
      {
        title: 'Circuit',
        rounds: 3,
        restBetweenRoundsSec: 90,
        steps: [
          reps('Rear-foot-elevated split squats', '8-12', 'Rear foot on a chair.', true),
          reps('Single-leg glute bridges', '10-12', 'Drive through the heel; pause at the top.', true),
          reps('Lateral lunges', '8-10', 'Sit back into the hip.', true),
          hold('Wall sit', 45, 'Thighs parallel to the floor.'),
          reps('Calf raises', '15-20', 'Slow on the way down.'),
        ],
      },
    ],
  },
  {
    id: 'cal-express-emom',
    title: 'Full-body express',
    summary: '20′ EMOM: push-ups, squats, band rows, plank',
    description: 'Every minute on the minute: do the reps, rest for what is left of the minute.',
    modality: 'calisthenics',
    intensity: 'moderate',
    focus: ['strength', 'full-body'],
    muscleGroups: ['chest', 'back', 'legs', 'core'],
    equipment: ['mat', 'bands'],
    blocks: [
      {
        title: 'EMOM',
        rounds: 5,
        steps: [
          timed('12 push-ups', 60, 'work', 'Rest for the rest of the minute.'),
          timed('20 squats', 60, 'work', 'Full depth, chest up.'),
          timed('15 band rows', 60, 'work', 'Squeeze and hold 1 s.'),
          timed('Plank 40″', 60, 'work', 'Ribs down, glutes tight.'),
        ],
      },
    ],
  },
  {
    id: 'cal-push-strength',
    title: 'Push strength',
    summary: '3 rounds: feet-raised, diamond and pike push-ups, chair dips',
    modality: 'calisthenics',
    intensity: 'moderate',
    focus: ['strength', 'push'],
    muscleGroups: ['chest', 'shoulders', 'arms'],
    equipment: ['mat', 'chair'],
    blocks: [
      { title: 'Warm-up', steps: [timed('Arm circles, scapula push-ups', 120, 'warmup')] },
      {
        title: 'Circuit',
        rounds: 3,
        restBetweenRoundsSec: 90,
        steps: [
          reps('Feet-raised push-ups', '10-15', 'Feet on a chair.'),
          reps('Chair dips', '10-15', 'Shoulders down, elbows back.'),
          reps('Pike push-ups', '8-12'),
          reps('Diamond push-ups', '8-12', 'Hands close together under the chest.'),
        ],
      },
    ],
  },
  {
    id: 'cal-pullup-practice',
    title: 'Pull-up practice',
    summary: '5 × submaximal pull-ups + negatives',
    description: 'Needs a pull-up bar. Sets of about half your maximum keep it fresh.',
    modality: 'calisthenics',
    intensity: 'moderate',
    focus: ['strength', 'pull'],
    muscleGroups: ['back', 'arms', 'core'],
    equipment: ['pullup-bar'],
    blocks: [
      { title: 'Warm-up', steps: [timed('Dead hang and scapula pulls', 120, 'warmup')] },
      { title: 'Pull-ups', rounds: 5, restBetweenRoundsSec: 120, steps: [reps('Pull-ups', '4-6', 'Half your max; full range.')] },
      { title: 'Negatives', rounds: 3, restBetweenRoundsSec: 60, steps: [reps('Slow negatives', '3', '5 seconds down.')] },
    ],
  },
  {
    id: 'cal-core-10',
    title: 'Core finisher',
    summary: '2 rounds: hollow hold, dead bugs, side plank, bird dogs',
    modality: 'calisthenics',
    intensity: 'easy',
    focus: ['core'],
    muscleGroups: ['core'],
    equipment: ['mat'],
    blocks: [
      {
        title: 'Core',
        rounds: 2,
        restBetweenRoundsSec: 45,
        steps: [
          hold('Hollow hold', 30),
          reps('Dead bugs', '10', 'Slow; lower back stays down.', true),
          hold('Side plank', 30, undefined, true),
          reps('Bird dogs', '8', 'Reach long; hold 2 s.', true),
        ],
      },
    ],
  },
];

const HOME: TemplateDef[] = [
  {
    id: 'home-conditioning-20',
    title: 'Conditioning circuit',
    summary: '4 rounds of 40″ on, 20″ off',
    description: 'Hard. Not on the day before or after another hard session.',
    modality: 'home',
    intensity: 'hard',
    focus: ['full-body', 'vo2'],
    muscleGroups: ['legs', 'chest', 'core'],
    equipment: ['mat'],
    blocks: [
      { title: 'Warm-up', steps: [timed('March, arm swings, easy squats', 180, 'warmup')] },
      {
        title: 'Circuit',
        rounds: 4,
        steps: [
          timed('Squat jumps', 40),
          timed('Rest', 20, 'rest'),
          timed('Mountain climbers', 40),
          timed('Rest', 20, 'rest'),
          timed('Reverse lunges', 40),
          timed('Rest', 20, 'rest'),
          timed('Burpees (step back if needed)', 40),
          timed('Rest', 20, 'rest'),
        ],
      },
      { title: 'Cool-down', steps: [timed('Walk and breathe slowly', 60, 'cooldown')] },
    ],
  },
  {
    id: 'home-mobility-15',
    title: 'Mobility flow',
    summary: '15′ for hips, hamstrings and upper back',
    modality: 'home',
    intensity: 'recovery',
    focus: ['mobility', 'recovery'],
    muscleGroups: [],
    equipment: ['mat'],
    blocks: [
      {
        title: 'Flow',
        steps: [
          timed('Cat-cow', 90, 'work', 'Move with the breath.'),
          timed('World’s greatest stretch, left', 90),
          timed('World’s greatest stretch, right', 90),
          timed('Thoracic rotations', 120, 'work', 'On all fours, hand behind the head.'),
          timed('Hip flexor stretch, left', 60),
          timed('Hip flexor stretch, right', 60),
          timed('Hamstring stretch', 120),
          timed('Child’s pose', 120, 'cooldown', 'Slow breathing through the nose.'),
          timed('Pigeon or figure-4 stretch', 120, 'cooldown'),
        ],
      },
    ],
  },
  {
    id: 'home-yoga-rowers',
    title: 'Yoga for rowers',
    summary: '20′ of hips, hamstrings and lower back',
    modality: 'home',
    intensity: 'recovery',
    focus: ['mobility', 'recovery'],
    muscleGroups: [],
    equipment: ['mat'],
    blocks: [
      {
        title: 'Yoga',
        steps: [
          timed('Downward dog', 120),
          timed('Low lunge, left', 90),
          timed('Low lunge, right', 90),
          timed('Pyramid pose', 120),
          timed('Seated forward fold', 120),
          timed('Supine twist, left', 90),
          timed('Supine twist, right', 90),
          timed('Happy baby', 90),
          timed('Legs up the wall', 180, 'cooldown'),
          timed('Rest on your back', 120, 'cooldown'),
        ],
      },
    ],
  },
  {
    id: 'home-shoulders-10',
    title: 'Shoulder health',
    summary: '10′ band work for strong, healthy shoulders',
    modality: 'home',
    intensity: 'easy',
    focus: ['mobility', 'pull'],
    muscleGroups: ['shoulders', 'back'],
    equipment: ['bands'],
    blocks: [
      {
        title: 'Bands',
        rounds: 2,
        restBetweenRoundsSec: 30,
        steps: [
          reps('Band pull-aparts', '15'),
          reps('External rotations', '12', 'Elbow at your side.', true),
          reps('Face pulls', '15'),
          reps('Y-raises', '10', 'Thumbs up, slow.'),
        ],
      },
    ],
  },
  {
    id: 'home-core-breathing',
    title: 'Core & breathing',
    summary: '12′ of core work with relaxed breathing',
    description: 'Calm nasal breathing between exercises; good on a rest day.',
    modality: 'home',
    intensity: 'easy',
    focus: ['core', 'recovery'],
    muscleGroups: ['core'],
    equipment: ['mat'],
    blocks: [
      { title: 'Breathing', steps: [timed('Belly breathing on your back', 120, 'warmup', 'In through the nose for 4, out for 6.')] },
      {
        title: 'Core',
        rounds: 2,
        restBetweenRoundsSec: 30,
        steps: [reps('Dead bugs', '8', undefined, true), hold('Front plank', 40), reps('Bird dogs', '8', undefined, true), reps('Glute bridges', '15')],
      },
    ],
  },
  {
    id: 'home-recovery-stretch',
    title: 'Active recovery',
    summary: '20′ easy movement and stretching',
    modality: 'home',
    intensity: 'recovery',
    focus: ['recovery', 'mobility'],
    muscleGroups: [],
    equipment: ['mat'],
    blocks: [
      {
        title: 'Recovery',
        steps: [
          timed('Easy marching on the spot', 180, 'warmup'),
          timed('Leg swings', 120),
          timed('Hip circles', 60),
          timed('Quad stretch', 120),
          timed('Hamstring stretch', 120),
          timed('Chest opener at a doorway', 120),
          timed('Child’s pose', 120),
          timed('Box breathing', 240, 'cooldown', 'In 4, hold 4, out 4, hold 4.'),
        ],
      },
    ],
  },
];

/** Library templates, built once with the default split. */
const STATIC_TEMPLATES: readonly TemplateDef[] = [...ERG, ...CALISTHENICS, ...HOME];

/**
 * Every template the library shows, including the plan's sessions with the
 * athlete's current paces and strength levels.
 */
export function libraryTemplates(
  date: ISODate,
  cycleWeek: CycleWeek,
  progression: Progression,
  split = DEFAULT_TWO_K_SPLIT,
): WorkoutTemplate[] {
  const season = seasonFor(date);
  const plan = [
    qualitySession(season, cycleWeek === 4 ? 1 : cycleWeek, split),
    strengthEasySession(season, cycleWeek, progression, split),
    readinessEasySession(split),
    testSession('2k', split),
    testSession('30min', split),
    walkSession(),
  ];
  return [...plan, ...STATIC_TEMPLATES.map((def) => buildTemplate(def, split))];
}

export function findTemplate(
  id: string,
  context: { date: ISODate; cycleWeek: CycleWeek; progression: Progression; split?: number },
  custom: readonly WorkoutTemplate[] = [],
): WorkoutTemplate | undefined {
  const own = custom.find((template) => template.id === id);
  if (own) return own;
  const match = /^plan-quality-(winter|preseason|summer)-w([1-4])$/.exec(id);
  if (match) return qualitySession(match[1] as 'winter', Number(match[2]) as CycleWeek, context.split);
  return libraryTemplates(context.date, context.cycleWeek, context.progression, context.split).find(
    (template) => template.id === id,
  );
}

export const LIBRARY_COUNT = STATIC_TEMPLATES.length;
