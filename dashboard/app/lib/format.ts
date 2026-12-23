import type { Dict } from "./i18n";

// Times in the data are Sri Lanka local time without an offset
// ("2026-12-23T14:02:00"); show them as written, never via the viewer's zone.
export function slTime(iso: string | null, t: Dict): string {
  if (!iso) return "—";
  return `${slDate(iso, t)} ${iso.split("T")[1].slice(0, 5)}`;
}

// "23 Dec" from a "2026-12-23..." date
export function slDate(iso: string, t: Dict): string {
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)} ${t.months[Number(m) - 1]}`;
}

export function pct(p: number | null): string {
  if (p === null) return "—";
  if (p < 0.01) return "<1%";
  return `${Math.round(p * 100)}%`;
}

export function mm(v: number | null): string {
  return v === null ? "—" : `${v.toFixed(1)} mm`;
}

// hours between a UTC ISO time and now
export function hoursAgo(isoUtc: string | null, now: Date): number | null {
  if (!isoUtc) return null;
  return (now.getTime() - new Date(isoUtc + "Z").getTime()) / 3.6e6;
}
