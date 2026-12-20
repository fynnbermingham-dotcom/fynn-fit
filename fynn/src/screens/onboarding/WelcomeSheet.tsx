import { isEmbedded, isIOS, isStandalone } from '@/services/platform';
import { navigate } from '@/state/router';
import { useApp } from '@/state/store';
import { toast } from '@/state/toast';
import { Banner } from '@/ui/controls';
import { Icon, type IconName } from '@/ui/Icon';
import { Logo } from '@/ui/Logo';
import { Sheet } from '@/ui/overlay';

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'scan',
    title: 'Scan barcodes, bring meals from Claude',
    text: 'Barcodes are looked up in Open Food Facts. Send a meal photo to Claude, paste the meal code it gives you, and check every number before saving.',
  },
  {
    icon: 'flask',
    title: 'Every nutrient, not just calories',
    text: 'Macros, salt, minerals, vitamins, additives and anything you add yourself, such as caffeine.',
  },
  {
    icon: 'coin',
    title: 'What your food costs',
    text: 'Save the price you paid and every portion is costed, with daily and weekly totals.',
  },
  {
    icon: 'lock',
    title: 'Private by design',
    text: 'Everything stays on this phone. Export a backup whenever you like.',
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
        <Logo size={76} className="welcome__logo" />
        <h2 className="welcome__title">Welcome to Fynn</h2>
        <p className="welcome__text">Track what you eat, what is in it and what it costs.</p>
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
          <Banner tone="info" title="Tip: add Fynn to your Home Screen first">
            Safari and the Home Screen app keep separate data. Tap Share, then “Add to Home Screen”, and start logging
            there.
          </Banner>
        ) : null}
        <p className="hint">The demo data can be removed with one tap, and your own entries are never touched by it.</p>
      </div>
    </Sheet>
  );
}
