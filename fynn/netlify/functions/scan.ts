/**
 * Netlify adapter for the optional scan endpoint.
 * Deployed automatically when the repository is connected to Netlify.
 * The app then uses it with VITE_AI_PROXY_URL=/api/scan.
 */
import { handleScanRequest } from '../../server/scanHandler';

export default async function handler(request: Request): Promise<Response> {
  return handleScanRequest(request, process.env);
}

export const config = { path: '/api/scan' };
