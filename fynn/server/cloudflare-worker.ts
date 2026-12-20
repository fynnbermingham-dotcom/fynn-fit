/**
 * Cloudflare Workers adapter for the optional scan endpoint.
 * Deploy with `npx wrangler deploy server/cloudflare-worker.ts` after
 * storing the key with `npx wrangler secret put ANTHROPIC_API_KEY`.
 */
import { handleScanRequest, type ScanEnv } from './scanHandler';

export default {
  fetch(request: Request, env: ScanEnv): Promise<Response> {
    return handleScanRequest(request, env);
  },
};
