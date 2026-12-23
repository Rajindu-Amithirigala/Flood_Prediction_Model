import type { Metadata, Viewport } from "next";
import Sidebar from "./components/Sidebar";
import { loadLatest } from "./lib/load";
import { errorSource, level } from "./lib/status";
import "./globals.css";

export const revalidate = 300;

export const metadata: Metadata = {
  title: { default: "Flood Watch — Sri Lanka", template: "%s · Flood Watch" },
  description: "River flood outlook for six rivers in south-west Sri Lanka, updated every 3 hours",
};

export const viewport: Viewport = {
  themeColor: "#0c0e11",
  colorScheme: "dark",
};

// updates come every 3 h; past this the page says it may be out of date
const STALE_AFTER_H = 4;

// sets the remembered menu width before the first paint, so it doesn't jump
const NAV_SCRIPT = `try{document.documentElement.dataset.nav=localStorage.getItem("nav-small")==="0"?"full":"small"}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const latest = await loadLatest();
  const now = Date.now();
  const warnings = latest ? latest.basins.filter((b) => level(b) !== "normal").length : null;
  const ageH = latest ? (now - new Date(latest.run_time_utc + "Z").getTime()) / 3.6e6 : 0;
  const sources = latest ? [...new Set(latest.errors.map(errorSource))] : [];

  return (
    <html lang="en" data-nav="small" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NAV_SCRIPT }} />
      </head>
      <body>
        <a href="#main" className="skip">Skip to content</a>
        <div className="shell">
          <Sidebar warnings={warnings} runTimeUtc={latest?.run_time_utc ?? null} now={now} />
          <main id="main" className="main">
            {!latest && (
              <section className="notice notice-bad" role="alert">
                The latest flood information could not be loaded. Please try again in a few minutes.
              </section>
            )}
            {latest && ageH > STALE_AFTER_H && (
              <section className="notice notice-bad">
                ⚠ This page has not been updated for {Math.round(ageH)} hours, so it may be out of date.
              </section>
            )}
            {sources.length > 0 && (
              <section className="notice">
                ℹ The {sources.join(" and ")} could not be updated this time. The outlook uses the
                latest information available.
              </section>
            )}
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
