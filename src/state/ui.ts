/** Small bits of screen state that should survive switching tabs. */
import { create } from 'zustand';
import { todayISO } from '@/domain/dates';
import type { ISODate, LibraryModality } from '@/domain/types';

interface UiState {
  todayDate: ISODate;
  plannerMonday?: ISODate;
  plannerView: 'week' | 'progress';
  libraryModality: LibraryModality | 'all';
  libraryLength: 0 | 20 | 30 | 45 | 60;
  setTodayDate(date: ISODate): void;
  setPlannerMonday(monday: ISODate | undefined): void;
  setPlannerView(view: 'week' | 'progress'): void;
  setLibraryModality(modality: LibraryModality | 'all'): void;
  setLibraryLength(length: 0 | 20 | 30 | 45 | 60): void;
}

export const useUi = create<UiState>()((set) => ({
  todayDate: todayISO(),
  plannerMonday: undefined,
  plannerView: 'week',
  libraryModality: 'all',
  libraryLength: 0,
  setTodayDate: (todayDate) => set({ todayDate }),
  setPlannerMonday: (plannerMonday) => set({ plannerMonday }),
  setPlannerView: (plannerView) => set({ plannerView }),
  setLibraryModality: (libraryModality) => set({ libraryModality }),
  setLibraryLength: (libraryLength) => set({ libraryLength }),
}));
