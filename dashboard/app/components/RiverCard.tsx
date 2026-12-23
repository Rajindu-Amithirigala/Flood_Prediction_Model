import { BASIN_INFO } from "../lib/basins";
import { HORIZONS, type BasinPrediction } from "../lib/data";
import { slTime } from "../lib/format";
import {
  HORIZON_TEXT,
  LEVEL_ICON,
  LEVEL_LABEL,
  TRUST_LABEL,
  catchText,
  trustLevel,
  closenessText,
  firstWarning,
  isRainRule,
  level,
  maxCloseness,
  rainText,
} from "../lib/status";
import { basinId } from "./RiverMap";

function headline(b: BasinPrediction): string {
  const lv = level(b);
  if (lv === "flooding") return "The river was above flood level at the last reading.";
  const first = firstWarning(b);
  if (first) return `Flooding is likely in the ${HORIZON_TEXT[first]}.`;
  return "No flooding expected in the next 24 hours.";
}

export default function RiverCard({ b }: { b: BasinPrediction }) {
  const info = BASIN_INFO[b.basin];
  const lv = level(b);
  const close = maxCloseness(b);
  const meter = close === null ? 0 : Math.min(close, 1);
  const rainRule = isRainRule(b);
  const flooding = lv === "flooding";
  const reliability = catchText(b.horizons["12"].past_catch);
  const trust = trustLevel(b.horizons["12"].past_catch);

  return (
    <details id={basinId(b.basin)} className={`river river-${lv}`} open={lv !== "normal"}>
      <summary className="river-summary">
        <header className="river-head">
          <div>
            <h3>{info?.river ?? b.basin}</h3>
            {info && <p className="stretch">{info.stretch}</p>}
          </div>
          <span className={`chip chip-${lv}`}>
            <span aria-hidden>{LEVEL_ICON[lv]}</span> {LEVEL_LABEL[lv]}
          </span>
        </header>
        <p className="river-headline">{headline(b)}</p>
        <span className="river-toggle" aria-hidden />
      </summary>

      <p className="outlook-title">Outlook</p>
      <ol className="outlook" aria-label="Outlook">
        {HORIZONS.map((h) => {
          const on = b.horizons[h].alert;
          // while the river is flooding, the same answer means "still
          // above flood level then" or "likely back below it"
          const what = flooding
            ? on ? "Still flooding" : "May go down"
            : on ? "Flood likely" : "No flood";
          return (
            <li key={h} className={on ? "on" : ""}>
              <span className="outlook-when">Next {h} hours</span>
              <span className="outlook-what">
                <span aria-hidden>{on ? "⚠" : "✓"}</span> {what}
              </span>
            </li>
          );
        })}
      </ol>

      {flooding ? (
        <p className="flood-callout">
          <span aria-hidden>⚠</span> Stay away from flood water and follow official instructions.
        </p>
      ) : (
        <div className="meter-block">
          <div className="meter-row">
            <span>How close to a warning:</span> <strong>{closenessText(close)}</strong>
          </div>
          <div
            className={`meter${close !== null && close >= 1 ? " full" : ""}`}
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(meter * 100)}
            aria-label="How close to the warning level"
          >
            <div className="meter-fill" style={{ width: `${Math.max(meter * 100, 1.5)}%` }} />
          </div>
          <div className="meter-scale"><span>Safe</span><span>Warning level</span></div>
        </div>
      )}

      <dl className="rain">
        <div>
          <dt>Rain, past 24 hours</dt>
          <dd>{rainText(b.rain_24h_mm)}</dd>
        </div>
        <div>
          <dt>Forecast, next 24 hours</dt>
          <dd>{rainText(b.forecast_next24h_mm)}</dd>
        </div>
      </dl>

      {reliability && (
        <p className={`reliability reliability-${trust}`}>
          <strong>{TRUST_LABEL[trust]}</strong>{" "}
          {rainRule &&
            "These streams rise within hours of heavy local rain, so the warning here is based on rainfall. "}
          In past floods (2020–2025) it warned 12 hours ahead for {reliability}.
        </p>
      )}

      <details className="more">
        <summary>Technical details</summary>
        <p>
          Last river reading:{" "}
          {b.report_time_sl
            ? `${slTime(b.report_time_sl)} (${Math.round(b.report_age_h ?? 0)} hours before this update)`
            : "none in the last 24 hours, so this outlook uses rainfall only"}
          .
        </p>
        {info && <p>River gauges: {info.gauges.map((g) => g.name).join(", ")}.</p>}
        <table className="expert">
          <thead>
            <tr><th>Look ahead</th><th>Model score</th><th>Warning at</th></tr>
          </thead>
          <tbody>
            {HORIZONS.map((h) => {
              const p = b.horizons[h];
              return (
                <tr key={h}>
                  <td>{h} hours</td>
                  <td>{p.probability?.toFixed(3) ?? "—"}</td>
                  <td>
                    {rainRule && p.rain_threshold_mm
                      ? `${p.rain_threshold_mm} mm rain in 24 h`
                      : p.threshold?.toFixed(3) ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted">
          The model score is not a percentage chance; only its position against the warning level
          matters.
        </p>
      </details>
    </details>
  );
}
