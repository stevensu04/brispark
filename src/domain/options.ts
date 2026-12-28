import { sayMinutes } from "../lib/time.ts";
import { siteWalk, type NearbySite } from "./checked.ts";
import { metresBetween, type Point } from "./geo.ts";
import { changing, type Journey } from "./journey.ts";
import type { Cost } from "./cost.ts";
import { rank, type Ease, type MaybeFree, type Suggestion } from "./nearby.ts";
import { parkedFor, type Parked } from "./parking.ts";
import type { Lot } from "./types.ts";

/** Time to find a space, park and pay. Our own allowance, the same for both ways of driving. */
export const PARKING_MINUTES = 5;

export interface Drive {
  minutes: number;
  km: number;
}

/**
 * The average Australian car uses 11.1 litres per 100 km (ABS, 2020), and unleaded cost about $1.90 a litre
 * in Brisbane in December 2026.
 */
export const FUEL_PER_KM = 0.21;
/** Whole dollars, there and back: closer than that would claim to know the car. */
export const fuelFor = (km: number): number => Math.max(1, Math.round(km * 2 * FUEL_PER_KM));

/**
 * What an hour of one person's travel is worth. Australian transport planners count private travel time as 40% of
 * average full-time pay, for each person in the car, which is about this much. https://www.atap.gov.au/parameter-values/road-transport/3-travel-time
 */
export const HOUR_WORTH = 20;
/**
 * Money and time in one sum, to compare trips by. The dollars are for both ways and for everyone, so the minutes,
 * which are for one way, are too. We expect the way back to take as long.
 */
const worth = (dollars: number, minutes: number, people: number): number => dollars + (minutes / 60) * 2 * people * HOUR_WORTH;

/** Parking at the destination: the one place we would send this driver. */
export interface ParkTarget {
  name: string;
  detail: string;
  point: Point;
  /** What the driver who pays least would pay. Null when it may be free, and only the signs can say. */
  dollars: number | null;
  /** Set when a street's meter charges for only part of the stay. */
  partly: Cost["partly"];
  /** Each kind of driver's price, when they are not all the same. */
  prices: { who: string; dollars: number }[];
  walk: number;
  /** The walk is only an allowance: it depends on where in a large site you park. */
  walkVaries: boolean;
  parked: Parked;
  ease: Ease | null;
  kind: "Forecast" | "Checked" | "Location only";
  /** Streets nearby whose meters do not charge during the stay. */
  maybeFree: number;
}

export function parkTarget(
  suggestions: readonly Suggestion[],
  sites: readonly NearbySite[],
  maybeFree: readonly MaybeFree[],
  trip: { date: string; arrive: number; stay: number },
): ParkTarget | null {
  const targets: (ParkTarget & { dollars: number })[] = [];
  const shared = { maybeFree: maybeFree.length, partly: null };
  const street = rank(suggestions, "easiest")[0];
  if (street) {
    targets.push({
      ...shared,
      name: `${street.zone.street}, ${street.zone.suburb}`,
      detail: "Street parking",
      point: street.point,
      dollars: street.cost.dollars,
      partly: street.cost.partly,
      prices: [],
      walk: street.walk,
      walkVaries: false,
      parked: street.parked,
      ease: street.ease,
      kind: "Forecast",
    });
  }
  for (const site of sites) {
    const walk = siteWalk(site);
    const parked = parkedFor(trip.arrive, trip.stay, walk);
    const cheapest = (site.options(trip.date, parked.from, parked.minutes) ?? [])
      .map((option) => ({ option, dollars: Math.min(...option.prices.map((price) => price.dollars)) }))
      .sort((a, b) => a.dollars - b.dollars)[0];
    if (!cheapest) continue;
    targets.push({
      ...shared,
      name: site.name,
      detail: cheapest.option.label,
      point: site.point,
      dollars: cheapest.dollars,
      prices: cheapest.option.prices.some((price) => price.dollars > cheapest.dollars) ? cheapest.option.prices : [],
      walk,
      walkVaries: !!site.spreadOut,
      parked,
      ease: null,
      kind: "Checked",
    });
  }
  const [best] = targets.sort((a, b) => a.dollars - b.dollars || a.walk - b.walk);
  if (best) return best;
  const [free] = maybeFree;
  return free
    ? {
        ...shared,
        name: `${free.zone.street}, ${free.zone.suburb}`,
        detail: "Street parking",
        point: free.point,
        dollars: null,
        prices: [],
        walk: free.walk,
        walkVaries: false,
        parked: free.parked,
        ease: null,
        kind: "Location only",
      }
    : null;
}

/** The mapped car park in the middle of a site, so routes do not start from its far edge. */
export function centreOf(lot: Lot): Point {
  const spread = (point: Point) => lot.points.reduce((sum, other) => sum + metresBetween(point, other), 0);
  return lot.points.reduce((best, point) => (spread(point) < spread(best) ? point : best));
}

/** Enough for any trip in the region, and few enough for one request. */
const MOST_LOTS = 40;

/** Sites nearer to the start than the destination is, nearest first. */
export function lotsToTry(lots: readonly Lot[], from: Point, to: Point): Lot[] {
  const away = (lot: Lot) => metresBetween(from, centreOf(lot));
  const limit = metresBetween(from, to);
  return lots
    .filter((lot) => away(lot) < limit)
    .sort((a, b) => away(a) - away(b))
    .slice(0, MOST_LOTS);
}

/** A park & ride site, and the drive to it. */
export interface Site {
  lot: Lot;
  drive: number;
  km: number;
}

/**
 * A guess at the ride, to compare sites by: every one also has the same waiting and walking to add. Four times as far
 * takes about twice as long, because long trips use faster services. Fitted to real timetables for 14 trips.
 */
const guessRide = (metres: number): number => 11 * Math.sqrt(metres / 1000);
/** Sites closer together than this share their trains and buses, so asking about both tells us little. */
const SAME_PLACE = 2_000;

/**
 * The two sites worth asking the trip planner about.
 *
 * Only the first half of the drive counts. Without that rule the quickest answer is always to
 * drive nearly all the way in and change for the last stop, which avoids neither traffic nor parking.
 *
 * Trains leave each station a few minutes apart, so driving further along the line saves little time and
 * costs fuel. On those 14 trips, for one person, the better of the two was on average less than $1 worse,
 * in time and money, than the best site we found, and never more than $6.
 */
export function shortlist(lots: readonly Lot[], drives: readonly (Drive | null)[], wholeDrive: number, to: Point, people: number): Site[] {
  const guess = ({ lot, drive, km }: Site) => worth(fuelFor(km), drive + guessRide(metresBetween(centreOf(lot), to)), people);
  const [first, ...rest] = lots
    .flatMap((lot, i) => (drives[i] ? [{ lot, drive: drives[i].minutes, km: drives[i].km }] : []))
    .filter(({ drive }) => drive <= wholeDrive / 2)
    .sort((a, b) => guess(a) - guess(b));
  if (!first) return [];
  const second = rest.find(({ lot }) => metresBetween(centreOf(lot), centreOf(first.lot)) >= SAME_PLACE) ?? rest[0];
  return second ? [first, second] : [first];
}

export interface Ride extends Site {
  journey: Journey;
  /** When to leave the starting point, in minutes from midnight on the trip's date. */
  leave: number;
}

export const rideFrom = (site: Site, journey: Journey): Ride => ({
  ...site,
  journey,
  leave: journey.start - PARKING_MINUTES - site.drive,
});

/** Door to door. */
export const rideMinutes = (ride: Ride): number => ride.journey.end - ride.leave;
/** Best first: the least time, fuel and changes. The fare is the same from every site, so it is left out. */
export function rankRides(rides: readonly Ride[], people: number): Ride[] {
  const cost = (ride: Ride) => worth(fuelFor(ride.km), rideMinutes(ride) + changing(ride.journey), people);
  return [...rides].sort((a, b) => cost(a) - cost(b));
}
export const parkMinutes = (target: ParkTarget, drive: number): number => drive + PARKING_MINUTES + target.walk;

/** What the summary compares. */
export interface Total {
  kind: "park" | "ride" | "transit";
  /** One way. */
  minutes: number;
  /** For the whole visit and everyone on it: fuel, and parking or the fares there and back. Null when we do not know the fare. */
  dollars: number | null;
  /** Some drivers pay more than `dollars`. */
  orMore?: boolean;
  /** `dollars` counts parking as free, which only the signs can confirm. */
  maybeFree?: boolean;
  /** The part of `minutes` that traffic can make longer. */
  drive?: number;
  /** No service is worth taking: the whole trip is a walk. */
  onFoot?: boolean;
}
type Priced = Total & { dollars: number };

/** Parking and fuel together, in whole dollars like the fuel. */
export const parkDollars = (target: ParkTarget, km: number): number => Math.round((target.dollars ?? 0) + fuelFor(km));

const NAMES: Record<Total["kind"], string> = { park: "driving all the way", ride: "park & ride", transit: "public transport" };
const nameOf = (total: Total) => (total.onFoot ? "walking" : NAMES[total.kind]);
const upperFirst = (text: string) => text[0]!.toUpperCase() + text.slice(1);

const least = <T extends Total>(totals: readonly T[], of: (total: T) => number): T => totals.reduce((best, t) => (of(t) < of(best) ? t : best));
const minutesOf = (total: Total) => total.minutes;
/** The quicker of two that cost the same. */
const cheapestOf = (totals: readonly Priced[]) => least(totals, (t) => t.dollars + t.minutes / 1e6);
/** Null when a price is unknown, because the unknown one might be the cheapest. */
const allPriced = (totals: readonly Total[]): Priced[] | null => (totals.every((t) => t.dollars !== null) ? (totals as Priced[]) : null);

/** `complete` is false when an option exists but we lack its time or price. It might be the fastest, so nothing is tagged. */
export function badges(totals: readonly Total[], complete: boolean): Record<Total["kind"], string[]> {
  const result: Record<Total["kind"], string[]> = { park: [], ride: [], transit: [] };
  if (totals.length < 2 || !complete) return result;
  const fastest = least(totals, minutesOf);
  const priced = allPriced(totals);
  const cheapest = priced && cheapestOf(priced);
  for (const total of totals) {
    if (total.minutes === fastest.minutes) result[total.kind].push("Fastest");
    if (cheapest && !cheapest.maybeFree && total.dollars === cheapest.dollars) result[total.kind].push("Cheapest");
  }
  return result;
}

/** A drive in heavy traffic takes about this much longer than on an empty road. */
const HEAVY_TRAFFIC = 0.5;

export interface Answer {
  pick: Total["kind"];
  /** What to do: "Take public transport." */
  what: string;
  why: string;
  /** Set when traffic, which our times leave out, could change the answer. */
  traffic: string | null;
}

/**
 * Drive, or ride? The option that costs least when time counts as money too. Null when we know too
 * little to say: a wrong answer is worse than none.
 */
export function answer(totals: readonly Total[], complete: boolean, people: number): Answer | null {
  const priced = complete ? allPriced(totals) : null;
  if (!priced?.length) return null;
  const cost = (t: Priced, slower = 0) => worth(t.dollars, t.minutes + (t.drive ?? 0) * slower, people);
  const best = least(priced, cost);
  const inTraffic = least(priced, (t) => cost(t, HEAVY_TRAFFIC));
  return {
    pick: best.kind,
    what: whatToDo(best),
    why: priced.length === 1 ? "We found no public transport that arrives in time." : reason(best, priced),
    traffic: inTraffic === best ? null : `In heavy traffic, ${nameOf(inTraffic)} may be the better choice. Check the traffic before you leave.`,
  };
}

function whatToDo(best: Total): string {
  if (best.onFoot) return "Walk.";
  if (best.kind === "transit") return "Take public transport.";
  if (best.kind === "ride") return "Use park & ride: drive part of the way, then take public transport.";
  return best.maybeFree ? "Drive and park nearby, if the signs say it is free." : "Drive and park nearby.";
}

/** The dearer option decides: if some people pay more for it, the difference is at least this much. */
const sayGap = (dear: Priced, cheap: Priced) => `${dear.orMore || dear.maybeFree ? "at least" : "about"} $${Math.round(dear.dollars - cheap.dollars)}`;

function reason(best: Priced, all: readonly Priced[]): string {
  const quick = least(all, minutesOf);
  const cheap = cheapestOf(all);
  const isQuickest = best.minutes === quick.minutes;
  const isCheapest = best.dollars === cheap.dollars;
  if (isQuickest && isCheapest) return "No other option is quicker or cheaper.";
  if (isCheapest) return `It saves ${sayGap(quick, best)} and takes about ${sayMinutes(best.minutes - quick.minutes)} longer each way than ${nameOf(quick)}.`;
  if (isQuickest) return `It is about ${sayMinutes(cheap.minutes - best.minutes)} quicker each way than ${nameOf(cheap)}, and costs ${sayGap(best, cheap)} more.`;
  return `It saves ${sayGap(quick, best)} over ${nameOf(quick)}, and about ${sayMinutes(cheap.minutes - best.minutes)} each way over ${nameOf(cheap)}.`;
}

/** One sentence about the choice, for when we cannot make it. */
export function headline(totals: readonly Total[], complete: boolean): string | null {
  if (totals.length < 2) return null;
  const text = difference(totals);
  if (complete) return upperFirst(text);
  // Outside inner Brisbane this is the usual case, and "should I drive?" is still the question.
  if (!totals.some((t) => t.kind === "park")) return `We don't know enough about parking there to say if you should drive. Of the other options, ${text}`;
  return `Of the options we can compare, ${text}`;
}

function difference(totals: readonly Total[]): string {
  const priced = allPriced(totals);
  if (!priced) return `${nameOf(least(totals, minutesOf))} is the quickest, but we don't know what every option costs.`;
  const quick = least(priced, minutesOf);
  const cheap = cheapestOf(priced);
  if (cheap.dollars === quick.dollars) return `${nameOf(quick)} is the quickest, and no other option is cheaper.`;
  return `${nameOf(cheap)} saves ${sayGap(quick, cheap)} and takes about ${sayMinutes(cheap.minutes - quick.minutes)} longer each way than ${nameOf(quick)}.`;
}
