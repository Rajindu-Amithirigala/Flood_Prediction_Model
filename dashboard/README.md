# Flood dashboard

Next.js page showing the live flood predictions. It reads `latest.json`
and `history.json` from the repo's `live-data` branch, which the
"Live flood predictions" GitHub Actions workflow updates every 3 hours.
It runs no model itself.

```
npm install
npm run dev        # http://localhost:3000
```

`LIVE_DATA_URL` points it at another copy of the data (default: the
`live-data` branch on GitHub). On Vercel, set the project's root
directory to `dashboard`.
