import { sameBarcode } from '@/domain/barcode';
import type { FoodProduct } from '@/domain/types';
import { useApp } from '@/state/store';

export function findByBarcode(products: readonly FoodProduct[], barcode: string | undefined): FoodProduct | undefined {
  if (!barcode) return undefined;
  return products.find((product) => sameBarcode(product.barcode, barcode));
}

/**
 * Saves a product that came from a lookup or a scan. When the catalog already
 * has the same barcode, that food is updated (keeping its id, price,
 * favourite flag and history) instead of creating a duplicate.
 */
export function saveToCatalog(product: FoodProduct): FoodProduct {
  const state = useApp.getState();
  const existing = state.products.find((item) => item.id === product.id) ?? findByBarcode(state.products, product.barcode);
  if (!existing) return state.saveProduct(product);
  return state.saveProduct({
    ...product,
    id: existing.id,
    createdAt: existing.createdAt,
    favorite: existing.favorite,
    logCount: existing.logCount,
    lastLoggedAt: existing.lastLoggedAt,
    price: product.price ?? existing.price,
    emoji: product.emoji ?? existing.emoji,
    notes: product.notes ?? existing.notes,
  });
}
