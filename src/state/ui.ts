/** Small bits of screen state that should survive switching tabs. */
import { create } from 'zustand';
import { todayISO } from '@/domain/dates';
import type { ISODate } from '@/domain/types';

interface UiState {
  todayDate: ISODate;
  /** The week shown on the Week tab; undefined is this week. */
  weekMonday?: ISODate;
  logView: 'sessions' | 'charts';
  setTodayDate(date: ISODate): void;
  setWeekMonday(monday: ISODate | undefined): void;
  setLogView(view: 'sessions' | 'charts'): void;
}

export const useUi = create<UiState>()((set) => ({
  todayDate: todayISO(),
  weekMonday: undefined,
  logView: 'sessions',
  setTodayDate: (todayDate) => set({ todayDate }),
  setWeekMonday: (weekMonday) => set({ weekMonday }),
  setLogView: (logView) => set({ logView }),
}));
