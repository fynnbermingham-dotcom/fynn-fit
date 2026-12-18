/**
 * Six weeks of sample training, offered on the welcome screen so the
 * progress charts have something to show. Everything here is marked `demo`
 * and can be removed in one go.
 */
import { estimateKcal } from '@/domain/calories';
import { addDays, atTime, startOfWeek } from '@/domain/dates';
import { newId } from '@/domain/ids';
import { wattsFromSplit } from '@/domain/paces';
import type { CompletedSession, ISODate } from '@/domain/types';

function session(date: ISODate, partial: Omit<CompletedSession, 'id' | 'date' | 'kcal' | 'createdAt' | 'source' | 'demo'>, weightKg: number): CompletedSession {
  return {
    id: newId('s'),
    date,
    kcal: estimateKcal(partial.modality, partial.intensity, partial.durationMin, weightKg),
    createdAt: new Date(partial.startedAtMs).toISOString(),
    source: 'manual',
    demo: true,
    ...partial,
  };
}

export function sampleHistory(today: ISODate, weightKg: number): CompletedSession[] {
  const thisMonday = startOfWeek(today);
  const out: CompletedSession[] = [];
  for (let week = 6; week >= 1; week -= 1) {
    const monday = addDays(thisMonday, -7 * week);
    const tue = addDays(monday, 1);
    const thu = addDays(monday, 3);
    const fri = addDays(monday, 4);
    const sun = addDays(monday, 6);
    const light = week % 4 === 2;
    const split = 130 + (week % 3);
    if (week !== 4) {
      out.push(
        session(
          tue,
          {
            startedAtMs: atTime(tue, '06:25'),
            durationMin: light ? 38 : 45,
            title: light ? 'Light erg' : 'Threshold erg',
            modality: 'erg',
            modalities: ['erg'],
            intensity: light ? 'moderate' : 'hard',
            rpe: light ? 5 : 8,
            planRole: 'quality',
            erg: { meters: light ? 8600 : 10100, timeSec: (light ? 38 : 45) * 60, splitSec: split, rate: 22, watts: Math.round(wattsFromSplit(split)) },
          },
          weightKg,
        ),
      );
    }
    out.push(
      session(
        thu,
        {
          startedAtMs: atTime(thu, '06:25'),
          durationMin: 45,
          title: 'Strength + easy erg',
          modality: 'calisthenics',
          modalities: ['calisthenics', 'erg'],
          intensity: 'moderate',
          rpe: 6,
          planRole: 'strength-easy',
          erg: { meters: 5300, timeSec: 25 * 60, splitSec: 141.5, rate: 19, watts: Math.round(wattsFromSplit(141.5)) },
        },
        weightKg,
      ),
    );
    out.push(
      session(
        fri,
        {
          startedAtMs: atTime(fri, '18:30'),
          durationMin: 90,
          title: 'Rowing club: fitness, yoga + erg strength',
          modality: 'club',
          modalities: ['club'],
          intensity: 'moderate',
          feel: 'moderate',
          rpe: 6,
        },
        weightKg,
      ),
    );
    out.push(
      session(
        sun,
        {
          startedAtMs: atTime(sun, '09:30'),
          durationMin: 120,
          title: 'Rowing outing (club)',
          modality: 'club',
          modalities: ['club'],
          intensity: week === 2 ? 'hard' : 'easy',
          feel: week === 2 ? 'hard' : 'easy',
          rpe: week === 2 ? 8 : 4,
        },
        weightKg,
      ),
    );
  }
  return out;
}
