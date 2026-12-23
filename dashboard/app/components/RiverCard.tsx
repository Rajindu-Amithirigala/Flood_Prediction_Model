import { BASIN_INFO } from "../lib/basins";
import { HORIZONS, type BasinPrediction } from "../lib/data";
import { slTime } from "../lib/format";
import { place, type Dict } from "../lib/i18n";
import { catchText, headline, isRainRule, level, rainText, trustLevel } from "../lib/status";
import { basinId, riverName, riverStretch } from "../lib/load";
import { Alert } from "./Icons";
import { Chip, Meter, Outlook } from "./RiverBits";

export default function RiverCard({ b, t }: { b: BasinPrediction; t: Dict }) {
  const info = BASIN_INFO[b.basin];
  const lv = level(b);
  const rainRule = isRainRule(b);
  const flooding = lv === "flooding";
  const reliability = catchText(b.horizons["12"].past_catch, t);
  const trust = trustLevel(b.horizons["12"].past_catch);

  return (
    <details id={basinId(b.basin)} className={`river river-${lv}`} open={lv !== "normal"}>
      <summary className="river-summary">
        <header className="river-head">
          <div>
            <h3>{riverName(b, t)}</h3>
            {info && <p className="stretch">{riverStretch(b, t)}</p>}
          </div>
          <Chip b={b} t={t} />
        </header>
        <p className="river-headline">{headline(b, t)}</p>
        <span className="river-toggle" aria-hidden />
      </summary>

      <p className="outlook-title">{t.outlook.title}</p>
      <Outlook b={b} t={t} />

      {flooding ? (
        <Alert tone="critical" icon="flood" title={t.overview.stayAway}>
          {t.card.stayAwayBody} <a href="tel:117">117</a>.
        </Alert>
      ) : (
        <Meter b={b} t={t} />
      )}

      <dl className="rain">
        <div>
          <dt>{t.card.rainPast}</dt>
          <dd>{rainText(b.rain_24h_mm, t)}</dd>
        </div>
        <div>
          <dt>{t.card.forecastNext}</dt>
          <dd>{rainText(b.forecast_next24h_mm, t)}</dd>
        </div>
      </dl>

      {reliability && (
        <p className={`reliability reliability-${trust}`}>
          <strong>{t.trust[trust]}</strong>{" "}
          {rainRule && `${t.card.rainRule} `}
          {t.card.pastFloods(reliability)}
        </p>
      )}

      <details className="more">
        <summary>{t.card.technical}</summary>
        <p>
          {t.card.lastReading}{" "}
          {b.report_time_sl
            ? t.card.readingAge(slTime(b.report_time_sl, t), Math.round(b.report_age_h ?? 0))
            : t.card.noReading}
          .
        </p>
        {info && <p>{t.card.gauges(info.gauges.map((g) => place(t, g.name)).join(", "))}</p>}
        <table className="expert">
          <thead>
            <tr><th>{t.card.lookAhead}</th><th>{t.card.score}</th><th>{t.card.warningAt}</th></tr>
          </thead>
          <tbody>
            {HORIZONS.map((h) => {
              const p = b.horizons[h];
              return (
                <tr key={h}>
                  <td>{t.hours(h)}</td>
                  <td>{p.probability?.toFixed(3) ?? "—"}</td>
                  <td>
                    {rainRule && p.rain_threshold_mm
                      ? t.card.rainThreshold(p.rain_threshold_mm)
                      : p.threshold?.toFixed(3) ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted">
          {t.card.scoreNote}
        </p>
      </details>
    </details>
  );
}
