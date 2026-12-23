import type { Metadata } from "next";
import Checklist from "../components/Checklist";
import { Icon } from "../components/Icons";
import PageHead from "../components/PageHead";

export const metadata: Metadata = { title: "Stay safe" };

const NUMBERS = [
  { n: "117", who: "Disaster Management Centre", note: "Floods, landslides and other disasters" },
  { n: "119", who: "Police emergency", note: "" },
  { n: "1990", who: "Suwa Seriya ambulance", note: "Free, island-wide" },
  { n: "110", who: "Fire and rescue", note: "" },
];

const STEPS = [
  {
    when: "Before",
    icon: "bag",
    title: "When a warning is given",
    items: [
      "Move valuables, important documents and electrical items to a higher place.",
      "Charge your phone and a power bank.",
      "Pack a ready kit (see below) and know where you would go.",
      "Check on elderly neighbours and people who need help to move.",
      "Listen to the radio, TV and local officials for instructions.",
    ],
  },
  {
    when: "During",
    icon: "flood",
    title: "When the river floods",
    items: [
      "Leave when officials tell you to. Do not wait.",
      "Never walk, swim or drive through flood water: 15 cm of moving water can knock you down.",
      "Switch off electricity at the main switch if water is coming in.",
      "Keep away from rivers, canals, drains and fallen power lines.",
      "In hill areas, watch for signs of landslides: cracks, tilting trees, muddy springs.",
    ],
  },
  {
    when: "After",
    icon: "home",
    title: "When the water goes down",
    items: [
      "Go home only when officials say it is safe.",
      "Boil or treat drinking water until supplies are declared safe.",
      "Do not use electrical items that got wet until they are checked.",
      "Wear boots and gloves when cleaning; flood water can carry disease.",
      "See a doctor if you get a fever after contact with flood water.",
    ],
  },
];

const KIT = [
  "Drinking water for 3 days",
  "Dry food that keeps",
  "Torch and spare batteries",
  "Charged power bank",
  "Medicines you need",
  "ID, deeds and papers in a waterproof bag",
  "First-aid kit",
  "Some cash",
  "Change of clothes",
  "Things for babies, elderly people and pets",
];

export default function Safety() {
  return (
    <div className="page">
      <PageHead
        title="Stay safe"
        intro="Simple steps to protect your family before, during and after a flood. Always follow instructions from the Disaster Management Centre and local officials."
      />

      <section className="numbers" aria-label="Emergency numbers">
        {NUMBERS.map((x) => (
          <a key={x.n} href={`tel:${x.n}`} className={`number${x.n === "117" ? " number-top" : ""}`}>
            <span className="number-n">{x.n}</span>
            <span className="number-who">{x.who}</span>
            {x.note && <span className="number-note">{x.note}</span>}
            <span className="number-call"><Icon name="phone" /> Call {x.n}</span>
          </a>
        ))}
      </section>

      <section className="steps">
        {STEPS.map((s) => (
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
        <h2>Your ready kit</h2>
        <p className="block-intro">Keep these in one bag you can grab quickly. Tick them off as you pack.</p>
        <Checklist items={KIT} />
      </section>
    </div>
  );
}
