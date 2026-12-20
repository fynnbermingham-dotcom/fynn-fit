/**
 * Feature switches decided at build time.
 *
 * AI photo scanning (labels and meals read by the Claude API) is switched off
 * by default, so the app never calls a paid API. Meals estimated by Claude in
 * a chat come in through "Meal from Claude" instead (see `mealImport.ts`).
 * The scanner code is kept: build with `VITE_ENABLE_AI_SCAN=true` to bring
 * the Label and Meal modes and the Scanning settings back.
 */
export const AI_SCANNING_ENABLED: boolean = import.meta.env?.VITE_ENABLE_AI_SCAN === 'true';
