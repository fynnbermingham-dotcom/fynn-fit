import { useState } from 'react';
import { AI_MODEL_OPTIONS, OFF_COUNTRY_OPTIONS } from '@/domain/defaults';
import { checkApiKey, resolveProvider } from '@/services/ai';
import { getApiKey, looksLikeAnthropicKey, maskApiKey, setApiKey } from '@/services/secrets';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { confirmDialog } from '@/ui/confirm';
import { Banner, Group, Spinner, Switch } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Page } from '@/ui/overlay';

type TestState = { status: 'idle' } | { status: 'testing' } | { status: 'ok' } | { status: 'failed'; message: string };

export function AiSettingsPage() {
  const settings = useApp((state) => state.settings);
  const update = useApp((state) => state.updateSettings);
  const [storedKey, setStoredKey] = useState(() => getApiKey());
  const [draft, setDraft] = useState('');
  const [test, setTest] = useState<TestState>({ status: 'idle' });
  const provider = resolveProvider(settings);
  const demoForced = settings.ai.mode === 'demo';

  const runTest = async (key: string) => {
    setTest({ status: 'testing' });
    const result = await checkApiKey(key, settings.ai.model);
    setTest(result.ok ? { status: 'ok' } : { status: 'failed', message: result.message });
  };

  const saveKey = async () => {
    const key = draft.trim();
    if (!key) return;
    if (!looksLikeAnthropicKey(key)) {
      const proceed = await confirmDialog({
        title: 'This does not look like a Claude API key',
        message: 'Claude API keys start with “sk-ant-”. Save it anyway?',
        confirmLabel: 'Save anyway',
      });
      if (!proceed) return;
    }
    setApiKey(key);
    setStoredKey(key);
    setDraft('');
    if (demoForced) update({ ai: { ...settings.ai, mode: 'auto' } });
    toast('API key saved on this device', { tone: 'success' });
    void runTest(key);
  };

  const removeKey = async () => {
    const confirmed = await confirmDialog({
      title: 'Remove the API key?',
      message: 'Label and meal scans go back to demo mode until you add a key again.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!confirmed) return;
    setApiKey(undefined);
    setStoredKey(undefined);
    setTest({ status: 'idle' });
    toast('API key removed');
  };

  return (
    <Page title="Scanning">
      <Banner tone={provider.live ? 'success' : 'demo'} title={provider.live ? `AI scanning is on: ${provider.label}` : 'Demo mode'}>
        {provider.description}
      </Banner>

      <Group
        title="Claude API key"
        footer="The key is stored only on this phone, never in backups or exports, and only sent to the Claude API when you scan a label or a meal."
      >
        {storedKey ? (
          <>
            <div className="row">
              <span className="row__icon">
                <Icon name="key" size={18} />
              </span>
              <span className="row__main">
                <span className="row__label">Key saved</span>
                <span className="row__sub" style={{ display: 'block' }}>
                  {maskApiKey(storedKey)}
                </span>
              </span>
              {test.status === 'testing' ? <Spinner label="Testing the key" /> : null}
              {test.status === 'ok' ? (
                <span className="status">
                  <Icon name="check-circle" size={16} className="status__icon--ok" /> Works
                </span>
              ) : null}
            </div>
            <button type="button" className="row row--tint" onClick={() => void runTest(storedKey)} disabled={test.status === 'testing'}>
              <span className="row__main">
                <span className="row__label">Test the key</span>
              </span>
            </button>
            <button type="button" className="row row--danger" onClick={() => void removeKey()}>
              <span className="row__main">
                <span className="row__label">Remove the key</span>
              </span>
            </button>
          </>
        ) : (
          <form
            className="row row--top key-form"
            onSubmit={(event) => {
              event.preventDefault();
              void saveKey();
            }}
          >
            <input
              className="input"
              type="password"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="sk-ant-…"
              aria-label="Claude API key"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <button type="submit" className="btn btn--small btn--primary" disabled={!draft.trim()}>
              Save
            </button>
          </form>
        )}
      </Group>
      {test.status === 'failed' ? (
        <Banner tone="error" title="The key did not work">
          {test.message}
        </Banner>
      ) : null}

      <section className="card stack stack--tight how-to">
        <h2 className="card__title">How to get a key</h2>
        <ol className="steps">
          <li>
            Open <strong>console.anthropic.com</strong> in Safari and sign in or create an account.
          </li>
          <li>Add a little credit under Billing. 5 dollars covers roughly 100 to 250 scans, depending on the model.</li>
          <li>
            Go to <strong>API keys</strong>, tap <strong>Create key</strong> and copy it.
          </li>
          <li>Paste it above and tap Save.</li>
        </ol>
        <p className="hint">
          Barcode scanning and everything else in Chapsels work without a key. The key is only needed to read labels and
          meal photos.
        </p>
      </section>

      <Group title="Model" footer="All three read labels well. A more capable model is better with blurry photos and full plates.">
        {AI_MODEL_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            className="row"
            role="radio"
            aria-checked={settings.ai.model === option.id}
            onClick={() => update({ ai: { ...settings.ai, model: option.id } })}
          >
            <span className="row__main">
              <span className="row__label">{option.label}</span>
              <span className="row__sub" style={{ display: 'block' }}>
                {option.hint}
              </span>
            </span>
            {settings.ai.model === option.id ? <Icon name="check" size={20} strokeWidth={2.6} className="icon--tint" /> : null}
          </button>
        ))}
      </Group>

      <Group title="Demo mode" footer="Scans return a built-in example label and meal, so you can try the review screens without a key.">
        <div className="row">
          <span className="row__main">
            <span className="row__label">Always use demo results</span>
          </span>
          <Switch
            checked={demoForced}
            onChange={(checked) => update({ ai: { ...settings.ai, mode: checked ? 'demo' : 'auto' } })}
            label="Always use demo results"
          />
        </div>
      </Group>

      <Group title="Open Food Facts" footer="Used when you search foods online. Barcode lookups always search every country.">
        <label className="row">
          <span className="row__main">
            <span className="row__label">Search in</span>
          </span>
          <select
            className="select"
            aria-label="Country for Open Food Facts search"
            value={settings.openFoodFacts.country}
            onChange={(event) => update({ openFoodFacts: { country: event.target.value } })}
          >
            {OFF_COUNTRY_OPTIONS.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </Group>

      <p className="hint">
        Privacy: photos you scan with AI are sent to Anthropic to be read and are not stored by Chapsels. Barcode lookups send
        only the barcode number to Open Food Facts.
      </p>
    </Page>
  );
}
