import { useState } from 'react';
import { LABEL_FIELD_NAMES, parseLabelText, type ParsedLabel } from '@/domain/labelText';
import type { FoodProduct } from '@/domain/types';
import { toast } from '@/state/toast';
import { Banner } from '@/ui/controls';
import { Icon } from '@/ui/Icon';

const canReadClipboard = typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function';

/** Puts the values read from label text into the product being edited. */
export function applyParsedLabel(product: FoodProduct, parsed: ParsedLabel): FoodProduct {
  const serving =
    parsed.serving && !(product.serving.size > 0)
      ? { ...product.serving, size: parsed.serving.size, unit: parsed.serving.unit }
      : product.serving;
  return {
    ...product,
    serving,
    nutrients: { ...product.nutrients, basis: parsed.basis, values: { ...product.nutrients.values, ...parsed.values } },
  };
}

/**
 * "Paste label text": fills the nutrition fields from text copied with
 * iPhone Live Text. Nothing is uploaded; the text is read on the phone.
 */
export function PasteLabel({ product, onChange }: { product: FoodProduct; onChange: (product: FoodProduct) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ found: string[]; warnings: string[] } | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);

  const fill = (source: string) => {
    const parsed = parseLabelText(source);
    if (parsed.found.length === 0) {
      setResult(undefined);
      setError('No nutrition values were found in this text. Copy the whole nutrition table and try again.');
      return;
    }
    setError(undefined);
    onChange(applyParsedLabel(product, parsed));
    setResult({ found: parsed.found.map((field) => LABEL_FIELD_NAMES[field]), warnings: parsed.warnings });
    toast(`Filled in ${parsed.found.length} values. Check them against the label.`, { tone: 'success' });
  };

  const pasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      setText(clip);
      fill(clip);
    } catch {
      setError('Chapsels could not read the clipboard. Tap the box below, choose Paste, then tap Fill in.');
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        className="btn btn--tinted"
        onClick={() => {
          setOpen(true);
          if (canReadClipboard) void pasteFromClipboard();
        }}
      >
        <Icon name="copy" size={20} /> Paste label text
      </button>
    );
  }

  return (
    <div className="card stack stack--tight paste-label">
      <div className="card__title">Paste label text</div>
      <ol className="steps">
        <li>In the Camera or Photos app, press and hold the nutrition table.</li>
        <li>
          Tap <strong>Select All</strong>, then <strong>Copy</strong>.
        </li>
        <li>Come back and tap Paste. Chapsels fills in the values; check them before saving.</li>
      </ol>
      {canReadClipboard ? (
        <button type="button" className="btn btn--primary" onClick={() => void pasteFromClipboard()}>
          <Icon name="copy" size={20} /> Paste
        </button>
      ) : null}
      <textarea
        className="textarea"
        rows={5}
        aria-label="Label text"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder={'Energie 1530 kJ / 366 kcal\nVetten 12,5 g\n…'}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="btn-row">
        <button type="button" className="btn btn--small btn--tinted" disabled={!text.trim()} onClick={() => fill(text)}>
          Fill in
        </button>
        <button
          type="button"
          className="btn btn--small btn--plain"
          onClick={() => {
            setOpen(false);
            setText('');
            setResult(undefined);
            setError(undefined);
          }}
        >
          Close
        </button>
      </div>
      {error ? (
        <Banner tone="warning" title="That did not work">
          {error}
        </Banner>
      ) : null}
      {result ? (
        <Banner tone={result.warnings.length > 0 ? 'warning' : 'info'} title={`Filled in: ${result.found.join(', ')}`}>
          {result.warnings.length > 0 ? result.warnings.join(' ') : 'Compare each number with the label: phone text recognition can misread glossy or curved packs.'}
        </Banner>
      ) : null}
    </div>
  );
}
