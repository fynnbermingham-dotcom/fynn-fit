# Hoes!

A small training app for the iPhone Home Screen: today's workout, a timer and
a logbook for the erg and strength training, planned around club rowing and
Google Calendar. (Dutch *hoes*: a cover, such as the one over a boat.)

- **Today**, in the boathouse: the week as a rack of oars, the workout on the
  board, one button to start, and a daily check of how you feel.
- **The timer**, out on the water: the doors open and the session is a rowing
  course with the clock, the pace to hold and what comes next. It keeps time
  from timestamps, beeps, vibrates and keeps the screen on.
- **Week**: a hard erg on Tuesday, strength and easy erg on Thursday, club
  rowing on Friday and Sunday, in 4-week cycles with paces from your 2k.
- **The daily check**: one tap when all is good, or tap what is off (soreness,
  sleep, stress, food, asthma, illness and more). The answers make the day
  shorter, easy or a rest day, and being ill lasts until the symptoms are gone.
  The answers and what they do are in `src/domain/readiness.ts`.
- **It follows what you really rowed**: a log compares pace, length and feel
  with the plan. Hard club rowing on Friday gives two easy weeks at home
  without strength, then a normal week. Another hard row takes the strength out
  of the next strength day; a harder row than planned or a hard Sunday makes the
  next hard erg shorter or lighter; three rows the same way move every pace by a
  second. "Keep the original" undoes it. The rules are in `src/domain/plan.ts`
  and `src/domain/adapt.ts`.
- **Strength** for legs and core. Two switches in Settings, Training plan, add
  shoulder exercises such as push-ups and rows, and dumbbells. Every exercise says what to avoid and how to make it
  easier. Afterwards you say how many reps you had left, and the app sets the
  weight for next time. The exercises are in `src/domain/exercises.ts`.
- **Two hours on Thursday evening**, when you want: easy rowing in four
  parts instead of the normal workout. Not in easy or light weeks, or when the daily check
  says to do less.
- **No club rowing** on a club day: 60 easy minutes on the erg at home, or 45 a
  bit faster.
- **Log**: sessions, charts, 2k tests and paces.
- **Google Calendar**: finds free time, adds the planned workouts, and puts a
  weekly "log your rowing" reminder right after each club session. A demo
  calendar works without any setup.

The app was called Fynn Fit before version 2. The address, the storage names,
the backup format and the calendar event fields keep the old name on purpose:
data that people already have depends on them.

**Chapsels, the food tracker,** lives in [`fynn/`](fynn/) and is published on the same
GitHub Pages site at `/fynn-fit/fynn/` (the workflow builds both apps). Its
quick-add page for the Claude Home Screen widget is `/fynn-fit/fynn/quick.html`.
The two apps have separate service workers; this app's skips `/fynn/`.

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
  recommendations, reminders, stats). No React, fully unit tested.
- `src/services`: storage (IndexedDB → localStorage → memory), Google auth
  and Calendar API, calendar providers (Google and demo), sharing with the
  suite, sound, haptics.
- `src/state`: zustand stores (app data, router, player, UI) and selectors.
- `src/screens` and `src/ui`: the screens and shared components.
- `src/styles`: Tailwind CSS v4 on the tokens in `tokens.css`; `boathouse.css`
  and `water.css` hold the two looks.
