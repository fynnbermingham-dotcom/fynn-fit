/**
 * The workout player, out on the water: one step at a time with a countdown for
 * timed steps, targets (pace, rate, reps), beeps, haptics and a screen that
 * stays on.
 */
import { useEffect, useRef, useState } from 'react';
import { LADDERS, todaysSet } from '@/domain/exercises';
import { formatClock, formatPaceRange, zonePace } from '@/domain/paces';
import type { WorkoutTemplate } from '@/domain/types';
import { isHardPiece, shortDuration, stepAmount, type TimelineStep } from '@/domain/workout';
import { haptic } from '@/services/haptics';
import { beep, setSoundEnabled, unlockAudio } from '@/services/sound';
import { stepElapsedMs, totalElapsedMs, usePlayer } from '@/state/player';
import { navigate } from '@/state/router';
import { useTrainingSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { actionSheet, confirmDialog } from '@/ui/confirm';
import { Digits } from '@/ui/Digits';
import { Page } from '@/ui/overlay';
import { BoathouseDoors, Scull, Water, type Effort } from '@/ui/water';

/** Within this time after the start the doors still open; a resumed workout is already on the water. */
const DOORS_MS = 1500;

/** Keeps the screen on while the player is open (where the browser allows it). */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    const request = async () => {
      if (stopped || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        // Not allowed (low battery, or not supported in this mode).
      }
    };
    void request();
    const onVisible = () => void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}

/** What to do when something goes wrong, over the workout. */
function HelpCard({ onClose }: { onClose(): void }) {
  return (
    <div className="course__help" role="dialog" aria-modal="true" aria-label="Help">
      <section className="card flex flex-col gap-3 text-[16px] leading-snug">
        <h2 className="card__title">Stop rowing</h2>
        <p>
          <strong>Asthma attack.</strong> Sit up and use your reliever as in your own action plan. Call 112 if you get worse, have no inhaler, or are not better after the maximum number of puffs. See your GP within 2 days, even when it is over.
        </p>
        <p>
          <strong>Chest pain or nearly fainting.</strong> Do not row on. Call 112 if it is severe, does not go away, or you passed out. Otherwise call your GP today.
        </p>
        <a className="btn btn--danger" href="tel:112">
          Call 112
        </a>
        <button type="button" className="btn btn--primary" onClick={onClose}>
          Close
        </button>
      </section>
    </div>
  );
}

function finishWorkout() {
  const result = usePlayer.getState().finish();
  navigate.back();
  if (!result) return;
  beep('done');
  haptic('success');
  navigate.sheet({ name: 'log', result, template: result.template, scheduledId: result.scheduledId });
}

function effortOf(step: TimelineStep): Effort {
  if (step.kind === 'exercise' || step.roundRest) return 'still';
  return isHardPiece(step.step) ? 'hard' : 'easy';
}

/** Seconds per stroke, from the middle of the target rate. */
function strokeSeconds(step: TimelineStep): number | undefined {
  if (effortOf(step) === 'still' || step.kind === 'rest') return undefined;
  const rate = step.step.target?.rate;
  return 60 / (rate ? (rate[0] + rate[1]) / 2 : 20);
}

/** The whole session as a course, with the boat where you are. */
function CourseBar({ timeline, index, progress }: { timeline: readonly TimelineStep[]; index: number; progress: number }) {
  const total = timeline.reduce((sum, step) => sum + step.estimateSec, 0) || 1;
  const done = timeline.slice(0, index).reduce((sum, step) => sum + step.estimateSec, 0) + (timeline[index]?.estimateSec ?? 0) * progress;
  return (
    <div className="course-bar" role="img" aria-label={`${Math.round((done / total) * 100)}% of the session done`}>
      {timeline.map((step) => (
        <span key={step.index} className={`course-bar__piece course-bar__piece--${step.kind === 'rest' ? 'rest' : effortOf(step)}`} style={{ flexGrow: step.estimateSec }} />
      ))}
      <span className="course-bar__boat" style={{ left: `${(done / total) * 100}%` }} />
    </div>
  );
}

export function PlayerPage({ template, scheduledId }: { template: WorkoutTemplate; scheduledId?: string }) {
  const active = usePlayer((state) => state.active);
  const timeline = usePlayer((state) => state.timeline);
  const sound = useApp((state) => state.prefs.sound);
  const split = useTrainingSplit();
  const [now, setNow] = useState(() => Date.now());
  const [help, setHelp] = useState(false);
  const [doors] = useState(() => {
    const running = usePlayer.getState().active;
    return !running || Date.now() - running.startedAtMs < DOORS_MS;
  });
  const started = useRef(false);
  const lastIndex = useRef<number | undefined>(undefined);
  const lastBeep = useRef<string>('');

  useWakeLock();

  useEffect(() => {
    setSoundEnabled(sound);
  }, [sound]);

  // Start the workout, or pick up the one that is still running.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const player = usePlayer.getState();
    if (!player.active) {
      player.start(template, split, scheduledId);
      return;
    }
    if (player.active.template.id === template.id && player.active.scheduledId === scheduledId) return;
    void confirmDialog({
      title: 'A workout is still running',
      message: `“${player.active.template.title}” is not finished. Start “${template.title}” instead?`,
      confirmLabel: 'Start new',
      cancelLabel: 'Continue',
    }).then((ok) => {
      if (ok) usePlayer.getState().start(template, split, scheduledId);
    });
  }, [template, scheduledId, split]);

  // The clock: catch up with finished timed steps and count down.
  const running = active !== undefined && active.pausedAtMs === undefined;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      usePlayer.getState().catchUp(time);
      const state = usePlayer.getState();
      const current = state.active ? state.timeline[state.active.index] : undefined;
      if (state.active && current?.durationSec) {
        const left = Math.ceil(current.durationSec - stepElapsedMs(state.active, time) / 1000);
        const key = `${state.active.index}:${left}`;
        if (left >= 1 && left <= 3 && lastBeep.current !== key) {
          lastBeep.current = key;
          beep('tick');
        }
      }
      setNow(time);
    }, 200);
    return () => window.clearInterval(timer);
  }, [running]);

  // A new step: beep and buzz.
  useEffect(() => {
    if (!active) return;
    if (lastIndex.current !== undefined && lastIndex.current !== active.index) {
      beep('go');
      haptic('success');
    }
    lastIndex.current = active.index;
  }, [active]);

  const close = () => {
    actionSheet({
      title: 'End this workout?',
      actions: [
        { label: 'Finish and log', run: finishWorkout },
        {
          label: 'Discard workout',
          destructive: true,
          run: () => {
            usePlayer.getState().discard();
            navigate.back();
          },
        },
        { label: 'Leave it running', run: () => navigate.back() },
      ],
    });
  };

  const progression = useApp((state) => state.progression);
  const step = active ? timeline[active.index] : undefined;
  if (!active || !step) {
    return (
      <Page title={template.title} bare className="course">
        {null}
      </Page>
    );
  }

  const elapsed = stepElapsedMs(active, now) / 1000;
  const timed = step.durationSec !== undefined;
  const remaining = timed ? Math.max(0, (step.durationSec ?? 0) - elapsed) : 0;
  const progress = timed ? Math.min(1, elapsed / Math.max(1, step.durationSec ?? 1)) : 0;
  const total = totalElapsedMs(active, now) / 1000;
  const isLast = active.index >= timeline.length - 1;
  const next = timeline[active.index + 1];
  const paused = active.pausedAtMs !== undefined;
  const target = step.step.target;
  const pace = target?.zone ? formatPaceRange(zonePace(active.split, target.zone, target.paceOffsetSec ?? 0)).replace('–', ' to ') : '';
  const rate = target?.rate ? `${target.rate[0]} to ${target.rate[1]}` : '';
  const strength = step.kind === 'exercise';
  const exercise = step.step.exerciseId ? LADDERS[step.step.exerciseId] : undefined;
  const today = todaysSet(step.step.exerciseId, progression);
  const amount = today?.reps ?? step.step.reps ?? (step.step.holdSec ? `${step.step.holdSec}` : step.step.distanceM ? `${step.step.distanceM}` : '');
  const unit = step.step.reps ? 'reps' : step.step.holdSec ? 'seconds' : step.step.distanceM ? 'metres' : '';
  // The last timed step has run out: only finishing is left.
  const over = isLast && (!timed || remaining <= 0);

  const act = (run: () => void) => {
    unlockAudio();
    haptic('tap');
    run();
    setNow(Date.now());
  };
  const togglePause = () => act(() => (paused ? usePlayer.getState().resume() : usePlayer.getState().pause()));
  const goNext = () => act(isLast ? finishWorkout : () => usePlayer.getState().next());

  return (
    <Page title={active.template.title} bare className="course">
      <Water effort={effortOf(step)} paused={paused} />
      <div className="course__inner" onPointerDown={unlockAudio}>
        <header className="course__header">
          <div className="min-w-0">
            <div className="course__title">{active.template.title}</div>
            <div className="course__sub">
              {formatClock(total)} on the water, step {active.index + 1} of {timeline.length}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" className="course__end" aria-label="Help: asthma or chest pain" onClick={() => setHelp(true)}>
              Help
            </button>
            <button type="button" className="course__end" aria-label="End workout" onClick={close}>
              End
            </button>
          </div>
        </header>
        <CourseBar timeline={timeline} index={active.index} progress={progress} />

        <main className={`course__main${strength ? ' course__main--strength' : ''}`}>
          <h1 className="course__step">{step.label}</h1>
          <p className="course__round">{step.rounds > 1 ? `${strength || step.blockTitle.includes('surges') ? 'Round' : 'Piece'} ${step.round} of ${step.rounds}` : step.blockTitle}</p>
          {timed ? (
            <Digits className="course__time" value={formatClock(Math.ceil(remaining))} />
          ) : (
            <div className="course__amount">
              {amount.replace('-', ' to ')}
              <span>
                {unit}
                {step.step.perSide ? ', each side' : ''}
              </span>
            </div>
          )}
          {pace ? (
            <p className="course__target">
              Hold {pace}
              {rate ? <span>{rate} strokes a minute</span> : null}
            </p>
          ) : null}
          {today ? <p className="course__target">{today.weight}</p> : null}
          {step.step.cue ? <p className="course__cue">{step.step.cue}</p> : null}
          {exercise ? (
            <p className="course__tips">
              <b>Avoid:</b> {exercise.avoid}
              <br />
              <b>Easier:</b> {exercise.easier}
            </p>
          ) : null}
          {exercise ? null : (
            <div className="course__boat">
              <Scull strokeSec={strokeSeconds(step)} paused={paused} />
            </div>
          )}
        </main>

        <footer className="course__footer">
          <p className="course__next">
            {paused ? (
              'Paused'
            ) : next ? (
              <>
                Next: {next.label}
                {next.durationSec ? `, ${shortDuration(next.durationSec)}` : stepAmount(next.step) && next.label !== stepAmount(next.step) ? `, ${stepAmount(next.step)}` : ''}
              </>
            ) : (
              'Last one, then you are done'
            )}
          </p>
          <div className="course__controls">
            <button type="button" className="course__btn" aria-label="Previous step" disabled={active.index === 0} onClick={() => act(() => usePlayer.getState().previous())}>
              Back
            </button>
            {timed && !over ? (
              <>
                <button type="button" className="course__btn course__btn--main" onClick={togglePause}>
                  {paused ? 'Row on' : 'Pause'}
                </button>
                <button type="button" className="course__btn" aria-label={isLast ? 'Finish' : 'Skip to the next step'} onClick={goNext}>
                  {isLast ? 'Finish' : 'Skip'}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="course__btn course__btn--main" aria-label={isLast ? 'Finish' : 'Done, next step'} onClick={goNext}>
                  {isLast ? 'Finish' : 'Done'}
                </button>
                <button type="button" className="course__btn" onClick={togglePause}>
                  {paused ? 'Go on' : 'Pause'}
                </button>
              </>
            )}
          </div>
        </footer>
      </div>
      {help ? <HelpCard onClose={() => setHelp(false)} /> : null}
      {doors ? <BoathouseDoors /> : null}
    </Page>
  );
}
