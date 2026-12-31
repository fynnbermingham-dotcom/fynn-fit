/** What club rowing was like, in the check-in and in the log. */
import type { ClubFeedback } from '@/domain/types';
import { haptic } from '@/services/haptics';
import { CLUB_PARTS, CLUB_WENT } from './clubText';
import { ChoicePicker } from './fields';

export function ClubFields({ value, onChange }: { value: ClubFeedback; onChange(value: ClubFeedback): void }) {
  const parts = value.parts ?? [];
  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-[15px] font-semibold">What did you do?</span>
        <div className="chips">
          {CLUB_PARTS.map((part) => {
            const on = parts.includes(part.value);
            return (
              <button
                key={part.value}
                type="button"
                className="chip"
                aria-pressed={on}
                onClick={() => {
                  haptic('tap');
                  onChange({ ...value, parts: on ? parts.filter((item) => item !== part.value) : [...parts, part.value] });
                }}
              >
                {part.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[15px] font-semibold">How did it go?</span>
        <ChoicePicker label="How it went" options={CLUB_WENT} value={value.went} onChange={(went) => onChange({ ...value, went })} />
      </div>
    </>
  );
}
