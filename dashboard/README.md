# OyaCast dashboard

<img src="public/logo.png" alt="OyaCast logo" width="72">

The OyaCast website: a Next.js site that shows the live flood predictions in plain language. It
reads `latest.json` and `history.json` from the repo's `live-data` branch, which the "Live flood
predictions" GitHub Actions workflow updates every 3 hours. It runs no model itself.

## Pages

| Page | What it shows |
|---|---|
| Overview (`/`) | Overall status, an interactive map of the island, rain per river, how close each river is to a warning, status tiles, the river list with a level gauge per river, warnings by day, and when the next update is due |
| Rivers (`/rivers`) | One card per river: 6/12/24 h outlook, how close it is to a warning, rain, reliability, technical details |
| History (`/history`) | Warnings per river per day, and how close each river came over two weeks |
| Stay safe (`/safety`) | Emergency numbers, what to do before, during and after a flood, and a ready-kit checklist |
| About (`/about`) | How it works, how often each river's warning caught past floods, data credits |

## How it works for the reader

- **Map:** drag to move, and zoom by pinching, with Ctrl + scroll, or with the + and − buttons.
  Tapping a river, gauge (a diamond) or district shows its details. "Find your district" opens
  a searchable list, with districts that have a watched river at the top, and zooms to the one
  you pick. Each river is coloured from cyan to red by how close it is to its warning level.
  The rain tabs show rain in the past 24 hours or the next 24 hours as a tag on each river
  that gets darker with more rain.
- **Status:** green means normal, amber means a flood warning, and red means flooding now. Each
  one always has an icon and a label as well as a colour.
- **Notices:** the page shows a notice when the data could not be loaded, has not been updated
  for a while, or when one source failed to update.
- **Languages:** English, Sinhala and Tamil, picked from the bar at the top right of every
  page. See [Languages](#languages).
- **No percentages:** the model's scores are not calibrated chances, so the page shows only how
  close each river is to its warning level.

## Design

- **Name and wordmark:** "Oya" in Deep Midnight Navy and "Cast" in Hydro Azure.
- **Palette:** Deep Midnight Navy `#0B1E3D`, Oceanic Blue `#00529B`, Hydro Azure `#0072CE`,
  Cyan Surge `#00A3C4`, Rain Mist `#E2EEF8` (the light background) and Warning Amber `#F59E0B`.
  Red is kept for flooding only.
- **Type:** Plus Jakarta Sans for headings and Inter for text, loaded with `next/font`.
- **Themes:** light by default, with a dark theme. The sun/moon button switches it with a
  circular reveal, and the choice is remembered. The left menu can be collapsed to a narrow rail with
  small labels, and on phones it becomes a bottom tab bar.
- **Colours:** every colour is a CSS variable in `app/globals.css`, so a theme change is made
  in one place.

## Languages

- **Picking:** the language bar sets a `lang` cookie (kept for a year) and redraws the page.
  The server reads the cookie, so the first page load is already in the chosen language and
  there is no flash of English. Because of this, pages render on request instead of being
  built ahead.
- **Dictionaries:** `app/lib/i18n/en.ts` holds every phrase on the site. `si.ts` and `ta.ts`
  are typed against it, so a missing or extra phrase fails the build. Phrases with numbers or
  names in them are small functions, so word order can differ between languages. Place names
  (districts, towns, gauges) are in each dictionary's `places`.
- **Using them:** server components call `getT()` from `app/lib/i18n/server.ts`; client
  components use `useT()` from `LangProvider`. Server components pass the dictionary on to
  the components they render as a `t` prop.
- **Fonts:** Noto Sans Sinhala and Noto Sans Tamil, loaded with `next/font` and only fetched
  when that script is on the page. Sinhala and Tamil text gets a little extra letter, word and
  line spacing.
- **Adding a language:** copy `si.ts`, translate it, and add it to `DICTS` and `LANGS` in
  `app/lib/i18n/index.ts`.
- **Review:** the Sinhala and Tamil text has not yet been checked by a native speaker.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

The Next.js badge in the corner is turned off in `next.config.ts` (`devIndicators: false`);
build and runtime errors still show while developing.

`LIVE_DATA_URL` points the site at another copy of the data (by default, the `live-data` branch
on GitHub). Pages refresh at most every 5 minutes. To host it on Vercel, set the project's root
directory to `dashboard`. The site needs no keys or secrets.

## Files

| Path | Contents |
|---|---|
| `app/page.tsx` and `app/*/page.tsx` | The five pages |
| `app/layout.tsx` | Fonts, theme, menu and data notices shared by every page |
| `app/components/CommandCenter.tsx` | The Overview layout |
| `app/components/IslandMap.tsx` | The interactive map |
| `app/components/Sidebar.tsx` | Left menu, phone top bar and tab bar, the language bar and the theme button |
| `app/components/DistrictPicker.tsx` | The searchable district list on the map |
| `app/components/LangProvider.tsx` | Gives client components the current language and dictionary |
| `app/lib/i18n/` | The English, Sinhala and Tamil dictionaries and the language helpers |
| `app/components/Icons.tsx` | Icons, the alert box and the wordmark |
| `app/lib/load.ts`, `data.ts`, `status.ts` | Loading the live data and working out each river's status |
| `app/lib/basins.ts` | River names, stretches and gauge coordinates |
| `app/lib/sri-lanka-map.json` | Districts (geoBoundaries ADM2, ODbL) and river courses (© OpenStreetMap contributors, ODbL), simplified to about 100 m |
| `app/lib/sri-lanka-outline.json` | The island outline (geoBoundaries ADM0, CC BY 4.0) |
| `public/logo.png`, `app/icon.png`, `app/apple-icon.png` | The logo and browser icons |
