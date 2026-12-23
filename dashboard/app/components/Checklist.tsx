"use client";

import { useEffect, useState } from "react";
import { en } from "../lib/i18n/en";
import { useT } from "./LangProvider";

const KEY = "ready-kit";
const EN_KIT = en.safety.kit;

// a ready-to-leave kit the visitor can tick off; kept on this device only.
// Ticks are saved by position, so they survive a change of language.
export default function Checklist() {
  const t = useT();
  const items = t.safety.kit;
  const [done, setDone] = useState<number[]>([]);
  useEffect(() => {
    try {
      const saved: unknown[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      // older saves held the English text of each item
      setDone(saved.map((x) => (typeof x === "number" ? x : EN_KIT.indexOf(String(x)))).filter((i) => i >= 0));
    } catch {}
  }, []);
  const toggle = (i: number) =>
    setDone((d) => {
      const next = d.includes(i) ? d.filter((x) => x !== i) : [...d, i];
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  const n = items.filter((_, i) => done.includes(i)).length;

  return (
    <div className="kit">
      <div className="kit-progress">
        <span>{n === items.length ? t.safety.kitReady : t.safety.kitCount(n, items.length)}</span>
        <div className="meter" aria-hidden>
          <div className="meter-fill" style={{ width: `${(n / items.length) * 100}%` }} />
        </div>
      </div>
      <ul>
        {items.map((item, i) => (
          <li key={i}>
            <label className={done.includes(i) ? "checked" : ""}>
              <input type="checkbox" checked={done.includes(i)} onChange={() => toggle(i)} />
              <span>{item}</span>
            </label>
          </li>
        ))}
      </ul>
      {n > 0 && (
        <button type="button" className="link-btn" onClick={() => { setDone([]); localStorage.removeItem(KEY); }}>
          {t.safety.clearTicks}
        </button>
      )}
      <p className="muted">{t.safety.savedHere}</p>
    </div>
  );
}
