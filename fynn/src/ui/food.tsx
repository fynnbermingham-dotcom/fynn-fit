import type { ReactNode } from 'react';
import { defaultPortionEnergy, describeEntryAmount, describeServing } from '@/domain/calc';
import type { EnergyUnit, FoodProduct, LoggedEntry } from '@/domain/types';
import { formatMoney } from '@/domain/units';
import { haptic } from '@/services/haptics';
import { Icon } from './Icon';
import { energyNumber } from './format';

export function Avatar({
  emoji,
  image,
  name,
  large,
}: {
  emoji?: string;
  image?: string;
  name: string;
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
    <span className={className} aria-hidden="true">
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
        <Avatar emoji={product.emoji} image={product.image} name={product.name} />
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

export interface EntryRowProps {
  entry: LoggedEntry;
  energyUnit: EnergyUnit;
  currency: string;
  servingLabel?: string;
  image?: string;
  onOpen(): void;
}

export function EntryRow({ entry, energyUnit, currency, servingLabel, image, onOpen }: EntryRowProps) {
  const amount = describeEntryAmount(entry, servingLabel);
  const meta = [entry.brand, amount].filter(Boolean).join(' · ');
  return (
    <div className="food">
      <button type="button" className="food__main" onClick={onOpen}>
        <Avatar emoji={entry.emoji} image={image} name={entry.name} />
        <span className="food__text">
          <span className="food__name">{entry.name}</span>
          <span className="food__meta">{meta || 'Quick add'}</span>
        </span>
        <span className="food__trail">
          <span className="food__kcal">
            {energyNumber(entry.nutrients.values.energy ?? 0, energyUnit)}
            <span className="food__unit"> {energyUnit}</span>
          </span>
          {entry.cost !== undefined ? <span className="food__cost">{formatMoney(entry.cost, currency)}</span> : null}
        </span>
      </button>
    </div>
  );
}
