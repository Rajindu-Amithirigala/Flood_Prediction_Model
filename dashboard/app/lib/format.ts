const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Times in the data are Sri Lanka local time without an offset
// ("2026-12-23T14:02:00"); show them as written, never via the viewer's zone.
export function slTime(iso: string | null): string {
  if (!iso) return "—";
  const [date, time] = iso.split("T");
  const [, m, d] = date.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${time.slice(0, 5)}`;
}

export function utcTime(iso: string | null): string {
  return iso ? `${slTime(iso)} UTC` : "—";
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
