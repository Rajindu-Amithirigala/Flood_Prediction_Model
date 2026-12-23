"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { LANG_COOKIE, LANGS, type Lang } from "../lib/i18n";
import Ago from "./Ago";
import { Icon, Wordmark } from "./Icons";
import { useLang, useT } from "./LangProvider";

export { Icon } from "./Icons";

const NAV: { href: string; key: "overview" | "rivers" | "history" | "safety" | "about"; icon: string }[] = [
  { href: "/", key: "overview", icon: "nav-home" },
  { href: "/rivers", key: "rivers", icon: "rivers" },
  { href: "/history", key: "history", icon: "nav-history" },
  { href: "/safety", key: "safety", icon: "nav-safety" },
  { href: "/about", key: "about", icon: "nav-about" },
];

// pick a language: saved in a cookie so every page is drawn in it
function useSetLang() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (l: Lang) => {
    document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = l;
    start(() => router.refresh());
  };
  return { set, pending };
}

// the language bar at the top of every page, where it is easy to find.
// A highlight slides to the picked language; the page fades while it redraws.
export function LangBar() {
  const lang = useLang();
  const t = useT();
  const { set, pending } = useSetLang();
  const [picked, setPicked] = useState<Lang>(lang);
  useEffect(() => setPicked(lang), [lang]);
  // the page fades out first, redraws in the new language, then fades back in
  const waiting = useRef(false);
  useEffect(() => {
    if (pending) waiting.current = false;
    else if (!waiting.current) document.documentElement.removeAttribute("data-switching");
  }, [pending]);
  const pick = (l: Lang) => {
    setPicked(l);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return set(l);
    waiting.current = true;
    document.documentElement.setAttribute("data-switching", "");
    setTimeout(() => set(l), 380);
  };

  const bar = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setAnimate(true), 400);
    return () => clearTimeout(id);
  }, []);
  useLayoutEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>(`button[lang="${picked}"]`);
    if (!el) return;
    const place = () => setPill({ x: el.offsetLeft, w: el.offsetWidth });
    place();
    const ro = new ResizeObserver(place);
    ro.observe(bar.current!);
    return () => ro.disconnect();
  }, [picked]);

  return (
    <div className="lang-bar">
      <div ref={bar} className={`lang-switch${pending ? " pending" : ""}${pill ? " has-pill" : ""}`} role="group" aria-label={t.nav.language}>
        <span className="lang-title"><Icon name="globe" /> {t.nav.language}</span>
        {pill && (
          <span
            className={`lang-pill${animate ? " moving" : ""}`}
            style={{ transform: `translateX(${pill.x}px)`, width: pill.w }}
            aria-hidden
          />
        )}
        {LANGS.map((l) => (
          <button
            key={l.id}
            type="button"
            lang={l.id}
            aria-pressed={picked === l.id}
            onClick={() => {
              if (picked === l.id) return;
              pick(l.id);
            }}
          >
            {l.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Logo() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo.png" alt="" className="logo" width={36} height={36} />;
}

type Theme = "light" | "dark";

// switch theme: the new colours spread out in a circle from the button
// (where the browser supports view transitions), otherwise a soft fade
function ThemeButton({ className }: { className: string }) {
  const t = useT();
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);
  const flip = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    const apply = () => {
      root.dataset.theme = next;
      localStorage.setItem("theme", next);
      setTheme(next);
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (still) return apply();
    if (!doc.startViewTransition) {
      root.classList.add("theme-fade");
      apply();
      setTimeout(() => root.classList.remove("theme-fade"), 950);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    doc.startViewTransition(apply).ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
        { duration: 1100, easing: "cubic-bezier(0.45, 0, 0.15, 1)", pseudoElement: "::view-transition-new(root)" }
      );
    });
  };
  const label = theme === "dark" ? t.nav.toLight : t.nav.toDark;
  return (
    <button type="button" className={className} onClick={flip} aria-label={label} title={label}>
      <span key={theme} className="theme-icon"><Icon name={theme === "dark" ? "sun" : "moon"} /></span>
    </button>
  );
}

export default function Sidebar({
  warnings,
  flooding,
  runTimeUtc,
  now,
}: {
  warnings: number | null; // rivers with a warning or flooding; null when data failed
  flooding: boolean;
  runTimeUtc: string | null;
  now: number;
}) {
  const path = usePathname();
  const t = useT();
  const [small, setSmall] = useState(true);

  useEffect(() => {
    setSmall(localStorage.getItem("nav-small") !== "0");
  }, []);
  useEffect(() => {
    document.documentElement.dataset.nav = small ? "small" : "full";
  }, [small]);

  const toggle = () => {
    setSmall((s) => {
      localStorage.setItem("nav-small", s ? "0" : "1");
      return !s;
    });
  };

  const isAt = (p: string, href: string) => (href === "/" ? p === "/" : p.startsWith(href));
  // the item picked last: follows a click at once, then the real page
  const [picked, setPicked] = useState(path);
  useEffect(() => setPicked(path), [path]);
  const active = (href: string) => isAt(picked, href);

  // a white tab slides to the picked item
  const navRef = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ y: number; h: number } | null>(null);
  const [animate, setAnimate] = useState(false); // not while the page first settles
  useEffect(() => {
    const t = setTimeout(() => setAnimate(true), 400);
    return () => clearTimeout(t);
  }, []);
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const place = () => {
      const el = nav.querySelector<HTMLElement>(".side-link.active");
      if (!el) return setPill(null);
      setPill({ y: el.offsetTop, h: el.offsetHeight });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [picked, small]);
  const status =
    warnings === null ? null : warnings === 0
      ? { cls: "ok", text: t.nav.allClear }
      : { cls: flooding ? "bad" : "warn", text: t.nav.onWarning(warnings) };

  return (
    <>
      <aside className="side" aria-label={t.nav.menu}>
        <Link href="/" className="side-brand" aria-label={t.nav.home}>
          <Logo />
          <span className="side-label">
            <Wordmark />
            <small>{t.nav.tagline}</small>
          </span>
        </Link>

        {status && (
          <Link href="/" className={`side-status ${status.cls}`} title={status.text}>
            <StatusMark cls={status.cls} />
            <span className="side-label">{status.text}</span>
          </Link>
        )}

        <nav className={`side-nav${pill ? " has-pill" : ""}`} ref={navRef}>
          {pill && (
            <span
              className={`side-pill${animate ? " moving" : ""}`}
              style={{ transform: `translateY(${pill.y}px)`, height: pill.h }}
              aria-hidden
            />
          )}
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setPicked(n.href)}
              className={`side-link${active(n.href) ? " active" : ""}`}
              aria-current={active(n.href) ? "page" : undefined}
              title={t.nav[n.key]}
            >
              <Icon name={n.icon} />
              <span className="side-label">{t.nav[n.key]}</span>
              <span className="side-mini" aria-hidden>{t.nav[n.key]}</span>
              {n.href === "/rivers" && warnings ? <span className="badge">{warnings}</span> : null}
            </Link>
          ))}
        </nav>

        <div className="side-foot">
          <a href="tel:117" className="side-emergency" title={t.nav.emergencyTitle}>
            <Icon name="phone" />
            <span className="side-label">
              <strong>{t.nav.emergency}</strong>
              <small>{t.org.dmc}</small>
            </span>
          </a>
          {runTimeUtc && (
            <p className="side-updated side-label">
              {t.nav.updated} <Ago isoUtc={runTimeUtc} initialNow={now} />
            </p>
          )}
          <div className="side-buttons">
            <ThemeButton className="side-toggle" />
            <button type="button" className="side-toggle side-collapse" onClick={toggle} aria-label={small ? t.nav.expand : t.nav.collapse}>
              <Icon name="collapse" />
            </button>
          </div>
        </div>
      </aside>

      {/* phones: a top bar and a bottom tab bar */}
      <header className="topbar">
        <Link href="/" className="side-brand" aria-label={t.nav.home}>
          <Logo />
          <Wordmark />
        </Link>
        <div className="topbar-right">
          {status && (
            <span className={`topbar-status ${status.cls}`}>
              <StatusMark cls={status.cls} /> {status.text}
            </span>
          )}
          <ThemeButton className="topbar-theme" />
        </div>
      </header>
      <nav className="tabbar" aria-label={t.nav.menu}>
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={active(n.href) ? "active" : ""} aria-current={active(n.href) ? "page" : undefined}>
            <span className="tab-icon">
              <Icon name={n.icon} />
              {n.href === "/rivers" && warnings ? <span className="badge">{warnings}</span> : null}
            </span>
            {t.nav[n.key]}
          </Link>
        ))}
      </nav>
    </>
  );
}

function StatusMark({ cls }: { cls: string }) {
  return (
    <span className="side-status-mark" aria-hidden>
      <Icon name={cls === "ok" ? "check" : cls === "bad" ? "flood" : "alert"} />
    </span>
  );
}
