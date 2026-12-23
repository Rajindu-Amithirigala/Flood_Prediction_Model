// Live predictions are written by scripts/live_predict.py (GitHub Actions,
// every 3 h) to the repo's live-data branch.
const DATA_URL =
  process.env.LIVE_DATA_URL ??
  "https://raw.githubusercontent.com/Rajindu-Amithirigala/Flood_Prediction_Model/live-data";

export const HORIZONS = ["6", "12", "24"] as const;
export type Horizon = (typeof HORIZONS)[number];

export type HorizonPrediction = {
  probability: number | null;
  threshold: number | null;
  alert: boolean;
  // rain-rule basins: basin rain (mm in 24 h) that triggers the warning
  rain_threshold_mm?: number | null;
  // share of floods that began in 2020-2025 that the warning caught
  // this far ahead (cross-validation), and how many floods that was
  past_catch?: number | null;
  past_floods?: number | null;
};

export type BasinPrediction = {
  basin: string;
  confidence: "high" | "medium" | "low";
  alert_rule: string;
  report_time_sl: string | null;
  report_age_h: number | null;
  flood_now: 0 | 1 | null;
  rain_24h_mm: number | null;
  forecast_next24h_mm: number | null;
  horizons: Record<Horizon, HorizonPrediction>;
};

export type Latest = {
  run_time_utc: string;
  run_time_sl: string;
  imerg_data_end_utc: string | null;
  ok: boolean;
  errors: string[];
  basins: BasinPrediction[];
};

export type HistoryRow = {
  run_time_sl: string;
  basin: string;
  p_6h: number | null;
  p_12h: number | null;
  p_24h: number | null;
  alert_6h: boolean;
  alert_12h: boolean;
  alert_24h: boolean;
  rain_24h_mm: number | null;
  flood_now: 0 | 1 | null;
};

async function getJson<T>(name: string): Promise<T> {
  // raw.githubusercontent caches ~5 min; re-fetch at most every 5 min
  const res = await fetch(`${DATA_URL}/${name}`, { next: { revalidate: 300 } });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

export const getLatest = () => getJson<Latest>("latest.json");
export const getHistory = () => getJson<HistoryRow[]>("history.json");
