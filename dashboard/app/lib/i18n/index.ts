import { en, type Dict } from "./en";
import { si } from "./si";
import { ta } from "./ta";

export type { Dict };
export type Lang = "en" | "si" | "ta";

export const DICTS: Record<Lang, Dict> = { en, si, ta };
export const LANG_COOKIE = "lang";

// shown in the switcher in each language's own script
export const LANGS: { id: Lang; label: string; short: string }[] = [
  { id: "en", label: "English", short: "EN" },
  { id: "si", label: "සිංහල", short: "සිං" },
  { id: "ta", label: "தமிழ்", short: "தமி" },
];

export const isLang = (x: unknown): x is Lang => x === "en" || x === "si" || x === "ta";

// a district, town or gauge name in the reader's language
export const place = (t: Dict, name: string) => t.places[name] ?? name;
