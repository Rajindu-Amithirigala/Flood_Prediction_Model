import type { Metadata, Viewport } from "next";
import { DM_Mono, Inter, Noto_Sans_Sinhala, Noto_Sans_Tamil, Plus_Jakarta_Sans } from "next/font/google";
import { Alert } from "./components/Icons";
import LangProvider from "./components/LangProvider";
import Sidebar, { LangBar } from "./components/Sidebar";
import { getLang, getT } from "./lib/i18n/server";
import { loadLatest } from "./lib/load";
import { errorSource, level } from "./lib/status";
import "./globals.css";

// brand type: Plus Jakarta Sans for headings and the wordmark, Inter for everything else
const inter = Inter({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
// the small step and list numbers
const mono = DM_Mono({ subsets: ["latin"], weight: ["500"], variable: "--font-num", display: "swap", preload: false });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-display", display: "swap" });
// Sinhala and Tamil letters; browsers fetch these only for pages that use them
const sinhala = Noto_Sans_Sinhala({ subsets: ["sinhala"], weight: ["400", "500", "600", "700"], variable: "--font-si", display: "swap", preload: false });
const tamil = Noto_Sans_Tamil({ subsets: ["tamil"], weight: ["400", "500", "600", "700"], variable: "--font-ta", display: "swap", preload: false });

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: { default: t.meta.title, template: "%s · OyaCast" }, description: t.meta.description };
}

export const viewport: Viewport = {
  themeColor: "#0072CE",
};

// updates come every 3 h; past this the page says it may be out of date
const STALE_AFTER_H = 4;

// before the first paint: the remembered menu width and theme (light unless
// the reader picked dark), so nothing jumps
const BOOT_SCRIPT = `try{var d=document.documentElement;d.dataset.nav=localStorage.getItem("nav-small")==="0"?"full":"small";var t=localStorage.getItem("theme");d.dataset.theme=t==="dark"?"dark":"light"}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [latest, lang] = await Promise.all([loadLatest(), getLang()]);
  const t = await getT();
  const now = Date.now();
  const warnings = latest ? latest.basins.filter((b) => level(b) !== "normal").length : null;
  const flooding = latest ? latest.basins.some((b) => level(b) === "flooding") : false;
  const ageH = latest ? (now - new Date(latest.run_time_utc + "Z").getTime()) / 3.6e6 : 0;
  const sources = latest ? [...new Set(latest.errors.map(errorSource))] : [];

  return (
    <html lang={t.htmlLang} data-nav="small" data-theme="light" className={`${inter.variable} ${jakarta.variable} ${mono.variable} ${sinhala.variable} ${tamil.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body>
        <LangProvider lang={lang}>
        <a href="#main" className="skip">{t.nav.skip}</a>
        <div className="shell">
          <Sidebar warnings={warnings} flooding={flooding} runTimeUtc={latest?.run_time_utc ?? null} now={now} />
          <main id="main" className="main">
            <LangBar />
            {(!latest || ageH > STALE_AFTER_H || sources.length > 0) && (
              <div className="notices">
                {!latest && (
                  <Alert tone="critical" title={t.notice.loadFailTitle} role="alert">
                    {t.notice.loadFailBody}
                  </Alert>
                )}
                {latest && ageH > STALE_AFTER_H && (
                  <Alert tone="warning" icon="clock" title={t.notice.staleTitle(Math.round(ageH))}>
                    {t.notice.staleBody}
                  </Alert>
                )}
                {sources.length > 0 && (
                  <Alert tone="info" title={t.notice.sourcesTitle(sources.map((x) => t.sources[x]).join(", "))}>
                    {t.notice.sourcesBody}
                  </Alert>
                )}
              </div>
            )}
            {children}
          </main>
        </div>
        </LangProvider>
      </body>
    </html>
  );
}
