import { ArrowUpRight } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { CheckedCard } from "../components/CheckedCard.tsx";
import { FreeCard, StreetCard } from "../components/StreetCard.tsx";
import type { Pin } from "../components/TripMap.tsx";
import { TripPage } from "../components/TripPage.tsx";
import type { Council } from "../data/council.ts";
import { useCouncil } from "../data/useCouncil.ts";
import { checkedNear } from "../domain/checked.ts";
import { holidayDuring } from "../domain/holidays.ts";
import { findNearby, rank, type LeftOut, type Nearby, type Order } from "../domain/nearby.ts";
import { sayDate, sayMoney } from "../lib/time.ts";
import type { Theme } from "../lib/theme.ts";
import type { Trip } from "../lib/trip.ts";
import { sayStreets } from "../lib/words.ts";

const TripMap = lazy(() => import("../components/TripMap.tsx"));

const ORDERS: { order: Order; label: string }[] = [
  { order: "easiest", label: "Easiest" },
  { order: "cheapest", label: "Cheapest" },
  { order: "closest", label: "Closest" },
];
const FIRST = 3;

const WHY: Record<LeftOut, string> = {
  "too-long": "have a time limit shorter than your stay plus the walk there and back",
  banned: "ban parking for part of the time you need",
  "outside-hours": "start charging after you would park, and have no forecast for that time",
  "public-holiday": "have no public holiday information",
  "no-forecast": "have no forecast for that hour",
  unusable: "have signs or prices we could not confirm, or are not for cars",
  "no-price": "have no published price for that time",
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function Results({ trip, theme }: { trip: Trip; theme: Theme }) {
  return (
    <TripPage trip={trip} title={`Parking near ${trip.name}`} back={!!trip.from}>
      <Parking trip={trip} theme={theme} />
    </TripPage>
  );
}

function Parking({ trip, theme }: { trip: Trip; theme: Theme }) {
  const [state, retry] = useCouncil(trip.date);
  const [order, setOrder] = useState<Order>("easiest");
  const [showAll, setShowAll] = useState(false);
  const [allFree, setAllFree] = useState(false);
  const council = state.status === "ready" ? state.council : null;
  const sites = useMemo(() => (council ? checkedNear(council.river, trip.to) : []), [council, trip]);
  const nearby = useMemo(
    () => council && findNearby(council.river, council.zones, council.manifest.forecast.zones, council.day, trip.to, trip.date, trip.arrive, trip.stay),
    [council, trip],
  );
  const streets = useMemo(() => (nearby ? rank(nearby.suggestions, order) : []), [nearby, order]);
  const shown = showAll ? streets : streets.slice(0, FIRST);
  const free = nearby?.maybeFree ?? [];
  const shownFree = allFree ? free : free.slice(0, FIRST);

  const pins: Pin[] = [
    ...sites.map((site) => ({ label: site.name, text: "P", point: site.point })),
    ...shown.map((item, i) => ({
      label: `${i + 1}: ${item.zone.street}`,
      text: String(i + 1),
      point: item.point,
      card: `street-${i + 1}`,
    })),
    ...shownFree.map((item, i) => ({ label: `May be free ${i + 1}: ${item.zone.street}`, text: `F${i + 1}`, point: item.point, card: `free-${i + 1}` })),
  ];

  return (
    <div className="results">
      <div className="stack">
        {!trip.from && (
          <p className="notice">Not sure about driving? Use Change trip to add where you leave from, and compare park &amp; ride and public transport too.</p>
        )}
        {sites.map((site) => (
          <CheckedCard key={site.id} site={site} trip={trip} />
        ))}
        <section className="stack" aria-labelledby="streets" aria-busy={state.status === "loading"}>
          <h2 id="streets">Street parking</h2>
          {state.status === "loading" && <p role="status">Loading parking…</p>}
          {state.status === "failed" && (
            <div className="notice" role="alert">
              <p>Parking data could not be loaded. Check your connection.</p>
              <button type="button" className="secondary-button" onClick={retry}>
                Try again
              </button>
            </div>
          )}
          {council && nearby && streets.length === 0 && free.length === 0 && <NoStreets council={council} nearby={nearby} trip={trip} hasSites={sites.length > 0} />}
          {council && nearby && streets.length > 0 && (
            <>
              <p>
                {count(streets.length, "street fits", "streets fit")} this trip. The cheapest is about{" "}
                {sayMoney(Math.min(...streets.map((s) => s.cost.dollars)))}, and the closest is about a {Math.min(...streets.map((s) => s.walk))}{" "}
                min walk.{free.length > 0 && ` Parking on ${sayStreets(free.length)} may be free: see below.`}
              </p>
              <div className="segments" role="group" aria-label="Sort by">
                {ORDERS.map((choice) => (
                  <button key={choice.order} type="button" aria-pressed={order === choice.order} onClick={() => setOrder(choice.order)}>
                    {choice.label}
                  </button>
                ))}
              </div>
              <ol className="cards">
                {shown.map((item, i) => (
                  <StreetCard key={item.zone.id} number={i + 1} item={item} trip={trip} />
                ))}
              </ol>
              <ShowAll total={streets.length} what="streets" all={showAll} onChange={setShowAll} />
              {free.length === 0 && <Reasons nearby={nearby} />}
              <p className="small secondary">
                Forecasts come from the council&rsquo;s model, not live sensors. Prices are estimates, so confirm at the meter.{" "}
                <strong>Check before you drive, and always follow the street signs.</strong>
              </p>
            </>
          )}
          {council && streets.length === 0 && free.length > 0 && (
            <p>
              {council.day ? "No street with a price and a forecast fits this trip" : "The council has no forecast for this date yet"}, but parking on{" "}
              {sayStreets(free.length)} may be free.
            </p>
          )}
        </section>
        {nearby && free.length > 0 && (
          <section className="stack" aria-labelledby="free">
            <h2 id="free">Streets that may be free</h2>
            <p>
              Their meters do not charge during your stay. Time limits and other rules can still apply, so <strong>always read the signs</strong>. We don&rsquo;t know
              how full these streets get.
            </p>
            <ol className="cards">
              {shownFree.map((item, i) => (
                <FreeCard key={item.zone.id} number={i + 1} item={item} trip={trip} />
              ))}
            </ol>
            <ShowAll total={free.length} what="streets that may be free" all={allFree} onChange={setAllFree} />
            <Reasons nearby={nearby} />
            {streets.length === 0 && <MapsSearch trip={trip} />}
          </section>
        )}
      </div>
      <Suspense fallback={<div className="map" />}>
        <TripMap to={trip.to} name={trip.name} pins={pins} theme={theme} />
      </Suspense>
    </div>
  );
}

function ShowAll({ total, what, all, onChange }: { total: number; what: string; all: boolean; onChange: (all: boolean) => void }) {
  if (total <= FIRST) return null;
  return (
    <button type="button" className="secondary-button" onClick={() => onChange(!all)}>
      {all ? `Show the first ${FIRST}` : `Show all ${total} ${what}`}
    </button>
  );
}

function NoStreets({ council, nearby, trip, hasSites }: { council: Council; nearby: Nearby; trip: Trip; hasSites: boolean }) {
  if (nearby.total === 0) {
    return (
      <div className="notice">
        <p>
          {hasSites
            ? "The council has no paid street parking within a short walk."
            : "We have no parking data here yet. Street data covers paid parking in inner Brisbane."}
        </p>
        <MapsSearch trip={trip} />
      </div>
    );
  }
  const holiday = holidayDuring(trip.date, trip.arrive, trip.stay);
  if (holiday) {
    return (
      <div className="notice">
        <p>
          <strong>Public holiday. Check the signs.</strong>
        </p>
        <p>
          Your stay includes {holiday}. The council&rsquo;s forecast ignores public holidays, so we don&rsquo;t show it or a price.
        </p>
      </div>
    );
  }
  if (!council.day) {
    return (
      <div className="notice">
        <p>No forecast for this date yet. The council has published forecasts up to {sayDate(council.manifest.forecast.to)}.</p>
      </div>
    );
  }
  return (
    <div className="notice">
      <p>None of the {count(nearby.total, "paid zone", "paid zones")} within a short walk fits this trip.</p>
      <ReasonList nearby={nearby} />
      <MapsSearch trip={trip} />
    </div>
  );
}

const MapsSearch = ({ trip }: { trip: Trip }) => (
  <a
    className="out"
    href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `parking near ${trip.to.join(",")}` })}`}
    target="_blank"
    rel="noreferrer"
  >
    Look for car parks in Google Maps
    <ArrowUpRight size={16} aria-hidden="true" />
  </a>
);

const ReasonList = ({ nearby }: { nearby: Nearby }) => (
  <ul>
    {(Object.entries(nearby.leftOut) as [LeftOut, number][])
      .sort((a, b) => b[1] - a[1])
      .map(([why, n]) => (
        <li key={why}>
          {n} {WHY[why]}.
        </li>
      ))}
  </ul>
);

function Reasons({ nearby }: { nearby: Nearby }) {
  const left = Object.values(nearby.leftOut).reduce((sum, n) => sum + n, 0);
  if (left === 0) return null;
  return (
    <details className="reasons">
      <summary>Why {count(left, "other paid zone is", "other paid zones are")} not listed</summary>
      <ReasonList nearby={nearby} />
    </details>
  );
}
