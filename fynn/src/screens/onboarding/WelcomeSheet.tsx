import { isEmbedded, isIOS, isStandalone } from '@/services/platform';
import { navigate } from '@/state/router';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { Banner } from '@/ui/controls';
import { Icon, type IconName } from '@/ui/Icon';
import { Sign } from '@/ui/Logo';
import { Sheet } from '@/ui/overlay';

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'scan',
    title: 'Scan barcodes, bring meals from Claude',
    text: 'Barcodes are looked up in Open Food Facts. Send a meal photo to Claude, paste the meal code it gives you, and check every number before saving.',
  },
  {
    icon: 'flask',
    title: 'More than calories',
    text: 'Macros, salt, minerals, vitamins, additives and anything you add yourself, such as caffeine.',
  },
  {
    icon: 'coin',
    title: 'What your food costs',
    text: 'Save the price you paid and every portion is costed, with daily and weekly totals.',
  },
  {
    icon: 'lock',
    title: 'It stays on your phone',
    text: 'No account, no server. Export a backup whenever you like.',
  },
];

export function WelcomeSheet() {
  const finish = (withDemo: boolean) => {
    const state = useApp.getState();
    state.updateSettings({ onboarded: true });
    if (withDemo) {
      const count = state.loadDemoData();
      toast(`Loaded two weeks of demo data (${count} entries)`, { tone: 'success' });
    }
    navigate.back();
  };

  const suggestInstall = isIOS() && !isStandalone() && !isEmbedded();

  return (
    <Sheet
      title="Welcome"
      dismissible={false}
      footer={
        <div className="stack stack--tight">
          <button type="button" className="btn btn--primary" onClick={() => finish(true)}>
            Try it with demo data
          </button>
          <button type="button" className="btn btn--plain" onClick={() => finish(false)}>
            Start with an empty diary
          </button>
        </div>
      }
    >
      <div className="welcome">
        <h2 className="welcome__sign">
          <Sign large />
        </h2>
        <p className="welcome__text">Grab a food from the wall, and see what is left on the scale and what it cost.</p>
        <div className="feature-list">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="feature">
              <span className="feature__icon">
                <Icon name={feature.icon} size={20} />
              </span>
              <span>
                <span className="feature__title">{feature.title}</span>
                <span className="feature__text" style={{ display: 'block' }}>
                  {feature.text}
                </span>
              </span>
            </div>
          ))}
        </div>
        {suggestInstall ? (
          <Banner tone="info" title="Tip: add Chapsels to your Home Screen first">
            Safari and the Home Screen app keep separate data. Tap Share, then “Add to Home Screen”, and start logging
            there.
          </Banner>
        ) : null}
        <p className="hint">The demo data can be removed with one tap, and your own entries are never touched by it.</p>
      </div>
    </Sheet>
  );
}
