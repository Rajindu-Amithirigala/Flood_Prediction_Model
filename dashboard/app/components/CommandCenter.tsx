"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties } from "react";
import { BASIN_INFO } from "../lib/basins";
import type { BasinPrediction, HistoryRow } from "../lib/data";
import { slDate, slTime } from "../lib/format";
import { DISTRICTS, basinBox } from "../lib/geo";
import { place } from "../lib/i18n";
import { basinId, riverName, riverShort, riverStretch } from "../lib/load";
import { closenessText, errorSource, headline, level, maxCloseness, rainText, rainWord, type Source } from "../lib/status";
import Ago from "./Ago";
import DistrictPicker from "./DistrictPicker";
import { Alert, Icon, StatusIcon, Wordmark } from "./Icons";
import IslandMap, { HEAT, heatIndex, type MapMode } from "./IslandMap";
import { useT } from "./LangProvider";
import { Chip, Meter, Outlook } from "./RiverBits";
import { useSlidePill } from "./SlidePill";

type Box = [number, number, number, number];
type Focus = { box: Box | "island" | "rivers"; n: number };

const MODES: MapMode[] = ["status", "rain", "forecast"];
const SOURCES: Source[] = ["dmc", "imerg", "jma"];

function plusHours(isoSl: string, h: number): string {
  return new Date(new Date(isoSl + "Z").getTime() + h * 3.6e6).toISOString().slice(11, 16);
}

export type Meta = { runUtc: string; runSl: string; errors: string[]; now: number };

export default function CommandCenter({ basins, history, meta }: { basins: BasinPrediction[]; history: HistoryRow[]; meta: Meta }) {
  const t = useT();
  const short = (x: { basin: string }) => riverShort(x, t);
  const [mode, setMode] = useState<MapMode>("status");
  const [selected, setSelected] = useState<string | null>(null);
  const [district, setDistrict] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const side = useRef<HTMLDivElement>(null);
  const tabs = useSlidePill<HTMLDivElement>(mode);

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
        <p className="cc-tagline">{t.nav.tagline}</p>
        {bad.length === 0 ? (
          <Alert tone="success" title={t.overview.noWarnings}>
            {t.overview.noWarningsBody}
          </Alert>
        ) : (
          <Alert
            tone={bad.some((x) => level(x) === "flooding") ? "critical" : "warning"}
            icon={bad.some((x) => level(x) === "flooding") ? "flood" : "alert"}
            title={t.overview.warningsTitle(bad.length, bad.map((x) => riverName(x, t)).join(", "))}
            role="alert"
          >
            {t.overview.warningsBody} <a href="tel:117">117</a>.
          </Alert>
        )}
      </header>

      {/* ---- left column: quick numbers ---- */}
      <aside className="cc-left">
        <section className="panel">
          <div className="panel-head">
            <h2><span className="ph-icon"><Icon name="rain" /></span> {t.overview.rainPast}</h2>
            <span className="panel-big">{wettest?.rain_24h_mm == null ? "—" : `${Math.round(wettest.rain_24h_mm)}`}<small> {t.overview.mmMax}</small></span>
          </div>
          <div className="bars" role="img" aria-label={t.overview.rainAria}>
            {basins.map((x) => {
              const mm = x.rain_24h_mm ?? 0;
              return (
                <button key={x.basin} type="button" className="bar" title={`${riverName(x, t)}: ${rainText(x.rain_24h_mm, t)}`} onClick={() => { setMode("rain"); pickRiver(x.basin); }}>
                  <span className="bar-val">{Math.round(mm)}</span>
                  <span className="bar-track"><i style={{ height: `${Math.max((mm / maxRain) * 100, 3)}%` }} /></span>
                  <span className="bar-lab">{short(x)}</span>
                </button>
              );
            })}
          </div>
          <p className="panel-foot">{wettest ? t.overview.wettest(riverName(wettest, t), rainWord(wettest.rain_24h_mm, t)) : ""}</p>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2><span className="ph-icon"><Icon name="alert" /></span> {t.overview.onWarning}</h2>
            <span className={`tag ${bad.length ? "tag-bad" : "tag-ok"}`}>{bad.length ? t.overview.beReady : t.overview.allClear}</span>
          </div>
          <div className="warn-row">
            <span className="warn-n">{bad.length}<small> / {basins.length}</small></span>
            <div className="close-bars" aria-label={t.overview.closeAria}>
              {basins.map((x) => {
                const c = level(x) === "flooding" ? 1 : Math.min(maxCloseness(x) ?? 0, 1);
                const i = heatIndex(x);
                return (
                  <button key={x.basin} type="button" title={`${riverName(x, t)}: ${level(x) === "flooding" ? t.level.flooding : closenessText(maxCloseness(x), t)}`} onClick={() => pickRiver(x.basin)}>
                    <i style={{ height: `${Math.max(c * 100, 6)}%`, background: i === null ? "var(--grid)" : HEAT[i] }} />
                  </button>
                );
              })}
            </div>
          </div>
          <p className="panel-foot">{t.overview.barHelp}</p>
        </section>

        <div className="mini-row">
          <section className="panel mini">
            <h2>{t.overview.nextUpdate}</h2>
            <strong>~{plusHours(meta.runSl, 3)}</strong>
            <small>{t.overview.every3h}</small>
          </section>
          <section className="panel mini">
            <h2>{t.overview.lastUpdate}</h2>
            <strong><Ago isoUtc={meta.runUtc} initialNow={meta.now} /></strong>
            <small>{slTime(meta.runSl, t)}</small>
          </section>
        </div>
      </aside>

      {/* ---- centre: the map ---- */}
      <section className="cc-map" aria-label={t.overview.mapAria}>
        <div className={`cc-tabs${tabs.on ? " has-pill" : ""}`} ref={tabs.ref} role="group" aria-label={t.overview.mapShows}>
          {tabs.pill}
          {MODES.map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>{t.overview.modes[m]}</button>
          ))}
        </div>
        <div className="map-find">
          <DistrictPicker value={district} onChange={(n) => pickDistrict(n)} />
          <button type="button" className="map-home" onClick={() => fly("rivers")} title={t.overview.zoomRivers}>
            <Icon name="rivers" />
            <span>{t.overview.zoomRivers}</span>
          </button>
        </div>
        <IslandMap
          basins={basins}
          mode={mode}
          selected={selected}
          district={district}
          focus={focus}
          onSelect={(x) => (x ? pickRiver(x, false) : setSelected(null))}
          onDistrict={(x) => (x ? pickDistrict(x, false) : setDistrict(null))}
        />
      </section>

      {/* ---- right column: gauges + rivers ---- */}
      <aside className="cc-right" ref={side}>
        <div className="rings">
          <Ring value={basins.length - bad.length} total={basins.length} label={t.overview.riversNormal} color={bad.some((x) => level(x) === "flooding") ? "var(--critical)" : bad.length ? "var(--warning)" : "var(--good)"} />
          <Ring value={sourcesOk} total={SOURCES.length} label={t.overview.sourcesUp} color={sourcesOk === SOURCES.length ? "var(--good)" : "var(--warning)"} />
        </div>

        <section className="panel grow">
          {b ? (
            <article className={`quick quick-${level(b)}`}>
              <header className="river-head">
                <div>
                  <h3>{riverName(b, t)}</h3>
                  {BASIN_INFO[b.basin] && <p className="stretch">{riverStretch(b, t)}</p>}
                </div>
                <Chip b={b} t={t} />
              </header>
              <p className="river-headline">{headline(b, t)}</p>
              <Outlook b={b} t={t} />
              {level(b) === "flooding" ? (
                <Alert tone="critical" icon="flood" title={t.overview.stayAway}>{t.overview.followOfficial}</Alert>
              ) : (
                <Meter b={b} t={t} />
              )}
              <dl className="rain">
                <div><dt>{t.overview.rainPast}</dt><dd>{rainText(b.rain_24h_mm, t)}</dd></div>
                <div><dt>{t.overview.forecastNext}</dt><dd>{rainText(b.forecast_next24h_mm, t)}</dd></div>
              </dl>
              <Link className="cta" href={`/rivers#${basinId(b.basin)}`}>{t.overview.fullDetails}</Link>
              <button type="button" className="back" onClick={() => setSelected(null)}>‹ {d ? t.district(place(t, d.name)) : t.overview.allRivers}</button>
            </article>
          ) : d ? (
            <>
              <div className="panel-head">
                <h2>{t.district(place(t, d.name))}</h2>
                <button type="button" className="link-btn" onClick={() => pickDistrict(null)}>{t.overview.clear}</button>
              </div>
              {inDistrict.length ? (
                <RiverRows basins={inDistrict} onPick={pickRiver} />
              ) : (
                <p className="muted-p">{t.overview.notWatched(place(t, d.name))}</p>
              )}
            </>
          ) : (
            <>
              <div className="panel-head">
                <h2>{t.overview.riverStatus}</h2>
                <Link href="/rivers" className="link-btn">{t.overview.seeAll}</Link>
              </div>
              <RiverRows basins={basins} onPick={pickRiver} />
            </>
          )}
        </section>

        <div className="mini-row three">
          <section className="panel mini">
            <h2>{t.overview.wettestTile}</h2>
            <strong>{wettest?.rain_24h_mm == null ? "—" : `${Math.round(wettest.rain_24h_mm)} mm`}</strong>
            <small>{wettest ? short(wettest) : ""}</small>
          </section>
          <section className="panel mini">
            <h2>{t.overview.forecastTile}</h2>
            <strong>{coming?.forecast_next24h_mm == null ? "—" : `${Math.round(coming.forecast_next24h_mm)} mm`}</strong>
            <small>{coming ? short(coming) : ""}</small>
          </section>
          <section className="panel mini">
            <h2>{t.overview.gaugesTile}</h2>
            <strong>{basins.reduce((n, x) => n + (BASIN_INFO[x.basin]?.gauges.length ?? 0), 0)}</strong>
            <small>{t.overview.riverGauges}</small>
          </section>
        </div>
      </aside>

      {/* ---- bottom: two weeks + totals ---- */}
      <div className="cc-bottom">
      <section className="panel cc-days">
        <div className="panel-head">
          <h2>{t.overview.byDay} <small>{t.overview.lastTwoWeeks}</small></h2>
          <Link href="/history" className="link-btn">{t.overview.historyLink}</Link>
        </div>
        <DotMatrix rows={history} basins={basins} />
      </section>

      <section className="panel cc-totals">
        <div className="panel-head">
          <h2>{t.overview.byStatus}</h2>
          <span className="muted">{t.overview.now}</span>
        </div>
        <div className="totals">
          <Total cls="good" label={t.level.normal} list={basins.filter((x) => level(x) === "normal")} />
          <Total icon="alert" cls="warn" label={t.level.warning} list={basins.filter((x) => level(x) === "warning")} />
          <Total icon="flood" cls="bad" label={t.level.flooding} list={basins.filter((x) => level(x) === "flooding")} />
          <Total icon="question" cls="none" label={t.overview.noReading} list={basins.filter((x) => !x.report_time_sl)} note={t.overview.rainOnly} />
        </div>
      </section>
      </div>
    </div>
  );
}

function Ring({ value, total, label, color }: { value: number; total: number; label: string; color: string }) {
  const t = useT();
  return (
    <div className="ring" role="img" aria-label={t.overview.ringAria(label, value, total)}>
      <span className="ring-val">{value}<small>/{total}</small></span>
      <span className="ring-segs" aria-hidden>
        {Array.from({ length: total }, (_, i) => <i key={i} style={i < value ? { background: color } : undefined} />)}
      </span>
      <span className="ring-lab">{label}</span>
    </div>
  );
}

// each river as a small tank: the water rises towards the dashed warning line
function RiverRows({ basins, onPick }: { basins: BasinPrediction[]; onPick: (b: string) => void }) {
  const t = useT();
  return (
    <ul className="tanks">
      {basins.map((x, n) => {
        const lv = level(x);
        const c = lv === "flooding" ? 1.35 : Math.min(maxCloseness(x) ?? 0, 1);
        const hi = heatIndex(x);
        const tone = lv === "normal" ? (hi === null ? "var(--grid)" : HEAT[hi]) : lv === "warning" ? "var(--warning)" : "var(--critical)";
        const close = lv === "flooding" ? t.level.flooding : closenessText(maxCloseness(x), t);
        return (
          <li key={x.basin}>
            <button
              type="button"
              onClick={() => onPick(x.basin)}
              className={`tank tank-${lv}`}
              title={`${riverStretch(x, t)} · ${close}`}
              style={{ "--tone": tone, "--fill": Math.max(c, 0.08) } as CSSProperties}
            >
              <span className="tank-water" aria-hidden>
                <svg viewBox="0 0 240 8" preserveAspectRatio="none">
                  <path d="M0 4q15-6 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0V8H0Z" />
                </svg>
              </span>
              <span className="tank-line" aria-hidden />
              <strong>{riverName(x, t)}</strong>
              <span className="tank-foot">
                <span className={`tank-status st-${lv}`}><StatusIcon level={lv} /> {t.level[lv]}</span>
                <span className="sr-only">{close}</span>
                <span className="tank-num" aria-hidden>{String(n + 1).padStart(2, "0")}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Total({ icon, cls, label, list, note }: { icon?: string; cls: string; label: string; list: BasinPrediction[]; note?: string }) {
  const t = useT();
  return (
    <div className={`total total-${cls}`}>
      <span className="total-head">{icon && <span className="total-icon"><Icon name={icon} /></span>} {label}</span>
      <strong>{list.length}<small> {t.riverCount(list.length)}</small></strong>
      <span className="total-list">{list.length ? list.map((x) => riverShort(x, t)).join(", ") : "—"}{list.length && note ? ` · ${note}` : ""}</span>
    </div>
  );
}

function DotMatrix({ rows, basins }: { rows: HistoryRow[]; basins: BasinPrediction[] }) {
  const t = useT();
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
  const TEXT = t.overview.dots;
  return (
    <div className="dots-wrap">
      <table className="dots">
        <caption className="sr-only">{t.overview.dotsCaption}</caption>
        <tbody>
          {basins.map((b) => (
            <tr key={b.basin}>
              <th scope="row">{riverShort(b, t)}</th>
              {days.map((d) => {
                const s = state(b.basin, d);
                return (
                  <td key={d} title={`${riverName(b, t)}, ${slDate(d, t)}: ${TEXT[s]}`}>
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
        <span><i className="dot dot-normal" /> {t.overview.dotsKey.normal}</span>
        <span><i className="dot dot-warning" /> {t.overview.dotsKey.warning}</span>
        <span><i className="dot dot-flooding" /> {t.overview.dotsKey.flooding}</span>
        <span><i className="dot dot-none" /> {t.overview.dotsKey.none}</span>
      </p>
    </div>
  );
}
