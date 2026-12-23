import type { Metadata } from "next";
import OpenOnHash from "../components/OpenOnHash";
import PageHead from "../components/PageHead";
import RiverCard from "../components/RiverCard";
import RiverFilter from "../components/RiverFilter";
import { getT } from "../lib/i18n/server";
import { loadLatest, sortBasins } from "../lib/load";
import { level } from "../lib/status";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).meta.rivers };
}

export default async function Rivers() {
  const [latest, t] = await Promise.all([loadLatest(), getT()]);
  if (!latest) return null;
  const basins = sortBasins(latest.basins, t);
  return (
    <div className="page">
      <PageHead title={t.riversPage.title} intro={t.riversPage.intro} />
      <OpenOnHash />
      <RiverFilter items={basins.map((b) => ({ key: b.basin, level: level(b), node: <RiverCard b={b} t={t} /> }))} />
    </div>
  );
}
