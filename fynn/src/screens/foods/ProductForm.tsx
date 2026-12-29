/**
 * The full editor of a food: names, serving, every nutrient (standard and
 * custom), ingredients, additives, allergens and the price paid. Used for
 * new foods, edits and the review screens after a scan.
 */
import { useMemo, useState } from 'react';
import { PasteLabel } from './PasteLabel';
import { additiveLabel, normalizeAdditive, parseAdditives, sortAdditives } from '@/domain/additives';
import { energyMismatch, pricePer100 } from '@/domain/calc';
import {
  GROUP_LABELS,
  KJ_PER_KCAL,
  SALT_PER_SODIUM,
  STORED_NUTRIENTS,
  type NutrientDefinition,
} from '@/domain/nutrients';
import type {
  CustomNutrientAmount,
  FoodProduct,
  MeasureUnit,
  NutrientBasis,
  ProductPrice,
  StoredNutrientId,
} from '@/domain/types';
import { currencySymbol, formatMoney, formatNumber } from '@/domain/units';
import { useApp } from '@/state/store';
import { Banner, FieldRow, Group, NumberField, Segmented, Switch } from '@/ui/controls';
import { Icon } from '@/ui/Icon';

const CORE_IDS: readonly StoredNutrientId[] = ['energy', 'fat', 'saturatedFat', 'carbs', 'sugars', 'fiber', 'protein', 'sodium'];

const BASIS_OPTIONS: { value: NutrientBasis; label: string }[] = [
  { value: 'per100g', label: 'Per 100 g' },
  { value: 'per100ml', label: 'Per 100 ml' },
  { value: 'perServing', label: 'Per serving' },
];

type EnergyMode = 'kcal' | 'kJ';
type SodiumMode = 'salt' | 'sodium';

export interface ProductFormProps {
  value: FoodProduct;
  onChange(product: FoodProduct): void;
  /** Show the name field as invalid (after a failed save). */
  showErrors?: boolean;
}

function definitionLabel(definition: NutrientDefinition, sodiumMode: SodiumMode): string {
  if (definition.id === 'sodium') return sodiumMode === 'salt' ? 'Salt' : 'Sodium';
  return definition.name;
}

export function ProductForm({ value: product, onChange, showErrors }: ProductFormProps) {
  const settings = useApp((state) => state.settings);
  const customDefinitions = useApp((state) => state.customNutrients);
  const [energyMode, setEnergyMode] = useState<EnergyMode>(settings.energyUnit);
  const [sodiumMode, setSodiumMode] = useState<SodiumMode>(settings.sodiumDisplay);
  const [extraIds, setExtraIds] = useState<StoredNutrientId[]>([]);
  const [adding, setAdding] = useState(false);
  const [newCustom, setNewCustom] = useState<{ name: string; unit: string } | undefined>(undefined);
  const [additiveText, setAdditiveText] = useState('');
  const [allergenText, setAllergenText] = useState(() => product.allergens.join(', '));
  const [priceDraft, setPriceDraft] = useState<{ amount?: number; size?: number; unit: ProductPrice['packageUnit']; store: string }>(
    () => ({
      amount: product.price?.amount,
      size: product.price?.packageSize,
      unit: product.price?.packageUnit ?? (product.nutrients.basis === 'per100ml' ? 'ml' : 'g'),
      store: product.price?.store ?? '',
    }),
  );

  const values = product.nutrients.values;
  const shownIds = useMemo(() => {
    const ids = new Set<StoredNutrientId>([...CORE_IDS, ...extraIds]);
    for (const [id, amount] of Object.entries(values)) if (amount !== undefined) ids.add(id as StoredNutrientId);
    return STORED_NUTRIENTS.filter((definition) => ids.has(definition.id as StoredNutrientId));
  }, [values, extraIds]);
  const hiddenDefinitions = STORED_NUTRIENTS.filter((definition) => !shownIds.includes(definition));
  const basisUnit: MeasureUnit = product.nutrients.basis === 'per100ml' ? 'ml' : product.nutrients.basis === 'perServing' ? product.serving.unit : 'g';
  const mismatch = energyMismatch(values, product.carbsIncludeFiber);

  const update = (patch: Partial<FoodProduct>) => onChange({ ...product, ...patch });
  const setValue = (id: StoredNutrientId, canonical: number | undefined) => {
    const next = { ...values };
    if (canonical === undefined) delete next[id];
    else next[id] = canonical;
    update({ nutrients: { ...product.nutrients, values: next } });
  };
  const setCustom = (custom: CustomNutrientAmount[]) => update({ nutrients: { ...product.nutrients, custom } });

  const factorFor = (id: StoredNutrientId): number => {
    if (id === 'energy' && energyMode === 'kJ') return KJ_PER_KCAL;
    if (id === 'sodium' && sodiumMode === 'salt') return SALT_PER_SODIUM / 1000;
    return 1;
  };
  const unitFor = (definition: NutrientDefinition): string => {
    if (definition.id === 'energy') return energyMode;
    if (definition.id === 'sodium') return sodiumMode === 'salt' ? 'g' : 'mg';
    return definition.unit;
  };

  const writePrice = (draft: typeof priceDraft) => {
    setPriceDraft(draft);
    if (draft.amount === undefined) {
      if (product.price) {
        const { price: _removed, ...rest } = product;
        onChange(rest);
      }
      return;
    }
    if (!(draft.size !== undefined && draft.size > 0)) return;
    const price: ProductPrice = {
      amount: draft.amount,
      packageSize: draft.size,
      packageUnit: draft.unit,
      updatedAt: new Date().toISOString(),
      ...(draft.store.trim() ? { store: draft.store.trim() } : {}),
    };
    update({ price });
  };
  const per100 = pricePer100(product);

  const addAdditive = () => {
    const code = normalizeAdditive(additiveText) ?? normalizeAdditive(`E${additiveText}`);
    if (!code) return;
    update({ additives: sortAdditives([...product.additives, code]) });
    setAdditiveText('');
  };

  const usedCustomIds = new Set(product.nutrients.custom.map((item) => item.id));
  const unusedDefinitions = customDefinitions.filter((definition) => !usedCustomIds.has(definition.id));

  return (
    <div className="stack product-form">
      <Group title="Food">
        <div className="row">
          <input
            className={`input input--plain${showErrors && !product.name.trim() ? ' input--invalid' : ''}`}
            type="text"
            placeholder="Name (required)"
            aria-label="Name"
            aria-invalid={showErrors && !product.name.trim() ? true : undefined}
            value={product.name}
            maxLength={120}
            onChange={(event) => update({ name: event.target.value })}
          />
        </div>
        <div className="row">
          <input
            className="input input--plain"
            type="text"
            placeholder="Brand"
            aria-label="Brand"
            value={product.brand ?? ''}
            maxLength={80}
            onChange={(event) => update({ brand: event.target.value || undefined })}
          />
        </div>
        <div className="row">
          <input
            className="input input--plain"
            type="text"
            placeholder="Category, e.g. Dairy"
            aria-label="Category"
            value={product.category ?? ''}
            maxLength={60}
            onChange={(event) => update({ category: event.target.value || undefined })}
          />
          <input
            className="input input--plain input--emoji"
            type="text"
            placeholder="🍽️"
            aria-label="Emoji"
            value={product.emoji ?? ''}
            maxLength={8}
            onChange={(event) => update({ emoji: event.target.value.trim() || undefined })}
          />
        </div>
        <div className="row">
          <input
            className="input input--plain"
            type="text"
            inputMode="numeric"
            placeholder="Barcode"
            aria-label="Barcode"
            value={product.barcode ?? ''}
            maxLength={14}
            onChange={(event) => update({ barcode: event.target.value.replace(/\D/g, '') || undefined })}
          />
        </div>
      </Group>

      <Group
        title="Serving"
        footer="The serving is what one tap logs, for example 1 slice of 35 g. Leave it empty to log in grams."
      >
        <FieldRow label="Serving size" unit={product.serving.unit} htmlFor="serving-size">
          <NumberField
            id="serving-size"
            value={product.serving.size > 0 ? product.serving.size : undefined}
            onChange={(size) => update({ serving: { ...product.serving, size: size ?? 0 } })}
            label="Serving size"
          />
        </FieldRow>
        <div className="row">
          <span className="field__label">Measured in</span>
          <Segmented
            label="Serving unit"
            value={product.serving.unit}
            onChange={(unit) => update({ serving: { ...product.serving, unit } })}
            options={[
              { value: 'g', label: 'grams' },
              { value: 'ml', label: 'millilitres' },
            ]}
          />
        </div>
        <div className="row">
          <input
            className="input input--plain"
            type="text"
            placeholder="Serving name, e.g. 1 slice"
            aria-label="Serving name"
            value={product.serving.label ?? ''}
            maxLength={40}
            onChange={(event) => update({ serving: { ...product.serving, label: event.target.value || undefined } })}
          />
        </div>
        <FieldRow label="Servings per pack" htmlFor="servings-per-pack">
          <NumberField
            id="servings-per-pack"
            value={product.serving.servingsPerContainer}
            onChange={(count) => update({ serving: { ...product.serving, servingsPerContainer: count } })}
            label="Servings per pack"
            placeholder="–"
          />
        </FieldRow>
      </Group>

      <section className="stack stack--tight" aria-label="Nutrition">
        <div className="section-head">
          <h2 className="section-title">Nutrition</h2>
        </div>
        <PasteLabel product={product} onChange={onChange} />
        <Segmented
          label="Values are"
          value={product.nutrients.basis}
          onChange={(basis) => update({ nutrients: { ...product.nutrients, basis } })}
          options={BASIS_OPTIONS}
        />
        {mismatch ? (
          <Banner tone="warning" title="Check the energy">
            The label says {formatNumber(mismatch.stated, 0)} kcal, but the macros add up to about{' '}
            {formatNumber(mismatch.estimated, 0)} kcal. One of the numbers may be misread.
          </Banner>
        ) : null}
        <div className="group nutri-edit">
          {shownIds.map((definition) => {
            const id = definition.id as StoredNutrientId;
            const factor = factorFor(id);
            const canonical = values[id];
            const removable = !CORE_IDS.includes(id);
            const isChild = definition.parent !== undefined;
            return (
              <div key={id} className={`nutri-edit__row${isChild ? ' nutri-edit__row--sub' : ''}`}>
                <label className="nutri-edit__name" htmlFor={`nutrient-${id}`}>
                  {definitionLabel(definition, sodiumMode).replace(/^of which /i, '')}
                </label>
                <NumberField
                  id={`nutrient-${id}`}
                  className="field-input nutri-edit__input"
                  value={canonical === undefined ? undefined : canonical * factor}
                  onChange={(shown) => setValue(id, shown === undefined ? undefined : shown / factor)}
                  label={`${definitionLabel(definition, sodiumMode)} in ${unitFor(definition)}`}
                  decimals={id === 'energy' ? 0 : 3}
                  placeholder="–"
                />
                {id === 'energy' || id === 'sodium' ? (
                  <button
                    type="button"
                    className="nutri-edit__unit nutri-edit__unit--toggle"
                    aria-label={
                      id === 'energy'
                        ? `Energy is entered in ${energyMode}. Switch to ${energyMode === 'kcal' ? 'kJ' : 'kcal'}`
                        : `Entered as ${sodiumMode} in ${unitFor(definition)}. Switch to ${sodiumMode === 'salt' ? 'sodium in mg' : 'salt in g'}`
                    }
                    onClick={() =>
                      id === 'energy'
                        ? setEnergyMode((mode) => (mode === 'kcal' ? 'kJ' : 'kcal'))
                        : setSodiumMode((mode) => (mode === 'salt' ? 'sodium' : 'salt'))
                    }
                  >
                    {unitFor(definition)}
                    <Icon name="refresh" size={13} strokeWidth={2.4} />
                  </button>
                ) : (
                  <span className="nutri-edit__unit">{unitFor(definition)}</span>
                )}
                {removable ? (
                  <button
                    type="button"
                    className="nutri-edit__remove"
                    aria-label={`Remove ${definition.name}`}
                    onClick={() => {
                      setValue(id, undefined);
                      setExtraIds((ids) => ids.filter((item) => item !== id));
                    }}
                  >
                    <Icon name="close" size={14} strokeWidth={2.6} />
                  </button>
                ) : (
                  <span className="nutri-edit__remove" aria-hidden="true" />
                )}
              </div>
            );
          })}
          {product.nutrients.custom.map((item, index) => (
            <div key={item.id} className="nutri-edit__row nutri-edit__row--custom">
              <label className="nutri-edit__name" htmlFor={`custom-${item.id}`}>
                {item.name}
              </label>
              <NumberField
                id={`custom-${item.id}`}
                className="field-input nutri-edit__input"
                value={item.amount}
                onChange={(amount) =>
                  setCustom(
                    product.nutrients.custom.map((entry, position) =>
                      position === index ? { ...entry, amount: amount ?? 0 } : entry,
                    ),
                  )
                }
                label={`${item.name} in ${item.unit}`}
                decimals={3}
              />
              <span className="nutri-edit__unit">{item.unit}</span>
              <button
                type="button"
                className="nutri-edit__remove"
                aria-label={`Remove ${item.name}`}
                onClick={() => setCustom(product.nutrients.custom.filter((_, position) => position !== index))}
              >
                <Icon name="close" size={14} strokeWidth={2.6} />
              </button>
            </div>
          ))}
          <button type="button" className="row row--tint" onClick={() => setAdding((open) => !open)} aria-expanded={adding}>
            <span className="row__icon">
              <Icon name="plus" size={18} strokeWidth={2.4} />
            </span>
            <span className="row__main">
              <span className="row__label">Add a nutrient</span>
            </span>
            <Icon name={adding ? 'chevron-up' : 'chevron-down'} size={16} className="row__chevron" strokeWidth={2.4} />
          </button>
        </div>
        <p className="group__footer">
          {product.nutrients.basis === 'perServing'
            ? 'Amounts for one serving, as printed on the label.'
            : `Amounts per 100 ${basisUnit}, as printed on the label.`}{' '}
          Tap kcal or salt to enter kJ or sodium instead.
        </p>

        {adding ? (
          <div className="card add-nutrient">
            {(['macros', 'minerals', 'vitamins'] as const).map((group) => {
              const options = hiddenDefinitions.filter((definition) => definition.group === group && !definition.derived);
              if (options.length === 0) return null;
              return (
                <div key={group} className="stack stack--tight">
                  <div className="card__meta">{GROUP_LABELS[group]}</div>
                  <div className="chips chips--wrap">
                    {options.map((definition) => (
                      <button
                        key={definition.id}
                        type="button"
                        className="chip chip--on-surface"
                        onClick={() => setExtraIds((ids) => [...ids, definition.id as StoredNutrientId])}
                      >
                        {definition.name}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            <div className="stack stack--tight">
              <div className="card__meta">Your own nutrients</div>
              <div className="chips chips--wrap">
                {unusedDefinitions.map((definition) => (
                  <button
                    key={definition.id}
                    type="button"
                    className="chip chip--on-surface"
                    onClick={() =>
                      setCustom([
                        ...product.nutrients.custom,
                        { id: definition.id, name: definition.name, unit: definition.unit, amount: 0 },
                      ])
                    }
                  >
                    {definition.name} ({definition.unit})
                  </button>
                ))}
                <button type="button" className="chip chip--on-surface" onClick={() => setNewCustom({ name: '', unit: 'mg' })}>
                  <Icon name="plus" size={14} strokeWidth={2.6} /> New…
                </button>
              </div>
              {newCustom ? (
                <form
                  className="new-custom"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!newCustom.name.trim()) return;
                    const definition = useApp.getState().addCustomNutrient(newCustom.name, newCustom.unit || 'g');
                    if (!product.nutrients.custom.some((item) => item.id === definition.id)) {
                      setCustom([
                        ...product.nutrients.custom,
                        { id: definition.id, name: definition.name, unit: definition.unit, amount: 0 },
                      ]);
                    }
                    setNewCustom(undefined);
                  }}
                >
                  <input
                    className="input"
                    type="text"
                    placeholder="Name, e.g. Iodine or Taurine"
                    aria-label="Name of the new nutrient"
                    value={newCustom.name}
                    maxLength={40}
                    autoFocus
                    onChange={(event) => setNewCustom({ ...newCustom, name: event.target.value })}
                  />
                  <input
                    className="input new-custom__unit"
                    type="text"
                    placeholder="Unit"
                    aria-label="Unit"
                    value={newCustom.unit}
                    maxLength={12}
                    onChange={(event) => setNewCustom({ ...newCustom, unit: event.target.value })}
                  />
                  <button type="submit" className="btn btn--small btn--primary" disabled={!newCustom.name.trim()}>
                    Add
                  </button>
                </form>
              ) : null}
            </div>
          </div>
        ) : null}

        <Group footer="On US and Canadian labels, carbohydrates include fibre. Chapsels then subtracts the fibre to get net carbs.">
          <div className="row">
            <span className="row__main">
              <span className="row__label">Carbs include fibre</span>
            </span>
            <Switch
              checked={product.carbsIncludeFiber}
              onChange={(checked) => update({ carbsIncludeFiber: checked })}
              label="Carbohydrates include fibre"
            />
          </div>
        </Group>
      </section>

      <Group title="Price paid" footer={per100 !== undefined ? `That is ${formatMoney(per100, settings.currency)} per 100 ${priceDraft.unit === 'ml' ? 'ml' : priceDraft.unit === 'g' ? 'g' : basisUnit}.` : 'Every logged portion of this food is then costed automatically.'}>
        <FieldRow label="Price" unit={currencySymbol(settings.currency)} htmlFor="price-amount">
          <NumberField
            id="price-amount"
            money
            value={priceDraft.amount}
            onChange={(amount) => writePrice({ ...priceDraft, amount })}
            label="Price paid"
          />
        </FieldRow>
        <FieldRow
          label="For"
          unit={priceDraft.unit === 'serving' ? (priceDraft.size === 1 ? 'serving' : 'servings') : priceDraft.unit}
          htmlFor="price-size"
        >
          <NumberField
            id="price-size"
            value={priceDraft.size}
            onChange={(size) => writePrice({ ...priceDraft, size })}
            label="Package size"
          />
        </FieldRow>
        <div className="row">
          <span className="field__label">Unit</span>
          <Segmented
            label="Package unit"
            value={priceDraft.unit}
            onChange={(unit) => writePrice({ ...priceDraft, unit })}
            options={[
              { value: 'g', label: 'g' },
              { value: 'ml', label: 'ml' },
              { value: 'serving', label: 'servings' },
            ]}
          />
        </div>
        <div className="row">
          <input
            className="input input--plain"
            type="text"
            placeholder="Shop (optional)"
            aria-label="Shop"
            value={priceDraft.store}
            maxLength={60}
            onChange={(event) => writePrice({ ...priceDraft, store: event.target.value })}
          />
        </div>
      </Group>

      <Group title="Ingredients & additives">
        <div className="row row--top">
          <textarea
            className="textarea textarea--plain"
            placeholder="Ingredients, as on the package"
            aria-label="Ingredients"
            rows={4}
            value={product.ingredients ?? ''}
            onChange={(event) => update({ ingredients: event.target.value || undefined })}
          />
        </div>
        <div className="row row--top">
          <div className="stack stack--tight" style={{ width: '100%' }}>
            {product.additives.length > 0 ? (
              <div className="chips chips--wrap" aria-label="Additives">
                {product.additives.map((code) => (
                  <span key={code} className="chip chip--static">
                    {additiveLabel(code)}
                    <button
                      type="button"
                      className="chip__remove"
                      aria-label={`Remove ${code}`}
                      onClick={() => update({ additives: product.additives.filter((item) => item !== code) })}
                    >
                      <Icon name="close" size={14} strokeWidth={2.6} />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <span className="hint">No additives (E-numbers) recorded.</span>
            )}
            <form
              className="inline-add"
              onSubmit={(event) => {
                event.preventDefault();
                addAdditive();
              }}
            >
              <input
                className="input"
                type="text"
                placeholder="Add an E-number, e.g. E330"
                aria-label="Add an E-number"
                value={additiveText}
                maxLength={8}
                onChange={(event) => setAdditiveText(event.target.value)}
              />
              <button type="submit" className="btn btn--small btn--tinted" disabled={!additiveText.trim()}>
                Add
              </button>
            </form>
            {product.ingredients && parseAdditives(product.ingredients).some((code) => !product.additives.includes(code)) ? (
              <button
                type="button"
                className="card__link"
                onClick={() => update({ additives: sortAdditives([...product.additives, ...parseAdditives(product.ingredients)]) })}
              >
                Add the E-numbers found in the ingredients
              </button>
            ) : null}
          </div>
        </div>
        <div className="row">
          <input
            className="input input--plain"
            type="text"
            placeholder="Allergens, separated by commas"
            aria-label="Allergens"
            value={allergenText}
            onChange={(event) => {
              setAllergenText(event.target.value);
              update({
                allergens: event.target.value
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean),
              });
            }}
          />
        </div>
      </Group>

      <Group title="Notes">
        <div className="row row--top">
          <textarea
            className="textarea textarea--plain"
            placeholder="Anything to remember about this food"
            aria-label="Notes"
            rows={2}
            value={product.notes ?? ''}
            onChange={(event) => update({ notes: event.target.value || undefined })}
          />
        </div>
      </Group>
    </div>
  );
}

/** Cleans up a product before it is saved. Returns an error message or the product. */
export function finalizeProduct(product: FoodProduct): { ok: true; product: FoodProduct } | { ok: false; message: string } {
  const name = product.name.trim();
  if (!name) return { ok: false, message: 'Give the food a name first.' };
  const allergens = product.allergens.map((item) => item.trim()).filter(Boolean);
  const custom = product.nutrients.custom.filter((item) => Number.isFinite(item.amount));
  const cleaned: FoodProduct = {
    ...product,
    name,
    brand: product.brand?.trim() || undefined,
    category: product.category?.trim() || undefined,
    allergens,
    nutrients: { ...product.nutrients, custom },
  };
  for (const key of Object.keys(cleaned) as (keyof FoodProduct)[]) {
    if (cleaned[key] === undefined) delete cleaned[key];
  }
  return { ok: true, product: cleaned };
}
