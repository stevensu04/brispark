import { useCallback, useEffect, useMemo, useState } from "react";
import { checkedNear } from "../domain/checked.ts";
import type { Point } from "../domain/geo.ts";
import { holidayDuring } from "../domain/holidays.ts";
import { pickJourney, pickWayBack, type Journey, type WayBack } from "../domain/journey.ts";
import { findNearby } from "../domain/nearby.ts";
import { centreOf, lotsToTry, parkTarget, rideFrom, rideMinutes, shortlist, type ParkTarget, type Ride } from "../domain/options.ts";
import type { Lot } from "../domain/types.ts";
import type { TripFrom } from "../lib/trip.ts";
import { loadLots } from "./council.ts";
import { driveMinutes, NoTimetable, planJourneys, planJourneysAfter } from "./routing.ts";
import { useCouncil } from "./useCouncil.ts";

export type Load<T> = { status: "loading" } | { status: "failed" } | { status: "no-timetable" } | { status: "ready"; value: T };

/** Why there is no parking to compare. */
export type NoParking = "no-data" | "holiday" | "no-forecast" | "nothing-fits";

interface Drives {
  /** Minutes to the destination itself. Null when no road goes there. */
  whole: number | null;
  /** Minutes to the parking we suggest near it. */
  target: number | null;
  sites: { lot: Lot; drive: number }[];
}

export interface Comparison {
  park: Load<ParkTarget | NoParking>;
  drives: Load<Drives>;
  /** Best first. Empty when no site has a service that arrives in time. */
  rides: Load<Ride[]>;
  transit: Load<Journey | null>;
  retry: () => void;
}

async function loadDrives(trip: TripFrom, target: Point | null): Promise<Drives> {
  const lots = lotsToTry(await loadLots(), trip.from.point, trip.to);
  // One request answers every drive: to the destination, to the parking there, and to each site.
  const [whole, toTarget, ...toLots] = await driveMinutes(trip.from.point, [trip.to, target ?? trip.to, ...lots.map(centreOf)]);
  return { whole: whole ?? null, target: toTarget ?? null, sites: shortlist(lots, toLots, whole ?? Infinity, trip.to) };
}

const loadTransit = async (trip: TripFrom): Promise<Journey | null> =>
  pickJourney(await planJourneys(trip.from, { name: trip.name, point: trip.to }, trip.date, trip.arrive), trip.arrive);

async function loadRides(trip: TripFrom, sites: Drives["sites"]): Promise<Ride[]> {
  const rides = await Promise.all(
    sites.map(async ({ lot, drive }) => {
      const start = { name: lot.name, point: centreOf(lot) };
      const journeys = await planJourneys(start, { name: trip.name, point: trip.to }, trip.date, trip.arrive);
      // Walking all the way from a car park is not park & ride.
      const journey = pickJourney(journeys.filter((j) => j.steps.some((step) => step.vehicle)), trip.arrive);
      return journey && rideFrom(lot, drive, journey);
    }),
  );
  return rides.filter((ride) => ride !== null).sort((a, b) => rideMinutes(a) - rideMinutes(b));
}

/** The trip back once the stay is over: to the starting point, or to the car park where the car is. */
export function useWayBack(trip: TripFrom, lot?: Lot): { back: Load<WayBack | null>; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const back = useLoad(`${lot?.id}|${attempt}`, async () => {
    const leave = trip.arrive + trip.stay;
    const to = lot ? { name: lot.name, point: centreOf(lot) } : trip.from;
    return pickWayBack(await planJourneysAfter({ name: trip.name, point: trip.to }, to, trip.date, leave), leave);
  });
  return { back, retry: () => setAttempt((n) => n + 1) };
}

/** Runs a request whenever `key` changes. A null key means it cannot start yet. */
function useLoad<T>(key: string | null, run: () => Promise<T>): Load<T> {
  const [state, setState] = useState<{ key: string | null; load: Load<T> }>({ key, load: { status: "loading" } });
  useEffect(() => {
    if (key === null) return;
    let current = true;
    const set = (load: Load<T>) => current && setState({ key, load });
    run().then(
      (value) => set({ status: "ready", value }),
      (error: unknown) => set({ status: error instanceof NoTimetable ? "no-timetable" : "failed" }),
    );
    return () => {
      current = false;
    };
  }, [key]);
  // An answer to an earlier question is not an answer to this one.
  return state.key === key && key !== null ? state.load : { status: "loading" };
}

/** Each option loads on its own, so one that fails or is slow does not hold up the others. */
export function useComparison(trip: TripFrom): Comparison {
  const [council, retryCouncil] = useCouncil(trip.date);
  const [attempt, setAttempt] = useState(0);

  const park = useMemo((): Comparison["park"] => {
    if (council.status !== "ready") return { status: council.status };
    const { river, zones, manifest, day } = council.council;
    const sites = checkedNear(river, trip.to);
    const nearby = findNearby(river, zones, manifest.forecast.zones, day, trip.to, trip.date, trip.arrive, trip.stay);
    const target = parkTarget(nearby.suggestions, sites, nearby.maybeFree, trip);
    if (target) return { status: "ready", value: target };
    if (nearby.total === 0 && sites.length === 0) return { status: "ready", value: "no-data" };
    if (holidayDuring(trip.date, trip.arrive, trip.stay)) return { status: "ready", value: "holiday" };
    return { status: "ready", value: day ? "nothing-fits" : "no-forecast" };
  }, [council, trip]);

  const target = park.status === "ready" && typeof park.value === "object" ? park.value.point : null;
  const drives = useLoad(park.status === "loading" ? null : `${target}|${attempt}`, () => loadDrives(trip, target));
  const sites = drives.status === "ready" ? drives.value.sites : null;
  const rides = useLoad(sites && `${sites.map((site) => site.lot.id)}|${attempt}`, () => loadRides(trip, sites!));
  const transit = useLoad(String(attempt), () => loadTransit(trip));

  const retry = useCallback(() => {
    retryCouncil();
    setAttempt((n) => n + 1);
  }, [retryCouncil]);
  return { park, drives, rides: drives.status === "failed" ? { status: "failed" } : rides, transit, retry };
}
