/**
 * The workout player: one step at a time with a countdown for timed steps,
 * targets (pace, rate, reps), a rep counter for strength exercises, beeps,
 * haptics and a screen that stays on.
 */
import { useEffect, useRef, useState } from 'react';
import { bottomOfRange } from '@/domain/exercises';
import { formatClock } from '@/domain/paces';
import type { WorkoutTemplate } from '@/domain/types';
import { paceText, rateText, stepAmount } from '@/domain/workout';
import { haptic } from '@/services/haptics';
import { beep, setSoundEnabled, unlockAudio } from '@/services/sound';
import { stepElapsedMs, totalElapsedMs, usePlayer } from '@/state/player';
import { navigate } from '@/state/router';
import { useTwoKSplit } from '@/state/selectors';
import { useApp } from '@/state/store';
import { actionSheet, confirmDialog } from '@/ui/confirm';
import { MODALITY_COLOR } from '@/ui/format';
import { Icon } from '@/ui/Icon';
import { Page } from '@/ui/overlay';

const RING = 2 * Math.PI * 118;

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

function finishWorkout() {
  const result = usePlayer.getState().finish();
  navigate.back();
  if (!result) return;
  beep('done');
  haptic('success');
  navigate.sheet({ name: 'log', result, template: result.template, scheduledId: result.scheduledId });
}

export function PlayerPage({ template, scheduledId }: { template: WorkoutTemplate; scheduledId?: string }) {
  const active = usePlayer((state) => state.active);
  const timeline = usePlayer((state) => state.timeline);
  const sound = useApp((state) => state.prefs.sound);
  const split = useTwoKSplit();
  const [now, setNow] = useState(() => Date.now());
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
    const { progression } = useApp.getState();
    if (!player.active) {
      player.start(template, split, progression, scheduledId);
      return;
    }
    if (player.active.template.id === template.id && player.active.scheduledId === scheduledId) return;
    void confirmDialog({
      title: 'A workout is still running',
      message: `“${player.active.template.title}” is not finished. Start “${template.title}” instead?`,
      confirmLabel: 'Start new',
      cancelLabel: 'Continue',
    }).then((ok) => {
      if (ok) usePlayer.getState().start(template, split, useApp.getState().progression, scheduledId);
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

  const step = active ? timeline[active.index] : undefined;
  if (!active || !step) {
    return (
      <Page title={template.title}>
        <p className="hint px-1">Getting the workout ready…</p>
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
  const isRest = step.kind === 'rest';
  const color = isRest ? 'var(--slot)' : MODALITY_COLOR[active.template.modality];
  const pace = paceText(step.step.target, active.split);
  const rate = rateText(step.step.target?.rate);
  const repsValue = active.reps[step.index];
  const tracksReps = Boolean(step.step.exerciseId);
  const amount = stepAmount(step.step);

  const act = (run: () => void) => {
    unlockAudio();
    haptic('tap');
    run();
    setNow(Date.now());
  };

  return (
    <Page title={active.template.title} bare>
      <div
        className="flex h-full flex-col"
        style={{ paddingTop: 'max(env(safe-area-inset-top), 12px)', paddingBottom: 'max(env(safe-area-inset-bottom), 16px)' }}
        onPointerDown={unlockAudio}
      >
        <header className="flex items-center gap-2 px-3">
          <button type="button" className="icon-btn" aria-label="End workout" onClick={close}>
            <span className="icon-btn icon-btn--filled">
              <Icon name="close" size={16} strokeWidth={2.6} />
            </span>
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="truncate text-[15px] font-semibold">{active.template.title}</div>
            <div className="text-[13px] tabular-nums text-ink-2">
              {formatClock(total)} · step {active.index + 1} of {timeline.length}
            </div>
          </div>
          <span className="w-[44px]" />
        </header>
        <div className="mx-4 mt-2 h-1 overflow-hidden rounded-full bg-fill">
          <div className="h-full rounded-full bg-tint transition-[width]" style={{ width: `${((active.index + (timed ? progress : 0)) / timeline.length) * 100}%` }} />
        </div>

        <main className="flex flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-5 text-center">
          <div className="text-[14px] font-semibold uppercase tracking-wide" style={{ color }}>
            {step.blockTitle}
            {step.rounds > 1 ? ` · round ${step.round} of ${step.rounds}` : ''}
          </div>
          <h1 className="text-[30px] font-bold leading-tight">{step.label}</h1>

          <div className="relative flex h-[256px] w-[256px] items-center justify-center">
            <svg className="progress-ring absolute inset-0" viewBox="0 0 256 256" aria-hidden="true">
              <circle cx="128" cy="128" r="118" fill="none" stroke="var(--fill-strong)" strokeWidth="10" />
              {timed ? (
                <circle
                  cx="128"
                  cy="128"
                  r="118"
                  fill="none"
                  stroke={color}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={RING}
                  strokeDashoffset={RING * progress}
                  transform="rotate(-90 128 128)"
                />
              ) : null}
            </svg>
            <div className="flex flex-col items-center">
              <span className="timer-digits text-[64px] leading-none" aria-live="off">
                {timed ? formatClock(Math.ceil(remaining)) : formatClock(elapsed)}
              </span>
              <span className="mt-2 text-[15px] text-ink-2">{paused ? 'Paused' : timed ? 'left' : amount ? `target ${amount}` : 'tap Done when finished'}</span>
            </div>
          </div>

          {pace || rate || step.step.target?.feel ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {pace ? <span className="rounded-full bg-fill px-3 py-1.5 text-[17px] font-semibold tabular-nums">{pace}</span> : null}
              {rate ? <span className="rounded-full bg-fill px-3 py-1.5 text-[17px] font-semibold">{rate}</span> : null}
              {!pace && step.step.target?.feel ? <span className="text-[15px] text-ink-2">{step.step.target.feel}</span> : null}
            </div>
          ) : null}
          {timed && amount && !step.step.durationSec ? <div className="text-[15px] text-ink-2">{amount}</div> : null}
          {step.step.cue ? <p className="max-w-[340px] text-[15px] text-ink-2">{step.step.cue}</p> : null}

          {tracksReps ? (
            <div className="flex flex-col items-center gap-1.5">
              <span className="text-[13px] font-semibold uppercase tracking-wide text-ink-2">{step.step.holdSec ? 'Seconds held' : 'Reps done'}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-fill"
                  aria-label="One less"
                  onClick={() => act(() => usePlayer.getState().setReps(step.index, Math.max(0, (repsValue ?? bottomOfRange(step.step.reps)) - 1)))}
                >
                  <Icon name="minus" size={22} strokeWidth={2.6} />
                </button>
                <span className="timer-digits min-w-[64px] text-[40px]">{repsValue ?? '–'}</span>
                <button
                  type="button"
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-fill"
                  aria-label="One more"
                  onClick={() =>
                    act(() =>
                      usePlayer.getState().setReps(step.index, repsValue === undefined ? (step.step.holdSec ?? bottomOfRange(step.step.reps)) : repsValue + (step.step.holdSec ? 5 : 1)),
                    )
                  }
                >
                  <Icon name="plus" size={22} strokeWidth={2.6} />
                </button>
              </div>
            </div>
          ) : null}
        </main>

        <footer className="flex flex-col gap-3 px-5">
          {next ? (
            <div className="text-center text-[15px] text-ink-2">
              Next: <span className="font-semibold text-ink">{next.label}</span>
              {next.durationSec ? ` · ${formatClock(next.durationSec)}` : stepAmount(next.step) ? ` · ${stepAmount(next.step)}` : ''}
            </div>
          ) : (
            <div className="text-center text-[15px] text-ink-2">Last step</div>
          )}
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              className="flex h-14 w-14 items-center justify-center rounded-full bg-fill disabled:opacity-40"
              aria-label="Previous step"
              disabled={active.index === 0}
              onClick={() => act(() => usePlayer.getState().previous())}
            >
              <Icon name="skip-back" size={24} />
            </button>
            <button
              type="button"
              className="flex h-[76px] w-[76px] items-center justify-center rounded-full text-white shadow-float"
              style={{ background: paused ? 'var(--tint)' : color }}
              aria-label={paused ? 'Resume' : 'Pause'}
              onClick={() => act(() => (paused ? usePlayer.getState().resume() : usePlayer.getState().pause()))}
            >
              <Icon name={paused ? 'play' : 'pause'} size={34} filled />
            </button>
            {isLast ? (
              <button type="button" className="flex h-14 min-w-14 items-center justify-center rounded-full bg-tint px-4 font-semibold text-on-tint" onClick={() => act(finishWorkout)}>
                Finish
              </button>
            ) : (
              <button
                type="button"
                className="flex h-14 w-14 items-center justify-center rounded-full bg-fill"
                aria-label={timed ? 'Skip to the next step' : 'Done, next step'}
                onClick={() => act(() => usePlayer.getState().next())}
              >
                <Icon name={timed ? 'skip-forward' : 'check'} size={24} strokeWidth={2.4} />
              </button>
            )}
          </div>
        </footer>
      </div>
    </Page>
  );
}
