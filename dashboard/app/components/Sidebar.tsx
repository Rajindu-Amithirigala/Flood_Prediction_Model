"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Ago from "./Ago";

const ICONS: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9",
  rivers: "M2 7c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 12.5c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 18c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2",
  history: "M3 3v18h18M7 15l4-4 3 3 6-7",
  safety: "M12 3 4 6v6c0 4.6 3.4 8 8 9 4.6-1 8-4.4 8-9V6l-8-3ZM8.5 12l2.5 2.5 4.5-5",
  about: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v6M12 7.5v.01",
  collapse: "M15 6l-6 6 6 6",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
};

export function Icon({ name, className }: { name: keyof typeof ICONS | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`icon ${className ?? ""}`} aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

const NAV = [
  { href: "/", label: "Overview", icon: "home" },
  { href: "/rivers", label: "Rivers", icon: "rivers" },
  { href: "/history", label: "History", icon: "history" },
  { href: "/safety", label: "Stay safe", icon: "safety" },
  { href: "/about", label: "About", icon: "about" },
];

export function Logo() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo.png" alt="" className="logo" width={38} height={38} />;
}

export default function Sidebar({
  warnings,
  runTimeUtc,
  now,
}: {
  warnings: number | null; // rivers with a warning or flooding; null when data failed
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

  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const status =
    warnings === null ? null : warnings === 0
      ? { cls: "ok", text: "All clear" }
      : { cls: "bad", text: `${warnings} river${warnings === 1 ? "" : "s"} on warning` };

  return (
    <>
      <aside className="side" aria-label="Main menu">
        <Link href="/" className="side-brand">
          <Logo />
          <span className="side-label">
            <strong>Flood Watch</strong>
            <small>Sri Lanka</small>
          </span>
        </Link>

        {status && (
          <Link href="/" className={`side-status ${status.cls}`} title={status.text}>
            <span className="side-status-dot" aria-hidden />
            <span className="side-label">{status.text}</span>
          </Link>
        )}

        <nav className="side-nav">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`side-link${active(n.href) ? " active" : ""}`}
              aria-current={active(n.href) ? "page" : undefined}
              title={n.label}
            >
              <Icon name={n.icon} />
              <span className="side-label">{n.label}</span>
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
          <button type="button" className="side-toggle" onClick={toggle} aria-label={small ? "Expand menu" : "Collapse menu"}>
            <Icon name="collapse" />
          </button>
        </div>
      </aside>

      {/* phones: a top bar and a bottom tab bar */}
      <header className="topbar">
        <Link href="/" className="side-brand">
          <Logo />
          <strong>Flood Watch</strong>
        </Link>
        {status && (
          <span className={`topbar-status ${status.cls}`}>
            <span className="side-status-dot" aria-hidden /> {status.text}
          </span>
        )}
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
