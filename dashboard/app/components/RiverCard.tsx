import { BASIN_INFO } from "../lib/basins";
import { HORIZONS, type BasinPrediction } from "../lib/data";
import { slTime } from "../lib/format";
import {
  headline,
  LEVEL_ICON,
  LEVEL_LABEL,
  TRUST_LABEL,
  catchText,
  trustLevel,
  isRainRule,
  level,
  rainText,
} from "../lib/status";
import { basinId } from "../lib/load";
import { Meter, Outlook } from "./RiverBits";

export default function RiverCard({ b }: { b: BasinPrediction }) {
  const info = BASIN_INFO[b.basin];
  const lv = level(b);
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
      <Outlook b={b} />

      {flooding ? (
        <p className="flood-callout">
          <span aria-hidden>⚠</span> Stay away from flood water and follow official instructions.
        </p>
      ) : (
        <Meter b={b} />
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
