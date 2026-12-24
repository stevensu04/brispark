import { expect, it } from "vitest";
import sample from "./fixtures/osm-sample.json" with { type: "json" };
import { buildLots, type OsmElement } from "../pipeline/lots.ts";

const real = sample.elements as unknown as OsmElement[];
const lot = (id: number, lat: number, tags: Record<string, string> = {}): OsmElement => ({
  type: "way", id, center: { lat, lon: 153 }, tags: { amenity: "parking", park_ride: "yes", name: "Test park 'n' ride", ...tags },
});

it("joins Petrie's five mapped car parks and keeps the count honest", () => {
  const petrie = buildLots(real).lots.filter((l) => l.name.startsWith("Petrie"));
  expect(petrie).toHaveLength(1);
  expect(petrie[0]).toMatchObject({ id: "petrie-park-n-ride", capacity: 222, capacityKnown: "some" });
  expect(petrie[0]!.points).toHaveLength(5);
});

it("leaves out set-down areas and short-stay bays", () => {
  const { lots, shortStay } = buildLots(real);
  expect(lots.some((l) => /kiss/i.test(l.name))).toBe(false);
  expect(shortStay).toBe(real.filter((e) => e.tags.maxstay || /kiss/i.test(e.tags.name ?? "")).length);
});

it("keeps places with one name but far apart as two sites", () => {
  expect(buildLots([lot(1, -27), lot(2, -27.1)]).lots.map((l) => l.id)).toEqual(["test-park-n-ride", "test-park-n-ride-2"]);
});

it("gives the same sites whatever order the map returns them in", () => {
  // 1 and 3 are 1 km apart, and only joined through 2.
  const chain = [lot(1, -27), lot(3, -27.009), lot(2, -27.0045)];
  expect(buildLots(chain).lots).toHaveLength(1);
  expect(buildLots([...chain].reverse()).lots).toEqual(buildLots(chain).lots);
});

it("names a car park after its station, or leaves it out", () => {
  const station: OsmElement = { type: "node", id: 9, lat: -27.001, lon: 153, tags: { railway: "station", name: "Taringa" } };
  const generic = lot(1, -27, { name: "Queensland Rail park 'n' ride" });
  expect(buildLots([generic, station]).lots[0]!.name).toBe("Taringa park 'n' ride");
  expect(buildLots([generic])).toMatchObject({ lots: [], unnamed: 1 });
});

it("says the capacity is unknown instead of 0", () => {
  expect(buildLots([lot(1, -27)]).lots[0]).toMatchObject({ capacity: null, capacityKnown: "none" });
});
