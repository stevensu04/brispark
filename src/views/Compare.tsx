import { ArrowRight, ArrowUpRight } from "lucide-react";
import { lazy, Suspense, type ReactNode } from "react";
import { BrisPulseLink } from "../components/BrisPulseLink.tsx";
import { DataTag, EaseLabel, type DataKind } from "../components/Labels.tsx";
import { directionsLink } from "../components/StreetCard.tsx";
import type { Pin } from "../components/TripMap.tsx";
import { TripPage } from "../components/TripPage.tsx";
import { useComparison, type Comparison } from "../data/useComparison.ts";
import { liveSteps } from "../domain/brispulse.ts";
import { answer, badges, centreOf, FUEL_PER_KM, fuelFor, headline, HOUR_WORTH, parkDollars, parkMinutes, rideMinutes, type Answer, type Drive, type ParkTarget, type Total } from "../domain/options.ts";
import type { Journey } from "../domain/journey.ts";
import type { Theme } from "../lib/theme.ts";
import { sayDollars, sayMinutes, sayMoney, sayPeople } from "../lib/time.ts";
import { tripLink, type Option, type TripFrom } from "../lib/trip.ts";
import { NO_PARKING, NO_TIMES, NO_TIMETABLE, endsLate, hasPassed, leavesSoon, sayCapacity, sayCharged, sayDriveLeave, sayLeave, sayOther, sayRoute, sayStreets, sayThen } from "../lib/words.ts";

const TripMap = lazy(() => import("../components/TripMap.tsx"));

const OPTION_NAMES: Record<Option, string> = { park: "Park nearby", ride: "Park & ride", transit: "Transit all the way" };

const DETAILS: Record<Option, string> = { park: "Parking details", ride: "Park & ride details and way back", transit: "Transit details and way back" };

/** Always these five, in this order, so the cards can be read across. */
interface Facts {
  how: ReactNode;
  time: ReactNode;
  cost: ReactNode;
  walking: ReactNode;
  parking: ReactNode;
  data: DataKind;
}
type Card = { state: "loading" } | { state: "none"; why: string } | { state: "facts"; facts: Facts };

const Sub = ({ children }: { children: ReactNode }) => <span className="small secondary sub">{children}</span>;

const returnFare = (oneWay: number | null, people: number, fuel = 0) => (oneWay === null ? null : oneWay * 2 * people + fuel);
const sayFuel = (fuel: number) => `Fuel about ${sayDollars(fuel)}, there and back`;

/** `fuel` is for the drive to a park & ride site. */
function Fare({ oneWay, people, fuel = 0 }: { oneWay: number | null; people: number; fuel?: number }) {
  const fares = returnFare(oneWay, people);
  if (fares === null) return <>Fare not included{fuel > 0 && <Sub>{sayFuel(fuel)}</Sub>}</>;
  if (fuel > 0) return <>About {sayDollars(fares + fuel)}<Sub>{sayFuel(fuel)}</Sub><Sub>Fares {sayMoney(fares)} for {sayPeople(people)}</Sub></>;
  if (fares === 0) return <>Free</>;
  return <>{sayMoney(fares)}<Sub>Fares there and back for {sayPeople(people)}</Sub></>;
}

function sayParking({ dollars, prices, kind, parked, partly }: ParkTarget): string {
  if (dollars === null) return "Parking may be free: the meters do not charge then. Check the signs";
  if (prices.length) return `Parking: ${prices.map((price) => `${price.who} ${sayMoney(price.dollars)}`).join(", ")}`;
  if (kind !== "Forecast") return dollars === 0 ? "Parking is free" : `Parking ${sayMoney(dollars)}`;
  return `Parking about ${sayMoney(dollars)} for ${sayMinutes(parked.minutes)}. ${partly ? `${sayCharged(partly)} ` : ""}Confirm at the meter`;
}

/** Without a drive there is no fuel to add, so the price is for parking alone. */
function ParkCost({ target, drive }: { target: ParkTarget; drive: Drive | null }) {
  const from = target.dollars === null || target.prices.length > 0;
  const parking = target.dollars === null ? "May be free" : target.dollars === 0 ? "Free" : `${from ? "From" : "About"} ${sayMoney(target.dollars)}`;
  return (
    <>
      {drive ? `${from ? "From" : "About"} ${sayDollars(parkDollars(target, drive.km))}` : parking}
      <Sub>{drive ? sayFuel(fuelFor(drive.km)) : "Fuel not included"}</Sub>
      <Sub>{sayParking(target)}</Sub>
      {target.maybeFree > 0 && !!target.dollars && <Sub>Parking on {sayStreets(target.maybeFree)} nearby may be free: see the details</Sub>}
    </>
  );
}

function parkCard(trip: TripFrom, { park, drives }: Comparison): Card {
  if (park.status === "loading") return { state: "loading" };
  if (park.status !== "ready") return { state: "none", why: "Parking data could not be loaded. Check your connection." };
  const target = typeof park.value === "object" ? park.value : null;
  const drive = drives.status === "ready" ? (target ? drives.value.target : drives.value.whole) : null;
  const noDrive = drives.status === "loading" ? "Working it out…" : drives.status === "ready" ? "No road found" : NO_TIMES;
  if (!target) {
    return {
      state: "facts",
      facts: {
        how: NO_PARKING[park.value as keyof typeof NO_PARKING],
        time: drive === null ? noDrive : <>{sayMinutes(drive.minutes)} drive<Sub>Parking and walking not included</Sub></>,
        cost: "Unknown",
        walking: "Unknown",
        parking: "Unknown",
        data: "No data",
      },
    };
  }
  return {
    state: "facts",
    facts: {
      how: `${target.name} (${target.detail.toLowerCase()})`,
      time:
        drive === null ? noDrive : (
          <>
            {sayMinutes(parkMinutes(target, drive.minutes))}
            <Sub>{sayDriveLeave(trip, trip.arrive - parkMinutes(target, drive.minutes))}</Sub>
          </>
        ),
      cost: <ParkCost target={target} drive={drive} />,
      walking: target.walkVaries ? <>Allow {target.walk} min<Sub>Depends on the zone</Sub></> : target.walk === 0 ? "None" : `About ${target.walk} min`,
      parking: target.ease ? <EaseLabel ease={target.ease} /> : <>Unknown<Sub>{target.kind === "Checked" ? "No forecast for this site" : "No forecast when meters are off"}</Sub></>,
      data: target.kind,
    },
  };
}

function rideCard(trip: TripFrom, { drives, rides }: Comparison): Card {
  if (rides.status === "loading") return { state: "loading" };
  if (rides.status !== "ready") return { state: "none", why: rides.status === "no-timetable" ? NO_TIMETABLE : NO_TIMES };
  const [ride, other] = rides.value;
  if (!ride) {
    const sites = drives.status === "ready" ? drives.value.sites : [];
    return {
      state: "none",
      why:
        sites.length === 0
          ? "No park & ride site in the first half of your drive. After that, it saves little over driving all the way."
          : `No service from ${sites.map((site) => site.lot.name).join(" or ")} arrives in time.`,
    };
  }
  return {
    state: "facts",
    facts: {
      how: (
        <>
          Drive {sayMinutes(ride.drive)} and leave your car at {ride.lot.name}, {sayThen(ride)}
          {other && <Sub>{sayOther(other)}</Sub>}
        </>
      ),
      time: <>{sayMinutes(rideMinutes(ride))}<Sub>{sayDriveLeave(trip, ride.leave)}</Sub></>,
      cost: <Fare oneWay={ride.journey.fare} people={trip.people} fuel={fuelFor(ride.km)} />,
      walking: `About ${ride.journey.walk} min`,
      parking: <>No live count<Sub>{sayCapacity(ride.lot)}</Sub></>,
      data: "Location only",
    },
  };
}

function transitCard(trip: TripFrom, { transit }: Comparison): Card {
  if (transit.status === "loading") return { state: "loading" };
  if (transit.status !== "ready") return { state: "none", why: transit.status === "no-timetable" ? NO_TIMETABLE : NO_TIMES };
  const journey = transit.value;
  if (!journey) return { state: "none", why: "No service we found arrives in time." };
  return {
    state: "facts",
    facts: {
      how: sayRoute(journey),
      time: <>{sayMinutes(journey.end - journey.start)}<Sub>{sayLeave(trip, journey.start)}</Sub></>,
      cost: <Fare oneWay={journey.fare} people={trip.people} />,
      walking: `About ${journey.walk} min`,
      parking: "Not needed",
      data: "Timetable",
    },
  };
}

/** Only options with a real time are compared. */
function totalsOf({ people }: TripFrom, { park, drives, rides, transit }: Comparison): Total[] {
  const totals: Total[] = [];
  const target = park.status === "ready" && typeof park.value === "object" ? park.value : null;
  const drive = drives.status === "ready" ? drives.value.target : null;
  if (target && drive) {
    totals.push({
      kind: "park",
      minutes: parkMinutes(target, drive.minutes),
      dollars: parkDollars(target, drive.km),
      orMore: target.prices.length > 0,
      maybeFree: target.dollars === null,
      drive: drive.minutes,
    });
  }
  const ride = rides.status === "ready" ? rides.value[0] : null;
  if (ride) totals.push({ kind: "ride", minutes: rideMinutes(ride), dollars: returnFare(ride.journey.fare, people, fuelFor(ride.km)), drive: ride.drive });
  const journey = transit.status === "ready" ? transit.value : null;
  if (journey) totals.push({ kind: "transit", minutes: journey.end - journey.start, dollars: returnFare(journey.fare, people), onFoot: !journey.steps.some((step) => step.vehicle) });
  return totals;
}

export function Compare({ trip, theme }: { trip: TripFrom; theme: Theme }) {
  return (
    <TripPage trip={trip} title={`Getting to ${trip.name}`}>
      <Options trip={trip} theme={theme} />
    </TripPage>
  );
}

function Options({ trip, theme }: { trip: TripFrom; theme: Theme }) {
  const comparison = useComparison(trip);
  const { park, drives, rides, transit, retry } = comparison;
  const all = [park, drives, rides, transit];
  // The verdict waits for every answer, so it never changes its mind while someone reads it.
  const settled = all.every((load) => load.status !== "loading");
  const failed = all.some((load) => load.status === "failed");
  const totals = settled ? totalsOf(trip, comparison) : [];
  // A trip with no service or no site is not an option at all. One we know too little about still is.
  const complete = totals.some((total) => total.kind === "park") && rides.status === "ready" && transit.status === "ready";
  const tags = badges(totals, complete);
  const cards: Record<Option, Card> = { park: parkCard(trip, comparison), ride: rideCard(trip, comparison), transit: transitCard(trip, comparison) };

  const ride = rides.status === "ready" ? rides.value[0] : null;
  const target = park.status === "ready" && typeof park.value === "object" ? park.value : null;
  const parkTime = totals.find((total) => total.kind === "park")?.minutes;
  const live: Partial<Record<Option, ReactNode>> = {
    ...(target && { park: trafficLink(trip, target) }),
    ...(ride && { ride: liveLink(trip, ride.journey, ride.leave) }),
    ...(transit.status === "ready" && transit.value && { transit: liveLink(trip, transit.value, transit.value.start) }),
  };
  const leaves = [
    ...(parkTime === undefined ? [] : [trip.arrive - parkTime]),
    ...(ride ? [ride.leave] : []),
    ...(transit.status === "ready" && transit.value ? [transit.value.start] : []),
  ];
  const late = settled && leaves.some((leave) => hasPassed(trip, leave));
  // Not when it is too late for one of them: it could be the one we suggest.
  const suggested = late ? null : answer(totals, complete, trip.people);
  const pins: Pin[] = [
    ...(target ? [{ label: `Park nearby: ${target.name}`, text: "P", point: target.point, card: "option-park" }] : []),
    ...(ride ? [{ label: `Park & ride: ${ride.lot.name}`, text: "R", point: centreOf(ride.lot), card: "option-ride" }] : []),
  ];

  return (
    <>
      <div role="status" className="answer">
        {suggested ? (
          <Suggested answer={suggested} people={trip.people} />
        ) : (
          <p className="headline">
            {settled ? (headline(totals, complete) ?? "There is not enough information to compare these options.") : "Comparing your options…"}
          </p>
        )}
      </div>
      {late && <p className="notice">Some options needed an earlier start. Use Change trip to choose a later arrival time.</p>}
      {settled && endsLate(trip) && (ride || (transit.status === "ready" && transit.value)) && (
        <p className="notice">You leave late, when few services run. Check the way back in the details before you choose public transport or park &amp; ride.</p>
      )}
      {settled && failed && (
        <button type="button" className="secondary-button" onClick={retry}>
          Try again
        </button>
      )}
      <div className="compare">
        {(["park", "ride", "transit"] as const).map((option) => (
          <OptionCard key={option} option={option} card={cards[option]} tags={tags[option]} suggested={suggested?.pick === option} link={tripLink(trip, option)} live={live[option]} />
        ))}
      </div>
      <p className="small secondary measure">
        <strong>Check before you drive. Always follow the street signs.</strong> Drive times don&rsquo;t include traffic, and allow 5
        minutes to park. Parking prices and limits cover your stay plus the walk there and back. Fuel is our estimate for an average car, and tolls are not included. Public transport times come from the timetable. BrisPulse, our
        companion site, shows where services are right now, and may take a minute to wake up.
      </p>
      <Suspense fallback={<div className="map" />}>
        <TripMap to={trip.to} name={trip.name} from={trip.from} pins={pins} theme={theme} />
      </Suspense>
    </>
  );
}

function Suggested({ answer: { what, why, traffic }, people }: { answer: Answer; people: number }) {
  return (
    <>
      <p className="headline what">{what}</p>
      <p>
        {why} {traffic}
      </p>
      <p className="small secondary">
        This counts an hour of {people > 1 ? "each person’s" : "your"} time as {sayDollars(HOUR_WORTH)}, and fuel as {Math.round(FUEL_PER_KM * 100)} cents a km.{" "}
        <a href="#/about">How we compare</a>
      </p>
    </>
  );
}

/** Our own times are for empty roads, and Google knows the traffic. It gets the starting point only as roughly as we keep it. */
const trafficLink = (trip: TripFrom, target: ParkTarget): ReactNode => (
  <a className="out" href={directionsLink(target.point, trip.from.point)} target="_blank" rel="noreferrer">
    Check traffic in Google Maps
    <ArrowUpRight size={16} aria-hidden="true" />
  </a>
);

/** To the first service of the trip. The details page links to the rest. */
function liveLink(trip: TripFrom, journey: Journey, leave: number): ReactNode {
  const [first] = liveSteps(journey);
  if (!first) return null;
  const soon = leavesSoon(trip, leave);
  return <BrisPulseLink step={first} soon={soon} className={soon ? "secondary-button" : "out"} />;
}

interface CardProps {
  option: Option;
  card: Card;
  tags: string[];
  suggested: boolean;
  link: string;
  live: ReactNode;
}

function OptionCard({ option, card, tags, suggested, link, live }: CardProps) {
  const name = OPTION_NAMES[option];
  return (
    <section className="card option" id={`option-${option}`} tabIndex={-1} aria-labelledby={`${option}-name`} aria-busy={card.state === "loading"}>
      <div className="option-head">
        <h2 id={`${option}-name`}>{name}</h2>
        {suggested && <span className="badge badge-pick">Suggested</span>}
        {tags.map((tag) => (
          <span key={tag} className="badge">
            {tag}
          </span>
        ))}
      </div>
      {card.state === "facts" ? (
        <>
          <p>{card.facts.how}</p>
          <dl>
            <Row name="Total time">{card.facts.time}</Row>
            <Row name="Cost">{card.facts.cost}</Row>
            <Row name="Walking">{card.facts.walking}</Row>
            <Row name="Parking">{card.facts.parking}</Row>
            <Row name="Data">
              <DataTag kind={card.facts.data} />
            </Row>
          </dl>
        </>
      ) : (
        <p className="option-message">{card.state === "loading" ? "Working it out…" : card.why}</p>
      )}
      {(option === "park" || card.state === "facts") && (
        <div className="option-links">
          <a className="out" href={link}>
            {DETAILS[option]}
            <ArrowRight size={16} aria-hidden="true" />
          </a>
          {live}
        </div>
      )}
    </section>
  );
}

const Row = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);
