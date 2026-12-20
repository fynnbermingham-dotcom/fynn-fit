import { useEffect, useMemo, useRef, useState } from 'react';
import { MEAL_LABELS } from '@/domain/dates';
import type { FoodProduct } from '@/domain/types';
import { lookupBarcode, OffError, searchProducts } from '@/services/openFoodFacts';
import { isOnline } from '@/services/platform';
import { navigate, type LogTarget } from '@/state/router';
import { useApp } from '@/state/store';
import { barcodeQuery, deviceLanguage, recentProducts, searchCatalog, sortByName } from '@/screens/foods/search';
import { findByBarcode, saveToCatalog } from '@/screens/scan/catalog';
import { quickLog } from '@/screens/today/TodayScreen';
import { Banner, Empty, SearchField, Segmented, Spinner } from '@/ui/controls';
import { ProductRow } from '@/ui/food';
import { Icon } from '@/ui/Icon';
import { AI_SCANNING_ENABLED } from '@/services/features';
import { Sheet } from '@/ui/overlay';
import { MealPicker } from './shared';

type ListTab = 'recent' | 'favorites' | 'all';

type OnlineState =
  | { status: 'idle' }
  | { status: 'loading'; query: string }
  | { status: 'done'; query: string; results: FoodProduct[] }
  | { status: 'error'; query: string; message: string };

const PAGE = 60;

export function AddFoodSheet({ target }: { target: LogTarget }) {
  const products = useApp((state) => state.products);
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const country = useApp((state) => state.settings.openFoodFacts.country);
  const [meal, setMeal] = useState(target.meal);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<ListTab>(() => (products.some((product) => product.lastLoggedAt) ? 'recent' : 'all'));
  const [online, setOnline] = useState<OnlineState>({ status: 'idle' });
  const [limit, setLimit] = useState(PAGE);
  const abort = useRef<AbortController | undefined>(undefined);
  const logTarget: LogTarget = { meal, date: target.date };

  useEffect(() => () => abort.current?.abort(), []);

  const trimmed = query.trim();
  const barcode = barcodeQuery(trimmed);
  const list = useMemo(() => {
    if (trimmed) return searchCatalog(products, trimmed);
    if (tab === 'recent') return recentProducts(products);
    if (tab === 'favorites') return sortByName(products.filter((product) => product.favorite));
    return sortByName(products);
  }, [products, trimmed, tab]);

  const open = (product: FoodProduct) => navigate.sheet({ name: 'log', productId: product.id, target: logTarget });

  const searchOnline = async () => {
    if (trimmed.length < 2) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setOnline({ status: 'loading', query: trimmed });
    try {
      if (barcode) {
        const local = findByBarcode(useApp.getState().products, barcode);
        if (local) {
          setOnline({ status: 'done', query: trimmed, results: [local] });
          return;
        }
        const result = await lookupBarcode(barcode, { signal: controller.signal, language: deviceLanguage() });
        if (result.status === 'found') {
          setOnline({ status: 'idle' });
          navigate.push({
            name: 'review',
            product: result.product,
            origin: 'barcode',
            incomplete: !result.hasNutrition,
            target: logTarget,
          });
        } else {
          setOnline({
            status: 'error',
            query: trimmed,
            message: AI_SCANNING_ENABLED
              ? 'This barcode is not in Open Food Facts yet. Scan the nutrition label instead and it is added to your foods.'
              : 'This barcode is not in Open Food Facts yet. Type in the values from the label once and it is added to your foods.',
          });
        }
        return;
      }
      const results = await searchProducts(trimmed, {
        country,
        language: deviceLanguage(),
        signal: controller.signal,
        pageSize: 24,
      });
      setOnline({ status: 'done', query: trimmed, results });
    } catch (error) {
      if (error instanceof OffError && error.kind === 'aborted') return;
      const message = error instanceof Error ? error.message : 'The search did not work. Try again.';
      setOnline({ status: 'error', query: trimmed, message });
    }
  };

  const onlineResults =
    online.status === 'done'
      ? online.results.map((product) => findByBarcode(products, product.barcode) ?? product)
      : [];
  const catalogIds = new Set(products.map((product) => product.id));

  return (
    <Sheet
      title={`Add to ${MEAL_LABELS[meal].toLowerCase()}`}
      full
      footer={
        <div className="btn-row btn-row--compact">
          <button
            type="button"
            className="btn btn--tinted"
            onClick={() => navigate.push({ name: 'scan', target: logTarget })}
          >
            <Icon name="barcode" size={20} /> Scan
          </button>
          {AI_SCANNING_ENABLED ? null : (
            <button
              type="button"
              className="btn btn--tinted"
              aria-label="Meal from Claude"
              onClick={() => navigate.push({ name: 'importMeal', target: logTarget })}
            >
              <Icon name="sparkles" size={20} /> Claude
            </button>
          )}
          <button
            type="button"
            className="btn btn--tinted"
            aria-label="Create a new food"
            onClick={() => navigate.push({ name: 'productEdit' })}
          >
            <Icon name="plus" size={20} /> Create
          </button>
          <button
            type="button"
            className="btn btn--tinted"
            aria-label="Quick add calories"
            onClick={() => navigate.sheet({ name: 'quickAdd', target: logTarget })}
          >
            <Icon name="bolt" size={20} /> Quick
          </button>
        </div>
      }
    >
      <div className="sheet-section">
        <div className="add-food__tabs stack stack--tight">
          <SearchField
            value={query}
            onChange={(value) => {
              setQuery(value);
              setLimit(PAGE);
              if (online.status !== 'idle' && value.trim() !== online.query) setOnline({ status: 'idle' });
            }}
            placeholder="Search your foods or a barcode"
            onSubmit={() => {
              if (barcode || searchCatalog(products, trimmed).length === 0) void searchOnline();
            }}
          />
          {trimmed ? null : (
            <Segmented
              label="Show"
              value={tab}
              onChange={(value) => {
                setTab(value);
                setLimit(PAGE);
              }}
              options={[
                { value: 'recent', label: 'Recent' },
                { value: 'favorites', label: 'Favourites' },
                { value: 'all', label: 'All foods' },
              ]}
            />
          )}
        </div>

        <MealPicker value={meal} onChange={setMeal} />

        {list.length > 0 ? (
          <div className="group">
            {list.slice(0, limit).map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                energyUnit={energyUnit}
                onOpen={() => open(product)}
                onAdd={() => quickLog(product, meal, target.date)}
                addLabel={`Log ${product.name} to ${MEAL_LABELS[meal].toLowerCase()}`}
              />
            ))}
            {list.length > limit ? (
              <button type="button" className="row row--tint" onClick={() => setLimit((value) => value + PAGE)}>
                <span className="row__main">
                  <span className="row__label">Show more</span>
                </span>
              </button>
            ) : null}
          </div>
        ) : trimmed ? (
          <Empty emoji="🔎" title={`No food called “${trimmed}” yet`}>
            Search Open Food Facts below, scan the package, or create the food yourself.
          </Empty>
        ) : tab === 'favorites' ? (
          <Empty emoji="⭐️" title="No favourites yet">
            Open a food and tap the star to keep it here.
          </Empty>
        ) : tab === 'recent' ? (
          <Empty emoji="🕘" title="Nothing logged yet">
            Foods you log show up here for quick re-logging.
          </Empty>
        ) : (
          <Empty emoji="🍽️" title="Your food list is empty">
            Scan a package or create a food to get started.
          </Empty>
        )}

        {trimmed.length >= 2 ? (
          <section className="add-food__online" aria-label="Open Food Facts">
            {online.status === 'idle' ? (
              <button type="button" className="btn btn--tinted" onClick={() => void searchOnline()}>
                <Icon name="globe" size={20} />
                {barcode ? `Look up barcode ${barcode}` : `Search Open Food Facts for “${trimmed}”`}
              </button>
            ) : null}
            {online.status === 'loading' ? (
              <div className="empty">
                <Spinner label="Searching Open Food Facts" />
                <div>Searching Open Food Facts…</div>
              </div>
            ) : null}
            {online.status === 'error' ? (
              <Banner
                tone={isOnline() ? 'warning' : 'info'}
                title={isOnline() ? 'Nothing found online' : 'You are offline'}
                action={
                  <div className="btn-row">
                    <button type="button" className="btn btn--small btn--tinted" onClick={() => void searchOnline()}>
                      Try again
                    </button>
                    <button
                      type="button"
                      className="btn btn--small btn--tinted"
                      onClick={() =>
                        AI_SCANNING_ENABLED
                          ? navigate.push({ name: 'scan', mode: 'label', target: logTarget })
                          : navigate.push({ name: 'productEdit', ...(barcode ? { barcode } : {}) })
                      }
                    >
                      {AI_SCANNING_ENABLED ? 'Scan label' : 'Type in label'}
                    </button>
                  </div>
                }
              >
                {online.message}
              </Banner>
            ) : null}
            {online.status === 'done' ? (
              onlineResults.length > 0 ? (
                <>
                  <h3 className="group__title">From Open Food Facts</h3>
                  <div className="group">
                    {onlineResults.map((product) => {
                      const inCatalog = catalogIds.has(product.id);
                      return (
                        <ProductRow
                          key={product.id}
                          product={product}
                          energyUnit={energyUnit}
                          onOpen={() =>
                            inCatalog
                              ? open(product)
                              : navigate.push({
                                  name: 'review',
                                  product,
                                  origin: 'search',
                                  incomplete: Object.keys(product.nutrients.values).length === 0,
                                  target: logTarget,
                                })
                          }
                          onAdd={
                            Object.keys(product.nutrients.values).length > 0
                              ? () => quickLog(inCatalog ? product : saveToCatalog(product), meal, target.date)
                              : undefined
                          }
                        />
                      );
                    })}
                  </div>
                  <p className="attribution">Product data © Open Food Facts contributors, ODbL.</p>
                </>
              ) : (
                <Banner
                  tone="info"
                  title="Nothing found online"
                  action={
                    <button
                      type="button"
                      className="btn btn--small btn--tinted"
                      onClick={() =>
                        AI_SCANNING_ENABLED
                          ? navigate.push({ name: 'scan', mode: 'label', target: logTarget })
                          : navigate.push({ name: 'productEdit' })
                      }
                    >
                      {AI_SCANNING_ENABLED ? 'Scan the label' : 'Type in the label'}
                    </button>
                  }
                >
                  {AI_SCANNING_ENABLED
                    ? 'Try fewer words or the brand name, or scan the nutrition label.'
                    : 'Try fewer words or the brand name, or type in the values from the label.'}
                </Banner>
              )
            ) : null}
          </section>
        ) : null}
      </div>
    </Sheet>
  );
}
