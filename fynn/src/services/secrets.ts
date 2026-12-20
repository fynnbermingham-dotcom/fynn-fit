/**
 * Storage for secrets, deliberately separate from the app data.
 *
 * The API key a user enters in Settings is kept in this device's local
 * storage only. It is not part of the data store, so it can never end up in
 * a JSON or CSV export, and it is sent nowhere except to the AI provider
 * when a photo is scanned.
 */

const API_KEY_STORAGE_KEY = 'fynn.secret.anthropicApiKey';

let memoryKey: string | undefined;

export function getApiKey(): string | undefined {
  try {
    const stored = localStorage.getItem(API_KEY_STORAGE_KEY);
    if (stored) return stored;
  } catch {
    // Storage blocked: fall back to the in-memory copy.
  }
  return memoryKey;
}

export function setApiKey(key: string | undefined): void {
  const value = key?.trim() || undefined;
  memoryKey = value;
  try {
    if (value) localStorage.setItem(API_KEY_STORAGE_KEY, value);
    else localStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch {
    // Kept in memory for this session only.
  }
}

export function hasApiKey(): boolean {
  return getApiKey() !== undefined;
}

/** "sk-ant-…a1b2": enough to recognise a key without revealing it. */
export function maskApiKey(key: string): string {
  if (key.length <= 12) return '•'.repeat(key.length);
  return `${key.slice(0, 7)}…${key.slice(-4)}`;
}

/** Anthropic API keys start with "sk-ant-"; used for a gentle format hint. */
export function looksLikeAnthropicKey(key: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key.trim());
}
