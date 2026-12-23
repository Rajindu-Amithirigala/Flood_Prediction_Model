"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BASIN_INFO } from "../lib/basins";
import type { BasinPrediction } from "../lib/data";
import { DISTRICTS, H, LABELS, OUTLINE, RIVERS, TOWNS, W, WATCH_BOX, basinBox, px, py } from "../lib/geo";
import { place } from "../lib/i18n";
import { riverName } from "../lib/load";
import { level, maxCloseness, rainText } from "../lib/status";
import { useT } from "./LangProvider";

// heat colour for how close a river is to its warning level
// far below (Cyan Surge) -> below -> close (Warning Amber) -> at the warning level
export const HEAT = ["#00A3C4", "#7CC4A6", "#F59E0B", "#D93F3F"] as const;
export function heatIndex(b: BasinPrediction): number | null {
  if (level(b) === "flooding") return 3;
  if (level(b) === "warning") return 2;
  const c = maxCloseness(b);
  if (c === null) return null;
  return c >= 1 ? 3 : c >= 0.7 ? 2 : c >= 0.3 ? 1 : 0;
}

export type MapMode = "status" | "rain" | "forecast";
type Box = [number, number, number, number];
type View = { k: number; x: number; y: number }; // screen = map * k + (x, y)
type Tip = { x: number; y: number; title: string; body: string };

const ZOOM_MAX = 18; // times the whole-island view
const ZOOM_MIN = 0.85;
const HOME_PAD = 0.88; // how much of the map the rivers fill at the start
// the start view: the rivers, with room at the top left for the district picker
const HOME: [number, number, number, number] = [
  WATCH_BOX[0] - (WATCH_BOX[2] - WATCH_BOX[0]) * 0.22,
  WATCH_BOX[1] - (WATCH_BOX[3] - WATCH_BOX[1]) * 0.14,
  WATCH_BOX[2],
  WATCH_BOX[3],
];
const LABEL_ZOOM = 1.8; // river names appear from here
const TOWN_ZOOM = 2.4; // small towns appear from here

function fitView(box: Box, cw: number, ch: number, pad = 0.82): View {
  const [x0, y0, x1, y1] = box;
  const k = Math.min(cw / Math.max(x1 - x0, 30), ch / Math.max(y1 - y0, 30)) * pad;
  return { k, x: cw / 2 - ((x0 + x1) / 2) * k, y: ch / 2 - ((y0 + y1) / 2) * k };
}

const ISLAND: Box = [0, 0, W, H];
const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function IslandMap({
  basins,
  mode,
  selected,
  district,
  focus,
  onSelect,
  onDistrict,
  children,
}: {
  basins: BasinPrediction[];
  mode: MapMode;
  selected: string | null;
  district: string | null;
  focus: { box: Box | "island" | "rivers"; n: number } | null; // ask the map to fly somewhere
  onSelect: (basin: string | null) => void;
  onDistrict: (name: string | null) => void;
  children?: React.ReactNode; // overlays, e.g. the district picker
}) {
  const t = useT();
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 640, h: 640 });
  // start zoomed in on the six rivers we watch
  const [view, setView] = useState<View>(() => fitView(HOME, 640, 640, HOME_PAD));
  const viewRef = useRef(view);
  viewRef.current = view;
  const base = Math.min(size.w / W, size.h / H) * 0.94; // k of the whole-island view
  const z = view.k / base;

  const [tip, setTip] = useState<Tip | null>(null);
  const [hint, setHint] = useState(false);
  const anim = useRef<number | null>(null);

  const clamp = useCallback(
    (v: View): View => {
      const k = Math.min(base * ZOOM_MAX, Math.max(base * ZOOM_MIN, v.k));
      // keep at least a third of the screen over the island
      const mx = size.w * 0.66;
      const my = size.h * 0.66;
      return {
        k,
        x: Math.min(mx, Math.max(size.w - mx - W * k, v.x)),
        y: Math.min(my, Math.max(size.h - my - H * k, v.y)),
      };
    },
    [base, size]
  );

  const flyTo = useCallback(
    (target: View) => {
      target = clamp(target);
      if (anim.current) cancelAnimationFrame(anim.current);
      if (reduceMotion()) return setView(target);
      const from = viewRef.current;
      const t0 = performance.now();
      const step = (ms: number) => {
        const u = Math.min(1, (ms - t0) / 450);
        const e = 1 - Math.pow(1 - u, 3);
        const k = from.k * Math.pow(target.k / from.k, e);
        // move so the screen centre travels in a straight line
        const c0 = { x: (size.w / 2 - from.x) / from.k, y: (size.h / 2 - from.y) / from.k };
        const c1 = { x: (size.w / 2 - target.x) / target.k, y: (size.h / 2 - target.y) / target.k };
        const cx = c0.x + (c1.x - c0.x) * e;
        const cy = c0.y + (c1.y - c0.y) * e;
        setView({ k, x: size.w / 2 - cx * k, y: size.h / 2 - cy * k });
        if (u < 1) anim.current = requestAnimationFrame(step);
      };
      anim.current = requestAnimationFrame(step);
    },
    [clamp, size]
  );

  const zoomAt = useCallback(
    (sx: number, sy: number, factor: number) => {
      if (anim.current) cancelAnimationFrame(anim.current);
      setView((v) => {
        const k = Math.min(base * ZOOM_MAX, Math.max(base * ZOOM_MIN, v.k * factor));
        return clamp({ k, x: sx - ((sx - v.x) / v.k) * k, y: sy - ((sy - v.y) / v.k) * k });
      });
    },
    [base, clamp]
  );

  // follow the container's size; keep the rivers in view until the user moves the map
  const moved = useRef(false);
  useLayoutEffect(() => {
    const el = svg.current!; // the drawing area only (on phones the key sits under it)
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width);
      const h = Math.round(e.contentRect.height);
      setSize({ w, h });
      if (!moved.current) setView(fitView(HOME, w, h, HOME_PAD));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // fly where the page asks (a river or district picked from the list)
  useEffect(() => {
    if (!focus) return;
    moved.current = true;
    const box =
      focus.box === "island" ? ISLAND : focus.box === "rivers" ? HOME : focus.box;
    flyTo(fitView(box, size.w, size.h, focus.box === "island" ? 0.94 : focus.box === "rivers" ? HOME_PAD : 0.8));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  // ctrl/⌘ + wheel (and trackpad pinch) zooms; a plain wheel scrolls the page
  useEffect(() => {
    const el = svg.current!;
    let timer: ReturnType<typeof setTimeout>;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) {
        setHint(true);
        clearTimeout(timer);
        timer = setTimeout(() => setHint(false), 1400);
        return;
      }
      e.preventDefault();
      moved.current = true;
      const r = el.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.004));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, [zoomAt]);

  // drag to pan, two fingers to pinch
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ view: View; pts: { x: number; y: number }[] } | null>(null);
  const dragged = useRef(false);

  const local = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const startGesture = () => {
    gesture.current = { view: viewRef.current, pts: [...pointers.current.values()] };
  };

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if (anim.current) cancelAnimationFrame(anim.current);
    pointers.current.set(e.pointerId, local(e));
    dragged.current = false;
    startGesture();
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, local(e));
    const g = gesture.current;
    const now = [...pointers.current.values()];
    if (now.length === 1 && g.pts.length === 1) {
      const dx = now[0].x - g.pts[0].x;
      const dy = now[0].y - g.pts[0].y;
      if (!dragged.current && Math.hypot(dx, dy) < 5) return;
      if (!dragged.current) svg.current!.setPointerCapture(e.pointerId);
      dragged.current = true;
      moved.current = true;
      setTip(null);
      setView(clamp({ ...g.view, x: g.view.x + dx, y: g.view.y + dy }));
    } else if (now.length >= 2 && g.pts.length >= 2) {
      dragged.current = true;
      moved.current = true;
      const d0 = Math.hypot(g.pts[0].x - g.pts[1].x, g.pts[0].y - g.pts[1].y) || 1;
      const d1 = Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y);
      const m0 = { x: (g.pts[0].x + g.pts[1].x) / 2, y: (g.pts[0].y + g.pts[1].y) / 2 };
      const m1 = { x: (now[0].x + now[1].x) / 2, y: (now[0].y + now[1].y) / 2 };
      const k = Math.min(base * ZOOM_MAX, Math.max(base * ZOOM_MIN, g.view.k * (d1 / d0)));
      const mapX = (m0.x - g.view.x) / g.view.k;
      const mapY = (m0.y - g.view.y) / g.view.k;
      setView(clamp({ k, x: m1.x - mapX * k, y: m1.y - mapY * k }));
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size) startGesture();
    else gesture.current = null;
  }

  // a drag must not count as a tap on whatever it ended over
  function onClickCapture(e: React.MouseEvent) {
    if (dragged.current) {
      e.stopPropagation();
      e.preventDefault();
      dragged.current = false;
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const c = { x: size.w / 2, y: size.h / 2 };
    const pan = (dx: number, dy: number) => {
      moved.current = true;
      setView((v) => clamp({ ...v, x: v.x + dx, y: v.y + dy }));
    };
    if (e.key === "+" || e.key === "=") zoomAt(c.x, c.y, 1.4);
    else if (e.key === "-") zoomAt(c.x, c.y, 1 / 1.4);
    else if (e.key === "ArrowLeft") pan(60, 0);
    else if (e.key === "ArrowRight") pan(-60, 0);
    else if (e.key === "ArrowUp") pan(0, 60);
    else if (e.key === "ArrowDown") pan(0, -60);
    else if (e.key === "0") flyTo(fitView(ISLAND, size.w, size.h, 0.94));
    else return;
    e.preventDefault();
  }

  const showTip = (e: React.PointerEvent | React.FocusEvent, title: string, body: string) => {
    if ("pointerType" in e && e.pointerType === "touch") return;
    const r = wrap.current!.getBoundingClientRect();
    const el = (e.target as Element).getBoundingClientRect();
    const x = "clientX" in e ? e.clientX : el.left + el.width / 2;
    const y = "clientY" in e ? e.clientY : el.top;
    setTip({ x: x - r.left, y: y - r.top, title, body });
  };

  const byBasin = Object.fromEntries(basins.map((b) => [b.basin, b]));
  const u = 1 / view.k; // one screen pixel in map units
  const anySelected = selected !== null;
  const watched = new Set(basins.map((b) => b.basin));

  const selectBasin = (basin: string) => {
    onSelect(basin);
    moved.current = true;
    flyTo(fitView(basinBox(basin), size.w, size.h, 0.6));
  };

  return (
    <div className="island" ref={wrap}>
      <svg
        ref={svg}
        viewBox={`0 0 ${size.w} ${size.h}`}
        className="island-svg"
        tabIndex={0}
        role="application"
        aria-label={t.map.aria}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={onClickCapture}
        onKeyDown={onKeyDown}
        onClick={() => {
          onSelect(null);
          onDistrict(null);
        }}
      >
        <defs>
          <radialGradient id="sea" cx="45%" cy="40%" r="75%">
            <stop offset="0%" className="sea-0" />
            <stop offset="100%" className="sea-1" />
          </radialGradient>
        </defs>
        <rect width={size.w} height={size.h} fill="url(#sea)" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <path d={OUTLINE} className="island-shadow" transform={`translate(${2 * u} ${3 * u})`} />
          {DISTRICTS.map((d) => {
            const covered = d.basins.length > 0;
            const on = district === d.name;
            return (
              <path
                key={d.name}
                d={d.d}
                className={`district${covered ? " covered" : ""}${on ? " on" : ""}`}
                vectorEffect="non-scaling-stroke"
                onPointerEnter={(e) =>
                  showTip(
                    e,
                    t.district(place(t, d.name)),
                    covered
                      ? t.map.watchedHere(d.basins.filter((b) => watched.has(b)).map((b) => riverName({ basin: b }, t)).join(", "))
                      : t.map.notWatched
                  )
                }
                onPointerMove={(e) => tip && showTip(e, tip.title, tip.body)}
                onPointerLeave={() => setTip(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(null);
                  onDistrict(d.name);
                }}
              />
            );
          })}
          <path d={OUTLINE} className="coast" vectorEffect="non-scaling-stroke" />

          {/* each watched river is coloured by how close it is to a warning */}

          {RIVERS.filter((r) => !r.basin).map((r) => (
            <path key={r.name} d={r.d} className="river-other" vectorEffect="non-scaling-stroke" />
          ))}
          {RIVERS.filter((r) => r.basin && byBasin[r.basin]).map((r) => {
            const b = byBasin[r.basin!];
            const lv = level(b);
            const dim = anySelected && selected !== r.basin;
            const hi = heatIndex(b);
            const tone = mode === "status" && lv === "normal" && hi !== null ? HEAT[hi] : null;
            return (
              <g key={r.name} className={`river-line river-${lv}${dim ? " dim" : ""}${selected === r.basin ? " sel" : ""}`}>
                <path d={r.d} className="river-halo" vectorEffect="non-scaling-stroke" />
                <path d={r.d} className="river-water" vectorEffect="non-scaling-stroke" style={tone ? { stroke: tone } : undefined} />
                {lv !== "normal" && <path d={r.d} className="river-flow" vectorEffect="non-scaling-stroke" />}
              </g>
            );
          })}

          {z < LABEL_ZOOM && !anySelected && (
            <g
              className="watch-box"
              onClick={(e) => {
                e.stopPropagation();
                moved.current = true;
                flyTo(fitView(HOME, size.w, size.h, HOME_PAD));
              }}
            >
              <rect
                x={WATCH_BOX[0]} y={WATCH_BOX[1]}
                width={WATCH_BOX[2] - WATCH_BOX[0]} height={WATCH_BOX[3] - WATCH_BOX[1]}
                rx={10 * u}
                vectorEffect="non-scaling-stroke"
              />
              <text x={WATCH_BOX[2] + 8 * u} y={(WATCH_BOX[1] + WATCH_BOX[3]) / 2} fontSize={13 * u} className="watch-label">
                {t.map.watchBox}
              </text>
              <text x={WATCH_BOX[2] + 8 * u} y={(WATCH_BOX[1] + WATCH_BOX[3]) / 2 + 16 * u} fontSize={11.5 * u} className="watch-sub">
                {t.map.tapZoom}
              </text>
            </g>
          )}

          {basins.map((b) => {
            const lv = level(b);
            const info = BASIN_INFO[b.basin];
            const label = LABELS[b.basin];
            const dim = anySelected && selected !== b.basin;
            const sel = selected === b.basin;
            const name = riverName(b, t);
            return (
              <g
                key={b.basin}
                className={`basin basin-${lv}${dim ? " dim" : ""}${sel ? " sel" : ""}`}
                role="button"
                tabIndex={0}
                aria-label={`${name}: ${t.level[lv]}`}
                aria-pressed={sel}
                onClick={(e) => {
                  e.stopPropagation();
                  selectBasin(b.basin);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    selectBasin(b.basin);
                  }
                }}
                onFocus={(e) => showTip(e, name, t.level[lv])}
                onBlur={() => setTip(null)}
              >
                {info?.gauges.filter((g) => g.lat && g.lon).map((g) => (
                  <g
                    key={g.name}
                    onPointerEnter={(e) =>
                      showTip(e, t.map.gauge(place(t, g.name)), `${name} · ${t.level[lv]}${mode !== "status" ? ` · ${t.map.rainPast(rainText(b.rain_24h_mm, t))}` : ""}`)
                    }
                    onPointerLeave={() => setTip(null)}
                  >
                    <circle cx={px(g.lon!)} cy={py(g.lat!)} r={14 * u} fill="transparent" />
                    {lv !== "normal" && <polygon points={diamond(px(g.lon!), py(g.lat!), 8 * u)} className="pulse" />}
                    <polygon
                      points={diamond(px(g.lon!), py(g.lat!), (sel ? 8.5 : z < LABEL_ZOOM ? 5.5 : 7) * u)}
                      className="gauge"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                ))}
                {label && (z >= LABEL_ZOOM || sel) && (
                  <text
                    x={px(label.lon)} y={py(label.lat)}
                    textAnchor={label.anchor}
                    fontSize={14 * u}
                    className="basin-name"
                    style={{ strokeWidth: 4 * u }}
                  >
                    {t.rivers[b.basin]?.label ?? label.text}
                  </text>
                )}
              </g>
            );
          })}
          {/* town names sit above the gauges so they stay readable */}
          {TOWNS.filter((tw) => tw.big || z >= TOWN_ZOOM).map((tw) => (
            <g key={tw.name} className="town" pointerEvents="none">
              <circle cx={px(tw.lon)} cy={py(tw.lat)} r={2.5 * u} />
              <text x={px(tw.lon) + 5 * u} y={py(tw.lat) + 4 * u} fontSize={(tw.big ? 12 : 11) * u}>
                {place(t, tw.name)}
              </text>
            </g>
          ))}

          {(mode === "rain" || mode === "forecast") &&
            basins.map((b) => {
              const gs = (BASIN_INFO[b.basin]?.gauges ?? []).filter((g) => g.lat && g.lon);
              if (!gs.length) return null;
              const mm = mode === "rain" ? b.rain_24h_mm : b.forecast_next24h_mm;
              const cx = gs.reduce((s, g) => s + px(g.lon!), 0) / gs.length;
              const cy = gs.reduce((s, g) => s + py(g.lat!), 0) / gs.length;
              const label = mm === null ? "—" : `${Math.round(mm)} mm`;
              const k = Math.min(Math.max(mm ?? 0, 0), 100) / 100;
              const w = (label.length * 7.4 + 16) * u;
              const h = 22 * u;
              return (
                <g key={b.basin} className={`rain-tag${k > 0.45 ? " heavy" : ""}`} pointerEvents="none">
                  <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={5 * u} className="rain-tag-base" />
                  <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={5 * u} style={{ fillOpacity: 0.16 + k * 0.84 }} vectorEffect="non-scaling-stroke" />
                  <text x={cx} y={cy + 4.2 * u} fontSize={12 * u} textAnchor="middle">{label}</text>
                </g>
              );
            })}

        </g>
      </svg>

      <div className="zoom" role="group" aria-label={t.map.zoom}>
        <button type="button" aria-label={t.map.zoomIn} onClick={() => { moved.current = true; zoomAt(size.w / 2, size.h / 2, 1.6); }}>+</button>
        <button type="button" aria-label={t.map.zoomOut} onClick={() => zoomAt(size.w / 2, size.h / 2, 1 / 1.6)}>−</button>
        <button type="button" aria-label={t.map.whole} title={t.map.wholeShort} onClick={() => flyTo(fitView(ISLAND, size.w, size.h, 0.94))}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
        </button>
      </div>

      <div className="map-legend" aria-hidden>
        {mode === "status" ? (
          <>
            <span className="lg-heat">
              <span>{t.map.legendClose}</span>
              <i style={{ background: `linear-gradient(90deg, ${HEAT.join(",")})` }} />
              <span className="lg-ends"><span>{t.map.farBelow}</span><span>{t.map.atWarning}</span></span>
            </span>
            <span><i className="lg-dot good" /> {t.map.gaugeNormal}</span>
            <span><i className="lg-dot bad" /> {t.map.gaugeWarning}</span>
          </>
        ) : (
          <>
            <span><i className="lg-tag" /> {mode === "rain" ? t.map.rainPastLegend : t.map.rainNextLegend}</span>
            <span className="muted">{t.map.bigger}</span>
          </>
        )}
      </div>

      {children}
      {hint && <div className="map-hint">{t.map.ctrlHint}</div>}
      {tip && (
        <div className="map-tip" style={{ left: tip.x, top: tip.y }}>
          <strong>{tip.title}</strong>
          <span>{tip.body}</span>
        </div>
      )}
    </div>
  );
}

// gauges are drawn as small diamonds
function diamond(cx: number, cy: number, s: number): string {
  return `${cx},${cy - s} ${cx + s},${cy} ${cx},${cy + s} ${cx - s},${cy}`;
}
