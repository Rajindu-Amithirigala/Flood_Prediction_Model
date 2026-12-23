import { HORIZONS, type BasinPrediction } from "../lib/data";
import { StatusIcon, Icon } from "./Icons";
import type { Dict } from "../lib/i18n";
import { closenessText, level, maxCloseness, outlookWord } from "../lib/status";

// small pieces shared by the map panel and the river cards

export function Meter({ b, t }: { b: BasinPrediction; t: Dict }) {
  const close = maxCloseness(b);
  const fill = close === null ? 0 : Math.min(close, 1);
  return (
    <div className="meter-block">
      <div className="meter-row">
        <span>{t.meter.label}</span> <strong>{closenessText(close, t)}</strong>
      </div>
      <div
        className={`meter${close !== null && close >= 1 ? " full" : ""}`}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fill * 100)}
        aria-label={t.meter.aria}
      >
        <div className="meter-fill" style={{ width: `${Math.max(fill * 100, 1.5)}%` }} />
      </div>
      <div className="meter-scale"><span>{t.meter.safe}</span><span>{t.meter.warning}</span></div>
    </div>
  );
}

export function Outlook({ b, t }: { b: BasinPrediction; t: Dict }) {
  return (
    <ol className="outlook" aria-label={t.outlook.title}>
      {HORIZONS.map((h) => {
        const on = b.horizons[h].alert;
        return (
          <li key={h} className={on ? (level(b) === "flooding" ? "on on-flood" : "on") : ""}>
            <span className="outlook-when">{t.outlook.next(h)}</span>
            <span className="outlook-what">
              <Icon name={on ? (level(b) === "flooding" ? "flood" : "alert") : "check"} /> {outlookWord(b, h, t)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function Chip({ b, t }: { b: BasinPrediction; t: Dict }) {
  const lv = level(b);
  return (
    <span className={`chip chip-${lv}`}>
      <StatusIcon level={lv} /> {t.level[lv]}
    </span>
  );
}
