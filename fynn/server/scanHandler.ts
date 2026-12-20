/**
 * Optional scan endpoint ("proxy mode").
 *
 * By default Fynn needs no server: the person using it pastes their own API
 * key into Settings and the app talks to the Claude API directly. Run this
 * endpoint instead when you would rather keep the key on a server, for
 * example to share the app with family without sharing the key.
 *
 * The handler uses only web-standard `Request` and `Response`, so the same
 * function runs on Netlify Functions, Vercel Functions, Cloudflare Workers,
 * Deno and Node 18+. Thin adapters live in `/netlify/functions` and `/api`.
 *
 * Environment variables:
 * - ANTHROPIC_API_KEY  (required) the key used for all scans
 * - SCAN_PROXY_TOKEN   (optional) when set, callers must send it as
 *                      `Authorization: Bearer <token>`; set the same value
 *                      as VITE_AI_PROXY_TOKEN when building the app
 * - ALLOWED_ORIGIN     (optional) the site allowed to call this endpoint,
 *                      for example https://fynn.example.com (default: any)
 * - SCAN_MODEL         (optional) forces one model for every scan
 */
import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_SCAN_MODEL, runScan, toScanFailure } from '../src/services/ai/shared/anthropicCore';
import type {
  ScanErrorBody,
  ScanErrorKind,
  ScanImage,
  ScanRequestBody,
  ScanResponseBody,
} from '../src/services/ai/shared/contract';
import { FAILURE_MESSAGES, ScanFailure } from '../src/services/ai/shared/errors';

export interface ScanEnv {
  ANTHROPIC_API_KEY?: string;
  SCAN_PROXY_TOKEN?: string;
  ALLOWED_ORIGIN?: string;
  SCAN_MODEL?: string;
}

export interface ScanHandlerDeps {
  /** Replaceable in tests. */
  createClient?: (apiKey: string) => Anthropic;
}

/** Models a caller may ask for; anything else falls back to the default. */
const ALLOWED_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const MEDIA_TYPES: readonly ScanImage['mediaType'][] = ['image/jpeg', 'image/png', 'image/webp'];
/** About 5 MB of image once decoded; the app sends far less. */
const MAX_BASE64_LENGTH = 7_000_000;

const STATUS: Record<ScanErrorKind, number> = {
  auth: 500,
  billing: 500,
  'rate-limit': 429,
  overloaded: 503,
  refused: 422,
  unreadable: 502,
  'bad-request': 400,
  network: 502,
  cancelled: 499,
  unknown: 500,
};

function corsHeaders(env: ScanEnv): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN?.trim() || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: ScanResponseBody | ScanErrorBody, status: number, env: ScanEnv): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...corsHeaders(env) },
  });
}

function fail(kind: ScanErrorKind, message: string, status: number, env: ScanEnv): Response {
  return json({ error: { kind, message } }, status, env);
}

/** Compares two strings without leaking where they differ through timing. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

function parseBody(value: unknown, env: ScanEnv): ScanRequestBody | string {
  if (typeof value !== 'object' || value === null) return 'The request body must be a JSON object.';
  const body = value as Record<string, unknown>;
  if (body.task !== 'label' && body.task !== 'meal') return 'Field "task" must be "label" or "meal".';
  const image = body.image as Record<string, unknown> | undefined;
  if (typeof image !== 'object' || image === null) return 'Field "image" is missing.';
  const mediaType = MEDIA_TYPES.find((type) => type === image.mediaType);
  if (!mediaType) return 'Field "image.mediaType" must be image/jpeg, image/png or image/webp.';
  if (typeof image.data !== 'string' || image.data.length === 0) return 'Field "image.data" must be base64 text.';
  if (image.data.length > MAX_BASE64_LENGTH) return 'The image is too large. Send a smaller photo.';
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image.data)) return 'Field "image.data" is not valid base64.';

  const language = typeof body.language === 'string' && /^[a-z]{2}(-[A-Za-z0-9]{2,8})*$/.test(body.language) ? body.language : undefined;
  const hint = typeof body.hint === 'string' ? body.hint.slice(0, 300) : undefined;
  const requested = typeof body.model === 'string' ? body.model : undefined;
  const model = env.SCAN_MODEL?.trim() || (requested && ALLOWED_MODELS.includes(requested) ? requested : DEFAULT_SCAN_MODEL);
  return { task: body.task, image: { mediaType, data: image.data }, language, hint, model };
}

export async function handleScanRequest(request: Request, env: ScanEnv, deps: ScanHandlerDeps = {}): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env) });
  if (request.method !== 'POST') return fail('bad-request', 'Use POST.', 405, env);

  const expectedToken = env.SCAN_PROXY_TOKEN?.trim();
  if (expectedToken) {
    const header = request.headers.get('Authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!safeEqual(token, expectedToken)) return fail('auth', 'This scan service needs a valid access token.', 401, env);
  }

  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return fail('auth', 'The scan service is not set up yet (no API key on the server).', 500, env);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail('bad-request', 'The request body must be JSON.', 400, env);
  }
  const body = parseBody(payload, env);
  if (typeof body === 'string') return fail('bad-request', body, 400, env);

  try {
    const client = deps.createClient?.(apiKey) ?? new Anthropic({ apiKey, maxRetries: 2, timeout: 90_000 });
    const result = await runScan(client, body, { signal: request.signal });
    return json(result, 200, env);
  } catch (error) {
    const failure = error instanceof ScanFailure ? error : toScanFailure(error);
    // Key and credit problems are the operator's to fix, not the caller's.
    const message =
      failure.kind === 'auth' || failure.kind === 'billing'
        ? 'The scan service is not set up correctly. Its API key or credit needs attention.'
        : FAILURE_MESSAGES[failure.kind];
    if (failure.kind !== 'cancelled') console.error(`[scan] ${failure.kind}${failure.status ? ` (${failure.status})` : ''}`);
    return fail(failure.kind, message, STATUS[failure.kind], env);
  }
}
