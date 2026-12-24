import { metresBetween, type Point } from "./geo.ts";

/** The Brisbane River, and the points where a person can walk across it. */
export interface River {
  lines: Point[][];
  bridges: { name: string; point: Point }[];
}

/** Streets are longer than straight lines. */
const STREETS = 1.3;
const METRES_A_MINUTE = 80;

/** 800 metres in a straight line, or the same walk by way of a bridge. */
export const LONGEST_WALK = 800 * STREETS;

export const walkMinutes = (metres: number): number => Math.max(1, Math.ceil(metres / METRES_A_MINUTE));

/** Which side of the line a-b the point c is on. */
const side = (a: Point, b: Point, c: Point) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));

const crosses = (a: Point, b: Point, c: Point, d: Point) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

export function timesOver(river: River, a: Point, b: Point): number {
  let times = 0;
  for (const line of river.lines) {
    for (let i = 1; i < line.length; i++) if (crosses(a, b, line[i - 1]!, line[i]!)) times++;
  }
  return times;
}

/**
 * About how far it is to walk, in metres, or null when there is no sensible way.
 *
 * A straight line ignores the river: Kangaroo Point is 600 metres from New Farm, and an
 * hour's walk away. So a trip to the other bank goes by way of a bridge people can walk on.
 */
export function walkMetres(river: River, from: Point, to: Point): number | null {
  const over = timesOver(river, from, to);
  if (over === 0) return metresBetween(from, to) * STREETS;
  // Across the river and back, around a bend. The real way follows the bank and is far longer.
  if (over > 1) return null;
  let best: number | null = null;
  for (const { point } of river.bridges) {
    // The bridge's own point is on the river's line, so stop just short of it on each bank.
    const short = (end: Point): Point => [end[0] + (point[0] - end[0]) * 0.97, end[1] + (point[1] - end[1]) * 0.97];
    if (timesOver(river, from, short(from)) > 0 || timesOver(river, to, short(to)) > 0) continue;
    const metres = (metresBetween(from, point) + metresBetween(point, to)) * STREETS;
    if (best === null || metres < best) best = metres;
  }
  return best;
}
