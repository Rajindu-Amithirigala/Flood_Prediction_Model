import outline from "../lib/sri-lanka-outline.json";
import { BASIN_INFO } from "../lib/basins";
import type { BasinPrediction } from "../lib/data";
import { LEVEL_ICON, LEVEL_LABEL, level, type Level } from "../lib/status";

// south-west Sri Lanka, where the six basins are
const LON = [79.62, 80.98];
const LAT = [5.88, 7.32];
const W = 400;
const SCALE = W / (LON[1] - LON[0]);
const H = Math.round((LAT[1] - LAT[0]) * SCALE);

const x = (lon: number) => (lon - LON[0]) * SCALE;
const y = (lat: number) => (LAT[1] - lat) * SCALE;

const OUTLINE = (outline as [number, number][][])
  .map((ring) => ring.map(([lon, lat], i) => `${i ? "L" : "M"}${x(lon).toFixed(1)},${y(lat).toFixed(1)}`).join("") + "Z")
  .join("");

// where each river's name sits, in degrees, clear of the gauges
const LABELS: Record<string, { lon: number; lat: number; text: string; anchor?: "start" | "end" | "middle" }> = {
  "Attanagalu Oya": { lon: 80.0, lat: 7.2, text: "Attanagalu Oya", anchor: "end" },
  "Kelani Lower": { lon: 79.98, lat: 6.83, text: "Lower Kelani", anchor: "middle" },
  "Kelani Upper": { lon: 80.45, lat: 7.12, text: "Upper Kelani", anchor: "start" },
  "Kalu Ganga": { lon: 80.43, lat: 6.6, text: "Kalu", anchor: "start" },
  "Gin Ganga": { lon: 80.12, lat: 6.3, text: "Gin", anchor: "end" },
  "Nilwala Ganga": { lon: 80.62, lat: 6.17, text: "Nilwala", anchor: "start" },
};

// towns for orientation
const TOWNS = [
  { name: "Colombo", lon: 79.85, lat: 6.93 },
  { name: "Kalutara", lon: 79.96, lat: 6.585 },
  { name: "Galle", lon: 80.217, lat: 6.035 },
  { name: "Matara", lon: 80.535, lat: 5.948 },
];

const FILL: Record<Level, string> = {
  flooding: "var(--critical)",
  warning: "var(--critical)",
  normal: "var(--good)",
};

export const basinId = (basin: string) => basin.toLowerCase().replace(/\s+/g, "-");

export default function RiverMap({ basins }: { basins: BasinPrediction[] }) {
  return (
    <figure className="map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Map of the six rivers and their status">
        <path d={OUTLINE} className="land" />
        {TOWNS.map((t) => (
          <g key={t.name}>
            <rect x={x(t.lon) - 2} y={y(t.lat) - 2} width={4} height={4} className="town-dot" />
            <text x={x(t.lon) - 6} y={y(t.lat) + 4} textAnchor="end" className="town">{t.name}</text>
          </g>
        ))}
        {basins.map((b) => {
          const lv = level(b);
          const info = BASIN_INFO[b.basin];
          const label = LABELS[b.basin];
          return (
            <a key={b.basin} href={`#${basinId(b.basin)}`} className="map-basin">
              <title>{`${info?.river ?? b.basin}: ${LEVEL_LABEL[lv]}`}</title>
              {info?.gauges.filter((g) => g.lat && g.lon).map((g) => (
                <g key={g.name}>
                  <circle cx={x(g.lon!)} cy={y(g.lat!)} r={12} fill="transparent" />
                  <circle cx={x(g.lon!)} cy={y(g.lat!)} r={5.5} fill={FILL[lv]} className="gauge" />
                </g>
              ))}
              {label && (
                <text x={x(label.lon)} y={y(label.lat)} textAnchor={label.anchor ?? "middle"} className="basin-label">
                  {LEVEL_ICON[lv]} {label.text}
                </text>
              )}
            </a>
          );
        })}
      </svg>
      <figcaption className="map-key">
        <span><i className="key-dot" style={{ background: "var(--good)" }} /> ✓ Normal</span>
        <span><i className="key-dot" style={{ background: "var(--critical)" }} /> ⚠ Flood warning or flooding</span>
        <span className="muted">Dots are river level gauges. Tap one to see that river.</span>
      </figcaption>
    </figure>
  );
}
