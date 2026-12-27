import { ArrowRight } from "lucide-react";
import { TripForm } from "../components/TripForm.tsx";
import { BRAND } from "../config/brand.ts";
import { brisbaneNow, nextWorkday, sayStay, sayTime } from "../lib/time.ts";
import { tripLink, type TripFrom } from "../lib/trip.ts";

const EXAMPLES: Omit<TripFrom, "date" | "people">[] = [
  { name: "South Bank Parklands", to: [-27.4776, 153.0215], arrive: 570, stay: 180, from: { name: "Kallangur", point: [-27.251, 152.993] } },
  { name: "UQ St Lucia", to: [-27.4975, 153.0137], arrive: 540, stay: 480, from: { name: "Springfield Central", point: [-27.686, 152.904] } },
  { name: "Fortitude Valley", to: [-27.4569, 153.0337], arrive: 660, stay: 120, from: { name: "Cleveland", point: [-27.526, 153.267] } },
];

export function Home({ brokenLink }: { brokenLink: boolean }) {
  const date = nextWorkday(brisbaneNow().date);
  return (
    <div className="stack">
      <div className="intro">
        <h1>{BRAND.tagline}</h1>
        <p className="secondary">Park near your destination, leave your car at a station (park &amp; ride), or take public transport all the way? See how long each takes, what it costs, and which one we suggest.</p>
      </div>
      {brokenLink && (
        <p className="notice" role="alert">
          That link is incomplete. Enter the trip again below.
        </p>
      )}
      <TripForm />
      <section aria-labelledby="examples">
        <h2 id="examples">Try an example</h2>
        <ul className="examples">
          {EXAMPLES.map((example) => (
            <li key={example.name}>
              <a href={tripLink({ ...example, date, people: 1 })}>
                <span>
                  <strong>
                    {example.from.name} to {example.name}
                  </strong>
                  <span className="small secondary">
                    Next workday, {sayTime(example.arrive)}, {sayStay(example.stay)}
                  </span>
                </span>
                <ArrowRight size={20} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </section>
      <p className="small secondary measure">
        Park &amp; ride and public transport cover all of South East Queensland. Street parking data covers paid parking in inner
        Brisbane, and UQ St Lucia and Toowong Village prices are checked by hand. <a href="#/about">What the data covers</a>
      </p>
    </div>
  );
}
