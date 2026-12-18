import { useMemo, useState } from 'react';
import { EQUIPMENT_LABEL } from '@/domain/defaults';
import type { Equipment, LibraryModality, WorkoutTemplate } from '@/domain/types';
import { navigate } from '@/state/router';
import { useLibraryTemplates } from '@/state/selectors';
import { useApp } from '@/state/store';
import { useUi } from '@/state/ui';
import { Chip, IntensityBadge, ModalityIcon } from '@/ui/badges';
import { Empty, SearchField } from '@/ui/controls';
import { MODALITY_LABEL } from '@/ui/format';
import { Icon } from '@/ui/Icon';

const MODALITY_FILTERS: { value: LibraryModality | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'erg', label: 'Erg' },
  { value: 'calisthenics', label: 'Calisthenics' },
  { value: 'home', label: 'Home' },
];

const LENGTH_FILTERS: { value: 0 | 20 | 30 | 45 | 60; label: string }[] = [
  { value: 0, label: 'Any length' },
  { value: 20, label: '≤ 20 min' },
  { value: 30, label: '≤ 30 min' },
  { value: 45, label: '≤ 45 min' },
  { value: 60, label: '≤ 60 min' },
];

export function missingEquipment(template: WorkoutTemplate, owned: readonly Equipment[]): Equipment[] {
  return template.equipment.filter((item) => !owned.includes(item));
}

function normalise(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function LibraryRow({ template, owned }: { template: WorkoutTemplate; owned: readonly Equipment[] }) {
  const missing = missingEquipment(template, owned);
  return (
    <button type="button" className="row" onClick={() => navigate.push({ name: 'workout', template })}>
      <ModalityIcon modality={template.modality} size={36} />
      <span className="row__main">
        <span className="row__label">{template.title}</span>
        <span className="row__sub" style={{ display: 'block' }}>
          {template.durationMin} min · {template.summary}
        </span>
        {missing.length ? (
          <span className="row__sub text-warning" style={{ display: 'block' }}>
            Needs {missing.map((item) => EQUIPMENT_LABEL[item].toLowerCase()).join(' and ')}
          </span>
        ) : null}
      </span>
      <span className="shrink-0">
        <IntensityBadge intensity={template.intensity} />
      </span>
      <Icon name="chevron-right" size={16} className="row__chevron" strokeWidth={2.4} />
    </button>
  );
}

export function LibraryScreen() {
  const templates = useLibraryTemplates();
  const owned = useApp((state) => state.prefs.equipment);
  const planEnabled = useApp((state) => state.prefs.plan.enabled);
  const modality = useUi((state) => state.libraryModality);
  const setModality = useUi((state) => state.setLibraryModality);
  const length = useUi((state) => state.libraryLength);
  const setLength = useUi((state) => state.setLibraryLength);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const words = normalise(query).split(/\s+/).filter(Boolean);
    return templates.filter((template) => {
      if (modality !== 'all' && !template.modalities.includes(modality)) return false;
      if (length && template.durationMin > length + 2) return false;
      if (!planEnabled && template.source === 'plan' && template.plan?.role !== 'test') return false;
      if (words.length) {
        const haystack = normalise(`${template.title} ${template.summary} ${template.focus.join(' ')} ${MODALITY_LABEL[template.modality]}`);
        if (!words.every((word) => haystack.includes(word))) return false;
      }
      return true;
    });
  }, [templates, modality, length, query, planEnabled]);

  const sections = [
    { title: 'My workouts', items: filtered.filter((template) => template.source === 'custom') },
    { title: 'From your training plan', items: filtered.filter((template) => template.source === 'plan') },
    { title: 'Ergometer', items: filtered.filter((template) => template.source === 'library' && template.modality === 'erg') },
    { title: 'Calisthenics', items: filtered.filter((template) => template.source === 'library' && template.modality === 'calisthenics') },
    { title: 'Home', items: filtered.filter((template) => template.source === 'library' && template.modality === 'home') },
  ].filter((section) => section.items.length > 0);

  return (
    <main className="screen">
      <div className="screen__inner stack">
        <header className="large-header">
          <div className="large-header__row">
            <h1 className="large-title">Library</h1>
            <button type="button" className="btn btn--tinted btn--small" onClick={() => navigate.push({ name: 'builder' })}>
              <Icon name="plus" size={16} strokeWidth={2.6} />
              New
            </button>
          </div>
          <p className="large-header__sub">{templates.length} workouts with your current paces and levels</p>
        </header>
        <SearchField value={query} onChange={setQuery} placeholder="Search workouts" />
        <div className="chips no-scrollbar">
          {MODALITY_FILTERS.map((option) => (
            <Chip key={option.value} active={modality === option.value} onClick={() => setModality(option.value)}>
              {option.label}
            </Chip>
          ))}
        </div>
        <div className="chips no-scrollbar">
          {LENGTH_FILTERS.map((option) => (
            <Chip key={option.value} active={length === option.value} onClick={() => setLength(option.value)}>
              {option.label}
            </Chip>
          ))}
        </div>
        {sections.length === 0 ? (
          <Empty emoji="🔎" title="No workouts match">
            Try another filter, or build your own with New.
          </Empty>
        ) : (
          sections.map((section) => (
            <section key={section.title}>
              <h2 className="group__title">{section.title}</h2>
              <div className="group">
                {section.items.map((template) => (
                  <LibraryRow key={template.id} template={template} owned={owned} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </main>
  );
}
