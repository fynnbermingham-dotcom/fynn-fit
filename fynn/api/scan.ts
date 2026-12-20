/**
 * Vercel adapter for the optional scan endpoint.
 * Deployed automatically when the repository is connected to Vercel.
 * The app then uses it with VITE_AI_PROXY_URL=/api/scan.
 */
import { handleScanRequest } from '../server/scanHandler';

export const maxDuration = 120;

export function POST(request: Request): Promise<Response> {
  return handleScanRequest(request, process.env);
}

export function OPTIONS(request: Request): Promise<Response> {
  return handleScanRequest(request, process.env);
}
