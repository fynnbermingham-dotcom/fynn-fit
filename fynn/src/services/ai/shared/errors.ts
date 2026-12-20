import type { ScanErrorKind } from './contract';

/** A scan that could not be completed, with a message fit to show as is. */
export class ScanFailure extends Error {
  constructor(
    readonly kind: ScanErrorKind,
    message: string = FAILURE_MESSAGES[kind],
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ScanFailure';
  }
}

export const FAILURE_MESSAGES: Record<ScanErrorKind, string> = {
  auth: 'The API key was not accepted. Check the key in Settings.',
  billing: 'The API account has no credit left. Add credit in the Claude Console and try again.',
  'rate-limit': 'Too many scans in a short time. Wait a moment and try again.',
  overloaded: 'The AI service is busy right now. Try again in a moment.',
  refused: 'The AI could not process this photo. Try a different photo.',
  unreadable: 'The AI answer could not be read. Try again, or take a sharper photo.',
  'bad-request': 'The scan request was not accepted. Try a different photo.',
  network: 'The AI service could not be reached. Check your connection and try again.',
  cancelled: 'The scan was cancelled.',
  unknown: 'Something went wrong while scanning. Try again.',
};

const KINDS = Object.keys(FAILURE_MESSAGES) as ScanErrorKind[];

export function isScanErrorKind(value: unknown): value is ScanErrorKind {
  return typeof value === 'string' && (KINDS as string[]).includes(value);
}
