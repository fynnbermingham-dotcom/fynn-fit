/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/**
 * Build-time configuration. All of these are optional: without any of them
 * the app still works, and the AI scanner runs in demo mode until a key is
 * entered in Settings. See `.env.example` for what each one does.
 */
interface ImportMetaEnv {
  /** URL of your own scan endpoint (see `server/`). Keeps the API key off the device. */
  readonly VITE_AI_PROXY_URL?: string;
  /** Optional shared secret sent to the scan endpoint as a Bearer token. */
  readonly VITE_AI_PROXY_TOKEN?: string;
  /** Anthropic API key baked into the build. For local development only. */
  readonly VITE_ANTHROPIC_API_KEY?: string;
  /** Default vision model, for example `claude-opus-5-5`. */
  readonly VITE_AI_MODEL?: string;
  /** Set to `true` to bring back AI label and meal scanning (paid Claude API). Off by default. */
  readonly VITE_ENABLE_AI_SCAN?: string;
  /** Override for the Open Food Facts API host. */
  readonly VITE_OFF_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare const __APP_VERSION__: string;
