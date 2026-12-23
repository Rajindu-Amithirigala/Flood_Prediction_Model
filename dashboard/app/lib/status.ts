import { HORIZONS, type BasinPrediction, type Horizon } from "./data";
import type { Dict } from "./i18n";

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

export function closenessText(c: number | null, t: Dict): string {
  if (c === null) return t.closeness.none;
  if (c >= 1) return t.closeness.at;
  if (c >= 0.7) return t.closeness.close;
  if (c >= 0.3) return t.closeness.below;
  return t.closeness.far;
}

export function rainWord(mm: number | null, t: Dict): string {
  if (mm === null) return t.rain.noData;
  if (mm < 1) return t.rain.noRain;
  if (mm < 10) return t.rain.light;
  if (mm < 50) return t.rain.moderate;
  if (mm < 100) return t.rain.heavy;
  return t.rain.veryHeavy;
}

export function rainText(mm: number | null, t: Dict): string {
  if (mm === null) return t.rain.noData;
  if (mm < 1) return t.rain.noRain;
  return t.rain.amount(Math.round(mm), rainWord(mm, t));
}

/** "about 9 in 10 floods" from the share of past floods caught */
export function catchText(share: number | null | undefined, t: Dict): string | null {
  if (share === null || share === undefined) return null;
  if (share >= 0.95) return t.catchAll;
  return t.catchSome(Math.max(1, Math.round(share * 10)));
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

// which data source an error from the pipeline belongs to
export type Source = "dmc" | "imerg" | "jma" | "other";
export function errorSource(error: string): Source {
  if (error.startsWith("DMC")) return "dmc";
  if (error.startsWith("IMERG")) return "imerg";
  if (error.startsWith("JMA")) return "jma";
  return "other";
}

export function agoText(isoUtc: string, now: number, t: Dict): string {
  const min = Math.round((now - new Date(isoUtc + "Z").getTime()) / 60000);
  if (min < 1) return t.ago.now;
  if (min < 60) return t.ago.minutes(min);
  const h = Math.round(min / 60);
  if (h < 48) return t.ago.hours(h);
  return t.ago.days(Math.round(h / 24));
}

// one sentence for a river's state, e.g. on its card
export function headline(b: BasinPrediction, t: Dict): string {
  if (level(b) === "flooding") return t.headline.flooding;
  const first = firstWarning(b);
  if (first) return t.headline.likely(t.horizon[first]);
  return t.headline.none;
}

// the outlook for one look-ahead, in words; while a river is flooding the
// same answer means "still above flood level then" or "may be back below"
export function outlookWord(b: BasinPrediction, h: Horizon, t: Dict): string {
  const on = b.horizons[h].alert;
  if (level(b) === "flooding") return on ? t.outlook.stillFlooding : t.outlook.mayGoDown;
  return on ? t.outlook.likely : t.outlook.none;
}
