/**
 * The AI scanner as the rest of the app sees it: `scanLabel` and `scanMeal`.
 *
 * Which engine answers is decided here, in this order:
 *
 * 1. Demo mode chosen in Settings: the built-in example.
 * 2. An API key entered in Settings: the app talks to the Claude API itself.
 * 3. `VITE_AI_PROXY_URL` set at build time: scans go through your own
 *    endpoint, which holds the key (see `/server`).
 * 4. `VITE_ANTHROPIC_API_KEY` set at build time (local development only).
 * 5. Otherwise the built-in example, so the app works with no setup at all.
 */
import { DEFAULT_AI_MODEL } from '@/domain/defaults';
import type { CustomNutrientDefinition, Settings } from '@/domain/types';
import type { PreparedImage } from '../image';
import { getApiKey } from '../secrets';
import { runDemoScan } from './mockProvider';
import { normalizeLabelScan, normalizeMealScan, type LabelDraft, type MealDraft } from './normalize';
import type { ScanRequestBody, ScanResponseBody, ScanTask } from './shared/contract';
import { FAILURE_MESSAGES, isScanErrorKind, ScanFailure } from './shared/errors';

export { ScanFailure } from './shared/errors';
export type { Confidence, LabelDraft, MealDraft, MealItemDraft } from './normalize';

export type ProviderId = 'demo' | 'device-key' | 'proxy' | 'build-key' | 'import';

export interface ProviderInfo {
  id: ProviderId;
  /** False for the built-in example. */
  live: boolean;
  label: string;
  description: string;
}

const env = import.meta.env;

function proxyUrl(): string | undefined {
  return env?.VITE_AI_PROXY_URL?.trim() || undefined;
}

function buildKey(): string | undefined {
  return env?.VITE_ANTHROPIC_API_KEY?.trim() || undefined;
}

/** The model new installs start with (overridable at build time). */
export function defaultModel(): string {
  return env?.VITE_AI_MODEL?.trim() || DEFAULT_AI_MODEL;
}

export function resolveProvider(settings: Pick<Settings, 'ai'>): ProviderInfo {
  if (settings.ai.mode === 'demo') {
    return {
      id: 'demo',
      live: false,
      label: 'Demo mode',
      description: 'Scans return a built-in example. Switch demo mode off to read your own photos.',
    };
  }
  if (getApiKey()) {
    return {
      id: 'device-key',
      live: true,
      label: 'Your API key',
      description: 'Photos are sent straight from this device to the Claude API, using the key stored on this device.',
    };
  }
  if (proxyUrl()) {
    return {
      id: 'proxy',
      live: true,
      label: 'Scan service',
      description: 'Photos are read by the scan service this app was set up with. No key is needed on this device.',
    };
  }
  if (buildKey()) {
    return {
      id: 'build-key',
      live: true,
      label: 'Built-in key',
      description: 'This build includes an API key. Use that only for testing, never for a public site.',
    };
  }
  return {
    id: 'demo',
    live: false,
    label: 'Demo mode',
    description: 'No API key yet, so scans return a built-in example. Add a key to read your own photos.',
  };
}

export interface ScanOptions {
  settings: Pick<Settings, 'ai'>;
  customNutrients: readonly CustomNutrientDefinition[];
  /** Two-letter language for food names, for example "nl". */
  language?: string;
  hint?: string;
  signal?: AbortSignal;
}

interface ScanMeta {
  provider: ProviderId;
  /** True when the result is the built-in example, not a reading of the photo. */
  demo: boolean;
  model: string;
}

export type LabelScanResult = LabelDraft & ScanMeta;
export type MealScanResult = MealDraft & ScanMeta;

async function createClient(apiKey: string) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // The key belongs to the person using the app and never leaves their
  // device except in requests to the API, which is what this flag permits.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90_000 });
}

async function runWithKey(apiKey: string, body: ScanRequestBody, signal: AbortSignal | undefined): Promise<ScanResponseBody> {
  const [client, core] = await Promise.all([createClient(apiKey), import('./shared/anthropicCore')]);
  try {
    return await core.runScan(client, body, { signal });
  } catch (error) {
    throw core.toScanFailure(error);
  }
}

async function runWithProxy(url: string, body: ScanRequestBody, signal: AbortSignal | undefined): Promise<ScanResponseBody> {
  const token = env?.VITE_AI_PROXY_TOKEN?.trim();
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw new ScanFailure('network');
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = undefined;
  }
  const record = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
  if (!response.ok) {
    const error = typeof record.error === 'object' && record.error !== null ? (record.error as Record<string, unknown>) : {};
    const kind = isScanErrorKind(error.kind) ? error.kind : response.status === 401 || response.status === 403 ? 'auth' : 'unknown';
    const message = typeof error.message === 'string' && error.message ? error.message : FAILURE_MESSAGES[kind];
    throw new ScanFailure(kind, message, response.status);
  }
  if (typeof record.result !== 'object' || record.result === null) throw new ScanFailure('unreadable');
  return { result: record.result, model: typeof record.model === 'string' ? record.model : 'unknown' };
}

async function run(task: ScanTask, image: PreparedImage, options: ScanOptions): Promise<ScanResponseBody & { provider: ProviderId }> {
  const provider = resolveProvider(options.settings);
  const body: ScanRequestBody = {
    task,
    image: { mediaType: image.mediaType, data: image.base64 },
    language: options.language,
    hint: options.hint,
    model: options.settings.ai.model || defaultModel(),
  };
  try {
    let response: ScanResponseBody;
    if (provider.id === 'demo') {
      response = await runDemoScan(body, { signal: options.signal });
    } else {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new ScanFailure('network', 'You are offline. Connect to the internet to scan with AI.');
      }
      const key = provider.id === 'device-key' ? getApiKey() : provider.id === 'build-key' ? buildKey() : undefined;
      const url = proxyUrl();
      if (key) response = await runWithKey(key, body, options.signal);
      else if (url) response = await runWithProxy(url, body, options.signal);
      else response = await runDemoScan(body, { signal: options.signal });
    }
    return { ...response, provider: provider.id };
  } catch (error) {
    if (options.signal?.aborted) throw new ScanFailure('cancelled');
    if (error instanceof ScanFailure) throw error;
    throw new ScanFailure('unknown');
  }
}

/** Reads a nutrition label or ingredient list from a photo. */
export async function scanLabel(image: PreparedImage, options: ScanOptions): Promise<LabelScanResult> {
  const { result, model, provider } = await run('label', image, options);
  const draft = normalizeLabelScan(result, { customNutrients: options.customNutrients });
  return { ...draft, provider, demo: provider === 'demo', model };
}

/** Estimates the foods, portions and nutrients on a plate from a photo. */
export async function scanMeal(image: PreparedImage, options: ScanOptions): Promise<MealScanResult> {
  const { result, model, provider } = await run('meal', image, options);
  const draft = normalizeMealScan(result, { customNutrients: options.customNutrients });
  return { ...draft, provider, demo: provider === 'demo', model };
}

export type KeyCheck = { ok: true } | { ok: false; message: string };

/**
 * Checks that an API key works and can use the chosen model, without
 * spending anything: it only asks the API to describe the model.
 */
export async function checkApiKey(apiKey: string, model: string): Promise<KeyCheck> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, message: 'You are offline. Connect to the internet to test the key.' };
  }
  const [client, core] = await Promise.all([createClient(apiKey), import('./shared/anthropicCore')]);
  try {
    await client.models.retrieve(model || defaultModel());
    return { ok: true };
  } catch (error) {
    const failure = core.toScanFailure(error);
    if (failure.status === 404) {
      return { ok: false, message: 'The key works, but this account cannot use the selected model. Pick another model.' };
    }
    return { ok: false, message: failure.message };
  }
}
