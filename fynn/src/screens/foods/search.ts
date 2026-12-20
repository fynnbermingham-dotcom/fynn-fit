import { cleanBarcode } from '@/domain/barcode';
import { normalizeName } from '@/domain/nutrients';
import type { FoodProduct } from '@/domain/types';

function haystack(product: FoodProduct): string {
  return normalizeName([product.name, product.brand, product.category, product.barcode].filter(Boolean).join(' '));
}

/**
 * Instant local search: every word typed must appear somewhere in the name,
 * brand, category or barcode. Better matches (name starts with the query,
 * often logged, favourites) come first.
 */
export function searchCatalog(products: readonly FoodProduct[], query: string): FoodProduct[] {
  const normalized = normalizeName(query);
  if (!normalized) return [];
  const terms = normalized.split(' ').filter(Boolean);
  const scored: { product: FoodProduct; score: number }[] = [];
  for (const product of products) {
    const text = haystack(product);
    if (!terms.every((term) => text.includes(term))) continue;
    const name = normalizeName(product.name);
    let score = 0;
    if (name === normalized) score += 100;
    else if (name.startsWith(normalized)) score += 60;
    else if (name.split(' ').some((word) => word.startsWith(terms[0] ?? ''))) score += 30;
    if (product.favorite) score += 15;
    score += Math.min(product.logCount, 20);
    scored.push({ product, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
    .map((item) => item.product);
}

/** Digits of a barcode the user typed, when the query looks like one. */
export function barcodeQuery(query: string): string | undefined {
  const digits = cleanBarcode(query);
  return /^\d{8,14}$/.test(digits) && digits.length === query.replace(/\s/g, '').length ? digits : undefined;
}

export function recentProducts(products: readonly FoodProduct[], limit = 40): FoodProduct[] {
  return products
    .filter((product) => product.lastLoggedAt)
    .sort((a, b) => (b.lastLoggedAt ?? '').localeCompare(a.lastLoggedAt ?? ''))
    .slice(0, limit);
}

export function sortByName(products: readonly FoodProduct[]): FoodProduct[] {
  return [...products].sort((a, b) => a.name.localeCompare(b.name));
}

/** The two-letter language of the device, for names from Open Food Facts. */
export function deviceLanguage(): string | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return navigator.language?.slice(0, 2).toLowerCase() || undefined;
}
