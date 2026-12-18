/**
 * Google sign-in for a static web app, using Google's OAuth 2.0 flow for
 * client-side apps with a full-page redirect (no pop-up). Redirects work in
 * an iPhone Home Screen app, where pop-ups often do not.
 *
 * The access token lasts about an hour and is kept on this device only.
 * There is no refresh token in this flow: when it expires, "Refresh" sends
 * the user through Google again, which is instant when they are still
 * signed in (prompt=none).
 *
 * index.html copies the `#access_token=…` fragment to sessionStorage before
 * the app starts, so the router never sees it.
 */

export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const TOKEN_KEY = 'fynnfit.google.token';
const STATE_KEY = 'fynnfit.google.state';
export const RETURN_KEY = 'fynnfit.oauth.return';

export interface GoogleToken {
  accessToken: string;
  /** Epoch ms, a minute before Google's own expiry. */
  expiresAt: number;
  scope: string;
}

export type RedirectResult =
  | { kind: 'token'; token: GoogleToken; silent: boolean }
  | { kind: 'error'; error: string; silent: boolean };

/** The address Google sends the user back to. It must be registered exactly. */
export function redirectUri(): string {
  if (typeof window === 'undefined') return '';
  const { origin, pathname } = window.location;
  return origin + pathname.replace(/index\.html$/, '');
}

export function appOrigin(): string {
  return typeof window === 'undefined' ? '' : window.location.origin;
}

function randomState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function looksLikeClientId(value: string): boolean {
  return /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(value.trim());
}

export interface SignInOptions {
  clientId: string;
  /** `none` refreshes silently; `select_account` lets the user pick an account. */
  prompt?: 'none' | 'consent' | 'select_account' | 'select_account consent';
  loginHint?: string;
}

/** Leaves the app for Google's sign-in page. */
export function startSignIn({ clientId, prompt, loginHint }: SignInOptions): void {
  const state = randomState();
  localStorage.setItem(STATE_KEY, JSON.stringify({ state, at: Date.now(), silent: prompt === 'none' }));
  const params = new URLSearchParams({
    client_id: clientId.trim(),
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: CALENDAR_SCOPES.join(' '),
    include_granted_scopes: 'true',
    state,
  });
  if (prompt) params.set('prompt', prompt);
  if (loginHint) params.set('login_hint', loginHint);
  window.location.assign(`${AUTH_URL}?${params.toString()}`);
}

export function saveToken(token: GoogleToken): void {
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  } catch {
    // Private mode: the token lives for this page only.
  }
  memoryToken = token;
}

let memoryToken: GoogleToken | undefined;

/** The current token, if it has not expired. */
export function loadToken(now = Date.now()): GoogleToken | undefined {
  let token = memoryToken;
  if (!token) {
    try {
      const raw = localStorage.getItem(TOKEN_KEY);
      token = raw ? (JSON.parse(raw) as GoogleToken) : undefined;
    } catch {
      token = undefined;
    }
  }
  if (!token || typeof token.accessToken !== 'string' || token.expiresAt <= now) return undefined;
  memoryToken = token;
  return token;
}

export function clearToken(): void {
  memoryToken = undefined;
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function grantedScopes(token: GoogleToken): { read: boolean; write: boolean } {
  const scopes = token.scope.split(/\s+/);
  const write = scopes.includes('https://www.googleapis.com/auth/calendar.events') || scopes.includes('https://www.googleapis.com/auth/calendar');
  const read = write || scopes.includes('https://www.googleapis.com/auth/calendar.readonly');
  return { read, write };
}

/** Reads and forgets the state saved before leaving for Google. */
function takeSavedState(): { state?: string; silent?: boolean } | null {
  try {
    const value = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null') as { state?: string; silent?: boolean } | null;
    localStorage.removeItem(STATE_KEY);
    return value;
  } catch {
    return null;
  }
}

/** Parses Google's answer after the redirect back to the app (once). */
export function consumeRedirect(fragment?: string | null): RedirectResult | undefined {
  let raw = fragment;
  if (raw === undefined) {
    try {
      raw = sessionStorage.getItem(RETURN_KEY);
      sessionStorage.removeItem(RETURN_KEY);
    } catch {
      raw = null;
    }
  }
  if (!raw) return undefined;
  const params = new URLSearchParams(raw.replace(/^#\/?/, ''));
  const saved = takeSavedState();
  const silent = Boolean(saved?.silent);
  if (!saved?.state || params.get('state') !== saved.state) return { kind: 'error', error: 'state_mismatch', silent };
  const error = params.get('error');
  if (error) return { kind: 'error', error, silent };
  const accessToken = params.get('access_token');
  if (!accessToken) return { kind: 'error', error: 'no_token', silent };
  const expiresIn = Number(params.get('expires_in') ?? '3600');
  const token: GoogleToken = {
    accessToken,
    expiresAt: Date.now() + Math.max(60, (Number.isFinite(expiresIn) ? expiresIn : 3600) - 60) * 1000,
    scope: params.get('scope') ?? CALENDAR_SCOPES.join(' '),
  };
  saveToken(token);
  return { kind: 'token', token, silent };
}

/** Answers to a quick (prompt=none) sign-in that only mean Google wants the person to act. */
const NEEDS_PERSON = new Set(['interaction_required', 'login_required', 'consent_required', 'account_selection_required', 'immediate_failed']);

/**
 * True when a quick sign-in failed only because Google wants the person to sign in or
 * agree again (an expired Google session, or consent that ran out). The app then opens
 * Google's normal sign-in page instead of retrying the quick one, which would fail again.
 */
export function shouldRetryWithPrompt(result: RedirectResult | null | undefined): boolean {
  return result?.kind === 'error' && result.silent && NEEDS_PERSON.has(result.error);
}

/** Explains a sign-in error in plain words. */
export function describeSignInError(error: string): string {
  switch (error) {
    case 'access_denied':
      return 'Google access was not granted.';
    case 'interaction_required':
    case 'login_required':
    case 'consent_required':
    case 'account_selection_required':
    case 'immediate_failed':
      return 'Google needs you to sign in again.';
    case 'state_mismatch':
      return 'The Google sign-in could not be verified. Please try again.';
    case 'redirect_uri_mismatch':
      return 'Google does not know this app’s address yet. Add it to your OAuth client (see Settings › Google Calendar).';
    default:
      return `Google sign-in failed (${error}).`;
  }
}

/** Tells Google to forget the token. The revoke endpoint has no CORS, so this is fire-and-forget. */
export function revokeToken(token: GoogleToken | undefined): void {
  if (!token) return;
  try {
    void fetch(REVOKE_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `token=${encodeURIComponent(token.accessToken)}`,
    }).catch(() => undefined);
  } catch {
    // ignore
  }
}
