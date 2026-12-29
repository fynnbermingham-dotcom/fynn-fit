import type { Overlay } from '@/state/router';
import { WorkoutPage } from './workout/WorkoutPage';
import { PlayerPage } from './player/PlayerPage';
import { SessionPage } from './log/LogScreen';
import { SettingsPage } from './settings/SettingsPage';
import { TestsPage } from './settings/TestsPage';
import {
  AboutPage,
  AthletePage,
  CalendarSettingsPage,
  DataPage,
  InstallPage,
  PlanSettingsPage,
  TimesPage,
} from './settings/SettingsPages';
import { ScheduleSheet } from './sheets/ScheduleSheet';
import { LogSheet } from './sheets/LogSheet';
import { AddTestSheet, PlanWeekSheet, ScheduledSheet, WelcomeSheet } from './sheets/Sheets';

/** Maps an overlay route to its screen. */
export function RouteView({ overlay }: { overlay: Overlay }) {
  if (overlay.kind === 'sheet') {
    const route = overlay.route;
    switch (route.name) {
      case 'schedule':
        return <ScheduleSheet template={route.template} startMs={route.startMs} scheduledId={route.scheduledId} recommendation={route.recommendation} />;
      case 'log':
        return <LogSheet template={route.template} scheduledId={route.scheduledId} result={route.result} date={route.date} sessionId={route.sessionId} />;
      case 'scheduled':
        return <ScheduledSheet scheduledId={route.scheduledId} />;
      case 'welcome':
        return <WelcomeSheet />;
      case 'addTest':
        return <AddTestSheet />;
      case 'planWeek':
        return <PlanWeekSheet monday={route.monday} />;
    }
  }
  const route = overlay.route;
  switch (route.name) {
    case 'workout':
      return <WorkoutPage template={route.template} date={route.date} scheduledId={route.scheduledId} />;
    case 'player':
      return <PlayerPage template={route.template} scheduledId={route.scheduledId} />;
    case 'session':
      return <SessionPage sessionId={route.sessionId} />;
    case 'settings':
      return <SettingsPage />;
    case 'tests':
      return <TestsPage />;
    case 'calendarSettings':
      return <CalendarSettingsPage />;
    case 'times':
      return <TimesPage />;
    case 'planSettings':
      return <PlanSettingsPage />;
    case 'athlete':
      return <AthletePage />;
    case 'data':
      return <DataPage />;
    case 'install':
      return <InstallPage />;
    case 'about':
      return <AboutPage />;
  }
}
