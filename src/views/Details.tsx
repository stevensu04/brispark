import { ArrowUpRight, Bus, CarFront, CircleParking, Footprints, Ship, TrainFront, TramFront, type LucideIcon } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { BrisPulseLink } from "../components/BrisPulseLink.tsx";
import { DataTag } from "../components/Labels.tsx";
import { directionsLink } from "../components/StreetCard.tsx";
import { TripPage } from "../components/TripPage.tsx";
import { LONGEST_WALK_MINUTES } from "../data/routing.ts";
import { useComparison, useWayBack, type Load } from "../data/useComparison.ts";
import { liveSteps } from "../domain/brispulse.ts";
import { FARE_SOURCE, type Journey, type Step, type Vehicle, type WayBack } from "../domain/journey.ts";
import { centreOf, fuelFor, PARKING_MINUTES, rideMinutes, type Ride } from "../domain/options.ts";
import type { Theme } from "../lib/theme.ts";
import { sayDollars, sayMinutes, sayMoney, sayPeople, sayTime } from "../lib/time.ts";
import type { TripFrom } from "../lib/trip.ts";
import { NO_TIMES, NO_TIMETABLE, leavesSoon, sayCapacity, sayDriveLeave, sayLeave, sayService, sayThen, sayWhen } from "../lib/words.ts";

const TripMap = lazy(() => import("../components/TripMap.tsx"));

const ICONS: Record<Vehicle, LucideIcon> = { Bus, Train: TrainFront, Tram: TramFront, Ferry: Ship, Service: Bus };

const NO_TRAFFIC = "Without traffic";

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

/** `fuel` is for the drive to a park & ride site. */
function Fares({ fare, people, fuel }: { fare: number | null; people: number; fuel?: number }) {
  if (fare === 0) return null;
  return (
    <section className="stack" aria-labelledby="fares">
      <h2 id="fares">Cost</h2>
      {fare === null ? (
        <p>
          Fare not included. Part of this trip is outside Translink&rsquo;s flat fare, such as the airport train, which costs much more.
        </p>
      ) : (
        <>
          <p>
            {sayMoney(fare)} each way for each person, so {sayMoney(fare * 2 * people)} there and back for {sayPeople(people)}. Changes between
            services are included if you tap on and off with the same card. Each person needs their own card or device.
          </p>
          <p>Children under 5 travel free. Children aged 5 to 14 also travel free on weekends, with an orange child go card.</p>
        </>
      )}
      {fuel && <p>Fuel for the drive to the car park is about {sayDollars(fuel)} more, there and back. That is our estimate for an average car.</p>}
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

/** A longer wait than this changes the plan, so it gets a warning and not only a time. */
const LONG_WAIT = 60;

/** Often only the last bus has stopped, while trains still run. */
const PART_WAY = `We count walks of up to ${LONGEST_WALK_MINUTES} min, so a service may still take you part of the way. Plan the rest before you go.`;

/** With a ride, back to its car park and then home by car. */
function TheWayBack({ trip, ride }: { trip: TripFrom; ride?: Ride }) {
  const { back, retry } = useWayBack(trip, ride?.lot);
  return (
    <section className="stack" aria-labelledby="back" aria-busy={back.status === "loading"}>
      <h2 id="back">The way back</h2>
      {back.status !== "ready" ? (
        <Problem load={back} retry={retry} />
      ) : back.value ? (
        <BackSteps trip={trip} ride={ride} {...back.value} />
      ) : (
        <div className="notice">
          <p>
            <strong>
              We found no way back to {ride ? ride.lot.name : trip.from.name} after {sayWhen(trip.arrive + trip.stay)}.
            </strong>{" "}
            {PART_WAY}
          </p>
        </div>
      )}
    </section>
  );
}

function BackSteps({ trip, ride, journey, later }: WayBack & { trip: TripFrom; ride?: Ride | undefined }) {
  const ready = trip.arrive + trip.stay;
  const wait = journey.start - ready;
  const end = journey.end + (ride?.drive ?? 0);
  const lines: Line[] = [
    ...linesOf(journey),
    ...(ride ? [{ icon: CarFront, at: journey.end, text: `Drive to ${trip.from.name}`, detail: NO_TRAFFIC, minutes: ride.drive }] : []),
  ];
  const [next] = later;
  return (
    <>
      {wait > LONG_WAIT ? (
        <div className="notice">
          <p>
            <strong>We found no way back until {sayWhen(journey.start)}.</strong> That is {sayMinutes(wait)} after your stay ends at {sayWhen(ready)}.{" "}
            {PART_WAY}
          </p>
        </div>
      ) : (
        <p>
          <strong>
            Leave at {sayWhen(journey.start)}, arrive at {sayWhen(end)}.
          </strong>{" "}
          Your stay ends at {sayWhen(ready)}.
        </p>
      )}
      <Steps lines={lines} end={end} place={trip.from.name} />
      {next !== undefined &&
        (next - journey.start > LONG_WAIT ? (
          <p className="notice">Do not miss it. The next one we found leaves at {sayWhen(next)}.</p>
        ) : (
          <p>If you miss it, later ones leave at {later.map(journey.start < 1440 ? sayWhen : sayTime).join(" and ")}.</p>
        ))}
    </>
  );
}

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
    <TripPage trip={trip} title={`Public transport to ${trip.name}`} option="transit">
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
      <TheWayBack trip={trip} />
      <Live trip={trip} journey={journey} leave={journey.start} />
      <Fares fare={journey.fare} people={trip.people} />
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
    <TripPage trip={trip} title={`Park & ride to ${trip.name}`} option="ride">
      <ParkAndRide trip={trip} theme={theme} />
    </TripPage>
  );
}

function ParkAndRide({ trip, theme }: { trip: TripFrom; theme: Theme }) {
  const { rides, retry } = useComparison(trip);
  const [chosen, setChosen] = useState(0);
  if (rides.status !== "ready") return <Problem load={rides} retry={retry} />;
  const ride = rides.value[chosen];
  if (!ride) return <p className="notice">No park &amp; ride site we know of suits this trip.</p>;
  const choice = rides.value.length > 1;
  return (
    <div className="results">
      <div className="stack">
        {choice && (
          <section className="stack" aria-labelledby="sites">
            <h2 id="sites">Where to leave your car</h2>
            <p>The first is better overall, counting time, fuel and changes. Choose the other if it suits you more, or if you expect the first to be full.</p>
            <div className="choices" role="group" aria-labelledby="sites">
              {rides.value.map((site, i) => (
                <button key={site.lot.id} id={`site-${i + 1}`} type="button" aria-pressed={i === chosen} onClick={() => setChosen(i)}>
                  <span className="number">{i + 1}</span>
                  <span>
                    {site.lot.name}
                    <span className="small secondary sub">
                      Drive {sayMinutes(site.drive)}, {sayThen(site)}: {sayMinutes(rideMinutes(site))}
                    </span>
                    <span className="small secondary sub">{sayCapacity(site.lot)}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
        <section id="steps" className="stack site" tabIndex={-1} aria-label={ride.lot.name}>
          <RideSteps ride={ride} trip={trip} />
        </section>
        <p>
          {sayCapacity(ride.lot)}. No live space count exists for this car park. Popular ones fill early on weekdays.
        </p>
        <p>
          We know of no parking fee here, but check the signs. Cars may stay from the first service of the day to the last.
        </p>
        <a className="out" href={directionsLink(centreOf(ride.lot))} target="_blank" rel="noreferrer">
          Directions to {ride.lot.name}
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
        <TheWayBack trip={trip} ride={ride} />
        <Live trip={trip} journey={ride.journey} leave={ride.leave} />
        <Fares fare={ride.journey.fare} people={trip.people} fuel={fuelFor(ride.km)} />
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
          pins={rides.value.map(({ lot }, i) => ({ label: `${i + 1}: ${lot.name}`, text: String(i + 1), point: centreOf(lot), card: choice ? `site-${i + 1}` : "steps" }))}
          theme={theme}
        />
      </Suspense>
    </div>
  );
}

function RideSteps({ ride, trip }: { ride: Ride; trip: TripFrom }) {
  const lines: Line[] = [
    { icon: CarFront, at: ride.leave, text: `Drive to ${ride.lot.name}`, detail: NO_TRAFFIC, minutes: ride.drive },
    { icon: CircleParking, at: ride.leave + ride.drive, text: "Park", detail: "Our allowance", minutes: PARKING_MINUTES },
    ...linesOf(ride.journey),
  ];
  return (
    <>
      <p className="headline">
        {sayMinutes(rideMinutes(ride))}. {sayDriveLeave(trip, ride.leave)}.
      </p>
      <Steps lines={lines} end={ride.journey.end} place={trip.name} />
    </>
  );
}
