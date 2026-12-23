import type { Metadata } from "next";
import OpenOnHash from "../components/OpenOnHash";
import PageHead from "../components/PageHead";
import RiverCard from "../components/RiverCard";
import RiverFilter from "../components/RiverFilter";
import { loadLatest, sortBasins } from "../lib/load";
import { level } from "../lib/status";

export const revalidate = 300;
export const metadata: Metadata = { title: "Rivers" };

export default async function Rivers() {
  const latest = await loadLatest();
  if (!latest) return null;
  const basins = sortBasins(latest.basins);
  return (
    <div className="page">
      <PageHead
        title="Rivers"
        intro="The outlook for each river for the next 6, 12 and 24 hours. Rivers with a warning are shown first. Tap a river to open or close it."
      />
      <OpenOnHash />
      <RiverFilter items={basins.map((b) => ({ key: b.basin, level: level(b), node: <RiverCard b={b} /> }))} />
    </div>
  );
}
