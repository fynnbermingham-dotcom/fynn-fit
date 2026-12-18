import { useCallback, useEffect, useMemo, useRef } from 'react';
import { PlannerScreen } from '@/screens/planner/PlannerScreen';
import { LibraryScreen } from '@/screens/library/LibraryScreen';
import { RouteView } from '@/screens/routes';
import { SettingsScreen } from '@/screens/settings/SettingsScreen';
import { TodayScreen } from '@/screens/today/TodayScreen';
import { haptic } from '@/services/haptics';
import { usePlayer } from '@/state/player';
import { navigate, useRouter, type Overlay, type TabId } from '@/state/router';
import { useApp } from '@/state/store';
import { DialogHost } from '@/ui/confirm';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { Icon, type IconName } from '@/ui/Icon';
import { Logo } from '@/ui/Logo';
import { OverlayContext, type OverlayContextValue } from '@/ui/overlay';
import { ToastHost } from '@/ui/Toast';

const TAB_ITEMS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'planner', label: 'Planner', icon: 'calendar' },
  { id: 'library', label: 'Library', icon: 'library' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

function scrollActiveScreenToTop() {
  document.querySelector<HTMLElement>('.tab-screen .screen')?.scrollTo({ top: 0, behavior: 'smooth' });
}

function TabButton({ item, active }: { item: (typeof TAB_ITEMS)[number]; active: boolean }) {
  return (
    <button
      type="button"
      className="tabbar__item"
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        if (active) {
          scrollActiveScreenToTop();
          return;
        }
        haptic('tap');
        navigate.tab(item.id);
      }}
    >
      <Icon name={item.icon} size={26} strokeWidth={active ? 2.3 : 1.9} />
      <span>{item.label}</span>
    </button>
  );
}

function TabBar() {
  const tab = useRouter((state) => state.tab);
  const [first, second, third, fourth] = TAB_ITEMS as [
    (typeof TAB_ITEMS)[number],
    (typeof TAB_ITEMS)[number],
    (typeof TAB_ITEMS)[number],
    (typeof TAB_ITEMS)[number],
  ];
  return (
    <nav className="tabbar" aria-label="Main">
      <TabButton item={first} active={tab === first.id} />
      <TabButton item={second} active={tab === second.id} />
      <div className="tabbar__scan-slot">
        <button
          type="button"
          className="tabbar__scan"
          aria-label="Start a workout"
          onClick={() => {
            haptic('tap');
            navigate.sheet({ name: 'start' });
          }}
        >
          <Icon name="play" size={26} strokeWidth={2.2} filled />
        </button>
      </div>
      <TabButton item={third} active={tab === third.id} />
      <TabButton item={fourth} active={tab === fourth.id} />
    </nav>
  );
}

function ActiveTab({ tab }: { tab: TabId }) {
  switch (tab) {
    case 'planner':
      return <PlannerScreen />;
    case 'library':
      return <LibraryScreen />;
    case 'settings':
      return <SettingsScreen />;
    default:
      return <TodayScreen />;
  }
}

function OverlayView({ overlay, inert }: { overlay: Overlay; inert: boolean }) {
  const close = useCallback(() => navigate.back(), []);
  const closing = overlay.closing === true;
  const active = !inert && !closing;
  const value = useMemo<OverlayContextValue>(() => ({ closing, active, close }), [closing, active, close]);
  return (
    <div className="overlay" inert={inert || closing}>
      <OverlayContext.Provider value={value}>
        <ErrorBoundary
          action={
            <button type="button" className="btn" onClick={close}>
              Close
            </button>
          }
        >
          <RouteView overlay={overlay} />
        </ErrorBoundary>
      </OverlayContext.Provider>
    </div>
  );
}

function Boot() {
  return (
    <div className="boot">
      <Logo size={72} />
    </div>
  );
}

export function App() {
  const ready = useApp((state) => state.ready);
  const onboarded = useApp((state) => state.prefs.onboarded);
  const tick = useApp((state) => state.tick);
  const refreshCalendar = useApp((state) => state.refreshCalendar);
  const tab = useRouter((state) => state.tab);
  const overlays = useRouter((state) => state.overlays);
  const open = overlays.filter((overlay) => !overlay.closing);
  const topId = open.at(-1)?.id;
  const welcomed = useRef(false);
  const resumed = useRef(false);

  // First launch: explain the demo calendar and Google Calendar.
  useEffect(() => {
    if (!ready || onboarded || welcomed.current) return;
    welcomed.current = true;
    navigate.sheet({ name: 'welcome' });
  }, [ready, onboarded]);

  // An unfinished workout (the app was closed mid-session) opens again.
  useEffect(() => {
    if (!ready || resumed.current) return;
    resumed.current = true;
    if (usePlayer.getState().restore()) {
      const active = usePlayer.getState().active;
      if (active) navigate.push({ name: 'player', template: active.template, scheduledId: active.scheduledId });
    }
  }, [ready]);

  // Keep the clock and the calendar fresh.
  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(tick, 30_000);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      tick();
      const { calendar } = useApp.getState();
      if (!calendar.syncedAt || Date.now() - calendar.syncedAt > 5 * 60_000) void refreshCalendar({ quiet: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ready, tick, refreshCalendar]);

  return (
    <div className="app">
      <div className="screens" inert={open.length > 0}>
        {ready ? (
          <ErrorBoundary key={tab}>
            <div className="tab-screen">
              <ActiveTab tab={tab} />
            </div>
          </ErrorBoundary>
        ) : (
          <Boot />
        )}
        <TabBar />
      </div>
      {overlays.map((overlay) => (
        <OverlayView key={overlay.id} overlay={overlay} inert={overlay.id !== topId} />
      ))}
      <ToastHost />
      <DialogHost />
    </div>
  );
}
