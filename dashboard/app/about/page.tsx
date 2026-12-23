import type { Metadata } from "next";
import { Alert, Icon } from "../components/Icons";
import PageHead from "../components/PageHead";
import { HORIZONS } from "../lib/data";
import { catchText, trustLevel, TRUST_LABEL } from "../lib/status";
import { loadLatest, riverName, sortBasins } from "../lib/load";

export const revalidate = 300;
export const metadata: Metadata = { title: "About" };

const FLOW = [
  { icon: "gauge", title: "River levels", text: "Water level reports from the Disaster Management Centre's river gauges." },
  { icon: "satellite", title: "Satellite rain", text: "Rain measured from space by NASA's GPM satellites, every half hour." },
  { icon: "cloud", title: "Rain forecast", text: "The Japan Meteorological Agency's forecast for the next 24 hours." },
  { icon: "model", title: "The model", text: "Compares today with floods from 2020 to 2025 and gives an outlook for 6, 12 and 24 hours ahead." },
];

export default async function About() {
  const latest = await loadLatest();
  const basins = latest ? sortBasins(latest.basins).sort((a, b) => riverName(a).localeCompare(riverName(b))) : [];
  const haveScores = basins.some((b) => b.horizons["12"].past_catch != null);

  return (
    <div className="page">
      <PageHead
        title="How this works"
        intro="Every 3 hours a computer program collects the latest information and works out whether each river is likely to reach flood level."
      />

      <ol className="flow">
        {FLOW.map((f, i) => (
          <li key={f.title}>
            <span className="flow-n">{i + 1}</span>
            <span className="flow-icon"><Icon name={f.icon} /></span>
            <strong>{f.title}</strong>
            <span>{f.text}</span>
          </li>
        ))}
      </ol>

      <Alert tone="warning" title="Important: this is not an official warning">
        OyaCast is an experimental project. It can miss floods and can give false alarms. Always
        follow warnings from the Disaster Management Centre, the Department of Meteorology and
        local officials.
      </Alert>

      {haveScores && (
        <section className="card-block">
          <h2>How often it caught past floods</h2>
          <p className="block-intro">
            We tested the warnings on floods between 2020 and 2025. This shows how many of those
            floods got a warning in time. Warnings further ahead are harder.
          </p>
          <div className="table-wrap">
            <table className="trust-table">
              <thead>
                <tr>
                  <th>River</th>
                  {HORIZONS.map((h) => <th key={h}>{h} hours ahead</th>)}
                </tr>
              </thead>
              <tbody>
                {basins.map((b) => (
                  <tr key={b.basin}>
                    <th scope="row">
                      {riverName(b)}
                      <small>{TRUST_LABEL[trustLevel(b.horizons["12"].past_catch)]}</small>
                    </th>
                    {HORIZONS.map((h) => {
                      const c = b.horizons[h].past_catch;
                      return (
                        <td key={h}>
                          {c == null ? "—" : (
                            <span className="trust-cell">
                              <span className="trust-bar" aria-hidden><i style={{ width: `${c * 100}%` }} /></span>
                              {catchText(c)}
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
        <h2>Why no percentages?</h2>
        <p>
          The model gives each river a score, but that score is not a true chance of flooding. So
          this site only shows how close each river is to its warning level, and whether a
          warning is given. The scores are under &ldquo;Technical details&rdquo; on each river.
        </p>
      </section>

      <section className="card-block">
        <h2>Data and credits</h2>
        <ul className="credits">
          <li>River levels: Disaster Management Centre, Sri Lanka</li>
          <li>Rainfall: NASA GPM IMERG</li>
          <li>Rain forecast: JMA via Open-Meteo (CC BY 4.0)</li>
          <li>Island outline: geoBoundaries (CC BY 4.0); districts: geoBoundaries (ODbL)</li>
          <li>River courses: © OpenStreetMap contributors (ODbL)</li>
        </ul>
      </section>
    </div>
  );
}
