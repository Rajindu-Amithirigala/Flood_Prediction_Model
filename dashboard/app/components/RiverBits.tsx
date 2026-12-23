import { HORIZONS, type BasinPrediction } from "../lib/data";
import { LEVEL_ICON, LEVEL_LABEL, closenessText, level, maxCloseness, outlookWord } from "../lib/status";

// small pieces shared by the map panel and the river cards

export function Meter({ b }: { b: BasinPrediction }) {
  const close = maxCloseness(b);
  const fill = close === null ? 0 : Math.min(close, 1);
  return (
    <div className="meter-block">
      <div className="meter-row">
        <span>How close to a warning:</span> <strong>{closenessText(close)}</strong>
      </div>
      <div
        className={`meter${close !== null && close >= 1 ? " full" : ""}`}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fill * 100)}
        aria-label="How close to the warning level"
      >
        <div className="meter-fill" style={{ width: `${Math.max(fill * 100, 1.5)}%` }} />
      </div>
      <div className="meter-scale"><span>Safe</span><span>Warning level</span></div>
    </div>
  );
}

export function Outlook({ b }: { b: BasinPrediction }) {
  return (
    <ol className="outlook" aria-label="Outlook">
      {HORIZONS.map((h) => {
        const on = b.horizons[h].alert;
        return (
          <li key={h} className={on ? "on" : ""}>
            <span className="outlook-when">Next {h} hours</span>
            <span className="outlook-what">
              <span aria-hidden>{on ? "⚠" : "✓"}</span> {outlookWord(b, h)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function Chip({ b }: { b: BasinPrediction }) {
  const lv = level(b);
  return (
    <span className={`chip chip-${lv}`}>
      <span aria-hidden>{LEVEL_ICON[lv]}</span> {LEVEL_LABEL[lv]}
    </span>
  );
}
