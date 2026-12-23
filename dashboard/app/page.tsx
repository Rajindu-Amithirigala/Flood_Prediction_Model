import Ago from "./components/Ago";
import OpenOnHash from "./components/OpenOnHash";
import HistoryCharts, { type ChartBasin } from "./components/HistoryCharts";
import RiverCard from "./components/RiverCard";
import RiverMap, { basinId } from "./components/RiverMap";
import { BASIN_INFO } from "./lib/basins";
import { HORIZONS, getHistory, getLatest, type BasinPrediction, type Horizon } from "./lib/data";
import { slTime } from "./lib/format";
import {
  HORIZON_TEXT,
  LEVEL_ORDER,
  errorSource,
  firstWarning,
  isRainRule,
  level,
} from "./lib/status";

export const revalidate = 300;

// updates come every 3 h; past this the page says it may be out of date
const STALE_AFTER_H = 4;

const riverName = (b: BasinPrediction) => BASIN_INFO[b.basin]?.river ?? b.basin;

function Summary({ basins }: { basins: BasinPrediction[] }) {
  const flooding = basins.filter((b) => level(b) === "flooding");
  const warning = basins.filter((b) => level(b) === "warning");

  if (!flooding.length && !warning.length) {
    return (
      <section className="summary summary-normal" aria-live="polite">
        <p className="summary-icon" aria-hidden>✓</p>
        <div>
          <h2>No flood warnings right now</h2>
          <p>All six rivers are expected to stay below flood level for the next 24 hours.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="summary summary-alert" role="alert">
      <p className="summary-icon" aria-hidden>⚠</p>
      <div>
        <h2>
          {flooding.length + warning.length === 1
            ? `Flood ${flooding.length ? "alert" : "warning"}: ${riverName([...flooding, ...warning][0])}`
            : `Flood warnings for ${flooding.length + warning.length} rivers`}
        </h2>
        <ul>
          {flooding.map((b) => (
            <li key={b.basin}>
              <a href={`#${basinId(b.basin)}`}>{riverName(b)}</a> is above flood level now
              {BASIN_INFO[b.basin] && <span className="summary-where"> — {BASIN_INFO[b.basin].stretch}</span>}.
            </li>
          ))}
          {warning.map((b) => {
            const first = firstWarning(b) as Horizon;
            return (
              <li key={b.basin}>
                <a href={`#${basinId(b.basin)}`}>{riverName(b)}</a>: flooding likely in the{" "}
                {HORIZON_TEXT[first]}
                {BASIN_INFO[b.basin] && <span className="summary-where"> — {BASIN_INFO[b.basin].stretch}</span>}.
              </li>
            );
          })}
        </ul>
        <p className="summary-act">
          Follow instructions from the Disaster Management Centre and local officials. In an
          emergency call <a href="tel:117">117</a>.
        </p>
      </div>
    </section>
  );
}

export default async function Page() {
  let latest, history;
  try {
    [latest, history] = await Promise.all([getLatest(), getHistory()]);
  } catch {
    return (
      <main className="page">
        <h1 className="brand">Flood Watch</h1>
        <section className="notice notice-bad">
          The latest flood information could not be loaded. Please try again in a few minutes.
        </section>
      </main>
    );
  }

  const now = Date.now();
  const ageH = (now - new Date(latest.run_time_utc + "Z").getTime()) / 3.6e6;
  const sources = [...new Set(latest.errors.map(errorSource))];
  const basins = [...latest.basins].sort(
    (a, b) => LEVEL_ORDER[level(a)] - LEVEL_ORDER[level(b)] || riverName(a).localeCompare(riverName(b))
  );

  const chartBasins: ChartBasin[] = basins.map((b) => ({
    basin: b.basin,
    name: riverName(b),
    levels: Object.fromEntries(
      HORIZONS.map((h) => {
        const p = b.horizons[h];
        if (isRainRule(b)) return [h, p.rain_threshold_mm ? { kind: "rain", value: p.rain_threshold_mm } : null];
        return [h, p.threshold ? { kind: "model", value: p.threshold } : null];
      })
    ) as ChartBasin["levels"],
  }));

  return (
    <main className="page">
      <header className="top">
        <div>
          <h1 className="brand">Flood Watch</h1>
          <p className="tagline">River flood outlook for south-west Sri Lanka</p>
        </div>
        <p className="updated">
          Updated <Ago isoUtc={latest.run_time_utc} initialNow={now} />
          <span className="updated-time">{slTime(latest.run_time_sl)} · new update every 3 hours</span>
        </p>
      </header>

      {ageH > STALE_AFTER_H && (
        <section className="notice notice-bad">
          ⚠ This page has not been updated for {Math.round(ageH)} hours, so it may be out of date.
        </section>
      )}
      {sources.length > 0 && (
        <section className="notice">
          ℹ The {sources.join(" and ")} could not be updated this time. This outlook uses the latest
          information available.
        </section>
      )}

      <Summary basins={basins} />

      <div className="layout">
        <aside className="layout-map">
          <RiverMap basins={basins} />
        </aside>
        <section className="layout-rivers" aria-label="Rivers">
          <OpenOnHash />
          <p className="rivers-hint">Tap a river to see more.</p>
          {basins.map((b) => (
            <RiverCard key={b.basin} b={b} />
          ))}
        </section>
      </div>

      <section className="block">
        <h2>The last two weeks</h2>
        <p className="block-intro">
          How close each river came to a flood warning. When the line goes above the dashed
          warning level, a warning was given. Red shading means the river was already flooding.
        </p>
        <HistoryCharts basins={chartBasins} rows={history} />
      </section>

      <section className="block info">
        <div>
          <h2>What should I do?</h2>
          <ul>
            <li><strong>Normal:</strong> no action needed. Check again when heavy rain starts.</li>
            <li>
              <strong>Flood warning:</strong> move valuables and important documents to a higher
              place, keep your phone charged and be ready to leave if officials ask.
            </li>
            <li>
              <strong>Flooding now:</strong> stay away from flood water and follow official
              instructions. In an emergency call <a href="tel:117">117</a>.
            </li>
          </ul>
        </div>
        <div>
          <h2>How does this work?</h2>
          <p>
            Every 3 hours a computer model looks at the latest river levels from the Disaster
            Management Centre (DMC), rainfall measured by NASA satellites, and the rain forecast.
            It compares them with floods between 2020 and 2025 to judge whether each river is
            likely to reach flood level in the next 6, 12 and 24 hours.
          </p>
        </div>
        <div className="important">
          <h2>Important</h2>
          <p>
            This is an experimental project, <strong>not an official warning</strong>. It
            can miss floods and can give false alarms. Always follow warnings from the DMC, the
            Department of Meteorology and local officials.
          </p>
        </div>
      </section>

      <footer className="foot">
        River levels: Disaster Management Centre, Sri Lanka. Rainfall: NASA GPM IMERG. Forecast:
        JMA via Open-Meteo (CC BY 4.0). Map: geoBoundaries (CC BY 4.0).
      </footer>
    </main>
  );
}
