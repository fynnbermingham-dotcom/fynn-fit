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
import type { ISODate } from '@/domain/dates';
import type { FoodProduct, MealType, NutrientKey } from '@/domain/types';
import type { LabelScanResult, MealScanResult } from '@/services/ai';

export const TABS = ['today', 'insights', 'foods', 'settings'] as const;
export type TabId = (typeof TABS)[number];

export type ScanMode = 'barcode' | 'label' | 'meal';

/** Where something that gets logged should end up. */
export interface LogTarget {
  meal: MealType;
  date: ISODate;
}

export type PageRoute =
  | { name: 'scan'; mode?: ScanMode; target?: LogTarget }
  | {
      name: 'review';
      /** The product to review: from a label scan, a barcode lookup or a search. */
      product: FoodProduct;
      origin: 'label-scan' | 'barcode' | 'search';
      scan?: LabelScanResult;
      /** Lookup found the product but it has no nutrition values yet. */
      incomplete?: boolean;
      target?: LogTarget;
    }
  | {
      name: 'mealReview';
      scan: MealScanResult;
      photo?: string;
      target?: LogTarget;
      /** `import`: a meal code from a Claude chat, not a photo scan in the app. */
      origin?: 'scan' | 'import';
      /** Prefilled cost of the whole meal. */
      cost?: number;
      /** Start with "Save as a meal for next time" switched on. */
      saveAsMeal?: boolean;
    }
  | { name: 'importMeal'; target?: LogTarget }
  | { name: 'product'; productId: string }
  | { name: 'productEdit'; productId?: string; duplicateOf?: string; barcode?: string }
  | { name: 'myMeals' }
  /** Build a new standard meal, or edit one. */
  | { name: 'mealEdit'; productId?: string }
  | { name: 'nutrient'; nutrient: NutrientKey }
  | { name: 'goals' }
  | { name: 'units' }
  | { name: 'dashboard' }
  | { name: 'customNutrients' }
  | { name: 'ai' }
  | { name: 'data' }
  | { name: 'install' }
  | { name: 'about' };

export type SheetRoute =
  | { name: 'addFood'; target: LogTarget }
  | { name: 'log'; productId: string; target?: LogTarget; origin?: 'barcode' | 'label-scan' | 'manual' }
  | { name: 'entry'; entryId: string }
  | { name: 'quickAdd'; target: LogTarget }
  | { name: 'welcome' };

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
    if (typeof state === 'object' && state !== null && 'fynnDepth' in state) {
      const depth = (state as { fynnDepth: unknown }).fynnDepth;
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
    window.history.pushState({ fynnDepth: depth }, '');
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

function tabFromHash(): { tab: TabId; scan: boolean } {
  const name = readHashName();
  const tab = (TABS as readonly string[]).includes(name) ? (name as TabId) : 'today';
  return { tab, scan: name === 'scan' };
}

function writeHash(tab: TabId): void {
  if (!historyEnabled) return;
  try {
    window.history.replaceState({ fynnDepth: 0 }, '', tab === 'today' ? '#/' : `#/${tab}`);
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

  const initial = typeof window !== 'undefined' ? tabFromHash() : { tab: 'today' as TabId, scan: false };
  if (typeof window !== 'undefined') {
    // A reload leaves stale overlay entries behind; start again from depth 0.
    writeHash(initial.tab);
    if (initial.scan) {
      window.setTimeout(() => get().push({ name: 'scan' }), 0);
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
