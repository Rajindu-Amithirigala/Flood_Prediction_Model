import { BASIN_INFO } from "./basins";
import { getHistory, getLatest, type BasinPrediction, type HistoryRow, type Latest } from "./data";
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

export const riverName = (b: { basin: string }) => BASIN_INFO[b.basin]?.river ?? b.basin;

// most serious first, then by name
export function sortBasins(basins: BasinPrediction[]): BasinPrediction[] {
  return [...basins].sort(
    (a, b) => LEVEL_ORDER[level(a)] - LEVEL_ORDER[level(b)] || riverName(a).localeCompare(riverName(b))
  );
}

export const basinId = (basin: string) => basin.toLowerCase().replace(/\s+/g, "-");
