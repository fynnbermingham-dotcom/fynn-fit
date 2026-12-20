import { useState } from 'react';
import { customKey } from '@/domain/nutrients';
import type { CustomNutrientDefinition } from '@/domain/types';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { Group } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Page } from '@/ui/overlay';

const UNIT_SUGGESTIONS = ['mg', 'g', 'µg', 'ml', 'IU', 'kcal'];

function NutrientEditor({
  initial,
  onSave,
  onCancel,
  submitLabel,
}: {
  initial: { name: string; unit: string };
  onSave(name: string, unit: string): void;
  onCancel(): void;
  submitLabel: string;
}) {
  const [name, setName] = useState(initial.name);
  const [unit, setUnit] = useState(initial.unit);
  return (
    <form
      className="custom-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim() || !unit.trim()) return;
        onSave(name.trim(), unit.trim());
      }}
    >
      <input
        className="input"
        type="text"
        placeholder="Name, e.g. Iodine, Taurine, Lycopene"
        aria-label="Name"
        value={name}
        maxLength={40}
        autoFocus
        onChange={(event) => setName(event.target.value)}
      />
      <div className="chips chips--wrap" role="radiogroup" aria-label="Unit">
        {UNIT_SUGGESTIONS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={unit === option}
            className="chip chip--on-surface"
            onClick={() => setUnit(option)}
          >
            {option}
          </button>
        ))}
        <input
          className="input custom-editor__unit"
          type="text"
          placeholder="Other unit"
          aria-label="Unit"
          value={UNIT_SUGGESTIONS.includes(unit) ? '' : unit}
          maxLength={12}
          onChange={(event) => setUnit(event.target.value)}
        />
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn--small btn--tinted" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--small btn--primary" disabled={!name.trim() || !unit.trim()}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

export function CustomNutrientsPage() {
  const definitions = useApp((state) => state.customNutrients);
  const goals = useApp((state) => state.goals.nutrients);
  const [editing, setEditing] = useState<string | 'new' | undefined>(undefined);

  const remove = async (definition: CustomNutrientDefinition) => {
    const confirmed = await confirmDialog({
      title: `Delete ${definition.name}?`,
      message: 'It is removed from your goals and the watch list. Foods and diary entries keep the amounts already saved.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;
    useApp.getState().deleteCustomNutrient(definition.id);
    toast(`${definition.name} deleted`);
  };

  return (
    <Page title="Your own nutrients">
      <p className="hint">
        Track anything that is not on a standard label: caffeine, omega-3, iodine, a supplement, or whatever you measure.
        Add amounts to your foods, set a goal and put it on the watch list.
      </p>
      <Group>
        {definitions.map((definition) =>
          editing === definition.id ? (
            <div key={definition.id} className="row row--top">
              <NutrientEditor
                initial={definition}
                submitLabel="Save"
                onCancel={() => setEditing(undefined)}
                onSave={(name, unit) => {
                  useApp.getState().updateCustomNutrient(definition.id, { name, unit });
                  setEditing(undefined);
                }}
              />
            </div>
          ) : (
            <div key={definition.id} className="row">
              <span className="row__main">
                <span className="row__label">{definition.name}</span>
                <span className="row__sub" style={{ display: 'block' }}>
                  in {definition.unit}
                  {goals[customKey(definition.id)] ? ' · goal set' : ''}
                </span>
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Rename ${definition.name}`}
                onClick={() => setEditing(definition.id)}
              >
                <Icon name="edit" size={20} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Delete ${definition.name}`}
                onClick={() => void remove(definition)}
              >
                <Icon name="trash" size={20} className="icon--critical" />
              </button>
            </div>
          ),
        )}
        {editing === 'new' ? (
          <div className="row row--top">
            <NutrientEditor
              initial={{ name: '', unit: 'mg' }}
              submitLabel="Add"
              onCancel={() => setEditing(undefined)}
              onSave={(name, unit) => {
                const definition = useApp.getState().addCustomNutrient(name, unit);
                toast(`${definition.name} added`, { tone: 'success' });
                setEditing(undefined);
              }}
            />
          </div>
        ) : (
          <button type="button" className="row row--tint" onClick={() => setEditing('new')}>
            <span className="row__icon">
              <Icon name="plus" size={18} strokeWidth={2.4} />
            </span>
            <span className="row__main">
              <span className="row__label">Add a nutrient</span>
            </span>
          </button>
        )}
      </Group>
    </Page>
  );
}
