import type { Level } from "../lib/status";

// one line-icon set for the whole site (24 x 24, drawn with the text colour)
const PATHS = {
  home: "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9",
  rivers: "M2 7c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 12.5c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 18c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2",
  history: "M3 3v18h18M7 15l4-4 3 3 6-7",
  safety: "M12 3 4 6v6c0 4.6 3.4 8 8 9 4.6-1 8-4.4 8-9V6l-8-3ZM8.5 12l2.5 2.5 4.5-5",
  about: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v6M12 7.5v.01",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v6M12 7.5v.01",
  collapse: "M15 6l-6 6 6 6",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3.5 9h17M3.5 15h17M12 3c-2.4 2.5-3.6 5.5-3.6 9s1.2 6.5 3.6 9M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 4 2.8 19.5h18.4L12 4ZM12 10v4.5M12 17v.01",
  flood: "M2 16c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 20.5c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M12 3v8M8.5 7.5 12 11l3.5-3.5",
  rain: "M7 15a4 4 0 0 1-.4-7.98A5.5 5.5 0 0 1 17.2 8 3.5 3.5 0 0 1 17 15H7ZM8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5",
  cloud: "M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.8 9.5 4.25 4.25 0 0 1 17.5 18H7Z",
  pin: "M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  gauge: "M6 3v18M6 5h4M6 9h3M6 13h4M6 17h3M12.5 16c1.4 0 1.4-1 2.8-1s1.4 1 2.8 1 1.4-1 2.4-1",
  satellite: "M4.5 9.5 9.5 4.5l3 3-5 5-3-3ZM14.5 19.5l5-5-3-3-5 5 3 3ZM10 10l4 4M16.5 3a4.5 4.5 0 0 1 4.5 4.5",
  model: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  bag: "M5 8h14l-1 12H6L5 8ZM9 8V6a3 3 0 0 1 6 0v2",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  refresh: "M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4",
  question: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.3M12 16.5v.01",
  sun: "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z",
  arrow: "M9 6l6 6-6 6",
} as const;

// solid menu icons, drawn after the designs supplied (filled, even-odd)
const SOLID: Record<string, string> = {
  "nav-home":
    "M12 2.4c.5 0 1 .17 1.4.5l6.9 5.75c.8.66 1.2 1.3 1.2 2.2V18.6A2.9 2.9 0 0 1 18.6 21.5H5.4A2.9 2.9 0 0 1 2.5 18.6v-7.75c0-.9.4-1.54 1.2-2.2L10.6 2.9c.4-.33.9-.5 1.4-.5ZM12 5.7 5.6 11v7.3c0 .5.35.85.85.85h10.3l1.65 1.2V11L12 5.7Z",
  "nav-history":
    "M4.6 12h3.6c.6 0 1 .4 1 1v7c0 .6-.4 1-1 1H4.6c-.6 0-1-.4-1-1v-7c0-.6.4-1 1-1ZM10.7 8h3.6c.6 0 1 .4 1 1v11c0 .6-.4 1-1 1h-3.6c-.6 0-1-.4-1-1V9c0-.6.4-1 1-1ZM16.8 3.5h3.6c.6 0 1 .4 1 1V20c0 .6-.4 1-1 1h-3.6c-.6 0-1-.4-1-1V4.5c0-.6.4-1 1-1Z",
  "nav-safety":
    "M11.1 3.3v9.6H4.2c-.55-1.2-.9-2.6-.9-4.1V5.9c0-.5.4-.85.9-.9 2.2-.2 4.3-.8 6.3-1.9.25-.13.6.03.6.2ZM12.9 3.3v9.6h6.9c.55-1.2.9-2.6.9-4.1V5.9c0-.5-.4-.85-.9-.9-2.2-.2-4.3-.8-6.3-1.9-.25-.13-.6.03-.6.2ZM5.1 14.6h6v6.3c0 .3-.3.5-.6.3-2.2-1.4-4.1-3.6-5.4-6.6ZM18.9 14.6h-6v6.3c0 .3.3.5.6.3 2.2-1.4 4.1-3.6 5.4-6.6Z",
  "nav-about":
    "M12 2.3a9.7 9.7 0 1 1 0 19.4 9.7 9.7 0 0 1 0-19.4Zm0 1.9a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6ZM12 6.1a1.65 1.65 0 1 1 0 3.3 1.65 1.65 0 0 1 0-3.3ZM10 11.4c.5-.6 1.2-1 2-1h.3c.6 0 1.1.5 1.1 1.1v4.9c0 .6.5.8.95.4l.45-.4c-.1 1.5-1.3 2.8-2.9 2.8-.95 0-1.6-.7-1.6-1.6v-5.2c-.2.05-.4.2-.6.35l.3-1.35Z",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, className }: { name: IconName | string; className?: string }) {
  if (SOLID[name])
    return (
      <svg viewBox="0 0 24 24" className={`icon icon-solid${className ? ` ${className}` : ""}`} aria-hidden focusable="false">
        <path d={SOLID[name]} fillRule="evenodd" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className={`icon${className ? ` ${className}` : ""}`} aria-hidden focusable="false">
      <path d={PATHS[name as IconName]} />
    </svg>
  );
}

const LEVEL_ICON_NAME: Record<Level, IconName> = { normal: "check", warning: "alert", flooding: "flood" };
export const StatusIcon = ({ level, className }: { level: Level; className?: string }) => (
  <Icon name={LEVEL_ICON_NAME[level]} className={className} />
);

// banner for notices and alerts: tinted, with an accent bar, icon, title and text
export function Alert({
  tone,
  title,
  children,
  icon,
  role,
}: {
  tone: "info" | "success" | "warning" | "critical";
  title: React.ReactNode;
  children?: React.ReactNode;
  icon?: IconName;
  role?: "alert" | "status";
}) {
  const fallback: Record<typeof tone, IconName> = { info: "info", success: "check", warning: "alert", critical: "alert" };
  return (
    <div className={`alert alert-${tone}`} role={role}>
      <span className="alert-icon"><Icon name={icon ?? fallback[tone]} /></span>
      <div className="alert-body">
        <p className="alert-title">{title}</p>
        {children && <div className="alert-text">{children}</div>}
      </div>
    </div>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={`wordmark${className ? ` ${className}` : ""}`}>
      <span className="wm-oya">Oya</span>
      <span className="wm-cast">Cast</span>
    </span>
  );
}
