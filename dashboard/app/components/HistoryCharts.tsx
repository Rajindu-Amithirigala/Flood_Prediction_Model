"use client";

import { useState } from "react";
import { HORIZONS, type Horizon, type HistoryRow } from "../lib/data";
import { slDate, slTime } from "../lib/format";
import { useT } from "./LangProvider";
import { useSlidePill } from "./SlidePill";

const W = 320;
const H = 130;
const PAD = { left: 8, right: 8, top: 12, bottom: 20 };
const Y_MAX = 1.5; // the warning level sits at 1

// per basin and look-ahead, what a history row is compared with
export type WarningLevel = { kind: "model"; value: number } | { kind: "rain"; value: number };

export type ChartBasin = {
  basin: string;
  name: string;
  levels: Record<Horizon, WarningLevel | null>;
};

const ms = (iso: string) => new Date(iso).getTime(); // all points in the same zone

function closenessOf(r: HistoryRow, h: Horizon, lv: WarningLevel | null): number | null {
  if (!lv || !lv.value) return null;
  const v = lv.kind === "rain" ? r.rain_24h_mm : r[`p_${h}h`];
  return v === null ? null : v / lv.value;
}

export default function HistoryCharts({ basins, rows }: { basins: ChartBasin[]; rows: HistoryRow[] }) {
  const t = useT();
  const [horizon, setHorizon] = useState<Horizon>("12");
  const seg = useSlidePill<HTMLDivElement>(horizon);
  const times = rows.map((r) => ms(r.run_time_sl));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);

  return (
    <>
      <div className={`seg${seg.on ? " has-pill" : ""}`} ref={seg.ref} role="group" aria-label={t.history.lookAria}>
        {seg.pill}
        <span className="seg-label">{t.history.lookingAhead}</span>
        {HORIZONS.map((h) => (
          <button key={h} type="button" onClick={() => setHorizon(h)} aria-pressed={h === horizon}>
            {t.hours(h)}
          </button>
        ))}
      </div>

      <div className="charts">
        {basins.map((b) => (
          <BasinChart
            key={b.basin}
            b={b}
            horizon={horizon}
            rows={rows.filter((r) => r.basin === b.basin)}
            t0={t0}
            t1={t1}
          />
        ))}
      </div>

      <details className="more">
        <summary>{t.history.showTable}</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t.history.update}</th>
                <th>{t.history.river}</th>
                {HORIZONS.map((h) => <th key={h}>{t.history.next(h)}</th>)}
                <th>{t.history.rainLastCol}</th>
                <th>{t.history.riverThen}</th>
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((r, i) => (
                <tr key={i}>
                  <td>{slTime(r.run_time_sl, t)}</td>
                  <td>{basins.find((b) => b.basin === r.basin)?.name ?? r.basin}</td>
                  {HORIZONS.map((h) => (
                    <td key={h}>{r[`alert_${h}h`] ? t.history.warning : t.history.normal}</td>
                  ))}
                  <td>{r.rain_24h_mm === null ? "—" : `${Math.round(r.rain_24h_mm)} mm`}</td>
                  <td>{r.flood_now === 1 ? t.history.flooding : r.flood_now === 0 ? t.history.normal : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function BasinChart({
  b, horizon, rows, t0, t1,
}: {
  b: ChartBasin;
  horizon: Horizon;
  rows: HistoryRow[];
  t0: number;
  t1: number;
}) {
  const t = useT();
  const [hover, setHover] = useState<number | null>(null);
  const span = Math.max(1, t1 - t0);
  const x = (v: number) => PAD.left + ((v - t0) / span) * (W - PAD.left - PAD.right);
  const y = (c: number) => PAD.top + (1 - Math.min(c, Y_MAX) / Y_MAX) * (H - PAD.top - PAD.bottom);

  const lv = b.levels[horizon];
  const pts = rows
    .map((r) => ({ r, ms: ms(r.run_time_sl), c: closenessOf(r, horizon, lv) }))
    .filter((d): d is { r: HistoryRow; ms: number; c: number } => d.c !== null);
  const path = pts.map((d, i) => `${i ? "L" : "M"}${x(d.ms).toFixed(1)},${y(d.c).toFixed(1)}`).join("");
  const warned = pts.some((d) => d.c >= 1);

  function onMove(e: React.PointerEvent<SVGRectElement>) {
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
  const alertKey = `alert_${horizon}h` as const;

  return (
    <div className="chart">
      <h3>{b.name}</h3>
      <p className={`chart-sub${warned ? " warned" : ""}`}>{warned ? t.history.reached : t.history.stayed}</p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t.history.chartAria(b.name)}>
        <rect x={PAD.left} width={W - PAD.left - PAD.right} y={PAD.top} height={y(1) - PAD.top} className="zone-warn" />
        {pts.filter((d) => d.r.flood_now === 1).map((d, i) => (
          <rect key={i} className="flood" x={x(d.ms) - 3} width={6} y={PAD.top} height={H - PAD.top - PAD.bottom} />
        ))}
        <line className="baseline" x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} />
        <line className="thr" x1={PAD.left} x2={W - PAD.right} y1={y(1)} y2={y(1)} />
        <text className="axis" x={W - PAD.right} y={y(1) - 4} textAnchor="end">{t.history.warningLevel}</text>
        <path className="line" d={path} />
        {h && (
          <>
            <line x1={x(h.ms)} x2={x(h.ms)} y1={PAD.top} y2={H - PAD.bottom} className="crosshair" />
            <circle cx={x(h.ms)} cy={y(h.c)} r={4} className="dot" />
          </>
        )}
        <text className="axis" x={PAD.left} y={H - 5}>{rows[0] ? slDate(rows[0].run_time_sl, t) : "—"}</text>
        <text className="axis" x={W - PAD.right} y={H - 5} textAnchor="end">{t.history.now}</text>
        <rect
          x={0} y={0} width={W} height={H} fill="transparent"
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}
        />
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${Math.min(80, Math.max(20, (x(h.ms) / W) * 100))}%` }}>
          <div className="tooltip-time">{slTime(h.r.run_time_sl, t)}</div>
          <div>{h.r[alertKey] ? t.history.floodWarning : t.history.belowWarning}</div>
          {h.r.flood_now === 1 && <div>{t.history.wasFlooding}</div>}
          <div className="muted">{t.history.rainLast(h.r.rain_24h_mm === null ? "—" : `${Math.round(h.r.rain_24h_mm)} mm`)}</div>
        </div>
      )}
      {!pts.length && <p className="muted">{t.history.noData}</p>}
    </div>
  );
}
