import { HORIZONS, type BasinPrediction } from "../lib/data";
import { mm, pct, slTime } from "../lib/format";

const CONFIDENCE_NOTE: Record<string, string> = {
  high: "high confidence",
  medium: "medium confidence",
  low: "low confidence",
};

function floodNow(v: 0 | 1 | null) {
  if (v === 1) return <span className="alert-label">⚠ Flooding</span>;
  if (v === 0) return "Below flood level";
  return "Unknown";
}

export default function BasinCard({ b }: { b: BasinPrediction }) {
  const anyAlert = HORIZONS.some((h) => b.horizons[h].alert);
  const rainRule = b.alert_rule === "rain_threshold";

  return (
    <article className={`card${anyAlert ? " alert" : ""}`}>
      <div className="card-head">
        <h3>{b.basin}</h3>
        <span className="badge">{CONFIDENCE_NOTE[b.confidence] ?? b.confidence}</span>
      </div>

      <div className="facts">
        <span>River now</span>
        <span>{floodNow(b.flood_now)}</span>
        <span>Latest DMC report</span>
        <span>
          {b.report_time_sl
            ? `${slTime(b.report_time_sl)} (${b.report_age_h?.toFixed(0)} h ago)`
            : "none in 24 h"}
        </span>
        <span>Rain, last 24 h</span>
        <span>{mm(b.rain_24h_mm)}</span>
        <span>Forecast, next 24 h</span>
        <span>{mm(b.forecast_next24h_mm)}</span>
      </div>

      {HORIZONS.map((h) => {
        const p = b.horizons[h];
        const width = Math.max(0, Math.min(1, p.probability ?? 0)) * 100;
        const tick = p.threshold === null ? null : Math.min(1, p.threshold) * 100;
        return (
          <div className="risk" key={h}>
            <span>{h} h</span>
            <div
              className={`bar${p.alert ? " on" : ""}`}
              role="img"
              aria-label={`Flood chance within ${h} hours: ${pct(p.probability)}; alert level ${pct(p.threshold)}`}
              title={`Chance ${pct(p.probability)} · alert at ${pct(p.threshold)}`}
            >
              <div className="fill" style={{ width: `${width}%` }} />
              {tick !== null && !rainRule && <div className="tick" style={{ left: `${tick}%` }} />}
            </div>
            <span className="value">
              {p.alert ? <span className="alert-label">⚠ ALERT</span> : pct(p.probability)}
            </span>
          </div>
        );
      })}
      <p className="muted" style={{ margin: "8px 0 0" }}>
        {rainRule
          ? "Alerts here use a rain rule (basin rain over the threshold); the bar is the model's chance."
          : "Bar: chance of flooding within that time. Tick: alert level."}
      </p>
    </article>
  );
}
