import { DEFAULT_DASHBOARD_NUTRIENTS } from './nutrients';
import type { Settings } from './types';

/** Model used for label and meal scans unless the user picks another one. */
export const DEFAULT_AI_MODEL = 'claude-opus-5-5';

export interface AiModelOption {
  id: string;
  label: string;
  hint: string;
}

/** Models offered in Settings. Prices are per scan, rough and in US cents. */
export const AI_MODEL_OPTIONS: readonly AiModelOption[] = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', hint: 'Most accurate. Roughly 3 to 5 cents per scan.' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', hint: 'Fast and accurate. Roughly 2 cents per scan.' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', hint: 'Fastest and cheapest. Well under 1 cent per scan.' },
];

const REGION_CURRENCY: Record<string, string> = {
  US: 'USD',
  GB: 'GBP',
  CH: 'CHF',
  SE: 'SEK',
  NO: 'NOK',
  DK: 'DKK',
  PL: 'PLN',
  CZ: 'CZK',
  HU: 'HUF',
  RO: 'RON',
  CA: 'CAD',
  AU: 'AUD',
  NZ: 'NZD',
  JP: 'JPY',
  IN: 'INR',
};

export const CURRENCY_OPTIONS = [
  'EUR', 'USD', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'CAD', 'AUD', 'NZD', 'JPY', 'INR',
] as const;

/** Open Food Facts country sites that can be used for text search. */
export const OFF_COUNTRY_OPTIONS: readonly { code: string; label: string }[] = [
  { code: 'world', label: 'Worldwide' },
  { code: 'nl', label: 'Netherlands' },
  { code: 'be', label: 'Belgium' },
  { code: 'de', label: 'Germany' },
  { code: 'fr', label: 'France' },
  { code: 'uk', label: 'United Kingdom' },
  { code: 'es', label: 'Spain' },
  { code: 'it', label: 'Italy' },
  { code: 'us', label: 'United States' },
];

function regionOf(locale: string | undefined): string | undefined {
  if (!locale) return undefined;
  try {
    const region = new Intl.Locale(locale).maximize().region;
    return region ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * First-run settings. Units follow European labelling (kcal, salt in grams,
 * euro, week starting on Monday) and adapt to the device region where a
 * different convention is clearly expected.
 */
export function defaultSettings(locale?: string): Settings {
  const region = regionOf(locale);
  const northAmerica = region === 'US' || region === 'CA';
  const offCode = region ? region.toLowerCase().replace('gb', 'uk') : 'world';
  return {
    energyUnit: 'kcal',
    sodiumDisplay: northAmerica ? 'sodium' : 'salt',
    currency: (region && REGION_CURRENCY[region]) || 'EUR',
    theme: 'system',
    weekStartsOn: northAmerica ? 0 : 1,
    dashboardNutrients: [...DEFAULT_DASHBOARD_NUTRIENTS],
    labelRegion: northAmerica ? 'us' : 'eu',
    haptics: true,
    ai: { mode: 'auto', model: DEFAULT_AI_MODEL },
    openFoodFacts: {
      country: OFF_COUNTRY_OPTIONS.some((option) => option.code === offCode) ? offCode : 'world',
    },
    csvStyle: 'auto',
    onboarded: false,
  };
}
