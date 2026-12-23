import type { HistoryRow } from "../lib/data";

type Day = "flooding" | "warning" | "normal" | "none";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TEXT: Record<Day, string> = {
  flooding: "River was flooding",
  warning: "Flood warning given",
  normal: "Normal all day",
  none: "No data",
};
const MARK: Record<Day, string> = { flooding: "≋", warning: "⚠", normal: "", none: "·" };

// one row per river, one cell per day: the worst state seen that day
export default function WarningCalendar({ rows, rivers }: { rows: HistoryRow[]; rivers: { basin: string; name: string }[] }) {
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
    return { wd: WEEKDAYS[d.getUTCDay()], dm: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` };
  };

  return (
    <div className="calendar-wrap">
      <table className="calendar">
        <caption className="sr-only">Flood warnings per river and day</caption>
        <thead>
          <tr>
            <th scope="col">River</th>
            {days.map((d) => {
              const l = label(d);
              return (
                <th key={d} scope="col">
                  <span>{l.wd}</span>
                  <span>{l.dm.split(" ")[0]}</span>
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
                  <small>{n ? `${n} day${n === 1 ? "" : "s"} with a warning` : "No warnings"}</small>
                </th>
                {cells.map((c, i) => (
                  <td key={days[i]} className={`day day-${c}`} title={`${r.name}, ${label(days[i]).dm}: ${TEXT[c]}`}>
                    <span aria-hidden>{MARK[c]}</span>
                    <span className="sr-only">{TEXT[c]}</span>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="calendar-key">
        <span><i className="day day-normal" /> Normal</span>
        <span><i className="day day-warning">⚠</i> Flood warning</span>
        <span><i className="day day-flooding">≋</i> River flooding</span>
        <span><i className="day day-none">·</i> No data</span>
      </p>
    </div>
  );
}
