"use client";

import { useEffect, useState } from "react";

const KEY = "ready-kit";

// a ready-to-leave kit the visitor can tick off; kept on this device only
export default function Checklist({ items }: { items: string[] }) {
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    try {
      setDone(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
    } catch {}
  }, []);
  const toggle = (item: string) =>
    setDone((d) => {
      const next = d.includes(item) ? d.filter((x) => x !== item) : [...d, item];
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  const n = items.filter((i) => done.includes(i)).length;

  return (
    <div className="kit">
      <div className="kit-progress">
        <span>{n === items.length ? "✓ Your kit is ready" : `${n} of ${items.length} ready`}</span>
        <div className="meter" aria-hidden>
          <div className="meter-fill" style={{ width: `${(n / items.length) * 100}%` }} />
        </div>
      </div>
      <ul>
        {items.map((i) => (
          <li key={i}>
            <label className={done.includes(i) ? "checked" : ""}>
              <input type="checkbox" checked={done.includes(i)} onChange={() => toggle(i)} />
              <span>{i}</span>
            </label>
          </li>
        ))}
      </ul>
      {n > 0 && (
        <button type="button" className="link-btn" onClick={() => { setDone([]); localStorage.removeItem(KEY); }}>
          Clear ticks
        </button>
      )}
      <p className="muted">Your ticks are saved on this phone or computer only.</p>
    </div>
  );
}
