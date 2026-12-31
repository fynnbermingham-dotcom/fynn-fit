# Chapsels

(Called Fynn until version 2.0. The folder, the web address, the storage keys and
the `"fynn": "meal/1"` meal code format keep the old name so existing data works.)

Chapsels is a mobile-first web app for tracking what you eat, what is in it and
what it costs. It is built for iPhone Safari and installs to the Home Screen
as a Progressive Web App, so it opens full screen and works offline.

- **Today**: a kitchen scale with the calories left, macro bottles,
  one-tap re-logging, a receipt per meal, a watch list of nutrients with limit warnings, and daily and weekly spending.
- **My meals**: put your foods together into a standard meal and add it from Today in
  one tap. The breakfast button is one of them.
- **Scan**: barcodes, looked up in Open Food Facts. Unknown products are
  typed in once from the label and remembered.
- **Meal from Claude**: send a meal photo to Claude in a chat, paste the
  meal code it writes (see `docs/meal-import.md`), check it, and Chapsels logs it
  and keeps it as a favourite meal. Chapsels itself calls no AI service.
- **Insights**: day, week and 30-day views of energy, macros, every nutrient,
  additives and spending, with goals drawn on the charts.
- **Foods**: your catalogue of foods with full nutrition tables, prices,
  ingredients, additives, allergens and your own measurable fields
  (caffeine, omega-3 and so on). Duplicate, edit, favourite, re-log in one tap.
- **Settings**: goals (targets and limits, EU reference intakes by default),
  food budget, units (kcal or kJ, salt or sodium, currency, week start),
  theme, and export or import as JSON backups or CSV spreadsheets.

Everything is stored on the device (IndexedDB). There is no account and no
tracking.

## Quick start

Requires Node.js 22.13 or later.

```bash
npm install
npm run dev        # http://localhost:5173, also reachable from a phone on the same Wi-Fi
```

The camera only works on `https://` or `localhost`. To try the scanner on a
phone during development, deploy a build (below) or use a tunnel.

| Command             | What it does                                              |
| ------------------- | --------------------------------------------------------- |
| `npm run dev`       | Development server with hot reload                        |
| `npm run build`     | Type check, then build the static site into `dist/`       |
| `npm run preview`   | Serve `dist/` locally, with the service worker            |
| `npm test`          | Unit tests (Vitest)                                       |
| `npm run e2e`       | Smoke test of the built app in an emulated iPhone         |
| `npm run lint`      | ESLint                                                    |
| `npm run typecheck` | TypeScript only                                           |
| `npm run icons`     | Regenerate the app icons in `public/` from the logo       |

`npm run e2e` needs a build first and a Chromium for Playwright
(`npx playwright install chromium`, or point `CHROME_PATH` at a Chrome).

## Deploying

`npm run build` produces a static site in `dist/`. All paths are relative,
so it works at a domain root or in a sub-folder, on any static host with
HTTPS:

- **Vercel Drop**: open <https://vercel.com/drop> and drop the `dist`
  folder (or a .zip of its contents). Claim the project to keep it, then
  drop new builds onto the project to update.
- **Netlify Drop**: <https://app.netlify.com/drop>, the same way.
- **Git-connected Vercel or Netlify**: build command `npm run build`,
  output directory `dist`. This also deploys the optional scan endpoint.
- **GitHub Pages, Cloudflare Pages, any web server**: upload `dist/`.

Keep one address for good. Each address has its own storage on the phone, so
moving to a new address means moving the data with a backup.

## Meals from Claude (no API)

Chapsels does not call the Claude API or any other paid service. Meal photos are
estimated by Claude in the person's own chat, which writes a small JSON meal
code (format `meal/1`, documented in `docs/meal-import.md`). In the app,
Today > From Claude (also Add food > Claude, Settings > Meal from Claude)
reads the code from the clipboard or a text box, opens the meal review, and
logs it. "Save as a meal for next time" stores the whole meal as one
favourite food (nutrients per meal) for one-tap re-logging; a code with the
same meal name updates that favourite.

Why a pasted code and not a link: on iOS a Home Screen app has its own
storage, separate from Safari, and links from other apps open in Safari, so
a link could never reach the installed app's data.

### The old AI scanner (switched off)

The label and meal scanner that used the Claude API is still in the code
(`src/services/ai`, `server/`, `api/`, `netlify/`) but hidden. Build with
`VITE_ENABLE_AI_SCAN=true` to bring back the Label and Meal modes and the
Scanning settings page; see `.env.example` for its other settings.

## Scanning without paid APIs (v1.2.0)

Based on the December 2026 research on free scanning options:

- **Paste label text**: in a new or edited food, tap *Paste label text*. Copy the nutrition table first with iPhone Live Text (press and hold the text in Camera or Photos, *Select All*, *Copy*). `src/domain/labelText.ts` reads Dutch, English, German and French EU labels (decimal commas, per 100 g first, kJ/kcal, "waarvan" rows, column-wise copies). Runs on the phone; values must be checked before saving.
- **QR codes with GS1 Digital Link**: the scanner also reads QR codes and takes the GTIN from `/01/<gtin>` links or `(01)` element strings (`gtinFromDigitalLink` in `src/domain/barcode.ts`). Other QR codes are ignored.
- **Barcode counts**: Settings › Export, import & backup › *Barcode lookups* counts found / missing nutrition / not found / already saved, to measure Open Food Facts coverage. Stored in localStorage on this device only (`src/services/scanStats.ts`).
- **Backup reminder**: Today shows a reminder when there are 10+ entries and no backup in 14 days (`src/services/backupReminder.ts`); the Data page shows when the last backup was made.

## Project layout

```
src/
  domain/      Pure logic and types: nutrients registry, units, calculations,
               goals, insights, additives, barcodes, validation. No browser APIs.
  data/        Sample foods and the two-week demo diary.
  services/    Browser and network edges: storage (IndexedDB, localStorage,
               memory), camera, barcode reader (zxing-wasm), image resizing,
               Open Food Facts, AI providers, CSV and JSON import/export, PWA.
  state/       Zustand app store, overlay router, selectors, toasts.
  ui/          Shared components: controls, sheets and pages, charts, rows.
  screens/     Today, Insights, Foods, Settings, scanner and review screens.
  styles/      Design tokens (light and dark), base, components, screens.
server/        Optional scan endpoint, shared by the adapters in api/ and netlify/.
tests/unit/    Vitest: domain, data, scanning and services (fake IndexedDB).
tests/e2e/     Playwright smoke test of the production build.
```

### Data model

The types live in `src/domain/types.ts`: `FoodProduct`, `NutrientProfile`,
`LoggedEntry`, `MealType`, `DailyGoals`, `Settings` and the backup format.

- Nutrients are stored per 100 g, per 100 ml or per serving, in one canonical
  unit each (kcal, g, mg or µg). kJ and salt are derived (salt = sodium × 2.5),
  so they can never disagree with energy and sodium.
- A logged entry keeps a snapshot of its nutrients and cost, so editing a food
  later never rewrites your history.
- User-defined nutrients are keyed `custom:<id>` and flow through goals,
  charts, CSV and backups like the built-in ones.
- Goals are either a **target** (reach it) or a **limit** (stay under it).

### Swapping in a backend

The UI never touches storage directly. `src/services/storage/DataStore.ts`
is the persistence boundary: implement that interface against your API and
return it from `openDataStore()`. Nothing else has to change.

## Sources and licences

- Product data from [Open Food Facts](https://world.openfoodfacts.org),
  available under the Open Database License (ODbL); images under CC BY-SA.
  Barcode lookups happen only when you scan or search.
- Default goals follow the EU reference intakes (Regulation (EU) 1169/2011)
  for an average adult.
- Chapsels is not medical advice.
