// Map geometry for the whole island. Districts: geoBoundaries LKA ADM2
// (ODbL); outline: geoBoundaries ADM0 (CC BY 4.0); rivers: OpenStreetMap
// (ODbL). All simplified to about 100 m.
import map from "./sri-lanka-map.json";
import outline from "./sri-lanka-outline.json";
import { BASIN_INFO } from "./basins";

type Pt = [number, number];
type MapData = {
  districts: { name: string; rings: Pt[][] }[];
  rivers: { basin: string | null; name: string; lines: Pt[][] }[];
};
const data = map as MapData;

export const LON: Pt = [79.45, 82.05];
export const LAT: Pt = [5.8, 9.92];
const SCALE = 220; // px per degree
export const W = Math.round((LON[1] - LON[0]) * SCALE);
export const H = Math.round((LAT[1] - LAT[0]) * SCALE);

export const px = (lon: number) => (lon - LON[0]) * SCALE;
export const py = (lat: number) => (LAT[1] - lat) * SCALE;

const path = (rings: Pt[][], close: boolean) =>
  rings
    .map((r) => r.map(([lon, lat], i) => `${i ? "L" : "M"}${px(lon).toFixed(1)},${py(lat).toFixed(1)}`).join("") + (close ? "Z" : ""))
    .join("");

export const OUTLINE = path(outline as Pt[][], true);

function inside([x, y]: Pt, ring: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

const basinPoints = (basin: string): Pt[] => [
  ...data.rivers.filter((r) => r.basin === basin).flatMap((r) => r.lines.flat()),
  ...(BASIN_INFO[basin]?.gauges ?? []).filter((g) => g.lon && g.lat).map((g) => [g.lon!, g.lat!] as Pt),
];

const boxOf = (pts: Pt[]): [number, number, number, number] => {
  const xs = pts.map((p) => px(p[0]));
  const ys = pts.map((p) => py(p[1]));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

export const DISTRICTS = data.districts.map((d) => ({
  name: d.name,
  d: path(d.rings, true),
  box: boxOf(d.rings.flat()),
  // rivers we watch that flow through this district
  basins: Object.keys(BASIN_INFO).filter((b) => basinPoints(b).some((p) => d.rings.some((r) => inside(p, r)))),
}));

export const RIVERS = data.rivers.map((r) => ({ basin: r.basin, name: r.name, d: path(r.lines, false) }));

// bounding box of a basin's river and gauges, in map pixels
export const basinBox = (basin: string) => boxOf(basinPoints(basin));

// the south-west area all six rivers sit in
export const WATCH_BOX: [number, number, number, number] = [px(79.78), py(7.3), px(80.75), py(5.9)];

// where each river's name sits, clear of its gauges
export const LABELS: Record<string, { lon: number; lat: number; text: string; anchor: "start" | "end" | "middle" }> = {
  "Attanagalu Oya": { lon: 79.98, lat: 7.2, text: "Attanagalu Oya", anchor: "end" },
  "Kelani Lower": { lon: 79.98, lat: 6.83, text: "Lower Kelani", anchor: "middle" },
  "Kelani Upper": { lon: 80.45, lat: 7.12, text: "Upper Kelani", anchor: "start" },
  "Kalu Ganga": { lon: 80.43, lat: 6.6, text: "Kalu", anchor: "start" },
  "Gin Ganga": { lon: 80.12, lat: 6.3, text: "Gin", anchor: "end" },
  "Nilwala Ganga": { lon: 80.62, lat: 6.17, text: "Nilwala", anchor: "start" },
};

// big towns always show; small ones once zoomed in
export const TOWNS: { name: string; lon: number; lat: number; big?: boolean }[] = [
  { name: "Colombo", lon: 79.861, lat: 6.927, big: true },
  { name: "Kandy", lon: 80.636, lat: 7.291, big: true },
  { name: "Jaffna", lon: 80.026, lat: 9.661, big: true },
  { name: "Trincomalee", lon: 81.215, lat: 8.587, big: true },
  { name: "Batticaloa", lon: 81.7, lat: 7.717, big: true },
  { name: "Anuradhapura", lon: 80.403, lat: 8.311, big: true },
  { name: "Galle", lon: 80.217, lat: 6.035, big: true },
  { name: "Matara", lon: 80.535, lat: 5.948 },
  { name: "Kalutara", lon: 79.96, lat: 6.585 },
  { name: "Ratnapura", lon: 80.399, lat: 6.682 },
  { name: "Gampaha", lon: 79.999, lat: 7.084 },
  { name: "Avissawella", lon: 80.21, lat: 6.953 },
  { name: "Nuwara Eliya", lon: 80.783, lat: 6.97 },
  { name: "Kurunegala", lon: 80.365, lat: 7.487 },
  { name: "Badulla", lon: 81.055, lat: 6.989 },
  { name: "Hambantota", lon: 81.119, lat: 6.124 },
];
