// Plain-language facts about each river basin the model covers. Gauges are
// the DMC water-level stations the warnings are based on; coordinates are
// from the DMC reports (Magura and Thalgahagoda have none).

export type Gauge = { name: string; lat?: number; lon?: number };

export type BasinInfo = {
  river: string;        // what people call it
  stretch: string;      // which part of the river
  gauges: Gauge[];
};

export const BASIN_INFO: Record<string, BasinInfo> = {
  "Kelani Lower": {
    river: "Kelani River (lower)",
    stretch: "From Hanwella down to Colombo",
    gauges: [
      { name: "Hanwella", lat: 6.9109, lon: 80.0842 },
      { name: "Nagalagam Street, Colombo", lat: 6.9597, lon: 79.8768 },
    ],
  },
  "Kelani Upper": {
    river: "Kelani River (upper)",
    stretch: "Hill country streams above Hanwella",
    gauges: [
      { name: "Glencourse", lat: 6.9736, lon: 80.1842 },
      { name: "Holombuwa", lat: 7.1852, lon: 80.2648 },
      { name: "Deraniyagala", lat: 6.9231, lon: 80.339 },
      { name: "Kitulgala", lat: 6.9903, lon: 80.4139 },
      { name: "Norwood", lat: 6.8356, lon: 80.6147 },
    ],
  },
  "Kalu Ganga": {
    river: "Kalu River",
    stretch: "From Ratnapura down to Kalutara",
    gauges: [
      { name: "Ratnapura", lat: 6.6787, lon: 80.3972 },
      { name: "Ellagawa", lat: 6.7317, lon: 80.2178 },
      { name: "Kalawellawa", lat: 6.6306, lon: 80.1605 },
      { name: "Putupaula", lat: 6.6144, lon: 80.0623 },
      { name: "Magura" },
    ],
  },
  "Gin Ganga": {
    river: "Gin River",
    stretch: "From Thawalama down to Baddegama, Galle District",
    gauges: [
      { name: "Thawalama", lat: 6.3426, lon: 80.332 },
      { name: "Baddegama", lat: 6.1736, lon: 80.1759 },
    ],
  },
  "Nilwala Ganga": {
    river: "Nilwala River",
    stretch: "From Pitabeddara down to Matara",
    gauges: [
      { name: "Urawa", lat: 6.2366, lon: 80.5717 },
      { name: "Pitabeddara", lat: 6.2134, lon: 80.4763 },
      { name: "Panadugama", lat: 6.1333, lon: 80.4833 },
      { name: "Thalgahagoda" },
    ],
  },
  "Attanagalu Oya": {
    river: "Attanagalu Oya",
    stretch: "Gampaha District",
    gauges: [{ name: "Dunamale", lat: 7.1167, lon: 80.0818 }],
  },
};
