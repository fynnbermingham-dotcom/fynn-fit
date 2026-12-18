/**
 * Short beeps for the workout timer, made with the Web Audio API (no sound
 * files). iPhones only allow audio after a tap, so `unlockAudio` must run
 * inside a tap handler before the first beep.
 */
type BeepKind = 'tick' | 'go' | 'done';

let context: AudioContext | undefined;
let enabled = true;

export function setSoundEnabled(value: boolean): void {
  enabled = value;
}

export function unlockAudio(): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    context ??= new Ctor();
    if (context.state === 'suspended') void context.resume();
  } catch {
    context = undefined;
  }
}

function tone(frequency: number, startAt: number, seconds: number, volume = 0.25): void {
  if (!context) return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + seconds + 0.02);
}

export function beep(kind: BeepKind): void {
  if (!enabled || !context || context.state !== 'running') return;
  const now = context.currentTime;
  try {
    if (kind === 'tick') tone(660, now, 0.12);
    else if (kind === 'go') tone(880, now, 0.35, 0.3);
    else {
      tone(660, now, 0.18);
      tone(880, now + 0.2, 0.18);
      tone(1100, now + 0.4, 0.4);
    }
  } catch {
    // Audio is a nice-to-have.
  }
}
