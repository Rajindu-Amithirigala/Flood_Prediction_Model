"use client";

import { useState } from "react";
import { HORIZONS, type Horizon, type HistoryRow } from "../lib/data";
import { pct, slTime } from "../lib/format";

const W = 320;
const H = 120;
const PAD = { left: 30, right: 8, top: 8, bottom: 18 };
const Y_TICKS = [0, 0.5, 1];

type Props = {
  basins: string[];
  rows: HistoryRow[];
  // per basin, per horizon: the alert level (null for rain-rule basins)
  thresholds: Record<string, Record<Horizon, number | null>>;
};

const t = (iso: string) => new Date(iso).getTime(); // same zone for all points

export default function HistoryCharts({ basins, rows, thresholds }: Props) {
  const [horizon, setHorizon] = useState<Horizon>("12");
  const key = `p_${horizon}h` as const;
  const times = rows.map((r) => t(r.run_time_sl));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);

  return (
    <>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
        <span className="muted">Horizon:</span>
        {HORIZONS.map((h) => (
          <button
            key={h}
            onClick={() => setHorizon(h)}
            aria-pressed={h === horizon}
            style={{
              padding: "3px 10px",
              borderRadius: 6,
              border: "1px solid var(--border)",
              background: h === horizon ? "var(--series-1)" : "var(--surface-1)",
              color: h === horizon ? "#fff" : "var(--text-primary)",
              cursor: "pointer",
            }}
          >
            {h} h
          </button>
        ))}
      </div>

      <div className="charts">
        {basins.map((basin) => (
          <BasinChart
            key={basin}
            basin={basin}
            rows={rows.filter((r) => r.basin === basin)}
            valueKey={key}
            threshold={thresholds[basin]?.[horizon] ?? null}
            t0={t0}
            t1={t1}
          />
        ))}
      </div>

      <details>
        <summary>Show as table</summary>
        <table>
          <thead>
            <tr>
              <th>Run (Sri Lanka)</th>
              <th>Basin</th>
              <th>6 h</th>
              <th>12 h</th>
              <th>24 h</th>
              <th>Rain 24 h</th>
              <th>River now</th>
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((r, i) => (
              <tr key={i}>
                <td>{slTime(r.run_time_sl)}</td>
                <td>{r.basin}</td>
                {HORIZONS.map((h) => (
                  <td key={h}>
                    {pct(r[`p_${h}h`])}
                    {r[`alert_${h}h`] ? " ⚠" : ""}
                  </td>
                ))}
                <td>{r.rain_24h_mm === null ? "—" : `${r.rain_24h_mm} mm`}</td>
                <td>{r.flood_now === 1 ? "flooding" : r.flood_now === 0 ? "normal" : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

function BasinChart({
  basin, rows, valueKey, threshold, t0, t1,
}: {
  basin: string;
  rows: HistoryRow[];
  valueKey: "p_6h" | "p_12h" | "p_24h";
  threshold: number | null;
  t0: number;
  t1: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const span = Math.max(1, t1 - t0);
  const x = (ms: number) => PAD.left + ((ms - t0) / span) * (W - PAD.left - PAD.right);
  const y = (p: number) => PAD.top + (1 - p) * (H - PAD.top - PAD.bottom);

  const pts = rows
    .map((r) => ({ r, ms: t(r.run_time_sl), v: r[valueKey] }))
    .filter((d) => d.v !== null) as { r: HistoryRow; ms: number; v: number }[];
  const path = pts.map((d, i) => `${i ? "L" : "M"}${x(d.ms).toFixed(1)},${y(d.v).toFixed(1)}`).join("");

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    if (!pts.length) return;
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const mx = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    pts.forEach((d, i) => {
      if (Math.abs(x(d.ms) - mx) < Math.abs(x(pts[best].ms) - mx)) best = i;
    });
    setHover(best);
  }

  const h = hover === null ? null : pts[hover];
  const first = rows[0]?.run_time_sl ?? null;
  const last = rows[rows.length - 1]?.run_time_sl ?? null;

  return (
    <div className="chart">
      <h3>{basin}</h3>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${basin} flood chance over time`}>
        {Y_TICKS.map((v) => (
          <g key={v}>
            <line className="gridline" x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
            <text className="axis" x={PAD.left - 4} y={y(v) + 3} textAnchor="end">{v * 100}%</text>
          </g>
        ))}
        {/* runs where the river was already at flood level */}
        {pts.filter((d) => d.r.flood_now === 1).map((d, i) => (
          <rect key={i} className="flood" x={x(d.ms) - 3} width={6} y={PAD.top} height={H - PAD.top - PAD.bottom} />
        ))}
        {threshold !== null && (
          <line className="thr" x1={PAD.left} x2={W - PAD.right} y1={y(threshold)} y2={y(threshold)} />
        )}
        <path className="line" d={path} />
        {h && (
          <>
            <line x1={x(h.ms)} x2={x(h.ms)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--text-secondary)" strokeWidth={1} />
            <circle cx={x(h.ms)} cy={y(h.v)} r={4} fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth={2} />
          </>
        )}
        <text className="axis" x={PAD.left} y={H - 4}>{slTime(first)}</text>
        <text className="axis" x={W - PAD.right} y={H - 4} textAnchor="end">{slTime(last)}</text>
        <rect
          x={PAD.left} y={0} width={W - PAD.left - PAD.right} height={H}
          fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)}
        />
      </svg>
      {h && (
        <div
          className="tooltip"
          style={{ left: `${(x(h.ms) / W) * 100}%`, top: 24, transform: "translateX(-50%)" }}
        >
          <div>{slTime(h.r.run_time_sl)}</div>
          <div><strong>{pct(h.v)}</strong> chance{h.r[valueKey.replace("p_", "alert_") as "alert_12h"] ? " · ⚠ alert" : ""}</div>
          <div className="muted">rain 24 h: {h.r.rain_24h_mm ?? "—"} mm</div>
        </div>
      )}
      {!pts.length && <p className="muted">No data yet.</p>}
    </div>
  );
}
