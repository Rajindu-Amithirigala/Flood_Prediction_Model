import { HORIZONS, type BasinPrediction, type Horizon } from "./data";

export type Level = "flooding" | "warning" | "normal";

export function level(b: BasinPrediction): Level {
  if (b.flood_now === 1) return "flooding";
  if (HORIZONS.some((h) => b.horizons[h].alert)) return "warning";
  return "normal";
}

// earliest look-ahead with a warning, e.g. "12"
export function firstWarning(b: BasinPrediction): Horizon | null {
  return HORIZONS.find((h) => b.horizons[h].alert) ?? null;
}

export const LEVEL_LABEL: Record<Level, string> = {
  flooding: "Flooding now",
  warning: "Flood warning",
  normal: "Normal",
};

export const LEVEL_ICON: Record<Level, string> = {
  flooding: "⚠",
  warning: "⚠",
  normal: "✓",
};

export const LEVEL_ORDER: Record<Level, number> = { flooding: 0, warning: 1, normal: 2 };

export function isRainRule(b: BasinPrediction): boolean {
  return b.alert_rule === "rain_threshold";
}

/** How close a basin is to its warning level for one look-ahead, as a
 *  share of it (1 = warning). The model's score is not a calibrated
 *  chance, so the page shows it only relative to the warning level. */
export function closeness(b: BasinPrediction, h: Horizon): number | null {
  const p = b.horizons[h];
  if (isRainRule(b)) {
    if (b.rain_24h_mm === null || !p.rain_threshold_mm) return null;
    return b.rain_24h_mm / p.rain_threshold_mm;
  }
  if (p.probability === null || !p.threshold) return null;
  return p.probability / p.threshold;
}

export function maxCloseness(b: BasinPrediction): number | null {
  const v = HORIZONS.map((h) => closeness(b, h)).filter((x): x is number => x !== null);
  return v.length ? Math.max(...v) : null;
}

export function closenessText(c: number | null): string {
  if (c === null) return "Not enough data";
  if (c >= 1) return "At the warning level";
  if (c >= 0.7) return "Close to the warning level";
  if (c >= 0.3) return "Below the warning level";
  return "Far below the warning level";
}

export function rainWord(mm: number | null): string {
  if (mm === null) return "no data";
  if (mm < 1) return "no rain";
  if (mm < 10) return "light";
  if (mm < 50) return "moderate";
  if (mm < 100) return "heavy";
  return "very heavy";
}

export function rainText(mm: number | null): string {
  if (mm === null) return "no data";
  if (mm < 1) return "no rain";
  return `${Math.round(mm)} mm (${rainWord(mm)})`;
}

/** "about 9 in 10 floods" from the share of past floods caught */
export function catchText(share: number | null | undefined): string | null {
  if (share === null || share === undefined) return null;
  if (share >= 0.95) return "almost every flood";
  return `about ${Math.max(1, Math.round(share * 10))} in 10 floods`;
}

// how much to trust a basin's warnings, from the share of past floods
// (2020-2025, 12 h ahead) they caught
export type Trust = "good" | "fair" | "poor";

export function trustLevel(share: number | null | undefined): Trust {
  if (share === null || share === undefined) return "fair";
  if (share >= 0.7) return "good";
  if (share >= 0.5) return "fair";
  return "poor";
}

export const TRUST_LABEL: Record<Trust, string> = {
  good: "Reliable.",
  fair: "Fairly reliable.",
  poor: "Less reliable here: it misses many floods.",
};

export const HORIZON_TEXT: Record<Horizon, string> = {
  "6": "next 6 hours",
  "12": "next 12 hours",
  "24": "next 24 hours",
};

// which data source an error from the pipeline belongs to, in plain words
export function errorSource(error: string): string {
  if (error.startsWith("DMC")) return "river level reports";
  if (error.startsWith("IMERG")) return "satellite rainfall";
  if (error.startsWith("JMA")) return "rain forecast";
  return "some information";
}

export function agoText(isoUtc: string, now: number): string {
  const min = Math.round((now - new Date(isoUtc + "Z").getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"} ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)} days ago`;
}

// one sentence for a river's state, e.g. on its card
export function headline(b: BasinPrediction): string {
  if (level(b) === "flooding") return "The river was above flood level at the last reading.";
  const first = firstWarning(b);
  if (first) return `Flooding is likely in the ${HORIZON_TEXT[first]}.`;
  return "No flooding expected in the next 24 hours.";
}

// the outlook for one look-ahead, in words; while a river is flooding the
// same answer means "still above flood level then" or "may be back below"
export function outlookWord(b: BasinPrediction, h: Horizon): string {
  const on = b.horizons[h].alert;
  if (level(b) === "flooding") return on ? "Still flooding" : "May go down";
  return on ? "Flood likely" : "No flood";
}
