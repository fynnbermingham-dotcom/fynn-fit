import type { CSSProperties, ReactNode } from 'react';
import { defaultPortionEnergy, describeEntryAmount, describeServing } from '@/domain/calc';
import type { EnergyUnit, FoodProduct, LoggedEntry } from '@/domain/types';
import { formatMoney, roundTo } from '@/domain/units';
import { haptic } from '@/services/haptics';
import { Icon } from './Icon';
import { energyNumber } from './format';

/** The colour behind a food in its hatch, by category. */
const HATCH_COLORS: Record<string, string> = {
  'Bread & grains': '#f4b81f',
  'Dairy & eggs': '#7cc4e8',
  Drinks: '#5cc2b0',
  'Fruit & vegetables': '#8fc255',
  'Meat, fish & pulses': '#f28c8c',
  'Nuts & oils': '#d9a066',
  'Ready meals & snacks': '#ee7a2f',
  'Spreads & sweets': '#ea7ba0',
};
const HATCH_FALLBACK = Object.values(HATCH_COLORS);

/** Foods without a known category get a colour from their name, so it never changes. */
export function hatchColor(category: string | undefined, name: string): string {
  const known = category ? HATCH_COLORS[category] : undefined;
  if (known) return known;
  let hash = 0;
  for (const char of category || name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return HATCH_FALLBACK[hash % HATCH_FALLBACK.length] ?? '#f4b81f';
}

function hatchStyle(category: string | undefined, name: string): CSSProperties {
  return { '--hatch': hatchColor(category, name) } as CSSProperties;
}

export function Avatar({
  emoji,
  image,
  name,
  category,
  large,
}: {
  emoji?: string;
  image?: string;
  name: string;
  category?: string;
  large?: boolean;
}) {
  const className = `avatar${large ? ' avatar--large' : ''}`;
  if (image) {
    return (
      <span className={className} aria-hidden="true">
        <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
      </span>
    );
  }
  const fallback = name.trim().charAt(0).toUpperCase() || '?';
  return (
    <span className={className} style={hatchStyle(category, name)} aria-hidden="true">
      {emoji ?? <span className="avatar__letter">{fallback}</span>}
    </span>
  );
}

export interface ProductRowProps {
  product: FoodProduct;
  energyUnit: EnergyUnit;
  onOpen(): void;
  /** One-tap logging. The button is hidden when this is missing. */
  onAdd?: () => void;
  addLabel?: string;
  meta?: ReactNode;
  trailing?: ReactNode;
}

export function productMeta(product: FoodProduct, energyUnit: EnergyUnit): string {
  const energy = defaultPortionEnergy(product);
  const parts = [
    product.brand,
    describeServing(product),
    energy !== undefined ? `${energyNumber(energy, energyUnit)} ${energyUnit}` : undefined,
  ];
  return parts.filter(Boolean).join(' · ');
}

export function ProductRow({ product, energyUnit, onOpen, onAdd, addLabel, meta, trailing }: ProductRowProps) {
  return (
    <div className="food">
      <button type="button" className="food__main" onClick={onOpen}>
        <Avatar emoji={product.emoji} image={product.image} name={product.name} category={product.category} />
        <span className="food__text">
          <span className="food__name">
            {product.name || 'Unnamed food'}
            {product.favorite ? (
              <Icon name="star" size={13} filled className="food__star" label="Favourite" />
            ) : null}
          </span>
          <span className="food__meta">{meta ?? productMeta(product, energyUnit)}</span>
        </span>
      </button>
      {trailing}
      {onAdd ? (
        <button
          type="button"
          className="add-btn hit"
          aria-label={addLabel ?? `Log ${product.name}`}
          onClick={() => {
            haptic('success');
            onAdd();
          }}
        >
          <Icon name="plus" size={20} strokeWidth={2.6} />
        </button>
      ) : null}
    </div>
  );
}

export interface HatchProps {
  product: FoodProduct;
  energyUnit: EnergyUnit;
  /** Tapping the hatch. */
  onOpen(): void;
  openLabel?: string;
  /** Shows a + in the corner for one-tap logging. */
  onAdd?: () => void;
  addLabel?: string;
}

/** One food on the snack wall: a window with the food in it and a label below. */
export function Hatch({ product, energyUnit, onOpen, openLabel, onAdd, addLabel }: HatchProps) {
  const energy = defaultPortionEnergy(product);
  const name = product.name || 'Unnamed food';
  const { size } = product.serving;
  return (
    <div className={`hatch${onAdd ? ' hatch--add' : ''}`} style={hatchStyle(product.category, name)}>
      <button type="button" className="hatch__main" onClick={onOpen} aria-label={openLabel}>
        <span className="hatch__window" aria-hidden="true">
          {product.image ? (
            <img src={product.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          ) : (
            (product.emoji ?? <span className="hatch__letter">{name.trim().charAt(0).toUpperCase() || '?'}</span>)
          )}
        </span>
        <span className="hatch__label">
          <span className="hatch__name">{name}</span>
          <span className="hatch__foot">
            {onAdd ? <span>{size > 0 ? `${roundTo(size, 1)} ${product.serving.unit}` : describeServing(product)}</span> : null}
            {energy !== undefined ? (
              <span>
                {energyNumber(energy, energyUnit)} {energyUnit}
              </span>
            ) : null}
          </span>
        </span>
      </button>
      {product.favorite && onAdd ? (
        <span className="hatch__star">
          <Icon name="star" size={12} filled label="Favourite" />
        </span>
      ) : null}
      {onAdd ? (
        <button
          type="button"
          className="hatch__add hit"
          aria-label={addLabel ?? `Log ${name}`}
          onClick={() => {
            haptic('success');
            onAdd();
          }}
        >
          <Icon name="plus" size={20} strokeWidth={3} />
        </button>
      ) : null}
    </div>
  );
}

export interface ReceiptLineProps {
  entry: LoggedEntry;
  energyUnit: EnergyUnit;
  currency: string;
  servingLabel?: string;
  onOpen(): void;
}

/** One logged food on a meal's receipt: name and amount, energy, price. */
export function ReceiptLine({ entry, energyUnit, currency, servingLabel, onOpen }: ReceiptLineProps) {
  const meta = [entry.brand, describeEntryAmount(entry, servingLabel)].filter(Boolean).join(', ');
  return (
    <button type="button" className="receipt__line" onClick={onOpen}>
      <span>
        {entry.name}
        <span className="receipt__amount">{meta || 'Quick add'}</span>
      </span>
      <span>{energyNumber(entry.nutrients.values.energy ?? 0, energyUnit)}</span>
      <span>{entry.cost !== undefined ? formatMoney(entry.cost, currency) : '–'}</span>
    </button>
  );
}
