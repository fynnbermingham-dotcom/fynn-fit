# Fynn Fit

A mobile-first training planner (installable web app) for the ergometer,
calisthenics and home workouts, planned around your Google Calendar. Part of
the Fynn apps: same look as the Fynn food and spending tracker.

- **Today and smart timeline**: your calendar, free slots and the recommended
  session with its exact time; one tap adds it to the calendar.
- **Training plan**: a periodised hard/easy week with strength built in
  (quality erg on Tuesday, strength + easy erg on Thursday, club rowing on
  Friday and Sunday), seasons, 4-week cycles, readiness and recovery rules,
  paces from your 2k split.
- **Library and builder**: 22 built-in workouts plus the plan's sessions, and
  your own workouts.
- **Player**: interval timer that keeps time from timestamps, rep counter,
  beeps, vibration, screen kept on.
- **Planner and progress**: week view, targets, streak, minutes by type, erg
  distance, easy/hard balance, tests and paces, strength levels.
- **Running (v1.1)**: log a run by hand (Start button > Log a run): distance,
  time, feel; pace and kcal (about 1 kcal per kg per km) are worked out. Runs
  count in the weekly minutes, energy and a "Running this week" stat, but the
  training plan and recommendations ignore them. Calendar events such as
  "run", "hardlopen" or "parkrun" show as runs.
- **Google Calendar**: reads busy time and workouts, writes planned workouts
  (intervals in the description, reminder, done mark, kcal for the suite).
  Demo calendar mode works without any setup.

**Fynn food tracker** lives in [`fynn/`](fynn/) and is published on the same
GitHub Pages site at `/fynn-fit/fynn/` (the workflow builds both apps). Its
quick-add page for the Claude Home Screen widget is `/fynn-fit/fynn/quick.html`.
The two apps have separate service workers; Fynn Fit's skips `/fynn/`.

No AI service and no API key: all recommendations are rule-based and run on
the device. Data stays on the device (IndexedDB).

## Run it

```sh
npm install
npm run dev        # development server
npm test           # unit tests (Europe/Amsterdam time zone)
npm run lint
npm run build      # type check + production build in dist/
CHROME_PATH=/path/to/chrome npm run e2e   # smoke test of dist/ in an emulated iPhone
```

## Deploy

`dist/` is a static site with `index.html` at its root. Any static host
works; with Vercel Drop, drop the folder (or the zip) at vercel.com/drop and
claim the project. Keep using the same address: the app's data and the Google
sign-in belong to that address.

## Google Calendar

Create an OAuth client of type *Web application* in Google Cloud with the
Google Calendar API enabled. Add the app's address under *Authorized
JavaScript origins* and under *Authorized redirect URIs* (with the trailing
slash), add yourself as a test user on the consent screen, and paste the
client ID in Settings › Google Calendar. The app uses Google's OAuth 2.0
flow for client-side web apps with a full-page redirect (no pop-up, works in
an iPhone Home Screen app); the token lasts an hour and is refreshed with a
tap (a quick `prompt=none` sign-in; when Google needs the person, the app
opens the normal sign-in page instead). Scopes: `calendar.readonly` and
`calendar.events`.

## Code map

- `src/domain`: the model and pure logic (plan rules, paces, slots,
  recommendations, library, stats). No React, fully unit tested.
- `src/services`: storage (IndexedDB → localStorage → memory), Google auth
  and Calendar API, calendar providers (Google and demo), sharing with the
  suite, sound, haptics.
- `src/state`: zustand stores (app data, router, player, UI) and selectors.
- `src/screens` and `src/ui`: the screens and shared components (Tailwind
  CSS v4 on the Fynn design tokens).
