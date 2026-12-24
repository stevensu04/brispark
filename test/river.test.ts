import { describe, expect, it } from "vitest";
import sample from "./fixtures/osm-river.json" with { type: "json" };
import { buildRiver, type OsmWay } from "../pipeline/river.ts";
import type { Point } from "../src/domain/geo.ts";
import { LONGEST_WALK, walkMetres, walkMinutes } from "../src/domain/walk.ts";

const river = buildRiver(sample.elements as unknown as OsmWay[]);
const names = new Set(river.bridges.map((bridge) => bridge.name));
const walk = (a: Point, b: Point) => walkMetres(river, a, b);

const ALICE_ST: Point = [-27.4727, 153.03];
const SOUTH_BANK: Point = [-27.4776, 153.0215];
const NEW_FARM: Point = [-27.4682, 153.0425];
const KANGAROO_POINT: Point = [-27.4655, 153.0355];

describe("bridges", () => {
  it("finds the ones people can walk on", () => {
    for (const name of ["Goodwill Bridge", "Kurilpa Bridge", "Neville Bonner Bridge", "Kangaroo Point Bridge", "Eleanor Schonell Bridge"]) {
      expect(names).toContain(name);
    }
  });

  it("leaves out motorways, busways and bridges that are only proposed", () => {
    for (const name of ["Pacific Motorway", "South East Busway", "Toowong to West End Green Bridge"]) expect(names).not.toContain(name);
  });
});

describe("walking distance", () => {
  it("is the usual estimate on one bank", () => {
    const metres = walk([-27.47, 153.024], [-27.4664, 153.024])!;
    expect(metres).toBeCloseTo(400.75 * 1.3, 0);
    expect(walkMinutes(metres)).toBe(7);
  });

  it("goes by way of a bridge to the other bank", () => {
    const straight = 1.3 * Math.hypot((ALICE_ST[0] - SOUTH_BANK[0]) * 111_320, (ALICE_ST[1] - SOUTH_BANK[1]) * 98_760);
    expect(walk(ALICE_ST, SOUTH_BANK)!).toBeGreaterThan(straight);
  });

  it("does not walk on water from New Farm to Kangaroo Point", () => {
    const metres = walk(NEW_FARM, KANGAROO_POINT);
    expect(metres === null || metres > LONGEST_WALK).toBe(true);
  });

  it("is the same in both directions", () => {
    expect(walk(ALICE_ST, SOUTH_BANK)).toBeCloseTo(walk(SOUTH_BANK, ALICE_ST)!, 0);
  });
});
