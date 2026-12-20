import { useMemo, useState } from 'react';
import { mealForTime } from '@/domain/dates';
import type { FoodProduct } from '@/domain/types';
import { navigate } from '@/state/router';
import { useToday } from '@/state/selectors';
import { useApp } from '@/state/store';
import { quickLog } from '@/screens/today/TodayScreen';
import { Empty, SearchField, Segmented } from '@/ui/controls';
import { ProductRow } from '@/ui/food';
import { Icon } from '@/ui/Icon';
import { recentProducts, searchCatalog, sortByName } from './search';

type Filter = 'all' | 'favorites' | 'recent' | 'priced';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'favorites', label: 'Favourites' },
  { value: 'recent', label: 'Recent' },
  { value: 'priced', label: 'Priced' },
];

function groupByCategory(products: readonly FoodProduct[]): [string, FoodProduct[]][] {
  const groups = new Map<string, FoodProduct[]>();
  for (const product of sortByName(products)) {
    const category = product.category?.trim() || 'Other';
    const list = groups.get(category) ?? [];
    list.push(product);
    groups.set(category, list);
  }
  return [...groups.entries()].sort(([a], [b]) => (a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b)));
}

export function FoodsScreen() {
  const products = useApp((state) => state.products);
  const energyUnit = useApp((state) => state.settings.energyUnit);
  const today = useToday();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const filtered = useMemo(() => {
    const base =
      filter === 'favorites'
        ? products.filter((product) => product.favorite)
        : filter === 'recent'
          ? recentProducts(products, 100)
          : filter === 'priced'
            ? products.filter((product) => product.price !== undefined)
            : products;
    return query.trim() ? searchCatalog(base, query) : base;
  }, [products, filter, query]);

  const grouped = !query.trim() && filter === 'all';
  const row = (product: FoodProduct) => (
    <ProductRow
      key={product.id}
      product={product}
      energyUnit={energyUnit}
      onOpen={() => navigate.push({ name: 'product', productId: product.id })}
      onAdd={() => quickLog(product, mealForTime(), today)}
    />
  );

  return (
    <main className="screen tab-screen" aria-label="Foods">
      <div className="screen__inner stack">
        <header className="large-header">
          <div className="large-header__row">
            <h1 className="large-title">Foods</h1>
            <button
              type="button"
              className="icon-btn"
              aria-label="Create a food"
              onClick={() => navigate.push({ name: 'productEdit' })}
            >
              <Icon name="plus" size={26} strokeWidth={2.2} />
            </button>
          </div>
          <p className="large-header__sub">
            {products.length} {products.length === 1 ? 'food' : 'foods'} in your list. Tap + on a food to log it now.
          </p>
        </header>
        <SearchField value={query} onChange={setQuery} placeholder="Search foods, brands or barcodes" />
        <Segmented label="Show" value={filter} onChange={(value) => setFilter(value)} options={FILTERS} />

        {filtered.length === 0 ? (
          query.trim() ? (
            <Empty
              emoji="🔎"
              title="No matching food"
              action={
                <button type="button" className="btn btn--small btn--tinted" onClick={() => navigate.push({ name: 'productEdit' })}>
                  Create “{query.trim()}”
                </button>
              }
            >
              Search Open Food Facts from the Add food screen, or scan the package.
            </Empty>
          ) : filter === 'favorites' ? (
            <Empty emoji="⭐️" title="No favourites yet">
              Open a food and tap the star. Favourites appear first when you log.
            </Empty>
          ) : filter === 'priced' ? (
            <Empty emoji="🏷️" title="No prices yet">
              Add the price you paid to a food and every portion you log is costed.
            </Empty>
          ) : (
            <Empty
              emoji="🍽️"
              title="Nothing here yet"
              action={
                <button type="button" className="btn btn--small btn--tinted" onClick={() => navigate.push({ name: 'scan' })}>
                  Scan a package
                </button>
              }
            />
          )
        ) : grouped ? (
          groupByCategory(filtered).map(([category, list]) => (
            <section key={category} aria-label={category}>
              <h2 className="group__title">{category}</h2>
              <div className="group">{list.map(row)}</div>
            </section>
          ))
        ) : (
          <div className="group">{filtered.map(row)}</div>
        )}
      </div>
    </main>
  );
}
