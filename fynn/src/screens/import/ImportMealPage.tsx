/**
 * "Meal from Claude": paste the meal code Claude wrote in the chat after
 * looking at a photo. The code opens the normal meal review, where amounts
 * can be corrected before anything is logged. No network, no API key.
 */
import { useState } from 'react';
import { mealForTime, todayISO } from '@/domain/dates';
import { parseMealImport } from '@/services/mealImport';
import { haptic } from '@/services/haptics';
import { navigate, type LogTarget } from '@/state/router';
import { useApp } from '@/state/store';
import { Banner } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Page } from '@/ui/overlay';

export function ImportMealPage({ target }: { target?: LogTarget }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const canReadClipboard = typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function';

  const open = (code: string) => {
    const result = parseMealImport(code, useApp.getState().customNutrients);
    if (!result.ok) {
      haptic('warning');
      setError(result.message);
      return;
    }
    setError(undefined);
    haptic('success');
    const { scan, meal, cost, saveAsMeal } = result.value;
    navigate.push({
      name: 'mealReview',
      scan,
      origin: 'import',
      saveAsMeal,
      ...(cost !== undefined ? { cost } : {}),
      target: { meal: meal ?? target?.meal ?? mealForTime(), date: target?.date ?? todayISO() },
    });
  };

  const pasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      setText(clip);
      open(clip);
    } catch {
      setError('Chapsels could not read the clipboard. Tap the box below, choose Paste, then tap Check the meal.');
    }
  };

  return (
    <Page title="Meal from Claude">
      <section className="card stack stack--tight how-to">
        <h2 className="card__title">How it works</h2>
        <ol className="steps">
          <li>
            In your Claude project chat, send a photo of your meal and ask for a <strong>Chapsels meal code</strong>.
          </li>
          <li>
            Tap <strong>Copy</strong> on the code block Claude writes.
          </li>
          <li>Come back here and tap Paste meal code. You can check and adjust everything before it is logged.</li>
        </ol>
      </section>

      {canReadClipboard ? (
        <button type="button" className="btn btn--primary" onClick={() => void pasteFromClipboard()}>
          <Icon name="copy" size={20} /> Paste meal code
        </button>
      ) : null}

      {error ? (
        <Banner tone="warning" title="That did not work">
          {error}
        </Banner>
      ) : null}

      <form
        className="stack stack--tight"
        onSubmit={(event) => {
          event.preventDefault();
          open(text);
        }}
      >
        <label className="group__title" htmlFor="meal-code">
          Or paste it here
        </label>
        <textarea
          id="meal-code"
          className="textarea"
          rows={6}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder='{"fynn": "meal/1", "meal_name": …}'
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="btn btn--tinted" disabled={!text.trim()}>
          Check the meal
        </button>
      </form>
      <p className="hint">
        The code stays on this phone. Chapsels does not send your photos or meals anywhere and needs no API key.
      </p>
    </Page>
  );
}
