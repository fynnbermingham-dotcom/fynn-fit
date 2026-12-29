import { isIOS, isStandalone } from '@/services/platform';
import { Banner } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Page } from '@/ui/overlay';

export function InstallPage() {
  const installed = isStandalone();
  return (
    <Page title="Add to Home Screen">
      {installed ? (
        <Banner tone="success" title="Chapsels is installed">
          You are using the Home Screen app. It works offline and keeps its data on this phone.
        </Banner>
      ) : null}

      <section className="card stack">
        <h2 className="card__title">On iPhone or iPad</h2>
        <ol className="steps">
          <li>
            Open this page in <strong>Safari</strong>.
          </li>
          <li>
            Tap the <strong>Share</strong> button <Icon name="share" size={16} className="inline-icon" /> (on newer iOS it
            can be under the <strong>•••</strong> button).
          </li>
          <li>
            Scroll down and tap <strong>Add to Home Screen</strong>. If it is missing, tap <strong>Edit Actions</strong> to
            add it.
          </li>
          <li>
            Keep <strong>Open as Web App</strong> switched on, then tap <strong>Add</strong>.
          </li>
          <li>Open Chapsels from its icon on the Home Screen.</li>
        </ol>
      </section>

      <Banner tone="warning" title="Install before you start logging">
        Safari and the Home Screen app keep separate data. If you already logged food in Safari, export a backup in
        Settings, Your data, and import it in the Home Screen app.
      </Banner>

      <section className="card stack">
        <h2 className="card__title">On Android</h2>
        <ol className="steps">
          <li>Open this page in Chrome.</li>
          <li>
            Tap the menu <strong>⋮</strong> and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
          </li>
        </ol>
      </section>

      <section className="card stack stack--tight">
        <h2 className="card__title">Good to know</h2>
        <ul className="bullet-list">
          <li>Chapsels works offline once installed. Barcode lookups need a connection.</li>
          <li>The camera asks for permission the first time you scan.</li>
          <li>Updates install themselves; you get a message when a new version is ready.</li>
          <li>Export a backup now and then. If you delete the app, its data is deleted too.</li>
        </ul>
      </section>
      {!isIOS() ? null : <p className="hint">Requires iOS 16.4 or later for the best experience.</p>}
    </Page>
  );
}
