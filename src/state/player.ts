/**
 * The workout player. Time is worked out from timestamps, not by counting
 * ticks, so the timer stays right when the phone locks or the app is sent
 * to the background, and an unfinished workout survives a reload.
 */
import { create } from 'zustand';
import { ladderLevel, reachedTop } from '@/domain/exercises';
import type { ExerciseResult, Progression, WorkoutTemplate } from '@/domain/types';
import { flattenTimeline, type TimelineStep } from '@/domain/workout';

const STORAGE_KEY = 'fynnfit.player.v1';

export interface PlayerResult {
  template: WorkoutTemplate;
  scheduledId?: string;
  startedAtMs: number;
  endedAtMs: number;
  /** Seconds of training, pauses left out. */
  activeSec: number;
  completedSteps: number;
  totalSteps: number;
  exercises: ExerciseResult[];
}

export interface ActiveWorkout {
  template: WorkoutTemplate;
  scheduledId?: string;
  split: number;
  index: number;
  startedAtMs: number;
  /** When the current step started, shifted forward by pauses. */
  stepStartedAtMs: number;
  pausedAtMs?: number;
  pausedTotalMs: number;
  /** Reps (or seconds held) per timeline step index. */
  reps: Record<number, number>;
  /** Levels of the progression exercises when the workout started. */
  levels: Record<string, number>;
}

interface PlayerState {
  active?: ActiveWorkout;
  timeline: TimelineStep[];
  start(template: WorkoutTemplate, split: number, progression: Progression, scheduledId?: string): void;
  restore(): boolean;
  /** Moves past finished timed steps. Returns true when the step changed. */
  catchUp(now?: number): boolean;
  next(now?: number): void;
  previous(now?: number): void;
  pause(now?: number): void;
  resume(now?: number): void;
  setReps(index: number, value: number): void;
  finish(now?: number): PlayerResult | undefined;
  discard(): void;
}

function save(active: ActiveWorkout | undefined): void {
  try {
    if (active) localStorage.setItem(STORAGE_KEY, JSON.stringify(active));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage full or blocked: the workout still runs in memory.
  }
}

export function stepElapsedMs(active: ActiveWorkout, now = Date.now()): number {
  const pausedFor = active.pausedAtMs !== undefined ? now - active.pausedAtMs : 0;
  return Math.max(0, now - active.stepStartedAtMs - pausedFor);
}

export function totalElapsedMs(active: ActiveWorkout, now = Date.now()): number {
  const pausedFor = active.pausedAtMs !== undefined ? now - active.pausedAtMs : 0;
  return Math.max(0, now - active.startedAtMs - active.pausedTotalMs - pausedFor);
}

/** Collects reps per progression exercise and round. */
export function exerciseResults(timeline: readonly TimelineStep[], active: ActiveWorkout): ExerciseResult[] {
  const byExercise = new Map<string, ExerciseResult>();
  for (const step of timeline) {
    const id = step.step.exerciseId;
    if (!id) continue;
    const value = active.reps[step.index];
    const entry = byExercise.get(id) ?? {
      exerciseId: id,
      name: step.label,
      level: active.levels[id] ?? 0,
      rounds: [],
      target: step.step.holdSec ? `${step.step.holdSec} s` : (step.step.reps ?? ''),
      topOfRange: false,
    };
    if (value !== undefined) entry.rounds.push(value);
    byExercise.set(id, entry);
  }
  const out: ExerciseResult[] = [];
  for (const [id, entry] of byExercise) {
    const sample = timeline.find((step) => step.step.exerciseId === id)?.step;
    const rounds = timeline.filter((step) => step.step.exerciseId === id).length;
    const complete = entry.rounds.length === rounds && rounds > 0;
    out.push({ ...entry, topOfRange: complete && reachedTop(entry.rounds, { reps: sample?.reps, holdSec: sample?.holdSec }) });
  }
  return out.filter((entry) => entry.rounds.length > 0);
}

export const usePlayer = create<PlayerState>()((set, get) => ({
  active: undefined,
  timeline: [],

  start(template, split, progression, scheduledId) {
    const now = Date.now();
    const levels: Record<string, number> = {};
    for (const block of template.blocks) {
      for (const step of block.steps) {
        if (step.exerciseId) levels[step.exerciseId] = ladderLevel(step.exerciseId, progression)?.level ?? 0;
      }
    }
    const active: ActiveWorkout = { template, scheduledId, split, index: 0, startedAtMs: now, stepStartedAtMs: now, pausedTotalMs: 0, reps: {}, levels };
    save(active);
    set({ active, timeline: flattenTimeline(template, split) });
  },

  restore() {
    if (get().active) return true;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const active = JSON.parse(raw) as ActiveWorkout;
      if (!active?.template?.blocks) return false;
      // Older than 6 hours: forget it.
      if (Date.now() - active.startedAtMs > 6 * 3600_000) {
        save(undefined);
        return false;
      }
      set({ active, timeline: flattenTimeline(active.template, active.split) });
      return true;
    } catch {
      return false;
    }
  },

  catchUp(now = Date.now()) {
    const { active, timeline } = get();
    if (!active || active.pausedAtMs !== undefined) return false;
    let { index, stepStartedAtMs } = active;
    let changed = false;
    for (;;) {
      const step = timeline[index];
      if (!step?.durationSec) break;
      const end = stepStartedAtMs + step.durationSec * 1000;
      if (now < end) break;
      if (index >= timeline.length - 1) break;
      index += 1;
      stepStartedAtMs = end;
      changed = true;
    }
    if (changed) {
      const next = { ...active, index, stepStartedAtMs };
      save(next);
      set({ active: next });
    }
    return changed;
  },

  next(now = Date.now()) {
    const { active, timeline } = get();
    if (!active || active.index >= timeline.length - 1) return;
    const next = { ...active, index: active.index + 1, stepStartedAtMs: now, pausedAtMs: active.pausedAtMs !== undefined ? now : undefined };
    save(next);
    set({ active: next });
  },

  previous(now = Date.now()) {
    const { active } = get();
    if (!active || active.index === 0) return;
    const next = { ...active, index: active.index - 1, stepStartedAtMs: now, pausedAtMs: active.pausedAtMs !== undefined ? now : undefined };
    save(next);
    set({ active: next });
  },

  pause(now = Date.now()) {
    const { active } = get();
    if (!active || active.pausedAtMs !== undefined) return;
    const next = { ...active, pausedAtMs: now };
    save(next);
    set({ active: next });
  },

  resume(now = Date.now()) {
    const { active } = get();
    if (!active || active.pausedAtMs === undefined) return;
    const pausedFor = now - active.pausedAtMs;
    const next = {
      ...active,
      pausedAtMs: undefined,
      stepStartedAtMs: active.stepStartedAtMs + pausedFor,
      pausedTotalMs: active.pausedTotalMs + pausedFor,
    };
    save(next);
    set({ active: next });
  },

  setReps(index, value) {
    const { active } = get();
    if (!active) return;
    const next = { ...active, reps: { ...active.reps, [index]: Math.max(0, Math.round(value)) } };
    save(next);
    set({ active: next });
  },

  finish(now = Date.now()) {
    const { active, timeline } = get();
    if (!active) return undefined;
    const result: PlayerResult = {
      template: active.template,
      scheduledId: active.scheduledId,
      startedAtMs: active.startedAtMs,
      endedAtMs: now,
      activeSec: Math.round(totalElapsedMs(active, now) / 1000),
      completedSteps: Math.min(timeline.length, active.index + 1),
      totalSteps: timeline.length,
      exercises: exerciseResults(timeline, active),
    };
    save(undefined);
    set({ active: undefined, timeline: [] });
    return result;
  },

  discard() {
    save(undefined);
    set({ active: undefined, timeline: [] });
  },
}));
