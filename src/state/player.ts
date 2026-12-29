/**
 * The workout player. Time is worked out from timestamps, not by counting
 * ticks, so the timer stays right when the phone locks or the app is sent
 * to the background, and an unfinished workout survives a reload.
 */
import { create } from 'zustand';
import type { WorkoutTemplate } from '@/domain/types';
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
}

interface PlayerState {
  active?: ActiveWorkout;
  timeline: TimelineStep[];
  start(template: WorkoutTemplate, split: number, scheduledId?: string): void;
  restore(): boolean;
  /** Moves past finished timed steps. Returns true when the step changed. */
  catchUp(now?: number): boolean;
  next(now?: number): void;
  previous(now?: number): void;
  pause(now?: number): void;
  resume(now?: number): void;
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

export const usePlayer = create<PlayerState>()((set, get) => ({
  active: undefined,
  timeline: [],

  start(template, split, scheduledId) {
    const now = Date.now();
    const active: ActiveWorkout = { template, scheduledId, split, index: 0, startedAtMs: now, stepStartedAtMs: now, pausedTotalMs: 0 };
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
