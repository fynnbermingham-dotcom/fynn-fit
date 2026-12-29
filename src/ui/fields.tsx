/** Form pieces for logging workouts: times on the clock, effort and feel. */
import type { Feel } from '@/domain/types';
import { haptic } from '@/services/haptics';
import { NumberField } from './controls';

/**
 * A time such as 7:51.4 as two number fields. The iPhone number pad has no
 * colon, so minutes and seconds are typed separately.
 */
export function ClockField({ value, onChange, label, tenths }: { value: number | undefined; onChange(value: number | undefined): void; label: string; tenths?: boolean }) {
  const minutes = value !== undefined ? Math.floor(value / 60) : undefined;
  const seconds = value !== undefined ? Math.round((value - (minutes ?? 0) * 60) * 10) / 10 : undefined;
  const update = (nextMinutes: number | undefined, nextSeconds: number | undefined) => {
    if (nextMinutes === undefined && nextSeconds === undefined) {
      onChange(undefined);
      return;
    }
    onChange(Math.max(0, (nextMinutes ?? 0) * 60 + Math.min(59.9, nextSeconds ?? 0)));
  };
  return (
    <span className="flex items-center justify-end gap-1">
      <NumberField
        className="field-input !w-[44px] !flex-none text-right"
        value={minutes}
        onChange={(next) => update(next === undefined ? undefined : Math.floor(next), seconds)}
        label={`${label}, minutes`}
        placeholder="mm"
        integer
      />
      <span className="text-ink-3">:</span>
      <NumberField
        className="field-input !w-[52px] !flex-none text-left"
        value={seconds}
        onChange={(next) => update(minutes, next)}
        label={`${label}, seconds`}
        placeholder="ss"
        decimals={tenths ? 1 : 0}
        integer={!tenths}
      />
    </span>
  );
}

export const FEEL_LABEL: Record<Feel, string> = { easy: 'Easy', moderate: 'Moderate', hard: 'Hard', race: 'All out' };

interface ChoicePickerProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | undefined;
  onChange(value: T | undefined): void;
}

/** A row of buttons for one optional answer; tapping it again clears it. */
export function ChoicePicker<T extends string>({ label, options, value, onChange }: ChoicePickerProps<T>) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={`rounded-[12px] px-1 py-2.5 text-[15px] font-semibold ${value === option.value ? 'bg-tint-fill text-on-tint' : 'bg-fill text-ink'}`}
          onClick={() => {
            haptic('tap');
            onChange(value === option.value ? undefined : option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const FEEL_OPTIONS = (['easy', 'moderate', 'hard', 'race'] as const).map((value) => ({ value, label: FEEL_LABEL[value] }));

export function FeelPicker({ value, onChange }: { value: Feel | undefined; onChange(value: Feel | undefined): void }) {
  return <ChoicePicker label="How it felt" options={FEEL_OPTIONS} value={value} onChange={onChange} />;
}

const RPE_WORDS: Record<number, string> = {
  1: 'Very light',
  2: 'Light',
  3: 'Light',
  4: 'Moderate',
  5: 'Moderate',
  6: 'Somewhat hard',
  7: 'Hard',
  8: 'Very hard',
  9: 'Very, very hard',
  10: 'Maximal',
};

/** Rate of perceived exertion on a 1–10 scale. */
export function RpePicker({ value, onChange }: { value: number | undefined; onChange(value: number | undefined): void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-10 gap-1" role="radiogroup" aria-label="Effort from 1 to 10">
        {Array.from({ length: 10 }, (_, index) => index + 1).map((level) => (
          <button
            key={level}
            type="button"
            role="radio"
            aria-checked={value === level}
            aria-label={`${level}: ${RPE_WORDS[level]}`}
            className={`h-10 rounded-[9px] text-[15px] font-semibold tabular-nums ${
              value === level ? 'bg-tint-fill text-on-tint' : value !== undefined && level < value ? 'bg-tint-soft text-tint-text' : 'bg-fill text-ink'
            }`}
            onClick={() => {
              haptic('tap');
              onChange(value === level ? undefined : level);
            }}
          >
            {level}
          </button>
        ))}
      </div>
      <div className="text-[13px] text-ink-2">{value ? `${value}/10 · ${RPE_WORDS[value]}` : 'Tap how hard the whole session was.'}</div>
    </div>
  );
}
