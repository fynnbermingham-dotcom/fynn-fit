import type { Intensity, Modality } from '@/domain/types';
import { Icon, type IconName } from './Icon';
import { INTENSITY_BARS, INTENSITY_LABEL, MODALITY_COLOR, MODALITY_SHORT } from './format';

export const MODALITY_ICON: Record<Modality, IconName> = {
  erg: 'oar',
  calisthenics: 'dumbbell',
  home: 'stretch',
  club: 'oar',
  run: 'run',
  other: 'activity',
};

export function ModalityBadge({ modality, extra }: { modality: Modality; extra?: Modality[] }) {
  const others = (extra ?? []).filter((item) => item !== modality);
  return (
    <span className="inline-flex items-center gap-1">
      {[modality, ...others].map((item) => (
        <span
          key={item}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold"
          style={{ color: MODALITY_COLOR[item], background: `color-mix(in srgb, ${MODALITY_COLOR[item]} 14%, transparent)` }}
        >
          <Icon name={MODALITY_ICON[item]} size={13} strokeWidth={2.4} />
          {MODALITY_SHORT[item]}
        </span>
      ))}
    </span>
  );
}

export function IntensityBadge({ intensity }: { intensity: Intensity }) {
  const filled = INTENSITY_BARS[intensity];
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-2" title={`Intensity: ${INTENSITY_LABEL[intensity]}`}>
      <span className="inline-flex items-end gap-[2px]" aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            className="w-[3px] rounded-sm"
            style={{ height: 4 + bar * 2.5, background: bar <= filled ? (filled >= 3 ? 'var(--critical)' : 'var(--tint)') : 'var(--fill-strong)' }}
          />
        ))}
      </span>
      {INTENSITY_LABEL[intensity]}
    </span>
  );
}

export function ModalityIcon({ modality, size = 36 }: { modality: Modality; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-[10px]"
      style={{ width: size, height: size, color: MODALITY_COLOR[modality], background: `color-mix(in srgb, ${MODALITY_COLOR[modality]} 14%, transparent)` }}
      aria-hidden="true"
    >
      <Icon name={MODALITY_ICON[modality]} size={Math.round(size * 0.55)} strokeWidth={2.2} />
    </span>
  );
}

export function Chip({ active, onClick, children }: { active: boolean; onClick(): void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full px-3.5 py-1.5 text-[15px] font-medium transition-colors ${active ? 'bg-tint text-on-tint' : 'bg-surface text-ink shadow-card'}`}
    >
      {children}
    </button>
  );
}
