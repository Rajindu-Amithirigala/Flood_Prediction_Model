import type { Metadata } from "next";
import HistoryCharts, { type ChartBasin } from "../components/HistoryCharts";
import PageHead from "../components/PageHead";
import WarningCalendar from "../components/WarningCalendar";
import { HORIZONS } from "../lib/data";
import { loadHistory, loadLatest, riverName, sortBasins } from "../lib/load";
import { isRainRule } from "../lib/status";

export const revalidate = 300;
export const metadata: Metadata = { title: "History" };

export default async function History() {
  const [latest, history] = await Promise.all([loadLatest(), loadHistory()]);
  if (!latest) return null;
  const basins = sortBasins(latest.basins);
  const chartBasins: ChartBasin[] = basins.map((b) => ({
    basin: b.basin,
    name: riverName(b),
    levels: Object.fromEntries(
      HORIZONS.map((h) => {
        const p = b.horizons[h];
        if (isRainRule(b)) return [h, p.rain_threshold_mm ? { kind: "rain", value: p.rain_threshold_mm } : null];
        return [h, p.threshold ? { kind: "model", value: p.threshold } : null];
      })
    ) as ChartBasin["levels"],
  }));

  return (
    <div className="page">
      <PageHead
        title="The last two weeks"
        intro="Which days had a flood warning, and how close each river came to one. Hover over or tap a chart to see a single update."
      />
      {!history ? (
        <section className="notice">The history could not be loaded. Please try again later.</section>
      ) : (
        <>
          <section className="card-block">
            <h2>Warnings by day</h2>
            <WarningCalendar rows={history} rivers={chartBasins} />
          </section>
          <section className="card-block plain">
            <h2>How close each river came</h2>
            <p className="block-intro">
              When the line goes above the dashed warning level, a warning was given. Red shading
              means the river was already flooding.
            </p>
            <HistoryCharts basins={chartBasins} rows={history} />
          </section>
        </>
      )}
    </div>
  );
}
