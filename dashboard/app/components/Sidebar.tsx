"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Ago from "./Ago";
import { Icon, Wordmark } from "./Icons";

export { Icon } from "./Icons";

const NAV = [
  { href: "/", label: "Overview", icon: "nav-home" },
  { href: "/rivers", label: "Rivers", icon: "rivers" },
  { href: "/history", label: "History", icon: "nav-history" },
  { href: "/safety", label: "Stay safe", icon: "nav-safety" },
  { href: "/about", label: "About", icon: "nav-about" },
];

export function Logo() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo.png" alt="" className="logo" width={36} height={36} />;
}

type Theme = "light" | "dark";

function ThemeButton({ className }: { className: string }) {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);
  const flip = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
    setTheme(next);
  };
  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" className={className} onClick={flip} aria-label={label} title={label}>
      <Icon name={theme === "dark" ? "sun" : "moon"} />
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
      ? { cls: "ok", text: "All clear" }
      : { cls: flooding ? "bad" : "warn", text: `${warnings} river${warnings === 1 ? "" : "s"} on warning` };

  return (
    <>
      <aside className="side" aria-label="Main menu">
        <Link href="/" className="side-brand" aria-label="OyaCast home">
          <Logo />
          <span className="side-label">
            <Wordmark />
            <small>Sri Lanka flood outlook</small>
          </span>
        </Link>

        {status && (
          <Link href="/" className={`side-status ${status.cls}`} title={status.text}>
            <span className="side-status-dot" aria-hidden />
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
              title={n.label}
            >
              <Icon name={n.icon} />
              <span className="side-label">{n.label}</span>
              <span className="side-mini" aria-hidden>{n.label}</span>
              {n.href === "/rivers" && warnings ? <span className="badge">{warnings}</span> : null}
            </Link>
          ))}
        </nav>

        <div className="side-foot">
          <a href="tel:117" className="side-emergency" title="Emergency: call 117">
            <Icon name="phone" />
            <span className="side-label">
              <strong>Emergency 117</strong>
              <small>Disaster Management Centre</small>
            </span>
          </a>
          {runTimeUtc && (
            <p className="side-updated side-label">
              Updated <Ago isoUtc={runTimeUtc} initialNow={now} />
            </p>
          )}
          <div className="side-buttons">
            <ThemeButton className="side-toggle" />
            <button type="button" className="side-toggle side-collapse" onClick={toggle} aria-label={small ? "Expand menu" : "Collapse menu"}>
              <Icon name="collapse" />
            </button>
          </div>
        </div>
      </aside>

      {/* phones: a top bar and a bottom tab bar */}
      <header className="topbar">
        <Link href="/" className="side-brand" aria-label="OyaCast home">
          <Logo />
          <Wordmark />
        </Link>
        <div className="topbar-right">
          {status && (
            <span className={`topbar-status ${status.cls}`}>
              <span className="side-status-dot" aria-hidden /> {status.text}
            </span>
          )}
          <ThemeButton className="topbar-theme" />
        </div>
      </header>
      <nav className="tabbar" aria-label="Main menu">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={active(n.href) ? "active" : ""} aria-current={active(n.href) ? "page" : undefined}>
            <span className="tab-icon">
              <Icon name={n.icon} />
              {n.href === "/rivers" && warnings ? <span className="badge">{warnings}</span> : null}
            </span>
            {n.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
