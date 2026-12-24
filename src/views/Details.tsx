import { ArrowUpRight, Bus, CarFront, CircleParking, Footprints, Ship, TrainFront, TramFront, type LucideIcon } from "lucide-react";
import { lazy, Suspense } from "react";
import { BrisPulseLink } from "../components/BrisPulseLink.tsx";
import { DataTag } from "../components/Labels.tsx";
import { directionsLink } from "../components/StreetCard.tsx";
import { TripPage } from "../components/TripPage.tsx";
import { useComparison, type Load } from "../data/useComparison.ts";
import { liveSteps } from "../domain/brispulse.ts";
import { FARE_SOURCE, type Journey, type Step, type Vehicle } from "../domain/journey.ts";
import { centreOf, PARKING_MINUTES, rideMinutes, type Ride } from "../domain/options.ts";
import type { Theme } from "../lib/theme.ts";
import { sayMinutes, sayMoney, sayTime } from "../lib/time.ts";
import type { TripFrom } from "../lib/trip.ts";
import { NO_TIMES, NO_TIMETABLE, leavesSoon, sayCapacity, sayLeave, sayService } from "../lib/words.ts";

const TripMap = lazy(() => import("../components/TripMap.tsx"));

const ICONS: Record<Vehicle, LucideIcon> = { Bus, Train: TrainFront, Tram: TramFront, Ferry: Ship, Service: Bus };

interface Line {
  icon: LucideIcon;
  at: number;
  text: string;
  detail?: string;
  minutes: number;
}

function walkText(step: Step): string {
  return step.from === step.to ? `Change platforms or stops at ${step.to}` : `Walk to ${step.to}`;
}

const linesOf = (journey: Journey): Line[] =>
  journey.steps.map((step) => ({
    icon: step.vehicle ? ICONS[step.vehicle] : Footprints,
    at: step.start,
    text: step.vehicle ? sayService(step) : walkText(step),
    ...(step.vehicle && { detail: `${step.from} to ${step.to}` }),
    minutes: step.minutes,
  }));

function Steps({ lines, end, place }: { lines: Line[]; end: number; place: string }) {
  return (
    <ol className="steps">
      {lines.map(({ icon: Icon, at, text, detail, minutes }, i) => (
        <li key={i}>
          <span className="step-time">{sayTime(at)}</span>
          <Icon size={20} aria-hidden="true" />
          <span>
            {text}
            <span className="small secondary sub">{[detail, sayMinutes(minutes)].filter(Boolean).join(" · ")}</span>
          </span>
        </li>
      ))}
      <li>
        <span className="step-time">{sayTime(end)}</span>
        <span className="step-end" aria-hidden="true" />
        <span>Arrive at {place}</span>
      </li>
    </ol>
  );
}

function Fares({ fare }: { fare: number | null }) {
  if (fare === 0) return null;
  return (
    <section className="stack" aria-labelledby="fares">
      <h2 id="fares">Cost</h2>
      {fare === null ? (
        <p>
          Fare not included. Part of this trip is outside Translink&rsquo;s flat fare, such as the airport train, which costs much more.
        </p>
      ) : (
        <p>
          {sayMoney(fare)} each way, so {sayMoney(fare * 2)} there and back. Changes between services are included if you tap on and off
          with the same card.
        </p>
      )}
      <a className="out" href={FARE_SOURCE} target="_blank" rel="noreferrer">
        Fares on Translink&rsquo;s website
        <ArrowUpRight size={16} aria-hidden="true" />
      </a>
    </section>
  );
}

function Live({ trip, journey, leave }: { trip: TripFrom; journey: Journey; leave: number }) {
  const steps = liveSteps(journey);
  if (steps.length === 0) return null;
  const soon = leavesSoon(trip, leave);
  return (
    <section className="stack live" aria-labelledby="live">
      <h2 id="live">Right now, on BrisPulse</h2>
      <p>Our companion site shows where services are at this moment, and how late they are. It may take a minute to wake up.</p>
      <ul>
        {steps.map((step, i) => (
          <li key={step.route}>
            <BrisPulseLink step={step} soon={soon} className={soon && i === 0 ? "primary" : "out"} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const LATE = 22 * 60;
const LastService = ({ trip }: { trip: TripFrom }) =>
  trip.arrive + trip.stay >= LATE ? <p className="notice">You leave late. Check when the last service home runs before you go.</p> : null;

const Problem = ({ load, retry }: { load: Load<unknown>; retry: () => void }) =>
  load.status === "loading" ? (
    <p role="status">Working it out…</p>
  ) : (
    <div className="notice" role="alert">
      <p>{load.status === "no-timetable" ? NO_TIMETABLE : NO_TIMES}</p>
      {load.status === "failed" && (
        <button type="button" className="secondary-button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );

export function TransitDetails({ trip }: { trip: TripFrom }) {
  return (
    <TripPage trip={trip} title={`Public transport to ${trip.name}`} back>
      <Transit trip={trip} />
    </TripPage>
  );
}

function Transit({ trip }: { trip: TripFrom }) {
  const { transit, retry } = useComparison(trip);
  if (transit.status !== "ready") return <Problem load={transit} retry={retry} />;
  const journey = transit.value;
  if (!journey) return <p className="notice">No service we found arrives by {sayTime(trip.arrive)}.</p>;
  return (
    <div className="stack measure">
      <p className="headline">
        {sayMinutes(journey.end - journey.start)}. {sayLeave(trip, journey.start)}.
      </p>
      <Steps lines={linesOf(journey)} end={journey.end} place={trip.name} />
      <Live trip={trip} journey={journey} leave={journey.start} />
      <LastService trip={trip} />
      <Fares fare={journey.fare} />
      <Source />
    </div>
  );
}

const Source = () => (
  <p className="small secondary">
    <DataTag kind="Timetable" /> From Translink&rsquo;s published timetable through{" "}
    <a href="https://transitous.org/sources/">Transitous</a>. It does not include delays or cancellations.
  </p>
);

export function RideDetails({ trip, theme }: { trip: TripFrom; theme: Theme }) {
  return (
    <TripPage trip={trip} title={`Park & ride to ${trip.name}`} back>
      <ParkAndRide trip={trip} theme={theme} />
    </TripPage>
  );
}

function ParkAndRide({ trip, theme }: { trip: TripFrom; theme: Theme }) {
  const { rides, retry } = useComparison(trip);
  if (rides.status !== "ready") return <Problem load={rides} retry={retry} />;
  const [best, ...others] = rides.value;
  if (!best) return <p className="notice">No park &amp; ride site we know of suits this trip.</p>;
  return (
    <div className="results">
      <div className="stack">
        <section id="site-1" className="stack site" tabIndex={-1} aria-label={best.lot.name}>
          <RideSteps ride={best} trip={trip} />
        </section>
        <p>
          {sayCapacity(best.lot)}. No live space count exists for this car park. Popular ones fill early on weekdays.
        </p>
        <p>
          We know of no parking fee here, but check the signs. Cars may stay from the first service of the day to the last.
        </p>
        <a className="out" href={directionsLink(centreOf(best.lot))} target="_blank" rel="noreferrer">
          Directions to {best.lot.name}
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
        <Live trip={trip} journey={best.journey} leave={best.leave} />
        <LastService trip={trip} />
        <Fares fare={best.journey.fare} />
        {others.map((ride, i) => (
          <details key={ride.lot.id} id={`site-${i + 2}`} className="reasons site" tabIndex={-1}>
            <summary>
              If it is full: {ride.lot.name}, {sayMinutes(rideMinutes(ride))}
            </summary>
            <RideSteps ride={ride} trip={trip} />
            <p>{sayCapacity(ride.lot)}.</p>
          </details>
        ))}
        <p className="small secondary">
          <DataTag kind="Location only" /> Car parks from OpenStreetMap. Drive times don&rsquo;t include traffic.
        </p>
        <Source />
      </div>
      <Suspense fallback={<div className="map" />}>
        <TripMap
          to={trip.to}
          name={trip.name}
          from={trip.from}
          pins={rides.value.map((ride, i) => ({ label: `${i + 1}: ${ride.lot.name}`, text: String(i + 1), point: centreOf(ride.lot), card: `site-${i + 1}` }))}
          theme={theme}
        />
      </Suspense>
    </div>
  );
}

function RideSteps({ ride, trip }: { ride: Ride; trip: TripFrom }) {
  const lines: Line[] = [
    { icon: CarFront, at: ride.leave, text: `Drive to ${ride.lot.name}`, minutes: ride.drive },
    { icon: CircleParking, at: ride.leave + ride.drive, text: "Park", detail: "Our allowance", minutes: PARKING_MINUTES },
    ...linesOf(ride.journey),
  ];
  return (
    <>
      <p className="headline">
        {sayMinutes(rideMinutes(ride))}. {sayLeave(trip, ride.leave)}.
      </p>
      <Steps lines={lines} end={ride.journey.end} place={trip.name} />
    </>
  );
}
