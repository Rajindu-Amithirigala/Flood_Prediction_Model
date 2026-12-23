import { BASIN_INFO } from "./basins";
import { getHistory, getLatest, type BasinPrediction, type HistoryRow, type Latest } from "./data";
import type { Dict } from "./i18n";
import { LEVEL_ORDER, level } from "./status";

// pages show a friendly message instead of crashing when the data is unreachable
export async function loadLatest(): Promise<Latest | null> {
  try {
    return await getLatest();
  } catch {
    return null;
  }
}

export async function loadHistory(): Promise<HistoryRow[] | null> {
  try {
    return await getHistory();
  } catch {
    return null;
  }
}

export const riverName = (b: { basin: string }, t: Dict) => t.rivers[b.basin]?.name ?? BASIN_INFO[b.basin]?.river ?? b.basin;
export const riverStretch = (b: { basin: string }, t: Dict) => t.rivers[b.basin]?.stretch ?? BASIN_INFO[b.basin]?.stretch ?? "";
export const riverShort = (b: { basin: string }, t: Dict) => t.rivers[b.basin]?.short ?? b.basin;

// most serious first, then by name
export function sortBasins(basins: BasinPrediction[], t: Dict): BasinPrediction[] {
  return [...basins].sort(
    (a, b) => LEVEL_ORDER[level(a)] - LEVEL_ORDER[level(b)] || riverName(a, t).localeCompare(riverName(b, t))
  );
}

export const basinId = (basin: string) => basin.toLowerCase().replace(/\s+/g, "-");
