import { useMemo, useState } from 'react';
import { BREAKFAST_ID, currentBreakfast } from '@/data/standardBreakfast';
import { defaultPortion, entryUnitsFor, portionNutrients } from '@/domain/calc';
import { mealForTime } from '@/domain/dates';
import { isStandardMeal, MAX_RECIPE_ITEMS, MEAL_CATEGORY, mealFields, recipeAmounts, recipeFood } from '@/domain/recipe';
import { KJ_PER_KCAL } from '@/domain/nutrients';
import type { EntryUnit, FoodProduct, MealType, RecipeItem } from '@/domain/types';
import { formatNumber } from '@/domain/units';
import { recentProducts, searchCatalog, sortByName } from '@/screens/foods/search';
import { convertQuantity, MealPicker, PortionPreview, unitLabel } from '@/screens/log/shared';
import { haptic } from '@/services/haptics';
import { navigate, type PageRoute } from '@/state/router';
import { blankProduct, useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { Empty, FieldRow, Group, Row, SearchField, Segmented, Stepper } from '@/ui/controls';
import { Avatar, Hatch } from '@/ui/food';
import { Icon } from '@/ui/Icon';
import { Page } from '@/ui/overlay';

/** An item being edited; the amount can be empty while typing. */
interface DraftItem {
  food: FoodProduct;
  quantity: number | undefined;
  unit: EntryUnit;
}

const EMOJIS = ['🍽️', '🥣', '🥪', '🥗', '🍝', '🍛', '🍕', '🥤', '🍌', '🍳'];
const SHOWN = 12;

function stepFor(item: DraftItem): number {
  if (item.unit === 'serving') return 1;
  return item.food.serving.size > 0 && item.food.serving.size < 20 ? 5 : 10;
}

/** Uses the food's latest values from the catalog, where its unit still fits. */
function refreshed(item: RecipeItem, products: readonly FoodProduct[]): DraftItem {
  const current = products.find((product) => product.id === item.food.id);
  const food = current && entryUnitsFor(current).includes(item.unit) ? recipeFood(current) : item.food;
  return { ...item, food };
}

export function MealBuilder({ route }: { route: Extract<PageRoute, { name: 'mealEdit' }> }) {
  const products = useApp((state) => state.products);
  const energyUnit = useApp((state) => state.settings.energyUnit);
  // Only the meal as it was when the page opened matters here.
  const [original] = useState(() => {
    const saved = products.find((product) => product.id === route.productId);
    const meal = route.productId === BREAKFAST_ID ? currentBreakfast(saved) : saved;
    return meal && isStandardMeal(meal) ? meal : undefined;
  });
  const [name, setName] = useState(original?.name ?? '');
  const [emoji, setEmoji] = useState(original?.emoji ?? '🍽️');
  const [meal, setMeal] = useState<MealType>(original?.recipe.meal ?? mealForTime());
  const [items, setItems] = useState<DraftItem[]>(() => original?.recipe.items.map((item) => refreshed(item, products)) ?? []);
  const [query, setQuery] = useState('');
  const [dirty, setDirty] = useState(false);

  const filled = items.filter((item): item is RecipeItem => (item.quantity ?? 0) > 0);
  const amounts = recipeAmounts(filled);
  const factor = energyUnit === 'kJ' ? KJ_PER_KCAL : 1;

  const choices = useMemo(() => {
    const used = new Set(items.map((item) => item.food.id));
    const free = products.filter((product) => !used.has(product.id) && product.id !== route.productId);
    if (query.trim()) return searchCatalog(free, query);
    const recent = recentProducts(free);
    const recentIds = new Set(recent.map((product) => product.id));
    return [...recent, ...sortByName(free.filter((product) => !recentIds.has(product.id)))];
  }, [products, items, query, route.productId]);

  if (route.productId && !original) {
    return (
      <Page title="Edit meal">
        <Empty emoji="🗑️" title="This meal was deleted" />
      </Page>
    );
  }

  const change = (next: DraftItem[]) => {
    setDirty(true);
    setItems(next);
  };
  const patch = (index: number, part: Partial<DraftItem>) =>
    change(items.map((item, position) => (position === index ? { ...item, ...part } : item)));

  const addFood = (product: FoodProduct) => {
    if (items.length >= MAX_RECIPE_ITEMS) {
      toast(`A meal can hold ${MAX_RECIPE_ITEMS} foods`, { tone: 'error' });
      return;
    }
    haptic('success');
    change([...items, { food: recipeFood(product), ...defaultPortion(product) }]);
    setQuery('');
    toast(`${product.name} added to the meal`, { tone: 'success' });
  };

  const save = () => {
    const title = name.trim();
    if (!title) {
      toast('Give the meal a name first', { tone: 'error' });
      return;
    }
    if (filled.length < items.length) {
      toast('Fill in every amount, or remove that food', { tone: 'error' });
      return;
    }
    const state = useApp.getState();
    // Keep counts and the star as they are now, not as they were on opening.
    const base = state.products.find((product) => product.id === original?.id) ?? original ?? blankProduct(state.settings);
    state.saveProduct({ ...base, name: title, emoji, category: MEAL_CATEGORY, ...mealFields({ meal, items: filled }) });
    haptic('success');
    navigate.back();
    toast(original ? 'Changes saved' : `${title} is on Today, one tap to add`, { tone: 'success' });
  };

  const leave = async () => {
    if (dirty && !(await confirmDialog({ title: 'Discard your changes?', confirmLabel: 'Discard', destructive: true }))) return;
    navigate.back();
  };

  const remove = async () => {
    if (!original) return;
    const confirmed = await confirmDialog({
      title: `Delete ${original.name}?`,
      message: 'Your diary keeps the days you already logged it.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;
    const removed = useApp.getState().deleteProduct(original.id);
    navigate.back();
    if (removed) {
      toast(`${removed.name} deleted`, { action: { label: 'Undo', run: () => useApp.getState().saveProduct(removed) } });
    }
  };

  return (
    <Page
      title={original ? 'Edit meal' : 'New meal'}
      backLabel="Cancel"
      onBack={() => void leave()}
      footer={
        <button type="button" className="btn btn--primary" disabled={items.length === 0} onClick={save}>
          Save meal
        </button>
      }
    >
      <Group>
        <FieldRow label="Name" htmlFor="meal-builder-name">
          <input
            id="meal-builder-name"
            className="input input--plain"
            type="text"
            maxLength={80}
            placeholder="For example, Rowing lunch"
            value={name}
            onChange={(event) => {
              setDirty(true);
              setName(event.target.value);
            }}
          />
        </FieldRow>
      </Group>
      <div className="emoji-row" role="group" aria-label="Picture">
        {[...new Set([emoji, ...EMOJIS])].slice(0, EMOJIS.length).map((value) => (
          <button
            key={value}
            type="button"
            className="emoji-row__btn"
            aria-label={`Picture ${value}`}
            aria-pressed={value === emoji}
            onClick={() => {
              setDirty(true);
              setEmoji(value);
            }}
          >
            {value}
          </button>
        ))}
      </div>

      {original?.id === BREAKFAST_ID ? null : (
        <section className="stack stack--tight" aria-label="Adds to">
          <h2 className="section-title">Adds to</h2>
          <MealPicker
            value={meal}
            onChange={(value) => {
              setDirty(true);
              setMeal(value);
            }}
          />
        </section>
      )}

      <section className="stack stack--tight" aria-label="In this meal">
        <h2 className="section-title">In this meal</h2>
        {items.length === 0 ? <p className="hint">Nothing yet. Tap a food below to add it.</p> : null}
        {items.map((item, index) => {
          const units = entryUnitsFor(item.food);
          const energy = (portionNutrients(item.food, item.quantity ?? 0, item.unit).values.energy ?? 0) * factor;
          return (
            <section key={item.food.id} className="card meal-item" aria-label={item.food.name}>
              <div className="meal-item__head">
                <Avatar emoji={item.food.emoji} name={item.food.name} category={item.food.category} />
                <span className="meal-item__name">{item.food.name}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${item.food.name}`}
                  onClick={() => change(items.filter((_, position) => position !== index))}
                >
                  <Icon name="trash" size={20} />
                </button>
              </div>
              <div className="meal-item__amount">
                <Stepper
                  value={item.quantity}
                  onChange={(quantity) => patch(index, { quantity })}
                  step={stepFor(item)}
                  label={`Amount of ${item.food.name}`}
                />
                {units.length === 1 ? <span className="meal-item__unit">{unitLabel(item.food, item.unit, item.quantity)}</span> : null}
              </div>
              {units.length > 1 ? (
                <Segmented
                  label={`Unit for ${item.food.name}`}
                  value={item.unit}
                  options={units.map((unit) => ({ value: unit, label: unitLabel(item.food, unit, item.quantity) }))}
                  onChange={(unit) =>
                    patch(index, {
                      unit,
                      quantity: item.quantity === undefined ? undefined : convertQuantity(item.food, item.quantity, item.unit, unit),
                    })
                  }
                />
              ) : null}
              <div className="meal-item__nutrients">
                <span>
                  <strong>{formatNumber(energy, 0)}</strong> {energyUnit}
                </span>
              </div>
            </section>
          );
        })}
        {items.length > 0 ? <PortionPreview amounts={amounts} /> : null}
      </section>

      <section className="stack stack--tight" aria-label="Add foods">
        <h2 className="section-title">Add foods</h2>
        <SearchField value={query} onChange={setQuery} placeholder="Search your foods" />
        {choices.length > 0 ? (
          <div className="wall">
            {choices.slice(0, SHOWN).map((product) => (
              <Hatch
                key={product.id}
                product={product}
                energyUnit={energyUnit}
                openLabel={`Add ${product.name} to the meal`}
                onOpen={() => addFood(product)}
              />
            ))}
          </div>
        ) : (
          <p className="hint">No other food found. Create it, or scan it first from Today.</p>
        )}
        {choices.length > SHOWN ? <p className="hint">Search to see your other foods.</p> : null}
        <button type="button" className="btn btn--tinted" onClick={() => navigate.push({ name: 'productEdit' })}>
          Create a food
        </button>
      </section>

      {original && original.id !== BREAKFAST_ID ? (
        <Group>
          <Row label="Delete meal" icon="trash" tone="danger" plain onClick={() => void remove()} />
        </Group>
      ) : null}
    </Page>
  );
}
