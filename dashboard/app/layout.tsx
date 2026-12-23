import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { Alert } from "./components/Icons";
import Sidebar from "./components/Sidebar";
import { loadLatest } from "./lib/load";
import { errorSource, level } from "./lib/status";
import "./globals.css";

// brand type: Plus Jakarta Sans for headings and the wordmark, Inter for everything else
const inter = Inter({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-display", display: "swap" });

export const revalidate = 300;

export const metadata: Metadata = {
  title: { default: "OyaCast — Sri Lanka flood outlook", template: "%s · OyaCast" },
  description: "River flood outlook for six rivers in south-west Sri Lanka, updated every 3 hours",
};

export const viewport: Viewport = {
  themeColor: "#0072CE",
};

// updates come every 3 h; past this the page says it may be out of date
const STALE_AFTER_H = 4;

// before the first paint: the remembered menu width and theme (light unless
// the reader picked dark), so nothing jumps
const BOOT_SCRIPT = `try{var d=document.documentElement;d.dataset.nav=localStorage.getItem("nav-small")==="0"?"full":"small";var t=localStorage.getItem("theme");d.dataset.theme=t==="dark"?"dark":"light"}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const latest = await loadLatest();
  const now = Date.now();
  const warnings = latest ? latest.basins.filter((b) => level(b) !== "normal").length : null;
  const flooding = latest ? latest.basins.some((b) => level(b) === "flooding") : false;
  const ageH = latest ? (now - new Date(latest.run_time_utc + "Z").getTime()) / 3.6e6 : 0;
  const sources = latest ? [...new Set(latest.errors.map(errorSource))] : [];

  return (
    <html lang="en" data-nav="small" data-theme="light" className={`${inter.variable} ${jakarta.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body>
        <a href="#main" className="skip">Skip to content</a>
        <div className="shell">
          <Sidebar warnings={warnings} flooding={flooding} runTimeUtc={latest?.run_time_utc ?? null} now={now} />
          <main id="main" className="main">
            {(!latest || ageH > STALE_AFTER_H || sources.length > 0) && (
              <div className="notices">
                {!latest && (
                  <Alert tone="critical" title="The latest flood information could not be loaded" role="alert">
                    Please try again in a few minutes.
                  </Alert>
                )}
                {latest && ageH > STALE_AFTER_H && (
                  <Alert tone="warning" icon="clock" title={`Not updated for ${Math.round(ageH)} hours`}>
                    This outlook may be out of date. New updates normally arrive every 3 hours.
                  </Alert>
                )}
                {sources.length > 0 && (
                  <Alert tone="info" title={`Some data could not be updated: ${sources.join(", ")}`}>
                    The outlook uses the latest information available.
                  </Alert>
                )}
              </div>
            )}
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
