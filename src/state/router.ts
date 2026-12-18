/**
 * Navigation. The app has four root tabs; everything else opens on top of
 * them as an overlay: a page that slides in from the right, or a sheet that
 * slides up from the bottom.
 *
 * Every overlay also gets a browser history entry, so the iPhone's
 * swipe-back gesture and the Android back button close the top overlay
 * instead of leaving the app. Where history is not available (some embedded
 * previews) navigation still works, purely in memory.
 */
import { create } from 'zustand';
import type { Recommendation } from '@/domain/recommend';
import type { ISODate, Modality, WorkoutTemplate } from '@/domain/types';
import type { PlayerResult } from './player';

export const TABS = ['today', 'planner', 'library', 'settings'] as const;
export type TabId = (typeof TABS)[number];

export type PageRoute =
  | { name: 'workout'; template: WorkoutTemplate; date?: ISODate; scheduledId?: string }
  | { name: 'builder'; template?: WorkoutTemplate }
  | { name: 'player'; template: WorkoutTemplate; scheduledId?: string }
  | { name: 'history' }
  | { name: 'session'; sessionId: string }
  | { name: 'tests' }
  | { name: 'calendarSettings' }
  | { name: 'times' }
  | { name: 'planSettings' }
  | { name: 'equipment' }
  | { name: 'athlete' }
  | { name: 'strength' }
  | { name: 'keywords' }
  | { name: 'data' }
  | { name: 'install' }
  | { name: 'about' };

export type SheetRoute =
  | { name: 'schedule'; template: WorkoutTemplate; startMs?: number; scheduledId?: string; recommendation?: Recommendation }
  | { name: 'log'; template?: WorkoutTemplate; scheduledId?: string; result?: PlayerResult; date?: ISODate; sessionId?: string; run?: boolean }
  | { name: 'checkIn'; date: ISODate; title: string; durationMin: number; startMs: number; modality?: Modality }
  | { name: 'event'; eventId: string }
  | { name: 'scheduled'; scheduledId: string }
  | { name: 'start' }
  | { name: 'welcome' }
  | { name: 'addTest' }
  | { name: 'planWeek'; monday: ISODate };

export type Overlay =
  | { id: number; kind: 'page'; route: PageRoute; closing?: boolean }
  | { id: number; kind: 'sheet'; route: SheetRoute; closing?: boolean };

/** Matches the CSS exit animation of pages and sheets. */
export const OVERLAY_EXIT_MS = 280;

interface RouterState {
  tab: TabId;
  overlays: Overlay[];
  setTab(tab: TabId): void;
  push(route: PageRoute): void;
  openSheet(route: SheetRoute): void;
  /** Swaps the top overlay for a page without adding a history entry. */
  replaceTop(route: PageRoute): void;
  /** Closes the top overlay. */
  back(): void;
  /** Closes the given number of overlays, top first. */
  backBy(count: number): void;
  closeAll(): void;
}

let nextId = 1;
let historyEnabled = typeof window !== 'undefined' && typeof window.history?.pushState === 'function';

function historyDepth(): number {
  try {
    const state: unknown = window.history.state;
    if (typeof state === 'object' && state !== null && 'fitDepth' in state) {
      const depth = (state as { fitDepth: unknown }).fitDepth;
      return typeof depth === 'number' ? depth : 0;
    }
  } catch {
    // Reading history can throw in sandboxed frames.
  }
  return 0;
}

function pushHistory(depth: number): void {
  if (!historyEnabled) return;
  try {
    window.history.pushState({ fitDepth: depth }, '');
  } catch {
    historyEnabled = false;
  }
}

function readHashName(): string {
  try {
    return window.location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '';
  } catch {
    return '';
  }
}

function tabFromHash(): { tab: TabId; start: boolean } {
  const name = readHashName();
  const tab = (TABS as readonly string[]).includes(name) ? (name as TabId) : 'today';
  return { tab, start: name === 'start' };
}

function writeHash(tab: TabId): void {
  if (!historyEnabled) return;
  try {
    window.history.replaceState({ fitDepth: 0 }, '', tab === 'today' ? '#/' : `#/${tab}`);
  } catch {
    historyEnabled = false;
  }
}

export const useRouter = create<RouterState>()((set, get) => {
  /** Plays the exit animation of the overlays above `depth`, then drops them. */
  const closeTo = (depth: number) => {
    const { overlays } = get();
    if (overlays.length <= depth) return;
    const closingIds = new Set(overlays.slice(depth).map((overlay) => overlay.id));
    set({ overlays: overlays.map((overlay) => (closingIds.has(overlay.id) ? { ...overlay, closing: true } : overlay)) });
    window.setTimeout(() => {
      set((state) => ({ overlays: state.overlays.filter((overlay) => !closingIds.has(overlay.id)) }));
    }, OVERLAY_EXIT_MS);
  };

  const openCount = () => get().overlays.filter((overlay) => !overlay.closing).length;

  // Closing through the browser history is asynchronous: the overlay only
  // goes away when the `popstate` event arrives. Anything opened in the
  // meantime waits in this queue, so "close this, then open that" works.
  let traversing = false;
  let traverseTarget = 0;
  let traverseTimer: number | undefined;
  const queued: (() => void)[] = [];

  const finishTraversal = () => {
    traversing = false;
    if (traverseTimer !== undefined) window.clearTimeout(traverseTimer);
    traverseTimer = undefined;
    for (const run of queued.splice(0)) run();
  };

  const open = (overlay: Overlay) => {
    if (traversing) {
      queued.push(() => open(overlay));
      return;
    }
    const overlays = get().overlays.filter((item) => !item.closing);
    set({ overlays: [...overlays, overlay] });
    pushHistory(overlays.length + 1);
  };

  const closeCount = (count: number) => {
    if (traversing) {
      queued.push(() => closeCount(count));
      return;
    }
    const current = openCount();
    const target = Math.max(0, current - count);
    if (current === target) return;
    if (historyEnabled && historyDepth() === current) {
      try {
        traversing = true;
        traverseTarget = target;
        // Safety net for browsers that swallow the event.
        traverseTimer = window.setTimeout(() => {
          closeTo(traverseTarget);
          finishTraversal();
        }, 600);
        window.history.go(target - current);
        return;
      } catch {
        historyEnabled = false;
        traversing = false;
        if (traverseTimer !== undefined) window.clearTimeout(traverseTimer);
      }
    }
    closeTo(target);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', () => {
      closeTo(Math.min(historyDepth(), openCount()));
      if (traversing) finishTraversal();
    });
  }

  const initial = typeof window !== 'undefined' ? tabFromHash() : { tab: 'today' as TabId, start: false };
  if (typeof window !== 'undefined') {
    // A reload leaves stale overlay entries behind; start again from depth 0.
    writeHash(initial.tab);
    if (initial.start) {
      window.setTimeout(() => get().openSheet({ name: 'start' }), 400);
    }
  }

  return {
    tab: initial.tab,
    overlays: [],
    setTab(tab) {
      if (get().tab === tab) return;
      set({ tab });
      writeHash(tab);
    },
    push(route) {
      open({ id: nextId++, kind: 'page', route });
    },
    openSheet(route) {
      open({ id: nextId++, kind: 'sheet', route });
    },
    replaceTop(route) {
      if (traversing) {
        queued.push(() => get().replaceTop(route));
        return;
      }
      const overlays = get().overlays.filter((item) => !item.closing);
      if (overlays.length === 0) {
        open({ id: nextId++, kind: 'page', route });
        return;
      }
      set({ overlays: [...overlays.slice(0, -1), { id: nextId++, kind: 'page', route }] });
    },
    back() {
      closeCount(1);
    },
    backBy(count) {
      closeCount(count);
    },
    closeAll() {
      closeCount(openCount());
    },
  };
});

/** Shorthand for use outside React components. */
export const navigate = {
  push: (route: PageRoute) => useRouter.getState().push(route),
  sheet: (route: SheetRoute) => useRouter.getState().openSheet(route),
  replaceTop: (route: PageRoute) => useRouter.getState().replaceTop(route),
  back: () => useRouter.getState().back(),
  backBy: (count: number) => useRouter.getState().backBy(count),
  closeAll: () => useRouter.getState().closeAll(),
  tab: (tab: TabId) => useRouter.getState().setTab(tab),
};
