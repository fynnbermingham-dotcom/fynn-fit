/**
 * End-to-end smoke test: runs the production build in an emulated iPhone and
 * walks through the main flows (demo data, logging, Insights, Foods, Goals,
 * a meal code from Claude, barcode and GS1 QR reading from a photo, pasting
 * label text and the barcode counts).
 *
 *   npm run build && npm run e2e
 *
 * Uses Playwright's Chromium. To use another Chrome, set CHROME_PATH.
 * Screenshots of every step are written to test-results/e2e/.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, devices } from 'playwright';
import sharp from 'sharp';
import { preview } from 'vite';

const OUT = 'test-results/e2e';
const PORT = 4174;
mkdirSync(OUT, { recursive: true });

// --- Test images -------------------------------------------------------------

/** An EAN-13 barcode as a PNG, drawn from the standard bar patterns. */
async function ean13Png(code) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
  const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
  const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const digits = [...code].map(Number);
  let bits = '101';
  for (let i = 1; i <= 6; i += 1) bits += (PARITY[digits[0]][i - 1] === 'L' ? L : G)[digits[i]];
  bits += '01010';
  for (let i = 7; i <= 12; i += 1) bits += R[digits[i]];
  bits += '101';
  const unit = 4;
  const quiet = 11 * unit;
  const width = bits.length * unit + 2 * quiet;
  const bars = [...bits]
    .map((bit, i) => (bit === '1' ? `<rect x="${quiet + i * unit}" y="20" width="${unit}" height="160" fill="#000"/>` : ''))
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="220"><rect width="100%" height="100%" fill="#fff"/>${bars}</svg>`;
  const barcode = await sharp(Buffer.from(svg)).png().toBuffer();
  return sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 196, g: 186, b: 170 } } })
    .composite([{ input: barcode, gravity: 'center' }])
    .png()
    .toBuffer();
}

// Brown rice from the sample foods (see src/data/sampleFoods.ts).
const barcodePhoto = await ean13Png('2000000000091');

// --- Browser -----------------------------------------------------------------

const server = await preview({ preview: { port: PORT, strictPort: true, host: '127.0.0.1' } });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const context = await browser.newContext({
  ...devices['iPhone 15'],
  locale: 'nl-NL',
  timezoneId: 'Europe/Amsterdam',
  permissions: ['camera'],
});
const page = await context.newPage();
page.setDefaultTimeout(10000);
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
    console.log(`  ✗ ${name}\n    ${String(error.message).split('\n')[0]}`);
  }
  shotNumber += 1;
  await page.screenshot({ path: `${OUT}/${String(shotNumber).padStart(2, '0')}-${name.replace(/\W+/g, '-')}.png` });
}

async function closeOverlays() {
  for (let i = 0; i < 5 && (await page.locator('.overlay').count()) > 0; i += 1) {
    await page.goBack();
    await page.waitForTimeout(450);
  }
}

console.log('Chapsels smoke test');
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });

await step('welcome sheet and demo data', async () => {
  await page.getByRole('button', { name: /demo data/i }).click();
  await page.getByRole('heading', { name: 'Today' }).waitFor();
  await page.locator('.scale').waitFor();
});

await step('log a food from search', async () => {
  await page.getByRole('button', { name: /search food/i }).click();
  await top().locator('.hatch__main').first().click();
  await top().locator('.btn--primary').last().click();
  await page.getByText(/added to/i).first().waitFor();
  await closeOverlays();
});

await step('add the standard breakfast in one tap', async () => {
  await page.getByRole('button', { name: /^Add breakfast/ }).click();
  await page.getByText('My breakfast added to breakfast').waitFor();
  const button = page.getByRole('button', { name: /^Breakfast added/ });
  await button.waitFor();
  if (await button.isEnabled()) throw new Error('breakfast can be added twice');
  // The receipt shows it once; undo gives the button back.
  await page.getByRole('radio', { name: 'Breakfast' }).click();
  await page.locator('.meal-page:not([inert]) .receipt__line', { hasText: 'My breakfast' }).waitFor();
  await page.screenshot({ path: `${OUT}/breakfast-added.png` });
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: /^Add breakfast/ }).waitFor();
});

await step('build a standard meal and add it in one tap', async () => {
  await page.getByRole('button', { name: 'New meal' }).click();
  await top().getByLabel('Name').fill('Rowing lunch');
  for (const food of ['Wholemeal bread', 'Gouda']) {
    await top().getByPlaceholder('Search your foods').fill(food);
    await top().getByRole('button', { name: new RegExp(`^Add ${food}.* to the meal`) }).first().click();
  }
  await top().getByRole('button', { name: /^More Amount of Wholemeal/ }).click();
  await top().getByRole('radio', { name: 'Lunch' }).click();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${OUT}/meal-builder.png` });
  await top().getByRole('button', { name: 'Save meal' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.overlay').length === 0, null, { timeout: 5000 });
  await page.screenshot({ path: `${OUT}/my-meals.png` });
  await page.getByRole('button', { name: 'Add Rowing lunch to lunch' }).click();
  await page.getByText('Rowing lunch added to lunch').waitFor();
});

await step('the breakfast can be changed and survives a reload', async () => {
  await page.getByRole('region', { name: 'My meals' }).getByRole('button', { name: 'Edit' }).click();
  await top().getByRole('button', { name: /My breakfast/ }).click();
  await top().getByRole('button', { name: /^More Amount of Weetabix/ }).click();
  await top().getByRole('button', { name: 'Save meal' }).click();
  await page.waitForTimeout(500);
  await closeOverlays();
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText(/4 × Weetabix/).waitFor();
  await page.getByRole('button', { name: 'Add Rowing lunch to lunch' }).waitFor();
});

await step('insights', async () => {
  await page.getByRole('button', { name: 'Insights' }).click();
  await page.getByText('Highlights').waitFor();
  await page.getByText('Spending').first().waitFor();
});

await step('foods and product detail', async () => {
  await page.getByRole('button', { name: 'Foods' }).click();
  await page.locator('.tab-screen .hatch__main').first().click();
  await top().getByText('Nutrition').first().waitFor();
  await closeOverlays();
});

await step('goals', async () => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /daily goals/i }).click();
  await top().getByText('Food budget', { exact: false }).first().waitFor();
  await closeOverlays();
});

const MEAL_CODE = JSON.stringify({
  fynn: 'meal/1',
  meal_name: 'Smoke test pasta',
  items: [
    {
      name: 'Pasta with pesto',
      portion_description: '1 plate',
      amount: 300,
      unit: 'g',
      confidence: 'medium',
      nutrients: [
        { id: 'energy', name: 'Energy', amount: 540, unit: 'kcal' },
        { id: 'protein', name: 'Protein', amount: 16.5, unit: 'g' },
        { id: 'carbs', name: 'Carbohydrates', amount: 66, unit: 'g' },
        { id: 'fat', name: 'Fat', amount: 22, unit: 'g' },
      ],
    },
  ],
});

await step('meal from Claude', async () => {
  await page.getByRole('button', { name: 'From Claude' }).click();
  await top().getByLabel('Or paste it here').fill(`FYNN-MEAL\n${MEAL_CODE}`);
  await top().getByRole('button', { name: 'Check the meal' }).click();
  await top().getByText('Estimated by Claude from your photo').waitFor({ timeout: 15000 });
  await top().getByRole('button', { name: /^Log meal to/ }).click();
  await page.getByText(/Smoke test pasta logged/).waitFor({ timeout: 10000 });
  // Logging closes every overlay itself; wait for the exit animation.
  await page.waitForFunction(() => document.querySelectorAll('.overlay').length === 0, null, { timeout: 5000 });
  await page.getByRole('button', { name: 'Foods' }).click();
  await page.getByText('Smoke test pasta').first().waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Today' }).click();
});

await step('barcode from a photo', async () => {
  await page.getByRole('button', { name: 'Scan food', exact: true }).click();
  await top().locator('input[type="file"]').first().setInputFiles({ name: 'barcode.png', mimeType: 'image/png', buffer: barcodePhoto });
  await top().getByText('Brown rice, cooked').waitFor({ timeout: 15000 });
  await closeOverlays();
});

await step('GS1 QR code from a photo', async () => {
  await page.getByRole('button', { name: 'Scan food', exact: true }).click();
  const qr = readFileSync(new URL('./gs1-qr.png', import.meta.url));
  await top().locator('input[type="file"]').first().setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: qr });
  await top().getByText('Semi-skimmed milk').first().waitFor({ timeout: 15000 });
  await closeOverlays();
});

await step('paste label text', async () => {
  await page.getByRole('button', { name: 'Foods' }).click();
  await page.getByRole('button', { name: 'Create a food' }).click();
  await top().getByRole('button', { name: 'Paste label text' }).click();
  await top().getByLabel('Label text').fill('Voedingswaarde per 100 g\nEnergie 1530 kJ / 366 kcal\nVetten 12,5 g\nwaarvan verzadigd 4,1 g\nKoolhydraten 52 g\nwaarvan suikers 21 g\nEiwitten 8,4 g\nZout 0,45 g');
  await top().getByRole('button', { name: 'Fill in', exact: true }).click();
  await top().getByText(/Filled in: energy, fat/).waitFor({ timeout: 5000 });
  await page.screenshot({ path: `${OUT}/paste-label-panel.png` });
  await closeOverlays();
});

await step('barcode counts on the data page', async () => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /Export, import & backup/ }).click();
  await top().getByText('Barcode lookups').waitFor();
  await top().getByText('Already in your foods').waitFor();
  await top().getByText('Barcode lookups').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/barcode-counts.png` });
  await closeOverlays();
});

await step('no errors in the page', async () => {
  if (errors.length) throw new Error(errors.join(' | '));
});

await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));
console.log(failures ? `${failures} step(s) failed. Screenshots in ${OUT}/` : `All steps passed. Screenshots in ${OUT}/`);
process.exit(failures ? 1 : 0);
