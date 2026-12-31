/**
 * End-to-end smoke test: runs the production build in an emulated iPhone and
 * walks through the main flows with the demo calendar: today's workout, the
 * daily check, the calendar, the timer, the log, the week, the charts, a new
 * test result and the settings.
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
const PORT = Number(process.env.PORT || 4174);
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
page.setDefaultTimeout(5_000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

const top = () => page.locator('.overlay:not([inert])').last();
let failures = 0;
let shotNumber = 0;

async function step(name, run) {
  const failedBefore = failures;
  try {
    await run();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`  ✗ ${name}\n    ${String(error.message).split('\n').slice(0, process.env.VERBOSE ? 12 : 1).join('\n    ')}`);
  }
  shotNumber += 1;
  await page.screenshot({ path: `${OUT}/${String(shotNumber).padStart(2, '0')}-${name.replace(/\W+/g, '-')}.png` });
  // A failed step must not take the next ones down with it.
  if (failures > failedBefore) await closeOverlays();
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

console.log('Hoes! smoke test');
// A Tuesday morning, so the plan always has a hard erg to start.
await page.clock.install({ time: new Date('2026-12-29T06:05:00+01:00') });
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });

await step('welcome with sample data', async () => {
  await page.getByRole('button', { name: 'Start with the demo calendar' }).click();
  await page.getByRole('heading', { name: 'Today', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Start rowing' }).waitFor();
  await page.waitForTimeout(500);
});

await step('every day of the week on the rack', async () => {
  for (const [day, title] of [
    ['Wednesday', 'Rest day'],
    ['Friday', 'Club rowing'],
    ['Thursday', 'Strength'],
  ]) {
    await page.getByRole('button', { name: new RegExp(`^${day}`) }).click();
    await page.locator('.board__title').filter({ hasText: title }).waitFor();
  }
  await page.getByRole('button', { name: 'Back to today' }).click();
});

await step('daily check changes the workout', async () => {
  const title = page.locator('.board__title').first();
  const normal = await title.innerText();
  await page.getByRole('button', { name: 'Something’s off' }).click();
  await page.getByRole('button', { name: 'Legs: very sore' }).click();
  await page.getByRole('button', { name: 'Drank too little' }).click();
  await page.screenshot({ path: `${OUT}/daily-check-open.png`, fullPage: true });
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByText('Drank too little, very sore legs').waitFor();
  if ((await title.innerText()) === normal) throw new Error(`Still ${normal}`);
  await page.screenshot({ path: `${OUT}/daily-check-done.png` });
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByRole('button', { name: 'All good' }).click();
  await title.filter({ hasText: normal }).waitFor();
  await page.getByText('All good', { exact: true }).waitFor();
});

await step('no club rowing gives an erg at home', async () => {
  await page.getByRole('button', { name: /^Friday/ }).click();
  await page.getByRole('button', { name: /No club rowing/ }).click();
  await page.locator('.board__title').filter({ hasText: 'Long easy erg' }).waitFor();
  await page.screenshot({ path: `${OUT}/home-erg.png` });
  await page.getByRole('button', { name: /^Shorter/ }).click();
  await page.locator('.board__title').filter({ hasText: 'Steady erg' }).waitFor();
  await page.getByRole('button', { name: 'Club rowing is on' }).click();
  await page.locator('.board__title').filter({ hasText: 'Club rowing' }).waitFor();
  await page.getByRole('button', { name: 'Back to today' }).click();
});

await step('put today in the calendar', async () => {
  await page.getByRole('button', { name: 'Add to calendar' }).click();
  await page.getByText(/Added to the demo calendar/).waitFor();
  await page.getByText('In the demo calendar').waitFor();
});

await step('all steps with paces', async () => {
  await page.locator('.board').first().click();
  await top().getByText('Warm-up').first().waitFor();
  await top().getByText(/\/500 m/).first().waitFor();
  await page.waitForTimeout(500);
});

await step('out on the water', async () => {
  await top().getByRole('button', { name: 'Start', exact: true }).click();
  await top().getByRole('button', { name: 'Pause' }).waitFor();
  await page.waitForTimeout(1600);
  await top().getByRole('button', { name: 'Skip to the next step' }).click();
  await top().getByText(/step 2 of/).waitFor();
  await top().getByRole('button', { name: 'Pause' }).click();
  await top().getByText('Paused', { exact: true }).waitFor();
  await top().getByRole('button', { name: 'Row on' }).click();
  await top().getByRole('button', { name: /^Help/ }).click();
  await page.screenshot({ path: `${OUT}/help.png` });
  await top().getByRole('button', { name: 'Close' }).click();
});

await step('finish and log', async () => {
  await top().getByRole('button', { name: 'End workout' }).click();
  await page.getByRole('button', { name: 'Finish and log' }).click();
  await page.waitForTimeout(800);
  await top().getByText('How did it feel?').waitFor();
  await top().getByRole('radio', { name: 'Hard', exact: true }).click();
  await top().getByRole('radio', { name: /^7:/ }).click();
  await top().getByRole('textbox', { name: 'Split of the hard pieces, minutes' }).fill('2');
  await top().getByRole('textbox', { name: 'Split of the hard pieces, seconds' }).fill('4');
  await top().getByRole('textbox', { name: 'Pieces done' }).fill('3');
  await top().getByText(/Harder than planned/).waitFor();
  await page.screenshot({ path: `${OUT}/log-sheet.png` });
  await top().getByRole('button', { name: 'Save workout' }).click();
  await page.getByText(/^Logged. Harder than planned/).waitFor();
  await page.waitForTimeout(600);
  await closeOverlays();
  await page.getByText('Done', { exact: true }).waitFor();
});

await step('a harder row shortens the next Tuesday', async () => {
  const tuesday = page.locator('.card').filter({ hasText: /4 × 8 min threshold/ });
  await page.getByText(/harder than planned today, so next Tuesday becomes 4 × 7 min threshold instead of 4 × 8 min threshold/).waitFor();
  await tuesday.getByRole('button', { name: 'Keep the original' }).click();
  await page.getByText(/You kept the original workout/).waitFor();
  await tuesday.getByRole('button', { name: 'Use the shorter one' }).click();
  await tuesday.getByRole('button', { name: 'Keep the original' }).waitFor();
});

await step('planned and rowed', async () => {
  await page.locator('.board').first().click();
  await top().getByText('Planned and rowed').waitFor();
  await top().getByText('Harder than planned').waitFor();
  await page.waitForTimeout(500);
  await closeOverlays();
});

await step('strength workout step by step', async () => {
  await page.getByRole('button', { name: /^Thursday/ }).click();
  // Tuesday was rowed harder than planned, so Thursday lost its strength.
  await page.getByText(/so Thursday is easy rowing without strength/).waitFor();
  await page.screenshot({ path: `${OUT}/no-strength.png` });
  await page.getByRole('button', { name: 'Keep the original' }).click();
  await page.locator('.board__title').filter({ hasText: 'Strength' }).waitFor();
  await page.locator('.board').first().click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/legs.png` });
  await top().getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForTimeout(1500);
  // Past the warm-up, the first exercise shows its reps and a Done button.
  for (let i = 0; i < 12 && !(await top().getByRole('button', { name: 'Done, next step' }).count()); i += 1) {
    await top().getByRole('button', { name: 'Skip to the next step' }).click();
    await page.waitForTimeout(60);
  }
  await top().getByText(/reps|seconds/).first().waitFor();
  await top().getByText('Avoid:').waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/exercise.png` });
});

await step('stop without logging', async () => {
  await top().getByRole('button', { name: 'End workout' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /Stop without|Discard|Don.t log/ }).click();
  await page.waitForTimeout(600);
  await closeOverlays();
});

await step('two hours on Thursday evening', async () => {
  await page.getByRole('button', { name: /^Thursday/ }).click();
  await page.getByRole('button', { name: 'Evening free? Row 2 easy hours' }).click();
  await page.locator('.board__title').filter({ hasText: 'Two-hour evening' }).waitFor();
  await page.getByText(/19:|18:/).first().waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/two-hours.png` });
  await page.locator('.board').first().click();
  await top().getByText('Long easy erg').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/two-hours-steps.png` });
  await closeOverlays();
  await page.getByRole('button', { name: 'Back to the normal workout' }).click();
  await page.locator('.board__title').filter({ hasText: 'Strength' }).waitFor();
});

await step('shoulder exercises come back in steps, then dumbbells', async () => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await top().getByText('Training plan').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/shoulder-off.png` });
  await top().getByRole('switch', { name: 'Shoulder exercises' }).click();
  await top().getByRole('switch', { name: 'I have dumbbells' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/dumbbells-setting.png` });
  await closeOverlays();
  await tab('Today');
  const openThursday = async (exercise) => {
    await page.getByRole('button', { name: /^Thursday/ }).click();
    await page.locator('.board').first().click();
    await top().getByText(exercise, { exact: true }).first().waitFor();
  };
  const finish = async () => {
    await page.waitForTimeout(1500);
    await top().getByRole('button', { name: 'Skip to the next step' }).click();
    await top().getByRole('button', { name: 'End workout' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Finish and log' }).click();
    await top().getByText('How many more reps could you have done?').waitFor();
  };
  const save = async () => {
    await top().getByRole('button', { name: 'Save workout' }).click();
    await page.waitForTimeout(600);
    await closeOverlays();
  };
  for (const exercise of ['Push-ups, hands on a table', 'Push-ups']) {
    await openThursday(exercise);
    await top().getByRole('button', { name: 'Start', exact: true }).click();
    await finish();
    await save();
  }
  await openThursday('10 kg in each hand');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/dumbbells.png` });
  await top().getByRole('button', { name: 'Start', exact: true }).click();
  await finish();
  await top().getByRole('radio', { name: '4 or more' }).click();
  await top().getByText('Next time 12 reps with').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/weights.png` });
  await save();
  await openThursday('10 kg in each hand');
  await top().getByText('12 reps', { exact: true }).waitFor();
  await closeOverlays();
});

await step('plan next week', async () => {
  await tab('Week');
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByRole('button', { name: /^Plan \d workout/ }).click();
  await top().getByRole('button', { name: /^Add \d+ to calendar/ }).click();
  await page.getByText(/added to your calendar/).waitFor();
  await page.waitForTimeout(600);
});

await step('a planned workout follows the choice', async () => {
  const tuesday = page.locator('.week-row').nth(1);
  await tuesday.getByText(/shorter than the plan/).waitFor();
  await tuesday.click();
  await page.locator('.board__line').filter({ hasText: '4 × 7 min' }).waitFor();
  await page.getByRole('button', { name: 'Keep the original' }).click();
  await page.locator('.board__line').filter({ hasText: '4 × 8 min' }).waitFor();
  await page.getByRole('button', { name: 'Use the shorter one' }).click();
  await page.locator('.board__line').filter({ hasText: '4 × 7 min' }).waitFor();
  await page.getByRole('button', { name: 'Back to today' }).click();
});

await step('a planned Thursday moves to the evening and back', async () => {
  await tab('Week');
  await page.locator('.week-row').nth(3).click();
  await page.getByRole('button', { name: 'Evening free? Row 2 easy hours' }).click();
  await page.locator('.board__title').filter({ hasText: 'Two-hour evening' }).waitFor();
  await page.getByText(/^Moved to 19:30.21:30/).waitFor();
  await page.screenshot({ path: `${OUT}/two-hours-planned.png` });
  await page.getByRole('button', { name: 'Back to the normal workout' }).click();
  await page.locator('.board__title').filter({ hasText: 'Strength' }).waitFor();
  await page.getByText(/^Moved to 06:/).waitFor();
  await page.getByRole('button', { name: 'Back to today' }).click();
});

await step('log', async () => {
  await tab('Log');
  await page.getByText('Your 2k').waitFor();
  await page.locator('.group .row').first().waitFor();
});

await step('log club rowing by hand', async () => {
  await page.getByRole('button', { name: 'Log a workout' }).click();
  await page.waitForTimeout(500);
  await top().getByRole('radio', { name: /Club/ }).click();
  await top().getByRole('radio', { name: 'Hard', exact: true }).click();
  await top().getByRole('button', { name: /^Save/ }).click();
  await page.getByText(/^Logged/).waitFor();
  await page.waitForTimeout(600);
});

await step('charts', async () => {
  await page.getByRole('radio', { name: 'Charts' }).click();
  await page.getByRole('img', { name: /minutes per week/i }).first().waitFor();
});

await step('new 2k result updates paces', async () => {
  await page.getByRole('button', { name: /Tests and paces/ }).click();
  await top().getByRole('button', { name: 'Add a result' }).click();
  await page.waitForTimeout(400);
  await top().getByRole('textbox', { name: '2k time, minutes' }).fill('7');
  await top().getByRole('textbox', { name: '2k time, seconds' }).fill('45');
  await top().getByRole('button', { name: 'Save result' }).click();
  await page.getByText(/Paces now come from a 1:56.3 2k split/).waitFor();
  await page.locator('.pace-plate').getByText('7:45').first().waitFor({ state: 'attached' });
  await page.waitForTimeout(500);
  await closeOverlays();
});

await step('settings', async () => {
  await tab('Today');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.waitForTimeout(500);
});

await step('google calendar settings', async () => {
  await top().getByRole('button', { name: /Google Calendar/ }).click();
  await top().getByText('Authorized redirect URIs').waitFor();
  await top().getByText(`http://127.0.0.1:${PORT}/`).first().waitFor();
  await page.waitForTimeout(400);
  await closeOverlays();
});

await step('today at night', async () => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('heading', { name: /^(Today|Thursday)$/ }).waitFor();
});

await step('a hard Friday at the club makes four trainings easy', async () => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.clock.setSystemTime(new Date('2027-01-01T21:30:00+01:00'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('How hard was rowing today?').waitFor();
  await page.getByRole('radio', { name: 'Hard', exact: true }).click();
  await page.getByRole('button', { name: 'On the water' }).click();
  await page.getByRole('button', { name: 'Intervals' }).click();
  await page.getByRole('radio', { name: 'Well', exact: true }).click();
  await page.screenshot({ path: `${OUT}/club-form.png`, fullPage: true });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Your next 4 home trainings are easy rowing.').waitFor();
  await page.getByText(/This is number 1/).waitFor();
  await tab('Week');
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.waitForTimeout(400);
});

await step('ill until the symptoms are gone', async () => {
  await tab('Today');
  await page.getByRole('button', { name: 'Something’s off' }).click();
  await page.getByRole('button', { name: /^Fever/ }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByText('You are ill').waitFor();
  await page.screenshot({ path: `${OUT}/ill.png` });
  await page.getByRole('button', { name: 'Symptoms are gone' }).click();
  await page.getByText(/No training until 8 Jan/).waitFor();
});

await step('no errors in the page', async () => {
  if (errors.length) throw new Error(errors.join(' | '));
});

await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));
console.log(failures ? `${failures} step(s) failed. Screenshots in ${OUT}/` : `All steps passed. Screenshots in ${OUT}/`);
process.exit(failures ? 1 : 0);
