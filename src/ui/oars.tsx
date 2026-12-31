/** The week as a rack of oars: every training day has a painted blade, a rest day an empty peg. */
import { useMemo } from 'react';
import { formatDayLong, parseISODate, startOfWeek, weekDays, weekdayOf, weekdayShort } from '@/domain/dates';
import { planDay, type DayRole } from '@/domain/plan';
import type { ISODate, Modality } from '@/domain/types';
import { haptic } from '@/services/haptics';
import { useRecommendInputs } from '@/state/selectors';
import { useApp } from '@/state/store';
import { Icon } from './Icon';

export type OarKind = 'erg' | 'strength' | 'club' | 'other';

export function oarForModality(modality: Modality): OarKind {
  if (modality === 'erg') return 'erg';
  if (modality === 'calisthenics' || modality === 'home') return 'strength';
  return modality === 'club' ? 'club' : 'other';
}

export function oarForRole(role: DayRole): OarKind | undefined {
  if (role === 'quality') return 'erg';
  if (role === 'strength-easy') return 'strength';
  return role === 'club' ? 'club' : undefined;
}

const OAR_NAME: Record<OarKind, string> = { erg: 'erg', strength: 'strength and easy erg', club: 'club rowing', other: 'other training' };

/** The painted blade, drawn around x = 0 with its shaft downwards from y = 64. */
function BladeShape({ kind }: { kind: OarKind }) {
  return (
    <>
      <path className={`blade blade--${kind}`} d="M-15 6Q-15 0-9 0H13Q17 0 17 5V56Q17 63 8 64L3 72H-3L-6 64Q-15 62-15 55Z" />
      {kind === 'erg' ? <path className="blade__navy" d="M-15 48L17 16V34L-10 61Q-15 58-15 55Z" /> : null}
      {kind === 'club' ? <path className="blade__red" d="M-15 22H17V40H-15Z" /> : null}
    </>
  );
}

/** A loose blade, as the icon of a session. */
export function Blade({ kind, size = 34 }: { kind: OarKind; size?: number }) {
  return (
    <svg className="shrink-0" width={size * 0.55} height={size} viewBox="-18 -3 38 78" aria-hidden="true">
      <BladeShape kind={kind} />
    </svg>
  );
}

export function OarRack({ date, onSelect }: { date: ISODate; onSelect(date: ISODate): void }) {
  const inputs = useRecommendInputs();
  const sessions = useApp((state) => state.sessions);
  const days = useMemo(
    () =>
      weekDays(startOfWeek(date)).map((day) => {
        const logged = sessions.find((session) => session.date === day);
        const planned = inputs.scheduled.find((item) => item.date === day && item.status === 'planned');
        const { role, template } = planDay(inputs, day);
        const kind = logged ? oarForModality(logged.modality) : planned ? oarForModality(planned.template.modality) : template ? oarForModality(template.modality) : oarForRole(role);
        return { day, kind, done: Boolean(logged) };
      }),
    [date, inputs, sessions],
  );
  return (
    <div className="rack">
      {days.map(({ day, kind, done }) => (
        <button
          key={day}
          type="button"
          className="rack__day"
          aria-pressed={day === date}
          aria-label={`${formatDayLong(day)}: ${kind ? OAR_NAME[kind] : 'rest'}${done ? ', done' : ''}`}
          onClick={() => {
            haptic('tap');
            onSelect(day);
          }}
        >
          <svg className="rack__oar" viewBox="-24 0 48 176" aria-hidden="true">
            {kind ? (
              <>
                <rect className="oar__shaft" x="-3.5" y="66" width="7" height="120" />
                <rect className="oar__grip" x="-5" y="132" width="10" height="16" rx="2" />
                <BladeShape kind={kind} />
              </>
            ) : (
              <>
                <circle className="rack__peg" cx="0" cy="42" r="5.5" />
                <circle className="rack__hole" cx="0" cy="42" r="2" />
              </>
            )}
          </svg>
          <span className="rack__plate">
            <span className="rack__name">{weekdayShort(weekdayOf(day)).slice(0, 2)}</span>
            <span className="rack__number">{parseISODate(day).getDate()}</span>
          </span>
          {done ? (
            <span className="rack__done">
              <Icon name="check" size={13} strokeWidth={3.6} />
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
