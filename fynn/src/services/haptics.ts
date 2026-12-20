/**
 * Light tactile feedback for key moments (food logged, barcode found, limit
 * reached). Uses the Vibration API where it exists. iPhones do not support
 * that API, but toggling a native switch control produces the system
 * "tick", so a hidden switch is toggled instead. Everything is best effort:
 * when no feedback is possible the call simply does nothing.
 */

export type HapticKind = 'tap' | 'success' | 'warning';

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  success: [10, 50, 14],
  warning: [18, 60, 18],
};

let enabled = true;
let switchLabel: HTMLLabelElement | undefined;

export function setHapticsEnabled(value: boolean): void {
  enabled = value;
}

function iosSwitch(): HTMLLabelElement | undefined {
  if (switchLabel?.isConnected) return switchLabel;
  if (typeof document === 'undefined') return undefined;
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.tabIndex = -1;
  // `switch` is the WebKit attribute that turns a checkbox into a native
  // toggle, which is what gives the haptic tick on iOS 17.4 and later.
  input.setAttribute('switch', '');
  label.appendChild(input);
  document.body.appendChild(label);
  switchLabel = label;
  return label;
}

export function haptic(kind: HapticKind = 'tap'): void {
  if (!enabled || typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(PATTERNS[kind]);
      return;
    }
    const label = iosSwitch();
    if (!label) return;
    label.click();
    if (kind !== 'tap') window.setTimeout(() => label.click(), 90);
  } catch {
    // Feedback is optional; ignore any failure.
  }
}
