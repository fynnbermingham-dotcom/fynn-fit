import { Group, Row } from '@/ui/controls';
import { Logo } from '@/ui/Logo';
import { Page } from '@/ui/overlay';

export function AboutPage() {
  return (
    <Page title="About">
      <div className="about-hero">
        <Logo size={72} className="welcome__logo" />
        <h2 className="welcome__title">Chapsels</h2>
        <p className="hint">Version {__APP_VERSION__}</p>
        <p className="welcome__text">Food, nutrients and what it all costs, kept on your own phone.</p>
      </div>

      <Group title="Sources">
        <Row
          label="Open Food Facts"
          sub="Barcode and product data from the free, collaborative food database, under the Open Database License (ODbL). Images under CC BY-SA."
        />
        <Row
          label="Reference intakes"
          sub="Default goals follow the EU reference intakes (Regulation 1169/2011) for an average adult, and common guidelines for fibre, added sugars and caffeine."
        />
        <Row
          label="Meals from Claude"
          sub="Meal photos are estimated by Claude in your own chat. Chapsels only reads the meal code you paste in, and calls no AI service itself."
        />
      </Group>

      <Group title="Please note">
        <Row
          label="Not medical advice"
          sub="Chapsels helps you notice patterns. Values from labels, databases and photos can be wrong. For medical or dietary decisions, talk to a doctor or dietitian."
        />
        <Row
          label="Your privacy"
          sub="There is no account and no tracking. Your data stays on this phone unless you export it."
        />
      </Group>
    </Page>
  );
}
