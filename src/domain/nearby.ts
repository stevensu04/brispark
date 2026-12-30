import { parkingCost, type Cost } from "./cost.ts";
import type { Point } from "./geo.ts";
import { checkParking, parkedFor, type Parked, type ParkingCheck } from "./parking.ts";
import type { ForecastDay, Zone } from "./types.ts";
import { LONGEST_WALK, walkMetres, walkMinutes, type River } from "./walk.ts";

export type Ease = "easy" | "tight" | "hard";

/** The council defines only 1 (low occupancy) and 5 (high). The steps between are ours. */
export const easeOf = (level: number): Ease => (level <= 2 ? "easy" : level === 3 ? "tight" : "hard");

/** A place to park whose meters do not charge during the stay. */
export interface MaybeFree {
  zone: Zone;
  /** The zone's meter with the shortest walk to the destination. */
  point: Point;
  metres: number;
  walk: number;
  parked: Parked;
}

export interface Suggestion extends MaybeFree {
  ease: Ease;
  cost: Cost;
}

export type LeftOut = Exclude<ParkingCheck["status"], "ok" | "not-charging"> | "no-price";

/** A zone within walking distance that does not suit the trip. */
export interface LeftOutZone {
  zone: Zone;
  why: LeftOut;
  parked: Parked;
}

export interface Nearby {
  /** Zones within walking distance, whether or not they fit. */
  total: number;
  suggestions: Suggestion[];
  /** One zone for each street, closest first. */
  maybeFree: MaybeFree[];
  leftOut: LeftOutZone[];
}

/** `arrive` and `stay` are at the destination. Each zone is checked for the time the car would be in it. */
export function findNearby(
  river: River,
  zones: readonly Zone[],
  zoneIds: readonly string[],
  day: ForecastDay | null,
  to: Point,
  date: string,
  arrive: number,
  stay: number,
): Nearby {
  const result: Nearby = { total: 0, suggestions: [], maybeFree: [], leftOut: [] };
  for (const zone of zones) {
    const [nearest] = zone.points
      .map((point) => ({ point, metres: walkMetres(river, to, point) ?? Infinity }))
      .sort((a, b) => a.metres - b.metres);
    if (!nearest || nearest.metres > LONGEST_WALK) continue;
    result.total++;
    const walk = walkMinutes(nearest.metres);
    const parked = parkedFor(arrive, stay, walk);
    const check = checkParking(zone, zoneIds, day, date, parked.from, parked.minutes);
    if (check.status === "not-charging") {
      result.maybeFree.push({ zone, ...nearest, walk, parked });
      continue;
    }
    if (check.status !== "ok") {
      result.leftOut.push({ zone, why: check.status, parked });
      continue;
    }
    const cost = parkingCost(zone, date, parked.from, parked.minutes);
    if (!cost) {
      result.leftOut.push({ zone, why: "no-price", parked });
      continue;
    }
    result.suggestions.push({ zone, ...nearest, walk, parked, ease: easeOf(check.level), cost });
  }
  result.maybeFree = onePerStreet(result.maybeFree.sort((a, b) => a.metres - b.metres));
  return result;
}

export const streetOf = (zone: Zone): string => `${zone.street}, ${zone.suburb}`;

/** Keeps the first zone of each street, so three results are three real choices. */
function onePerStreet<T extends { zone: Zone }>(sorted: readonly T[]): T[] {
  const streets = new Set<string>();
  return sorted.filter(({ zone }) => !streets.has(streetOf(zone)) && streets.add(streetOf(zone)));
}

/** The streets where no zone fits, each by the zone with its longest time limit. */
export function missingStreets({ suggestions, maybeFree, leftOut }: Nearby): LeftOutZone[] {
  const listed = new Set([...suggestions, ...maybeFree].map(({ zone }) => streetOf(zone)));
  const limit = ({ why, zone }: LeftOutZone) => (why === "too-long" ? zone.maxStayMinutes! : 0);
  return onePerStreet(leftOut.filter(({ zone }) => !listed.has(streetOf(zone))).sort((a, b) => limit(b) - limit(a)));
}

/** What became of the zones someone was shown for an earlier trip, where their street has gone from the list. */
export function noLongerListed(seen: readonly Zone[], nearby: Nearby): LeftOutZone[] {
  const missing = new Set(missingStreets(nearby).map(({ zone }) => streetOf(zone)));
  return seen.flatMap(({ id }) => nearby.leftOut.find(({ zone }) => zone.id === id && missing.has(streetOf(zone))) ?? []);
}

export type Order = "easiest" | "cheapest" | "closest";

const EASE_RANK: Record<Ease, number> = { easy: 0, tight: 1, hard: 2 };

/** Best first, with the best zone of each street. */
export function rank(suggestions: readonly Suggestion[], order: Order): Suggestion[] {
  const ease = (a: Suggestion, b: Suggestion) => EASE_RANK[a.ease] - EASE_RANK[b.ease];
  const cost = (a: Suggestion, b: Suggestion) => a.cost.dollars - b.cost.dollars;
  const near = (a: Suggestion, b: Suggestion) => a.metres - b.metres;
  const by = { easiest: [ease, cost, near], cheapest: [cost, ease, near], closest: [near, ease, cost] }[order];
  return onePerStreet([...suggestions].sort((a, b) => by.reduce((found, compare) => found || compare(a, b), 0)));
}
