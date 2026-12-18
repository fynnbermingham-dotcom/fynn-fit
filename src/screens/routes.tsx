import type { Overlay } from '@/state/router';
import { LibraryWorkoutPage } from './library/WorkoutPage';
import { BuilderPage } from './library/BuilderPage';
import { PlayerPage } from './player/PlayerPage';
import { HistoryPage, SessionPage } from './planner/HistoryPages';
import { TestsPage } from './settings/TestsPage';
import {
  AboutPage,
  AthletePage,
  CalendarSettingsPage,
  DataPage,
  EquipmentPage,
  InstallPage,
  KeywordsPage,
  PlanSettingsPage,
  StrengthPage,
  TimesPage,
} from './settings/SettingsPages';
import { ScheduleSheet } from './sheets/ScheduleSheet';
import { LogSheet } from './sheets/LogSheet';
import { AddTestSheet, CheckInSheet, EventSheet, PlanWeekSheet, ScheduledSheet, StartSheet, WelcomeSheet } from './sheets/Sheets';

/** Maps an overlay route to its screen. */
export function RouteView({ overlay }: { overlay: Overlay }) {
  if (overlay.kind === 'sheet') {
    const route = overlay.route;
    switch (route.name) {
      case 'schedule':
        return <ScheduleSheet template={route.template} startMs={route.startMs} scheduledId={route.scheduledId} recommendation={route.recommendation} />;
      case 'log':
        return <LogSheet template={route.template} scheduledId={route.scheduledId} result={route.result} date={route.date} sessionId={route.sessionId} run={route.run} />;
      case 'checkIn':
        return <CheckInSheet date={route.date} title={route.title} durationMin={route.durationMin} startMs={route.startMs} modality={route.modality} />;
      case 'event':
        return <EventSheet eventId={route.eventId} />;
      case 'scheduled':
        return <ScheduledSheet scheduledId={route.scheduledId} />;
      case 'start':
        return <StartSheet />;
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
      return <LibraryWorkoutPage template={route.template} date={route.date} scheduledId={route.scheduledId} />;
    case 'builder':
      return <BuilderPage template={route.template} />;
    case 'player':
      return <PlayerPage template={route.template} scheduledId={route.scheduledId} />;
    case 'history':
      return <HistoryPage />;
    case 'session':
      return <SessionPage sessionId={route.sessionId} />;
    case 'tests':
      return <TestsPage />;
    case 'calendarSettings':
      return <CalendarSettingsPage />;
    case 'times':
      return <TimesPage />;
    case 'planSettings':
      return <PlanSettingsPage />;
    case 'equipment':
      return <EquipmentPage />;
    case 'athlete':
      return <AthletePage />;
    case 'strength':
      return <StrengthPage />;
    case 'keywords':
      return <KeywordsPage />;
    case 'data':
      return <DataPage />;
    case 'install':
      return <InstallPage />;
    case 'about':
      return <AboutPage />;
  }
}
