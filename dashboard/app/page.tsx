import CommandCenter from "./components/CommandCenter";
import { getT } from "./lib/i18n/server";
import { loadHistory, loadLatest, sortBasins } from "./lib/load";

export const revalidate = 300;

export default async function Overview() {
  const [latest, history, t] = await Promise.all([loadLatest(), loadHistory(), getT()]);
  if (!latest) return null; // the layout already shows the error
  return (
    <CommandCenter
      basins={sortBasins(latest.basins, t)}
      history={history ?? []}
      meta={{ runUtc: latest.run_time_utc, runSl: latest.run_time_sl, errors: latest.errors, now: Date.now() }}
    />
  );
}
