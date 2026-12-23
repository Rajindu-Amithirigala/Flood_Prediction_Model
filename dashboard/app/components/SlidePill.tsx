"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLang } from "./LangProvider";

type Box = { x: number; y: number; w: number; h: number };

// a highlight that slides to the pressed button of a button group (the same motion as the
// language bar). Put `ref` on the group, render `pill` inside it, and add `has-pill` to the
// group's class when `on` is true.
export function useSlidePill<T extends HTMLElement>(active: string) {
  const lang = useLang();
  const ref = useRef<T>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [animate, setAnimate] = useState(false); // not while the page first settles
  useEffect(() => {
    const id = setTimeout(() => setAnimate(true), 400);
    return () => clearTimeout(id);
  }, []);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const place = () => {
      const el = root.querySelector<HTMLElement>('[aria-pressed="true"]');
      setBox(el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(root);
    root.querySelectorAll("button").forEach((b) => ro.observe(b));
    return () => ro.disconnect();
  }, [active, lang]);

  const pill = box && (
    <span
      aria-hidden
      className={`slide-pill${animate ? " moving" : ""}`}
      style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h }}
    />
  );
  return { ref, pill, on: box !== null };
}
