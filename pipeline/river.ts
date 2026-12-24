import type { Point } from "../src/domain/geo.ts";
import type { River } from "../src/domain/walk.ts";

export interface OsmWay {
  id: number;
  tags: Record<string, string>;
  geometry: { lat: number; lon: number }[];
}

const FOR_WALKING = new Set(["footway", "pedestrian", "path", "steps", "cycleway"]);

/** Bridges still being planned or built have their own `highway` values, so they fail here. */
export const canWalk = ({ tags }: OsmWay): boolean =>
  FOR_WALKING.has(tags.highway ?? "") && tags.foot !== "no" && (tags.access !== "no" || tags.foot === "designated");

function meeting(a: Point, b: Point, c: Point, d: Point): Point | null {
  const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const area = rx * sy - ry * sx;
  if (area === 0) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / area;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / area;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * rx, a[1] + t * ry] : null;
}

const round = ([lat, lon]: Point): Point => [Number(lat.toFixed(6)), Number(lon.toFixed(6))];
const shape = (way: OsmWay): Point[] => way.geometry.map((p) => [p.lat, p.lon]);

export function buildRiver(ways: OsmWay[]): River {
  const lines = ways.filter((way) => way.tags.waterway === "river").map(shape);
  const bridges: River["bridges"] = [];
  for (const way of ways.filter(canWalk)) {
    const path = shape(way);
    for (const line of lines) {
      for (let i = 1; i < path.length; i++) {
        for (let j = 1; j < line.length; j++) {
          const point = meeting(path[i - 1]!, path[i]!, line[j - 1]!, line[j]!);
          if (point) bridges.push({ name: way.tags.name ?? "", point: round(point) });
        }
      }
    }
  }
  return { lines: lines.map((line) => line.map(round)), bridges };
}
