import { useState } from 'react';
import { mealForTime, todayISO } from '@/domain/dates';
import { newId } from '@/domain/ids';
import type { FoodProduct } from '@/domain/types';
import { haptic } from '@/services/haptics';
import { navigate, type PageRoute } from '@/state/router';
import { blankProduct, useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { Empty } from '@/ui/controls';
import { Page } from '@/ui/overlay';
import { finalizeProduct, ProductForm } from './ProductForm';

type EditRoute = Extract<PageRoute, { name: 'productEdit' }>;

function initialProduct(route: EditRoute, products: readonly FoodProduct[], settings: ReturnType<typeof useApp.getState>['settings']) {
  if (route.productId) return products.find((product) => product.id === route.productId);
  if (route.duplicateOf) {
    const original = products.find((product) => product.id === route.duplicateOf);
    if (!original) return undefined;
    const now = new Date().toISOString();
    return {
      ...original,
      id: newId(),
      name: `${original.name} (copy)`,
      source: 'custom' as const,
      favorite: false,
      logCount: 0,
      lastLoggedAt: undefined,
      recipe: undefined,
      createdAt: now,
      updatedAt: now,
    };
  }
  return blankProduct(settings, route.barcode ? { barcode: route.barcode } : {});
}

export function ProductEditor({ route }: { route: EditRoute }) {
  const [product, setProduct] = useState<FoodProduct | undefined>(() => {
    const state = useApp.getState();
    return initialProduct(route, state.products, state.settings);
  });
  const [dirty, setDirty] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const isNew = !route.productId;

  if (!product) {
    return (
      <Page title="Edit food">
        <Empty emoji="🗑️" title="This food was deleted" />
      </Page>
    );
  }

  const save = (andLog: boolean) => {
    const result = finalizeProduct(product);
    if (!result.ok) {
      setShowErrors(true);
      toast(result.message, { tone: 'error' });
      return;
    }
    const saved = useApp.getState().saveProduct(result.product);
    haptic('success');
    navigate.back();
    if (andLog) {
      navigate.sheet({ name: 'log', productId: saved.id, target: { meal: mealForTime(), date: todayISO() } });
    } else {
      toast(isNew ? `${saved.name} added to your foods` : 'Changes saved', { tone: 'success' });
    }
  };

  const leave = async () => {
    if (!dirty) {
      navigate.back();
      return;
    }
    const discard = await confirmDialog({
      title: 'Discard your changes?',
      confirmLabel: 'Discard',
      destructive: true,
    });
    if (discard) navigate.back();
  };

  return (
    <Page
      title={isNew ? (route.duplicateOf ? 'Duplicate food' : 'New food') : 'Edit food'}
      backLabel="Cancel"
      onBack={() => void leave()}
      footer={
        isNew ? (
          <>
            <button type="button" className="btn btn--tinted" onClick={() => save(false)}>
              Save
            </button>
            <button type="button" className="btn btn--primary" onClick={() => save(true)}>
              Save &amp; log
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--primary" onClick={() => save(false)}>
            Save changes
          </button>
        )
      }
    >
      {!isNew ? (
        <p className="hint">Changes apply to new entries. Food you already logged keeps the values it was logged with.</p>
      ) : null}
      <ProductForm
        value={product}
        onChange={(next) => {
          setDirty(true);
          setProduct(next);
        }}
        showErrors={showErrors}
      />
    </Page>
  );
}
