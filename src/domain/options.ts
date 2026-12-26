import { sayMinutes } from "../lib/time.ts";
import { siteWalk, type NearbySite } from "./checked.ts";
import { metresBetween, type Point } from "./geo.ts";
import type { Journey } from "./journey.ts";
import type { Cost } from "./cost.ts";
import { rank, type Ease, type MaybeFree, type Suggestion } from "./nearby.ts";
import { parkedFor, type Parked } from "./parking.ts";
import type { Lot } from "./types.ts";

/** Time to find a space, park and pay. Our own allowance, the same for both ways of driving. */
export const PARKING_MINUTES = 5;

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

/**
 * The two sites worth asking the trip planner about.
 *
 * Only the first half of the drive counts. Without that rule the quickest answer is always to
 * drive nearly all the way in and change for the last stop, which avoids neither traffic nor parking.
 * The rest of the trip is guessed at 30 km/h in a straight line. On eight trips across the region this
 * chose as well as working out every site's real timetable did.
 */
export function shortlist(lots: readonly Lot[], drives: readonly (number | null)[], wholeDrive: number, to: Point): { lot: Lot; drive: number }[] {
  const guess = ({ lot, drive }: { lot: Lot; drive: number }) => drive + metresBetween(centreOf(lot), to) / 500;
  return lots
    .flatMap((lot, i) => (drives[i] == null ? [] : [{ lot, drive: drives[i] }]))
    .filter(({ drive }) => drive <= wholeDrive / 2)
    .sort((a, b) => guess(a) - guess(b))
    .slice(0, 2);
}

export interface Ride {
  lot: Lot;
  drive: number;
  journey: Journey;
  /** When to leave the starting point, in minutes from midnight on the trip's date. */
  leave: number;
}

export const rideFrom = (lot: Lot, drive: number, journey: Journey): Ride => ({
  lot,
  drive,
  journey,
  leave: journey.start - PARKING_MINUTES - drive,
});

/** Door to door. */
export const rideMinutes = (ride: Ride): number => ride.journey.end - ride.leave;
export const parkMinutes = (target: ParkTarget, drive: number): number => drive + PARKING_MINUTES + target.walk;

/** What the summary compares. `dollars` is for the whole visit: parking, or the fare there and back. */
export interface Total {
  kind: "park" | "ride" | "transit";
  minutes: number;
  dollars: number | null;
  /** Some drivers pay more than `dollars`. */
  orMore?: boolean;
}

const NAMES: Record<Total["kind"], string> = { park: "Parking nearby", ride: "Park & ride", transit: "Public transport" };

const least = (totals: readonly Total[], of: (total: Total) => number) => Math.min(...totals.map(of));

/** `complete` is false when an option exists but we lack its time or price. It might be the fastest, so nothing is tagged. */
export function badges(totals: readonly Total[], complete: boolean): Record<Total["kind"], string[]> {
  const result: Record<Total["kind"], string[]> = { park: [], ride: [], transit: [] };
  if (totals.length < 2 || !complete) return result;
  const fastest = least(totals, (t) => t.minutes);
  // "Cheapest" is only true if every price is known.
  const cheapest = totals.every((t) => t.dollars !== null) ? least(totals, (t) => t.dollars!) : null;
  for (const total of totals) {
    if (total.minutes === fastest) result[total.kind].push("Fastest");
    if (cheapest !== null && total.dollars === cheapest) result[total.kind].push("Cheapest");
  }
  return result;
}

/** One sentence that says what the choice is about, without making it. */
export function headline(totals: readonly Total[], complete: boolean): string | null {
  if (totals.length < 2) return null;
  const text = verdict(totals);
  return complete ? text : `Of the options we can compare, ${text[0]!.toLowerCase()}${text.slice(1)}`;
}

function verdict(totals: readonly Total[]): string {
  const quick = totals.reduce((best, t) => (t.minutes < best.minutes ? t : best));
  const priced = totals.filter((t): t is Total & { dollars: number } => t.dollars !== null);
  // Parking has no price only when its meter does not charge.
  if (quick.dollars === null && quick.kind === "park") return "Parking nearby is the quickest, and it may be free: check the signs.";
  if (quick.dollars === null || priced.length === 0) return `${NAMES[quick.kind]} is the quickest, but we don't know what it costs.`;
  const cheap = priced.reduce((best, t) => (t.dollars < best.dollars || (t.dollars === best.dollars && t.minutes < best.minutes) ? t : best));
  if (cheap.dollars === quick.dollars) return `${NAMES[quick.kind]} is the quickest, and ${priced.length === totals.length ? "no other option is cheaper" : "we don't know what every option costs"}.`;
  const saved = (quick.dollars - cheap.dollars).toFixed(2);
  const longer = sayMinutes(cheap.minutes - quick.minutes);
  return `${NAMES[cheap.kind]} saves ${quick.orMore ? "at least" : "about"} $${saved} and takes about ${longer} longer than ${NAMES[quick.kind].toLowerCase()}.`;
}
