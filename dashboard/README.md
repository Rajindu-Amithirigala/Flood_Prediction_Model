# Flood Watch dashboard

<img src="public/logo.png" alt="Flood Watch logo" width="72">

A Next.js site that shows the live flood predictions in plain language. It reads `latest.json`
and `history.json` from the repo's `live-data` branch, which the "Live flood predictions" GitHub
Actions workflow updates every 3 hours. It runs no model itself.

## Pages

| Page | What it shows |
|---|---|
| Overview (`/`) | Overall status, rain and closeness charts, status rings, river list, a warnings-by-day dot grid, and an interactive map of the island |
| Rivers (`/rivers`) | One card per river: 6/12/24 h outlook, how close it is to a warning, rain, reliability, technical details |
| History (`/history`) | Warnings per river per day, and how close each river came over two weeks |
| Stay safe (`/safety`) | Emergency numbers, what to do before, during and after a flood, and a ready-kit checklist |
| About (`/about`) | How it works, how often each river's warning caught past floods, data credits |

On the map you can drag to move, and zoom by pinching, with Ctrl + scroll, or with the + and −
buttons. Tapping a river, gauge or district shows its details. Each river's area glows by how
close it is to its warning level, and the rain tabs show rain in the past 24 hours or the next
24 hours. The model's scores are not calibrated chances, so the page never shows them as
percentages.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

`LIVE_DATA_URL` points the site at another copy of the data (by default, the `live-data` branch
on GitHub). Pages refresh at most every 5 minutes. To host it on Vercel, set the project's root
directory to `dashboard`.

## Files

- `app/lib/sri-lanka-map.json`: districts (geoBoundaries ADM2, ODbL) and river courses
  (© OpenStreetMap contributors, ODbL), simplified to about 100 m (59 KB).
- `app/lib/sri-lanka-outline.json`: the island outline (geoBoundaries ADM0, CC BY 4.0).
- `app/lib/basins.ts`: river names, stretches and gauge coordinates.
- `public/logo.png`, `app/icon.png`, `app/apple-icon.png`: the logo and browser icons.
