import type { Metadata } from "next";
import HistoryCharts, { type ChartBasin } from "../components/HistoryCharts";
import PageHead from "../components/PageHead";
import WarningCalendar from "../components/WarningCalendar";
import { HORIZONS } from "../lib/data";
import { getT } from "../lib/i18n/server";
import { loadHistory, loadLatest, riverName, sortBasins } from "../lib/load";
import { isRainRule } from "../lib/status";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).meta.history };
}

export default async function History() {
  const [latest, history, t] = await Promise.all([loadLatest(), loadHistory(), getT()]);
  if (!latest) return null;
  const basins = sortBasins(latest.basins, t);
  const chartBasins: ChartBasin[] = basins.map((b) => ({
    basin: b.basin,
    name: riverName(b, t),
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
      <PageHead title={t.history.title} intro={t.history.intro} />
      {!history ? (
        <section className="notice">{t.history.loadFail}</section>
      ) : (
        <>
          <section className="card-block">
            <h2>{t.history.byDay}</h2>
            <WarningCalendar rows={history} rivers={chartBasins} t={t} />
          </section>
          <section className="card-block plain">
            <h2>{t.history.howClose}</h2>
            <p className="block-intro">{t.history.howCloseIntro}</p>
            <HistoryCharts basins={chartBasins} rows={history} />
          </section>
        </>
      )}
    </div>
  );
}
