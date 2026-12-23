import type { HistoryRow } from "../lib/data";
import { slDate } from "../lib/format";
import type { Dict } from "../lib/i18n";

type Day = "flooding" | "warning" | "normal" | "none";

// one row per river, one cell per day: the worst state seen that day
export default function WarningCalendar({ rows, rivers, t }: { rows: HistoryRow[]; rivers: { basin: string; name: string }[]; t: Dict }) {
  const TEXT: Record<Day, string> = t.history.days;
  const days = [...new Set(rows.map((r) => r.run_time_sl.slice(0, 10)))].sort();
  const state = (basin: string, day: string): Day => {
    const rs = rows.filter((r) => r.basin === basin && r.run_time_sl.startsWith(day));
    if (!rs.length) return "none";
    if (rs.some((r) => r.flood_now === 1)) return "flooding";
    if (rs.some((r) => r.alert_6h || r.alert_12h || r.alert_24h)) return "warning";
    return "normal";
  };
  const label = (day: string) => {
    const d = new Date(day + "T00:00:00Z");
    return { wd: t.weekdays[d.getUTCDay()], d: d.getUTCDate(), dm: slDate(day, t) };
  };

  return (
    <div className="calendar-wrap">
      <table className="calendar">
        <caption className="sr-only">{t.history.calCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.history.river}</th>
            {days.map((d) => {
              const l = label(d);
              return (
                <th key={d} scope="col">
                  <span>{l.wd}</span>
                  <span>{l.d}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rivers.map((r) => {
            const cells = days.map((d) => state(r.basin, d));
            const n = cells.filter((c) => c === "warning" || c === "flooding").length;
            return (
              <tr key={r.basin}>
                <th scope="row">
                  {r.name}
                  <small>{n ? t.history.warnDays(n) : t.history.noWarnings}</small>
                </th>
                {cells.map((c, i) => (
                  <td key={days[i]} className={`day day-${c}`} title={`${r.name}, ${label(days[i]).dm}: ${TEXT[c]}`}>
                    <span className="sr-only">{TEXT[c]}</span>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="calendar-key">
        <span><i className="day day-normal" /> {t.history.key.normal}</span>
        <span><i className="day day-warning" /> {t.history.key.warning}</span>
        <span><i className="day day-flooding" /> {t.history.key.flooding}</span>
        <span><i className="day day-none" /> {t.history.key.none}</span>
      </p>
    </div>
  );
}
