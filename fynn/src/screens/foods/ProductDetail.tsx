import { additiveInfo } from '@/domain/additives';
import { basisUnit, describeServing, per100Amounts, perServingAmounts, portionCost, pricePer100 } from '@/domain/calc';
import { formatShortDate, mealForTime, todayISO } from '@/domain/dates';
import { describeRecipe } from '@/domain/recipe';
import type { ProductSource } from '@/domain/types';
import { formatMoney, formatNumber } from '@/domain/units';
import { offProductUrl } from '@/services/openFoodFacts';
import { haptic } from '@/services/haptics';
import { navigate } from '@/state/router';
import { useProduct } from '@/state/selectors';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { Empty, Group, Row } from '@/ui/controls';
import { Avatar } from '@/ui/food';
import { Icon } from '@/ui/Icon';
import { NavAction, Page } from '@/ui/overlay';
import { editFood } from '@/screens/meals/MyMealsPage';
import { NutritionTable } from './NutritionTable';

const SOURCE_LABELS: Record<ProductSource, string> = {
  sample: 'Sample food',
  custom: 'Created by you',
  barcode: 'Open Food Facts',
  'label-scan': 'Scanned label',
  'meal-scan': 'Meal photo estimate',
  import: 'Imported',
};

export function ProductDetail({ productId }: { productId: string }) {
  const product = useProduct(productId);
  const currency = useApp((state) => state.settings.currency);

  if (!product) {
    return (
      <Page title="Food">
        <Empty emoji="🗑️" title="This food was deleted">
          Diary entries keep the values they were logged with.
        </Empty>
      </Page>
    );
  }

  const per100 = per100Amounts(product);
  const perServing = perServingAmounts(product);
  const unit = basisUnit(product);
  const columns = [
    ...(per100 ? [{ label: `Per 100 ${unit}`, amounts: per100 }] : []),
    ...(perServing && product.serving.size > 0
      ? [{ label: product.serving.label ? `Per ${product.serving.label.replace(/^1\s+/, '')}` : 'Per serving', amounts: perServing }]
      : perServing && !per100
        ? [{ label: 'Per serving', amounts: perServing }]
        : []),
  ];
  const pricePer100Value = pricePer100(product);
  const servingCost = product.serving.size > 0 ? portionCost(product, 1, 'serving') : undefined;

  const remove = async () => {
    const confirmed = await confirmDialog({
      title: `Delete ${product.name}?`,
      message: 'Your diary keeps the entries you already logged with it.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;
    const removed = useApp.getState().deleteProduct(product.id);
    navigate.back();
    if (removed) {
      toast(`${removed.name} deleted`, { action: { label: 'Undo', run: () => useApp.getState().saveProduct(removed) } });
    }
  };

  return (
    <Page
      title={product.name}
      action={<NavAction onClick={() => editFood(product)}>Edit</NavAction>}
      footer={
        <button
          type="button"
          className="btn btn--primary"
          onClick={() =>
            navigate.sheet({ name: 'log', productId: product.id, target: { meal: mealForTime(), date: todayISO() } })
          }
        >
          Log this food
        </button>
      }
    >
      <div className="product-hero">
        <Avatar emoji={product.emoji} image={product.image} name={product.name} category={product.category} large />
        <div className="product-hero__text">
          <h2 className="product-hero__name">{product.name}</h2>
          <div className="log-head__meta">{[product.brand, product.category].filter(Boolean).join(' · ') || SOURCE_LABELS[product.source]}</div>
          <div className="log-head__meta">Serving: {describeServing(product)}</div>
        </div>
        <button
          type="button"
          className={`icon-btn product-hero__star${product.favorite ? ' product-hero__star--on' : ''}`}
          aria-pressed={product.favorite}
          aria-label={product.favorite ? 'Remove from favourites' : 'Add to favourites'}
          onClick={() => {
            haptic('tap');
            useApp.getState().toggleFavorite(product.id);
          }}
        >
          <Icon name="star" size={26} filled={product.favorite} />
        </button>
      </div>

      <section className="stack stack--tight" aria-label="Nutrition">
        <h2 className="section-title">Nutrition</h2>
        <NutritionTable columns={columns} />
        {product.carbsIncludeFiber ? (
          <p className="group__footer">Carbohydrates on this label include fibre; net carbs are shown separately.</p>
        ) : null}
      </section>

      <Group title="Price">
        {product.price ? (
          <>
            <Row
              label="Paid"
              value={`${formatMoney(product.price.amount, currency)} for ${formatNumber(product.price.packageSize, 1)} ${product.price.packageUnit === 'serving' ? (product.price.packageSize === 1 ? 'serving' : 'servings') : product.price.packageUnit}`}
              sub={product.price.store ? `at ${product.price.store}, ${formatShortDate(product.price.updatedAt.slice(0, 10))}` : undefined}
            />
            {pricePer100Value !== undefined ? <Row label={`Per 100 ${unit}`} value={formatMoney(pricePer100Value, currency)} /> : null}
            {servingCost !== undefined ? <Row label="Per serving" value={formatMoney(servingCost, currency)} /> : null}
          </>
        ) : (
          <Row
            label="Add the price you paid"
            icon="coin"
            tone="tint"
            onClick={() => editFood(product)}
          />
        )}
      </Group>

      {product.ingredients || product.additives.length > 0 || product.allergens.length > 0 ? (
        <Group title="Ingredients">
          {product.ingredients ? (
            <div className="row row--top">
              <p className="selectable ingredients">{product.ingredients}</p>
            </div>
          ) : null}
          {product.additives.length > 0 ? (
            <div className="row row--top">
              <div className="stack stack--tight" style={{ width: '100%' }}>
                <span className="card__meta">Additives</span>
                <div className="chips chips--wrap">
                  {product.additives.map((code) => {
                    const info = additiveInfo(code);
                    return (
                      <span key={code} className="chip chip--static" title={info?.class}>
                        <strong>{code}</strong>
                        {info ? ` ${info.name}` : ''}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
          {product.allergens.length > 0 ? <Row label="Allergens" sub={product.allergens.join(', ')} /> : null}
        </Group>
      ) : null}

      <Group title="About this food">
        <Row label="Source" value={SOURCE_LABELS[product.source]} />
        {product.barcode ? <Row label="Barcode" value={product.barcode} /> : null}
        <Row
          label="Logged"
          value={
            product.logCount > 0
              ? `${product.logCount} ${product.logCount === 1 ? 'time' : 'times'}${product.lastLoggedAt ? `, last ${formatShortDate(product.lastLoggedAt.slice(0, 10))}` : ''}`
              : 'Not yet'
          }
        />
        {product.recipe ? <Row label="In this meal" sub={describeRecipe(product.recipe.items)} /> : null}
        {product.notes ? <Row label="Notes" sub={product.notes} /> : null}
      </Group>

      <Group>
        <Row
          label="Duplicate"
          icon="copy"
          onClick={() => navigate.push({ name: 'productEdit', duplicateOf: product.id })}
        />
        <Row label="Delete food" icon="trash" tone="danger" plain onClick={() => void remove()} />
      </Group>

      {product.source === 'barcode' && product.barcode ? (
        <p className="attribution">
          Data from{' '}
          <a href={offProductUrl(product.barcode)} target="_blank" rel="noreferrer">
            Open Food Facts
          </a>{' '}
          (Open Database License). Check it against the package.
        </p>
      ) : null}
    </Page>
  );
}
