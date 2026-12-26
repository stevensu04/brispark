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

export interface Nearby {
  /** Zones within walking distance, whether or not they fit. */
  total: number;
  suggestions: Suggestion[];
  /** One zone for each street, closest first. */
  maybeFree: MaybeFree[];
  leftOut: Partial<Record<LeftOut, number>>;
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
  const result: Nearby = { total: 0, suggestions: [], maybeFree: [], leftOut: {} };
  const leave = (why: LeftOut) => (result.leftOut[why] = (result.leftOut[why] ?? 0) + 1);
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
      leave(check.status);
      continue;
    }
    const cost = parkingCost(zone, date, parked.from, parked.minutes);
    if (!cost) {
      leave("no-price");
      continue;
    }
    result.suggestions.push({ zone, ...nearest, walk, parked, ease: easeOf(check.level), cost });
  }
  result.maybeFree = onePerStreet(result.maybeFree.sort((a, b) => a.metres - b.metres));
  return result;
}

/** Keeps the first zone of each street, so three results are three real choices. */
function onePerStreet<T extends MaybeFree>(sorted: readonly T[]): T[] {
  const streets = new Set<string>();
  return sorted.filter(({ zone }) => {
    const street = `${zone.street}, ${zone.suburb}`;
    return !streets.has(street) && streets.add(street);
  });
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
