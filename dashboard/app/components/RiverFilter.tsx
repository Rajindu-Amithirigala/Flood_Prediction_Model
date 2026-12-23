"use client";

import { useState } from "react";
import type { Level } from "../lib/status";

type Item = { key: string; level: Level; node: React.ReactNode };
type Filter = "all" | "warn" | "normal";

// "All / On warning / Normal" chips above the river cards
export default function RiverFilter({ items }: { items: Item[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const warn = items.filter((i) => i.level !== "normal").length;
  const counts: Record<Filter, number> = { all: items.length, warn, normal: items.length - warn };
  const labels: Record<Filter, string> = { all: "All rivers", warn: "On warning", normal: "Normal" };
  const shown = items.filter((i) =>
    filter === "all" ? true : filter === "warn" ? i.level !== "normal" : i.level === "normal"
  );

  return (
    <>
      <div className="seg" role="group" aria-label="Show">
        {(Object.keys(labels) as Filter[]).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {labels[f]} <span className="count">{counts[f]}</span>
          </button>
        ))}
      </div>
      <div className="cards">
        {shown.map((i) => (
          <div key={i.key}>{i.node}</div>
        ))}
        {!shown.length && (
          <p className="empty">{filter === "warn" ? "✓ No river is on warning right now." : "No rivers here."}</p>
        )}
      </div>
    </>
  );
}
