import type { Metadata } from "next";
import { Alert, Icon } from "../components/Icons";
import PageHead from "../components/PageHead";
import { HORIZONS } from "../lib/data";
import { getT } from "../lib/i18n/server";
import { catchText, trustLevel } from "../lib/status";
import { loadLatest, riverName, sortBasins } from "../lib/load";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).meta.about };
}

export default async function About() {
  const [latest, t] = await Promise.all([loadLatest(), getT()]);
  const basins = latest ? sortBasins(latest.basins, t).sort((a, b) => riverName(a, t).localeCompare(riverName(b, t), t.htmlLang)) : [];
  const haveScores = basins.some((b) => b.horizons["12"].past_catch != null);

  return (
    <div className="page">
      <PageHead title={t.about.title} intro={t.about.intro} />

      <ol className="flow">
        {t.about.flow.map((f, i) => (
          <li key={f.title}>
            <span className="flow-n">{i + 1}</span>
            <span className="flow-icon"><Icon name={f.icon} /></span>
            <strong>{f.title}</strong>
            <span>{f.text}</span>
          </li>
        ))}
      </ol>

      <Alert tone="warning" title={t.about.notOfficialTitle}>{t.about.notOfficial}</Alert>

      {haveScores && (
        <section className="card-block">
          <h2>{t.about.caughtTitle}</h2>
          <p className="block-intro">{t.about.caughtIntro}</p>
          <div className="table-wrap">
            <table className="trust-table">
              <thead>
                <tr>
                  <th>{t.about.river}</th>
                  {HORIZONS.map((h) => <th key={h}>{t.about.ahead(h)}</th>)}
                </tr>
              </thead>
              <tbody>
                {basins.map((b) => (
                  <tr key={b.basin}>
                    <th scope="row">
                      {riverName(b, t)}
                      <small>{t.trust[trustLevel(b.horizons["12"].past_catch)]}</small>
                    </th>
                    {HORIZONS.map((h) => {
                      const c = b.horizons[h].past_catch;
                      return (
                        <td key={h}>
                          {c == null ? "—" : (
                            <span className="trust-cell">
                              <span className="trust-bar" aria-hidden><i style={{ width: `${c * 100}%` }} /></span>
                              {catchText(c, t)}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card-block">
        <h2>{t.about.whyTitle}</h2>
        <p>{t.about.why}</p>
      </section>

      <section className="card-block">
        <h2>{t.about.creditsTitle}</h2>
        <ul className="credits">
          {t.about.credits.map((c) => <li key={c}>{c}</li>)}
        </ul>
      </section>
    </div>
  );
}
