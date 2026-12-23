"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { DISTRICTS } from "../lib/geo";
import { place } from "../lib/i18n";
import { Icon } from "./Icons";
import { useLang, useT } from "./LangProvider";

// a themed dropdown for picking a district: type to filter, arrows + Enter to choose,
// districts with a watched river are listed first
export default function DistrictPicker({ value, onChange }: { value: string | null; onChange: (name: string | null) => void }) {
  const t = useT();
  const lang = useLang();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const sorted = useMemo(
    () => [...DISTRICTS].sort((a, c) => place(t, a.name).localeCompare(place(t, c.name), lang)),
    [t, lang]
  );
  const match = (name: string) => {
    const s = q.trim().toLowerCase();
    return !s || place(t, name).toLowerCase().includes(s) || name.toLowerCase().includes(s);
  };
  const watched = sorted.filter((d) => d.basins.length && match(d.name));
  const other = sorted.filter((d) => !d.basins.length && match(d.name));
  const flat = [...watched, ...other];

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    requestAnimationFrame(() => input.current?.focus());
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  useEffect(() => setHi(0), [q]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: "nearest" });
  }, [hi]);

  const choose = (name: string | null) => {
    onChange(name);
    setOpen(false);
    setQ("");
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, flat.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (flat[hi]) choose(flat[hi].name); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  };

  const row = (d: (typeof DISTRICTS)[number], i: number) => (
    <li
      key={d.name}
      id={`${id}-${i}`}
      data-i={i}
      role="option"
      aria-selected={value === d.name}
      className={`dp-opt${i === hi ? " hi" : ""}${value === d.name ? " on" : ""}`}
      onPointerEnter={() => setHi(i)}
      onClick={() => choose(d.name)}
    >
      <span>{place(t, d.name)}</span>
      {d.basins.length > 0 && (
        <span className="dp-count" title={`${d.basins.length} ${t.riverCount(d.basins.length)}`}>
          <Icon name="flood" /> {d.basins.length}
        </span>
      )}
      {value === d.name && <Icon name="check" className="dp-tick" />}
    </li>
  );

  return (
    <div className={`dp${open ? " open" : ""}`} ref={box}>
      <button
        type="button"
        className="dp-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t.overview.findDistrict}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="pin" />
        <span className={`dp-val${value ? "" : " dp-placeholder"}`}>{value ? place(t, value) : t.overview.findDistrictOption}</span>
        <Icon name="arrow" className="dp-chev" />
      </button>

      {open && (
        <div className="dp-pop">
          <div className="dp-search">
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKey}
              placeholder={t.overview.searchDistrict}
              role="combobox"
              aria-expanded
              aria-controls={`${id}-list`}
              aria-activedescendant={flat.length ? `${id}-${hi}` : undefined}
              aria-label={t.overview.findDistrict}
            />
          </div>
          <ul className="dp-list" role="listbox" id={`${id}-list`} ref={list}>
            {watched.length > 0 && <li className="dp-group" role="presentation">{t.overview.groupWatched}</li>}
            {watched.map((d, i) => row(d, i))}
            {other.length > 0 && <li className="dp-group" role="presentation">{t.overview.groupOther}</li>}
            {other.map((d, i) => row(d, watched.length + i))}
            {!flat.length && <li className="dp-empty" role="presentation">{t.overview.noDistrict}</li>}
          </ul>
          {value && (
            <button type="button" className="dp-clear" onClick={() => choose(null)}>
              {t.overview.clearDistrict}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
