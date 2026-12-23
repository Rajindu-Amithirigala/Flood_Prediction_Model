import BasinCard from "./components/BasinCard";
import HistoryCharts from "./components/HistoryCharts";
import { HORIZONS, getHistory, getLatest, type Horizon } from "./lib/data";
import { hoursAgo, slTime, utcTime } from "./lib/format";

export const revalidate = 300;

// the workflow runs every 3 h; older than this means runs are failing
const STALE_AFTER_H = 4;

export default async function Page() {
  let latest, history;
  try {
    [latest, history] = await Promise.all([getLatest(), getHistory()]);
  } catch (e) {
    return (
      <main>
        <h1>Flood early warning</h1>
        <p className="banner">Could not load the live predictions: {String(e)}</p>
      </main>
    );
  }

  const now = new Date();
  const age = hoursAgo(latest.run_time_utc, now);
  const rainAge = hoursAgo(latest.imerg_data_end_utc, now);
  const alerts = latest.basins.flatMap((b) =>
    HORIZONS.filter((h) => b.horizons[h].alert).map((h) => ({ basin: b.basin, h }))
  );
  const thresholds = Object.fromEntries(
    latest.basins.map((b) => [
      b.basin,
      Object.fromEntries(
        HORIZONS.map((h) => [h, b.alert_rule === "rain_threshold" ? null : b.horizons[h].threshold])
      ) as Record<Horizon, number | null>,
    ])
  );

  return (
    <main>
      <h1>Flood early warning — Sri Lanka</h1>
      <p className="muted">
        Chance that each river basin reaches minor flood level within 6, 12 and 24 hours.
        Updated every 3 hours from DMC river reports, NASA IMERG rain and the JMA forecast.
      </p>

      <div className="status muted">
        <span>
          Last run: {slTime(latest.run_time_sl)} Sri Lanka time
          {age !== null && ` (${age.toFixed(1)} h ago)`}
          {age !== null && age > STALE_AFTER_H && <span className="bad"> · ⚠ out of date</span>}
        </span>
        <span>
          Rain data to: {utcTime(latest.imerg_data_end_utc)}
          {rainAge !== null && ` (${rainAge.toFixed(0)} h old)`}
        </span>
        {latest.ok ? (
          <span>✓ All data sources updated</span>
        ) : (
          <span className="bad">⚠ {latest.errors.join("; ")}</span>
        )}
      </div>

      {alerts.length ? (
        <div className="banner" role="alert">
          <strong>⚠ Flood alert</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>
            {alerts.map((a) => (
              <li key={`${a.basin}-${a.h}`}>{a.basin}: flooding likely within {a.h} hours</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="banner quiet">✓ No flood alerts right now.</div>
      )}

      <section className="cards">
        {latest.basins.map((b) => (
          <BasinCard key={b.basin} b={b} />
        ))}
      </section>

      <h2>Last 14 days</h2>
      <p className="muted" style={{ marginTop: -6 }}>
        Line: chance of flooding. Dashed: alert level. Red shading: river already at flood level.
      </p>
      <HistoryCharts
        basins={latest.basins.map((b) => b.basin)}
        rows={history}
        thresholds={thresholds}
      />
    </main>
  );
}
