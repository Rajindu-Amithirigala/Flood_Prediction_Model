import type { Metadata } from "next";
import Checklist from "../components/Checklist";
import { Icon } from "../components/Icons";
import PageHead from "../components/PageHead";
import { getT } from "../lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).meta.safety };
}

export default async function Safety() {
  const t = await getT();
  return (
    <div className="page">
      <PageHead title={t.safety.title} intro={t.safety.intro} />

      <section className="numbers" aria-label={t.safety.numbersAria}>
        {t.safety.numbers.map((x) => (
          <a key={x.n} href={`tel:${x.n}`} className={`number${x.n === "117" ? " number-top" : ""}`}>
            <span className="number-n">{x.n}</span>
            <span className="number-who">{x.who}</span>
            {x.note && <span className="number-note">{x.note}</span>}
            <span className="number-call"><Icon name="phone" /> {t.safety.call(x.n)}</span>
          </a>
        ))}
      </section>

      <section className="steps">
        {t.safety.steps.map((s) => (
          <article key={s.when} className="step">
            <p className="step-when"><Icon name={s.icon} /> {s.when}</p>
            <h2>{s.title}</h2>
            <ul>
              {s.items.map((i) => <li key={i}>{i}</li>)}
            </ul>
          </article>
        ))}
      </section>

      <section className="card-block">
        <h2>{t.safety.kitTitle}</h2>
        <p className="block-intro">{t.safety.kitIntro}</p>
        <Checklist />
      </section>
    </div>
  );
}
