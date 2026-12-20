/**
 * Runs a label or meal scan against the Claude API with the official SDK.
 *
 * Used in two places with the same behaviour: in the app, when the user has
 * entered their own API key, and on a server, when scans go through a proxy
 * that holds the key (see `/server`).
 *
 * The request asks for structured output (JSON that is guaranteed to match
 * the schema). If the API rejects part of the request, it is retried in a
 * simpler form, down to plain JSON-by-instruction, so a change on the API
 * side degrades the scanner instead of breaking it.
 */
import Anthropic from '@anthropic-ai/sdk';
import { schemaFor, type ScanErrorKind, type ScanRequestBody, type ScanResponseBody } from './contract';
import { FAILURE_MESSAGES, ScanFailure } from './errors';
import { jsonInstruction, systemPrompt, userPrompt } from './prompts';

export { ScanFailure } from './errors';

export const DEFAULT_SCAN_MODEL = 'claude-opus-5-5';

/** Lets the API answer with another model when the first one declines. */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** Models for which the API offers server-side fallbacks. */
function supportsServerFallback(model: string): boolean {
  return /^claude-(fable-5-[12]|opus-5-5|opus-5|sonnet-5-5)$/.test(model);
}

const MAX_OUTPUT_TOKENS = 8000;

function isCreditError(error: unknown): boolean {
  return error instanceof Error && /credit balance|billing/i.test(error.message);
}

/** Converts any thrown value into a `ScanFailure` with a readable message. */
export function toScanFailure(error: unknown): ScanFailure {
  if (error instanceof ScanFailure) return error;
  let kind: ScanErrorKind = 'unknown';
  let status: number | undefined;
  if (error instanceof Anthropic.APIConnectionError) {
    // Includes timeouts. A cancelled request also ends up here.
    kind = 'network';
  } else if (error instanceof Anthropic.APIError) {
    status = typeof error.status === 'number' ? error.status : undefined;
    if (isCreditError(error)) kind = 'billing';
    else if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) kind = 'auth';
    else if (error instanceof Anthropic.RateLimitError) kind = 'rate-limit';
    else if (error instanceof Anthropic.BadRequestError || status === 413) kind = 'bad-request';
    else if (status !== undefined && status >= 500) kind = 'overloaded';
  } else if (error instanceof TypeError) {
    // What `fetch` throws when the network is down or the call is blocked.
    kind = 'network';
  }
  return new ScanFailure(kind, FAILURE_MESSAGES[kind], status);
}

/** Pulls the JSON object out of a model answer, tolerating code fences. */
export function parseModelJson(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const candidates = [trimmed, trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')];
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first !== -1 && last > first) candidates.push(trimmed.slice(first, last + 1));
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      // Try the next, more lenient, candidate.
    }
  }
  return undefined;
}

/** The parts of a Messages API response that are read here. */
interface MessageLike {
  stop_reason: string | null;
  model: string;
  content: readonly unknown[];
}

function textOf(message: MessageLike): string {
  let text = '';
  for (const block of message.content) {
    if (typeof block === 'object' && block !== null && 'type' in block && block.type === 'text' && 'text' in block) {
      if (typeof block.text === 'string') text += block.text;
    }
  }
  return text;
}

export interface RunScanOptions {
  signal?: AbortSignal;
}

/**
 * Sends the photo to Claude and returns the parsed JSON answer.
 * Throws a `ScanFailure` when the scan cannot be completed.
 */
export async function runScan(
  client: Anthropic,
  request: ScanRequestBody,
  options: RunScanOptions = {},
): Promise<ScanResponseBody> {
  const model = request.model?.trim() || DEFAULT_SCAN_MODEL;
  const schema = schemaFor(request.task);
  const requestOptions = { signal: options.signal };

  const image = {
    type: 'image' as const,
    source: { type: 'base64' as const, media_type: request.image.mediaType, data: request.image.data },
  };
  const prompt = userPrompt(request.task, request.language, request.hint);
  const base = {
    model,
    max_tokens: MAX_OUTPUT_TOKENS,
    system: systemPrompt(request.task),
  };
  const messages = [{ role: 'user' as const, content: [image, { type: 'text' as const, text: prompt }] }];
  // Reading a label is transcription; estimating a meal benefits from a
  // little more thought. Thinking itself is left to the model (adaptive).
  const outputConfig = {
    effort: request.task === 'label' ? ('low' as const) : ('medium' as const),
    format: { type: 'json_schema' as const, schema },
  };

  const attempts: (() => Promise<MessageLike>)[] = [];
  if (supportsServerFallback(model)) {
    attempts.push(() =>
      client.beta.messages.create(
        { ...base, messages, output_config: outputConfig, betas: [FALLBACK_BETA], fallbacks: 'default' },
        requestOptions,
      ),
    );
  }
  attempts.push(() => client.messages.create({ ...base, messages, output_config: outputConfig }, requestOptions));
  attempts.push(() =>
    client.messages.create(
      {
        ...base,
        messages: [
          {
            role: 'user' as const,
            content: [image, { type: 'text' as const, text: `${prompt}\n\n${jsonInstruction(schema)}` }],
          },
        ],
      },
      requestOptions,
    ),
  );

  let message: MessageLike | undefined;
  let lastError: unknown;
  for (const attempt of attempts) {
    try {
      message = await attempt();
      break;
    } catch (error) {
      lastError = error;
      // Only a rejected request shape is worth retrying in a simpler form.
      const retryable = error instanceof Anthropic.BadRequestError && !isCreditError(error);
      if (!retryable) break;
    }
  }
  if (!message) {
    if (options.signal?.aborted) throw new ScanFailure('cancelled');
    throw toScanFailure(lastError);
  }

  if (message.stop_reason === 'refusal') throw new ScanFailure('refused', FAILURE_MESSAGES.refused);
  const result = parseModelJson(textOf(message));
  if (result === undefined || typeof result !== 'object' || result === null) {
    throw new ScanFailure('unreadable', FAILURE_MESSAGES.unreadable);
  }
  return { result, model: message.model };
}
