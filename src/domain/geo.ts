export type Point = [lat: number, lon: number];

/** Straight-line distance. Accurate to well under 1% across South East Queensland. */
export function metresBetween(a: Point, b: Point): number {
  const perDegree = 111_320;
  const x = (a[1] - b[1]) * perDegree * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * perDegree, x);
}

/** The area BrisPulse and this site cover: TransLink's South East Queensland network. */
export function inSouthEastQueensland([lat, lon]: Point): boolean {
  return lat > -28.25 && lat < -26.35 && lon > 152.55 && lon < 153.6;
}
