import { useState } from 'react';
import { AI_SCANNING_ENABLED } from '@/services/features';
import { offProductUrl } from '@/services/openFoodFacts';
import { haptic } from '@/services/haptics';
import { navigate, type PageRoute } from '@/state/router';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { finalizeProduct, ProductForm } from '@/screens/foods/ProductForm';
import { confirmDialog } from '@/ui/confirm';
import { Banner } from '@/ui/controls';
import { Avatar } from '@/ui/food';
import { Page } from '@/ui/overlay';
import { saveToCatalog } from './catalog';

type ReviewRoute = Extract<PageRoute, { name: 'review' }>;

const TITLES: Record<ReviewRoute['origin'], string> = {
  'label-scan': 'Check the label',
  barcode: 'Check the product',
  search: 'Check the product',
};

/**
 * Everything a scan or lookup produced, fully editable, before it is saved
 * to the user's foods and logged.
 */
export function ReviewScreen({ route }: { route: ReviewRoute }) {
  const [product, setProduct] = useState(route.product);
  const [showErrors, setShowErrors] = useState(false);
  const [dirty, setDirty] = useState(false);
  const scan = route.scan;

  const save = (andLog: boolean) => {
    const result = finalizeProduct(product);
    if (!result.ok) {
      setShowErrors(true);
      toast(result.message, { tone: 'error' });
      return;
    }
    if (scan?.newCustomNutrients.length) useApp.getState().ensureCustomNutrients(scan.newCustomNutrients);
    const saved = saveToCatalog(result.product);
    haptic('success');
    if (andLog) {
      // Replace this page with the portion sheet.
      navigate.back();
      navigate.sheet({
        name: 'log',
        productId: saved.id,
        target: route.target,
        origin: route.origin === 'search' ? 'manual' : route.origin,
      });
    } else {
      toast(`${saved.name} saved to your foods`, { tone: 'success' });
      navigate.back();
    }
  };

  const leave = async () => {
    if (!dirty && route.origin !== 'label-scan') {
      navigate.back();
      return;
    }
    const discard = await confirmDialog({
      title: 'Discard this food?',
      message: 'It has not been saved yet.',
      confirmLabel: 'Discard',
      destructive: true,
    });
    if (discard) navigate.back();
  };

  const hasNutrition = Object.keys(product.nutrients.values).length > 0;

  return (
    <Page
      title={TITLES[route.origin]}
      backLabel="Cancel"
      onBack={() => void leave()}
      footer={
        <>
          <button type="button" className="btn btn--tinted" onClick={() => save(false)}>
            Save only
          </button>
          <button type="button" className="btn btn--primary" onClick={() => save(true)}>
            Save &amp; log
          </button>
        </>
      }
    >
      <div className="review-head">
        <Avatar emoji={product.emoji} image={product.image} name={product.name || '?'} large />
        <div className="log-head__text">
          <div className="log-head__name">{product.name || 'New food'}</div>
          <div className="log-head__meta">
            {[product.brand, product.barcode ? `Barcode ${product.barcode}` : undefined].filter(Boolean).join(' · ') ||
              'Check the details below'}
          </div>
        </div>
      </div>

      {scan?.demo ? (
        <Banner
          tone="demo"
          title="Demo result"
          action={
            <button type="button" className="btn btn--small btn--tinted" onClick={() => navigate.push({ name: 'ai' })}>
              Set up AI scanning
            </button>
          }
        >
          This is a built-in example, not a reading of your photo. Add an API key in Settings to read real labels.
        </Banner>
      ) : null}

      {scan && !scan.demo && scan.confidence !== 'high' ? (
        <Banner tone="warning" title={scan.confidence === 'low' ? 'Hard to read' : 'Please double-check'}>
          {scan.confidence === 'low'
            ? 'Parts of the label were hard to read. Compare the numbers with the package before saving.'
            : 'Most values were read clearly. Compare them with the package before saving.'}
        </Banner>
      ) : null}

      {scan?.warnings.length ? (
        <Banner tone="warning" title="Worth a look">
          <ul className="bullet-list">
            {scan.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Banner>
      ) : null}

      {scan?.notes ? <Banner tone="info" title="From the scan">{scan.notes}</Banner> : null}

      {route.incomplete || (!hasNutrition && route.origin !== 'label-scan') ? (
        <Banner
          tone="info"
          title="No nutrition values yet"
          action={
            AI_SCANNING_ENABLED ? (
              <button
                type="button"
                className="btn btn--small btn--tinted"
                onClick={() => {
                  navigate.back();
                  navigate.push({ name: 'scan', mode: 'label', target: route.target });
                }}
              >
                Scan the label
              </button>
            ) : undefined
          }
        >
          Open Food Facts knows this product but has no nutrition values for it. Type the values from the label below.
        </Banner>
      ) : null}

      <div
        onChangeCapture={() => {
          if (!dirty) setDirty(true);
        }}
      >
        <ProductForm
          value={product}
          onChange={(next) => {
            setDirty(true);
            setProduct(next);
          }}
          showErrors={showErrors}
        />
      </div>

      {route.origin !== 'label-scan' && product.barcode ? (
        <p className="attribution">
          Product data from{' '}
          <a href={offProductUrl(product.barcode)} target="_blank" rel="noreferrer">
            Open Food Facts
          </a>
          , available under the Open Database License.
        </p>
      ) : null}
      {scan && !scan.demo ? <p className="attribution">Read by {scan.model}. AI can make mistakes; check the numbers.</p> : null}
    </Page>
  );
}
