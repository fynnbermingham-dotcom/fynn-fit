/**
 * End-to-end smoke test: runs the production build in an emulated iPhone and
 * walks through the main flows with the demo calendar: the welcome sheet,
 * a recommendation added to the calendar, the workout player and log,
 * planning the week, progress, the library and builder, Google Calendar
 * settings and a new test result.
 *
 *   npm run build && npm run e2e
 *
 * Uses Playwright's Chromium. To use another Chrome, set CHROME_PATH.
 * Screenshots of every step are written to test-results/e2e/.
 */
import { mkdirSync } from 'node:fs';
import { chromium, devices } from 'playwright';
import { preview } from 'vite';

const OUT = 'test-results/e2e';
const PORT = 4174;
mkdirSync(OUT, { recursive: true });

const server = await preview({ preview: { port: PORT, strictPort: true, host: '127.0.0.1' } });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const context = await browser.newContext({
  ...devices['iPhone 15'],
  locale: 'nl-NL',
  timezoneId: 'Europe/Amsterdam',
  colorScheme: process.env.DARK ? 'dark' : 'light',
});
const page = await context.newPage();
page.setDefaultTimeout(10_000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

const top = () => page.locator('.overlay:not([inert])').last();
let failures = 0;
let shotNumber = 0;

async function step(name, run) {
  try {
    await run();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`  ✗ ${name}\n    ${String(error.message).split('\n').slice(0, process.env.VERBOSE ? 12 : 1).join('\n    ')}`);
  }
  shotNumber += 1;
  await page.screenshot({ path: `${OUT}/${String(shotNumber).padStart(2, '0')}-${name.replace(/\W+/g, '-')}.png` });
}

async function closeOverlays() {
  for (let i = 0; i < 6 && (await page.locator('.overlay').count()) > 0; i += 1) {
    await page.goBack();
    await page.waitForTimeout(450);
  }
}

async function tab(name) {
  await page.locator('.tabbar').getByRole('button', { name, exact: true }).click();
}

console.log('Fynn Fit smoke test');
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });

await step('welcome sheet with sample data', async () => {
  await page.getByRole('button', { name: 'Start with the demo calendar' }).click();
  await page.getByRole('heading', { name: 'Today' }).waitFor();
  await page.getByText('Demo calendar').first().waitFor();
  await page.getByText('Your day').waitFor();
});

await step('next tuesday: quality session recommended', async () => {
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByRole('button', { name: /^Tuesday/ }).click();
  await page.getByText('Your quality session').waitFor();
});

await step('add the recommendation to the calendar', async () => {
  await page.getByRole('button', { name: 'Add to calendar' }).first().click();
  await page.getByText(/Added to the demo calendar/).waitFor();
  await page.getByText(/Planned ·/).first().waitFor();
});

await step('workout page with paces', async () => {
  await page.locator('.tab-screen article h3').first().click();
  await top().getByText(/Paces come from your 2k split/).waitFor();
  await top().getByText('Warm-up').first().waitFor();
});

await step('workout player', async () => {
  await top().getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForTimeout(500);
  await top().getByRole('button', { name: 'Pause' }).waitFor();
  await top().getByRole('button', { name: /Skip to the next step|Done, next step/ }).click();
  await top().getByText(/step 2 of/).waitFor();
});

await step('finish and log', async () => {
  await top().getByRole('button', { name: 'End workout' }).click();
  await page.getByRole('button', { name: 'Finish and log' }).click();
  await page.waitForTimeout(800);
  await top().getByText('How did it feel?').waitFor();
  await top().getByRole('radio', { name: 'Hard', exact: true }).click();
  await top().getByRole('radio', { name: /^7:/ }).click();
  await top().getByRole('button', { name: 'Save workout' }).click();
  await page.getByText(/Logged\. About/).waitFor();
  await closeOverlays();
});

await step('log a run', async () => {
  await page.locator('.tabbar').getByRole('button', { name: 'Start a workout' }).click();
  await top().getByRole('button', { name: 'Log a run' }).click();
  await page.waitForTimeout(500);
  await top().getByLabel('Distance in kilometres').fill('5');
  await top().getByLabel('Running time, minutes').fill('22');
  await top().getByLabel('Running time, seconds').fill('0');
  await top().getByText('Average pace 4:24 /km').waitFor();
  await top().getByRole('radio', { name: 'Hard', exact: true }).click();
  await top().getByRole('button', { name: 'Save run' }).click();
  await page.getByText(/Run logged: 4:24 \/km, about 310 kcal/).waitFor();
  // Saving closes the sheet itself; wait for it to animate out.
  await page.waitForTimeout(800);
  await closeOverlays();
});

await step('planner week and plan my week', async () => {
  await tab('Planner');
  await page.getByText('This week’s targets').waitFor();
  await page.getByRole('button', { name: 'Next week' }).click();
  const plan = page.getByRole('button', { name: /Plan my week/ });
  await plan.waitFor();
  await plan.click();
  await top().getByRole('button', { name: /^Add \d+ to calendar/ }).click();
  await page.getByText(/added to your calendar/).waitFor();
  await page.waitForTimeout(400);
});

await step('progress view', async () => {
  await page.getByRole('radio', { name: 'Progress' }).click();
  await page.getByText('Minutes per week', { exact: true }).waitFor();
  await page.getByRole('img', { name: /Training minutes per week/ }).waitFor();
  await page.getByText('Your paces').waitFor();
  await page.getByText('Running this week').waitFor();
  await page.getByText(/1 run$/).first().waitFor();
});

await step('library search and plan a workout', async () => {
  await tab('Library');
  await page.getByRole('searchbox').fill('pyramid');
  await page.locator('.tab-screen .row').first().click();
  await top().getByRole('button', { name: 'Plan' }).click();
  await page.waitForTimeout(400);
  await top().getByText('Free time on this day').waitFor();
  await closeOverlays();
});

await step('build a custom workout', async () => {
  await page.getByRole('searchbox').fill('');
  await page.getByRole('button', { name: 'New' }).click();
  await top().locator('#builder-title').fill('Smoke test steady row');
  await top().getByRole('button', { name: 'Save' }).click();
  await page.getByText('Added to your library.').waitFor();
  await page.getByText('My workouts').waitFor();
});

await step('google calendar settings', async () => {
  await tab('Settings');
  await page.getByRole('button', { name: /Google Calendar/ }).click();
  await top().getByText('Authorized redirect URIs').waitFor();
  await top().getByText(`http://127.0.0.1:${PORT}/`).first().waitFor();
  await closeOverlays();
});

await step('new 2k result updates paces', async () => {
  await page.getByRole('button', { name: /Tests and paces/ }).click();
  await top().getByRole('button', { name: 'Add a result' }).click();
  await page.waitForTimeout(400);
  await top().getByRole('textbox', { name: '2k time, minutes' }).fill('7');
  await top().getByRole('textbox', { name: '2k time, seconds' }).fill('45');
  await top().getByRole('button', { name: 'Save result' }).click();
  await page.getByText(/Paces now come from a 1:56.3 2k split/).waitFor();
  await closeOverlays();
});

await step('today in dark mode', async () => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await tab('Today');
  const back = page.locator('.tab-screen').getByRole('button', { name: 'Today', exact: true });
  if (await back.count()) await back.click();
  await page.getByRole('heading', { name: 'Today' }).waitFor();
});

await step('no errors in the page', async () => {
  if (errors.length) throw new Error(errors.join(' | '));
});

await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));
console.log(failures ? `${failures} step(s) failed. Screenshots in ${OUT}/` : `All steps passed. Screenshots in ${OUT}/`);
process.exit(failures ? 1 : 0);
