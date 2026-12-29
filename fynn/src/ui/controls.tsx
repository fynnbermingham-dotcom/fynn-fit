import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { formatForInput, parseDecimal, roundTo } from '@/domain/units';
import { haptic } from '@/services/haptics';
import { Icon, type IconName } from './Icon';

// ---------------------------------------------------------------------------
// Segmented control
// ---------------------------------------------------------------------------

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  /** Accessible name of the group. */
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange(value: T): void;
  large?: boolean;
  /** Paper tabs standing on a receipt instead of a switch. */
  tabs?: boolean;
}

export function Segmented<T extends string>({ label, value, options, onChange, large, tabs }: SegmentedProps<T>) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const select = (next: T) => {
    if (next === value) return;
    haptic('tap');
    onChange(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = options[(index + step + options.length) % options.length];
    if (next) select(next.value);
  };
  return (
    <div
      className={`segmented${large ? ' segmented--large' : ''}${tabs ? ' segmented--tabs' : ''}`}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      <span
        className="segmented__thumb"
        aria-hidden="true"
        style={{ width: `calc((100% - 6px) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          className="segmented__option"
          onClick={() => select(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Switch
// ---------------------------------------------------------------------------

export function Switch({ checked, onChange, label }: { checked: boolean; onChange(checked: boolean): void; label: string }) {
  return (
    <span className="switch">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={(event) => {
          haptic('tap');
          onChange(event.target.checked);
        }}
      />
      <span className="switch__track" />
    </span>
  );
}

// ---------------------------------------------------------------------------
// Number input that understands "1,5" as well as "1.5"
// ---------------------------------------------------------------------------

export interface NumberFieldProps {
  value: number | undefined;
  onChange(value: number | undefined): void;
  label: string;
  placeholder?: string;
  /** Maximum decimals shown when the field is not being edited. */
  decimals?: number;
  className?: string;
  id?: string;
  autoFocus?: boolean;
  /** Whole numbers only (shows the plain number pad). */
  integer?: boolean;
  /** Money: always shows two decimals when not being edited ("0,10"). */
  money?: boolean;
}

export function NumberField({
  value,
  onChange,
  label,
  placeholder = '0',
  decimals = 2,
  className = 'field-input',
  id,
  autoFocus,
  integer,
  money,
}: NumberFieldProps) {
  const minDecimals = money ? 2 : 0;
  const [text, setText] = useState(() => formatForInput(value, decimals, minDecimals));
  const [invalid, setInvalid] = useState(false);
  const focused = useRef(false);

  // Follow outside changes, but never rewrite what is being typed.
  useEffect(() => {
    if (!focused.current) setText(formatForInput(value, decimals, minDecimals));
  }, [value, decimals, minDecimals]);

  return (
    <input
      id={id}
      className={className}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      enterKeyHint="done"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={placeholder}
      value={text}
      autoFocus={autoFocus}
      onFocus={(event) => {
        focused.current = true;
        const input = event.currentTarget;
        // Select the old value so typing replaces it (after iOS's own focus work).
        window.setTimeout(() => {
          try {
            input.setSelectionRange(0, input.value.length);
          } catch {
            // Not all input types support selection; ignore.
          }
        }, 0);
      }}
      onBlur={() => {
        focused.current = false;
        setInvalid(false);
        setText(formatForInput(value, decimals, minDecimals));
      }}
      onChange={(event) => {
        const raw = event.target.value;
        setText(raw);
        if (raw.trim() === '') {
          setInvalid(false);
          onChange(undefined);
          return;
        }
        const parsed = parseDecimal(raw);
        if (parsed === undefined || parsed < 0) {
          setInvalid(true);
          return;
        }
        setInvalid(false);
        onChange(parsed);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Stepper: − [ value ] +
// ---------------------------------------------------------------------------

export interface StepperProps {
  value: number | undefined;
  onChange(value: number | undefined): void;
  step: number;
  label: string;
  min?: number;
}

export function Stepper({ value, onChange, step, label, min = 0 }: StepperProps) {
  const nudge = (direction: 1 | -1) => {
    const current = value ?? 0;
    // Snap to the step grid so 135 g + 10 gives 140 g, not 145 g.
    const snapped = direction === 1 ? Math.floor(current / step + 1e-9) * step + step : Math.ceil(current / step - 1e-9) * step - step;
    const next = roundTo(Math.max(min, snapped), 3);
    haptic('tap');
    onChange(next);
  };
  return (
    <div className="stepper">
      <button type="button" className="stepper__btn" onClick={() => nudge(-1)} aria-label={`Less ${label}`}>
        <Icon name="minus" size={22} strokeWidth={2.4} />
      </button>
      <NumberField className="stepper__input" value={value} onChange={onChange} label={label} decimals={2} />
      <button type="button" className="stepper__btn" onClick={() => nudge(1)} aria-label={`More ${label}`}>
        <Icon name="plus" size={22} strokeWidth={2.4} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Search field
// ---------------------------------------------------------------------------

export interface SearchFieldProps {
  value: string;
  onChange(value: string): void;
  placeholder: string;
  onSubmit?: () => void;
  autoFocus?: boolean;
}

export function SearchField({ value, onChange, placeholder, onSubmit, autoFocus }: SearchFieldProps) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="search" role="search">
      <Icon name="search" size={18} className="search__icon" />
      <input
        ref={ref}
        className="search__input"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur();
            onSubmit?.();
          }
        }}
      />
      {value ? (
        <button
          type="button"
          className="search__clear"
          aria-label="Clear search"
          onClick={() => {
            onChange('');
            ref.current?.focus();
          }}
        >
          <Icon name="close" size={16} strokeWidth={2.6} />
        </button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Grouped list (the iOS "inset grouped" look)
// ---------------------------------------------------------------------------

export function Group({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={title ? id : undefined}>
      {title ? (
        <h3 className="group__title" id={id}>
          {title}
        </h3>
      ) : null}
      <div className="group">{children}</div>
      {footer ? <p className="group__footer">{footer}</p> : null}
    </section>
  );
}

export interface RowProps {
  label: ReactNode;
  sub?: ReactNode;
  /** Text shown at the right. */
  value?: ReactNode;
  icon?: IconName;
  /** Makes the row a button. A chevron is shown unless `plain` is set. */
  onClick?: () => void;
  plain?: boolean;
  tone?: 'default' | 'tint' | 'danger';
  /** A control at the right, such as a switch or an input. */
  children?: ReactNode;
  disabled?: boolean;
}

export function Row({ label, sub, value, icon, onClick, plain, tone = 'default', children, disabled }: RowProps) {
  const content = (
    <>
      {icon ? (
        <span className="row__icon">
          <Icon name={icon} size={18} />
        </span>
      ) : null}
      <span className="row__main">
        <span className="row__label">{label}</span>
        {sub ? <span className="row__sub" style={{ display: 'block' }}>{sub}</span> : null}
      </span>
      {value !== undefined ? <span className="row__value">{value}</span> : null}
      {children}
      {onClick && !plain ? <Icon name="chevron-right" size={16} className="row__chevron" strokeWidth={2.4} /> : null}
    </>
  );
  const className = `row${tone === 'tint' ? ' row--tint' : tone === 'danger' ? ' row--danger' : ''}`;
  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} disabled={disabled}>
        {content}
      </button>
    );
  }
  return <div className={className}>{content}</div>;
}

/** A row with a label on the left and an input on the right. */
export function FieldRow({ label, unit, children, htmlFor }: { label: ReactNode; unit?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="row">
      <label className="field__label" htmlFor={htmlFor}>
        {label}
      </label>
      <span className="field">
        {children}
        {unit ? <span className="field__unit">{unit}</span> : null}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Notices
// ---------------------------------------------------------------------------

export type BannerTone = 'info' | 'warning' | 'error' | 'success' | 'demo';

const BANNER_ICON: Record<BannerTone, { icon: IconName; className: string }> = {
  info: { icon: 'info', className: 'icon--tint' },
  warning: { icon: 'warning', className: 'icon--warning' },
  error: { icon: 'alert-circle', className: 'icon--critical' },
  success: { icon: 'check-circle', className: 'icon--good' },
  demo: { icon: 'info', className: 'icon--tint' },
};

export function Banner({ tone = 'info', title, children, action }: { tone?: BannerTone; title?: string; children?: ReactNode; action?: ReactNode }) {
  const { icon, className } = BANNER_ICON[tone];
  return (
    <div className={`banner${tone === 'demo' ? ' banner--tint' : ''}`} role={tone === 'error' ? 'alert' : 'note'}>
      <Icon name={icon} size={20} className={`banner__icon ${className}`} />
      <div className="banner__body">
        {title ? <div className="banner__title">{title}</div> : null}
        {children ? <div className="banner__text">{children}</div> : null}
        {action ? <div style={{ marginTop: 8 }}>{action}</div> : null}
      </div>
    </div>
  );
}

export function Empty({ emoji, title, children, action }: { emoji?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {emoji ? (
        <div className="empty__emoji" aria-hidden="true">
          {emoji}
        </div>
      ) : null}
      <div className="empty__title">{title}</div>
      {children ? <div>{children}</div> : null}
      {action ? <div style={{ marginTop: 10 }}>{action}</div> : null}
    </div>
  );
}

export function Spinner({ light, label = 'Loading' }: { light?: boolean; label?: string }) {
  return <span className={`spinner${light ? ' spinner--light' : ''}`} role="status" aria-label={label} />;
}
