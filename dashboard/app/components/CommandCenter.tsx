"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { BASIN_INFO } from "../lib/basins";
import type { BasinPrediction, HistoryRow } from "../lib/data";
import { slTime } from "../lib/format";
import { DISTRICTS, basinBox } from "../lib/geo";
import { basinId, riverName } from "../lib/load";
import {
  LEVEL_LABEL,
  closenessText,
  errorSource,
  headline,
  level,
  maxCloseness,
  rainText,
  rainWord,
} from "../lib/status";
import Ago from "./Ago";
import { Alert, Icon, StatusIcon, Wordmark } from "./Icons";
import IslandMap, { HEAT, heatIndex, type MapMode } from "./IslandMap";
import { Chip, Meter, Outlook } from "./RiverBits";

type Box = [number, number, number, number];
type Focus = { box: Box | "island" | "rivers"; n: number };

const MODES: { id: MapMode; label: string }[] = [
  { id: "status", label: "Flood status" },
  { id: "rain", label: "Rain, past 24 h" },
  { id: "forecast", label: "Rain, next 24 h" },
];
const DISTRICT_NAMES = DISTRICTS.map((d) => d.name).sort();
const SOURCES = ["river level reports", "satellite rainfall", "rain forecast"];

// short names for tight chart labels
const SHORT: Record<string, string> = {
  "Kelani Lower": "Kelani L",
  "Kelani Upper": "Kelani U",
  "Kalu Ganga": "Kalu",
  "Gin Ganga": "Gin",
  "Nilwala Ganga": "Nilwala",
  "Attanagalu Oya": "Attanagalu",
};
const short = (b: { basin: string }) => SHORT[b.basin] ?? b.basin;

function plusHours(isoSl: string, h: number): string {
  return new Date(new Date(isoSl + "Z").getTime() + h * 3.6e6).toISOString().slice(11, 16);
}

export type Meta = { runUtc: string; runSl: string; errors: string[]; now: number };

export default function CommandCenter({ basins, history, meta }: { basins: BasinPrediction[]; history: HistoryRow[]; meta: Meta }) {
  const [mode, setMode] = useState<MapMode>("status");
  const [selected, setSelected] = useState<string | null>(null);
  const [district, setDistrict] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const side = useRef<HTMLDivElement>(null);

  const fly = (box: Focus["box"]) => setFocus((f) => ({ box, n: (f?.n ?? 0) + 1 }));
  const reveal = () =>
    requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 1199px)").matches)
        side.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  const pickRiver = (basin: string, flyThere = true) => {
    setSelected(basin);
    if (flyThere) fly(basinBox(basin));
    reveal();
  };
  const pickDistrict = (name: string | null, flyThere = true) => {
    setSelected(null);
    setDistrict(name);
    const d = DISTRICTS.find((x) => x.name === name);
    if (flyThere) fly(d ? d.box : "rivers");
    if (name) reveal();
  };

  const bad = basins.filter((b) => level(b) !== "normal");
  const failed = new Set(meta.errors.map(errorSource));
  const sourcesOk = SOURCES.filter((s) => !failed.has(s)).length;
  const b = basins.find((x) => x.basin === selected) ?? null;
  const d = DISTRICTS.find((x) => x.name === district) ?? null;
  const inDistrict = d ? basins.filter((x) => d.basins.includes(x.basin)) : [];
  const maxRain = Math.max(1, ...basins.map((x) => x.rain_24h_mm ?? 0));
  const wettest = [...basins].sort((a, c) => (c.rain_24h_mm ?? -1) - (a.rain_24h_mm ?? -1))[0];
  const coming = [...basins].sort((a, c) => (c.forecast_next24h_mm ?? -1) - (a.forecast_next24h_mm ?? -1))[0];

  return (
    <div className="cc">
      {/* ---- title + overall state ---- */}
      <header className="cc-title">
        <h1><Wordmark /></h1>
        <p className="cc-tagline">Sri Lanka flood outlook</p>
        {bad.length === 0 ? (
          <Alert tone="success" title="No flood warnings right now">
            All six rivers are expected to stay below flood level for the next 24 hours.
          </Alert>
        ) : (
          <Alert
            tone={bad.some((x) => level(x) === "flooding") ? "critical" : "warning"}
            icon={bad.some((x) => level(x) === "flooding") ? "flood" : "alert"}
            title={`Flood warning${bad.length > 1 ? "s" : ""}: ${bad.map(riverName).join(", ")}`}
            role="alert"
          >
            Follow instructions from the DMC and local officials. Emergency: <a href="tel:117">117</a>.
          </Alert>
        )}
      </header>

      {/* ---- left column: quick numbers ---- */}
      <aside className="cc-left">
        <section className="panel">
          <div className="panel-head">
            <h2><span className="ph-icon"><Icon name="rain" /></span> Rain, past 24 h</h2>
            <span className="panel-big">{wettest?.rain_24h_mm == null ? "—" : `${Math.round(wettest.rain_24h_mm)}`}<small> mm max</small></span>
          </div>
          <div className="bars" role="img" aria-label="Rain in the past 24 hours for each river">
            {basins.map((x) => {
              const mm = x.rain_24h_mm ?? 0;
              return (
                <button key={x.basin} type="button" className="bar" title={`${riverName(x)}: ${rainText(x.rain_24h_mm)}`} onClick={() => { setMode("rain"); pickRiver(x.basin); }}>
                  <span className="bar-val">{Math.round(mm)}</span>
                  <span className="bar-track"><i style={{ height: `${Math.max((mm / maxRain) * 100, 3)}%` }} /></span>
                  <span className="bar-lab">{short(x)}</span>
                </button>
              );
            })}
          </div>
          <p className="panel-foot">{wettest ? `Wettest: ${riverName(wettest)} (${rainWord(wettest.rain_24h_mm)})` : ""}</p>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2><span className="ph-icon"><Icon name="alert" /></span> Rivers on warning</h2>
            <span className={`tag ${bad.length ? "tag-bad" : "tag-ok"}`}>{bad.length ? "Be ready" : "All clear"}</span>
          </div>
          <div className="warn-row">
            <span className="warn-n">{bad.length}<small> / {basins.length}</small></span>
            <div className="close-bars" aria-label="How close each river is to a warning">
              {basins.map((x) => {
                const c = level(x) === "flooding" ? 1 : Math.min(maxCloseness(x) ?? 0, 1);
                const i = heatIndex(x);
                return (
                  <button key={x.basin} type="button" title={`${riverName(x)}: ${level(x) === "flooding" ? "Flooding now" : closenessText(maxCloseness(x))}`} onClick={() => pickRiver(x.basin)}>
                    <i style={{ height: `${Math.max(c * 100, 6)}%`, background: i === null ? "var(--grid)" : HEAT[i] }} />
                  </button>
                );
              })}
            </div>
          </div>
          <p className="panel-foot">Bar height: how close each river is to its warning level.</p>
        </section>

        <div className="mini-row">
          <section className="panel mini">
            <h2>Next update</h2>
            <strong>~{plusHours(meta.runSl, 3)}</strong>
            <small>every 3 hours</small>
          </section>
          <section className="panel mini">
            <h2>Last update</h2>
            <strong><Ago isoUtc={meta.runUtc} initialNow={meta.now} /></strong>
            <small>{slTime(meta.runSl)}</small>
          </section>
        </div>
      </aside>

      {/* ---- centre: the map ---- */}
      <section className="cc-map" aria-label="Interactive map">
        <div className="cc-tabs" role="group" aria-label="What the map shows">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>
          ))}
        </div>
        <IslandMap
          basins={basins}
          mode={mode}
          selected={selected}
          district={district}
          focus={focus}
          onSelect={(x) => (x ? pickRiver(x, false) : setSelected(null))}
          onDistrict={(x) => (x ? pickDistrict(x, false) : setDistrict(null))}
        >
          <div className="map-find">
            <label className="find-select">
              <Icon name="pin" />
              <span className="sr-only">Find your district</span>
              <select value={district ?? ""} onChange={(e) => pickDistrict(e.target.value || null)}>
                <option value="">Find your district…</option>
                {DISTRICT_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => fly("rivers")}>Zoom to rivers</button>
          </div>
        </IslandMap>
      </section>

      {/* ---- right column: gauges + rivers ---- */}
      <aside className="cc-right" ref={side}>
        <div className="rings">
          <Ring value={basins.length - bad.length} total={basins.length} label="Rivers normal" color={bad.some((x) => level(x) === "flooding") ? "var(--critical)" : bad.length ? "var(--warning)" : "var(--good)"} />
          <Ring value={sourcesOk} total={SOURCES.length} label="Data sources up" color={sourcesOk === SOURCES.length ? "var(--good)" : "var(--warning)"} />
        </div>

        <section className="panel grow">
          {b ? (
            <article className={`quick quick-${level(b)}`}>
              <button type="button" className="back" onClick={() => setSelected(null)}>‹ {d ? `${d.name} District` : "All rivers"}</button>
              <header className="river-head">
                <div>
                  <h3>{riverName(b)}</h3>
                  {BASIN_INFO[b.basin] && <p className="stretch">{BASIN_INFO[b.basin].stretch}</p>}
                </div>
                <Chip b={b} />
              </header>
              <p className="river-headline">{headline(b)}</p>
              <Outlook b={b} />
              {level(b) === "flooding" ? (
                <Alert tone="critical" icon="flood" title="Stay away from flood water">Follow official instructions.</Alert>
              ) : (
                <Meter b={b} />
              )}
              <dl className="rain">
                <div><dt>Rain, past 24 h</dt><dd>{rainText(b.rain_24h_mm)}</dd></div>
                <div><dt>Forecast, next 24 h</dt><dd>{rainText(b.forecast_next24h_mm)}</dd></div>
              </dl>
              <Link className="cta" href={`/rivers#${basinId(b.basin)}`}>Full details ›</Link>
            </article>
          ) : d ? (
            <>
              <div className="panel-head">
                <h2>{d.name} District</h2>
                <button type="button" className="link-btn" onClick={() => pickDistrict(null)}>Clear</button>
              </div>
              {inDistrict.length ? (
                <RiverRows basins={inDistrict} onPick={pickRiver} />
              ) : (
                <p className="muted-p">
                  None of the six rivers this service watches flow through {d.name} District, so it
                  cannot tell you about floods there. Follow the Disaster Management Centre and the
                  Department of Meteorology.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="panel-head">
                <h2>River status</h2>
                <Link href="/rivers" className="link-btn">See all ›</Link>
              </div>
              <RiverRows basins={basins} onPick={pickRiver} />
            </>
          )}
        </section>

        <div className="mini-row three">
          <section className="panel mini">
            <h2>Wettest</h2>
            <strong>{wettest?.rain_24h_mm == null ? "—" : `${Math.round(wettest.rain_24h_mm)} mm`}</strong>
            <small>{wettest ? short(wettest) : ""}</small>
          </section>
          <section className="panel mini">
            <h2>Forecast</h2>
            <strong>{coming?.forecast_next24h_mm == null ? "—" : `${Math.round(coming.forecast_next24h_mm)} mm`}</strong>
            <small>{coming ? short(coming) : ""}</small>
          </section>
          <section className="panel mini">
            <h2>Gauges</h2>
            <strong>{basins.reduce((n, x) => n + (BASIN_INFO[x.basin]?.gauges.length ?? 0), 0)}</strong>
            <small>river gauges</small>
          </section>
        </div>
      </aside>

      {/* ---- bottom: two weeks + totals ---- */}
      <div className="cc-bottom">
      <section className="panel cc-days">
        <div className="panel-head">
          <h2>Warnings by day <small>last two weeks</small></h2>
          <Link href="/history" className="link-btn">History ›</Link>
        </div>
        <DotMatrix rows={history} basins={basins} />
      </section>

      <section className="panel cc-totals">
        <div className="panel-head">
          <h2>Rivers by status</h2>
          <span className="muted">now</span>
        </div>
        <div className="totals">
          <Total icon="check" cls="good" label="Normal" list={basins.filter((x) => level(x) === "normal")} />
          <Total icon="alert" cls="warn" label="Flood warning" list={basins.filter((x) => level(x) === "warning")} />
          <Total icon="flood" cls="bad" label="Flooding now" list={basins.filter((x) => level(x) === "flooding")} />
          <Total icon="question" cls="none" label="No river reading" list={basins.filter((x) => !x.report_time_sl)} note="Rain only" />
        </div>
      </section>
      </div>
    </div>
  );
}

function Ring({ value, total, label, color }: { value: number; total: number; label: string; color: string }) {
  const R = 34;
  const C = 2 * Math.PI * R;
  const f = total ? value / total : 0;
  return (
    <div className="ring" role="img" aria-label={`${label}: ${value} of ${total}`}>
      <svg viewBox="0 0 84 84" aria-hidden>
        <circle cx="42" cy="42" r={R} className="ring-track" />
        {Array.from({ length: 48 }, (_, i) => {
          const a = (i / 48) * 2 * Math.PI - Math.PI / 2;
          return <line key={i} x1={42 + 39 * Math.cos(a)} y1={42 + 39 * Math.sin(a)} x2={42 + 41.5 * Math.cos(a)} y2={42 + 41.5 * Math.sin(a)} className="ring-tick" />;
        })}
        <circle cx="42" cy="42" r={R} className="ring-fill" stroke={color} strokeDasharray={`${f * C} ${C}`} transform="rotate(-90 42 42)" />
      </svg>
      <span className="ring-val">{value}<small>/{total}</small></span>
      <span className="ring-lab">{label}</span>
    </div>
  );
}

function RiverRows({ basins, onPick }: { basins: BasinPrediction[]; onPick: (b: string) => void }) {
  return (
    <ul className="rrows">
      {basins.map((x) => {
        const lv = level(x);
        return (
          <li key={x.basin}>
            <button type="button" onClick={() => onPick(x.basin)} className={`rrow rrow-${lv}`}>
              <span className={`rrow-icon ic-${lv}`}><StatusIcon level={lv} /></span>
              <span className="rrow-main">
                <strong>{riverName(x)}</strong>
                <small>{BASIN_INFO[x.basin]?.stretch}</small>
              </span>
              <span className={`rrow-status st-${lv}`}><i aria-hidden /> {LEVEL_LABEL[lv]}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Total({ icon, cls, label, list, note }: { icon: string; cls: string; label: string; list: BasinPrediction[]; note?: string }) {
  return (
    <div className={`total total-${cls}`}>
      <span className="total-head"><span className="total-icon"><Icon name={icon} /></span> {label}</span>
      <strong>{list.length}<small> {list.length === 1 ? "river" : "rivers"}</small></strong>
      <span className="total-list">{list.length ? list.map(short).join(", ") : "—"}{list.length && note ? ` · ${note}` : ""}</span>
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function DotMatrix({ rows, basins }: { rows: HistoryRow[]; basins: BasinPrediction[] }) {
  // the last 14 days, even if the record is shorter
  const lastDay = rows.length ? rows.map((r) => r.run_time_sl.slice(0, 10)).sort().at(-1)! : new Date().toISOString().slice(0, 10);
  const days = Array.from({ length: 14 }, (_, i) => new Date(new Date(lastDay + "T00:00:00Z").getTime() - (13 - i) * 864e5).toISOString().slice(0, 10));
  const state = (basin: string, day: string) => {
    const rs = rows.filter((r) => r.basin === basin && r.run_time_sl.startsWith(day));
    if (!rs.length) return "none";
    if (rs.some((r) => r.flood_now === 1)) return "flooding";
    if (rs.some((r) => r.alert_6h || r.alert_12h || r.alert_24h)) return "warning";
    return "normal";
  };
  const TEXT = { flooding: "River flooding", warning: "Flood warning", normal: "Normal", none: "No data yet" };
  return (
    <div className="dots-wrap">
      <table className="dots">
        <caption className="sr-only">Warnings per river and day, last two weeks</caption>
        <tbody>
          {basins.map((b) => (
            <tr key={b.basin}>
              <th scope="row">{short(b)}</th>
              {days.map((d) => {
                const s = state(b.basin, d);
                const dt = new Date(d + "T00:00:00Z");
                return (
                  <td key={d} title={`${riverName(b)}, ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]}: ${TEXT[s]}`}>
                    <i className={`dot dot-${s}`} />
                    <span className="sr-only">{TEXT[s]}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th />
            {days.map((d, i) => (
              <td key={d} className="dots-day">{i % 2 === 1 ? Number(d.slice(8)) : ""}</td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p className="dots-key">
        <span><i className="dot dot-normal" /> Normal</span>
        <span><i className="dot dot-warning" /> Warning</span>
        <span><i className="dot dot-flooding" /> Flooding</span>
        <span><i className="dot dot-none" /> No data yet</span>
      </p>
    </div>
  );
}
