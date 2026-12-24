import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pickJourney, readJourney, type ApiItinerary } from "../src/domain/journey.ts";
import { sayRoute, sayService } from "../src/lib/words.ts";

// Real answers from Transitous for Wednesday 13 January 2027.
const real: Record<"petrie" | "airport", ApiItinerary[]> = JSON.parse(readFileSync("test/fixtures/journeys.json", "utf8"));
const read = (itinerary: ApiItinerary) => readJourney(itinerary, "2027-01-13", "Petrie park 'n' ride", "South Bank");

describe("reading a trip", () => {
  const [first] = real.petrie.map(read);

  it("uses Brisbane time, counted from midnight", () => {
    expect([first!.start, first!.end]).toEqual([484, 544]); // 8:04 am to 9:04 am
  });
  it("adds up the walking and names both ends", () => {
    expect(first!.walk).toBe(20);
    expect(first!.steps[0]!.from).toBe("Petrie park 'n' ride");
    expect(first!.steps.at(-1)!.to).toBe("South Bank");
  });
  it("names trains by where they go, not by internal codes", () => {
    expect(first!.steps.filter((s) => s.vehicle).map(sayService)).toEqual(["Train towards Roma Street", "Train towards Boggo Road"]);
    expect(sayRoute(first!)).toBe("2 trains");
  });
  it("charges one flat fare for the whole trip", () => {
    expect(first!.fare).toBe(0.5);
  });
  it("does not claim the flat fare covers the airport train", () => {
    expect(read(real.airport[0]!).fare).toBeNull();
  });
  it("does not claim the flat fare covers another company, or more than four rides", () => {
    const leg = real.petrie[0]!.legs[1]!;
    expect(read({ ...real.petrie[0]!, legs: [{ ...leg, routeId: "au-other_1" }] }).fare).toBeNull();
    expect(read({ ...real.petrie[0]!, legs: Array(5).fill(leg) }).fare).toBeNull();
  });
  it("keeps Translink's own route codes, and no other company's", () => {
    expect(first!.steps.map((s) => s.route)).toEqual(first!.steps.map((s) => (s.vehicle ? expect.stringMatching(/^[A-Z]{4}-5$/) : null)));
    const leg = real.petrie[0]!.legs[1]!;
    expect(read({ ...real.petrie[0]!, legs: [{ ...leg, routeId: "au-other_1" }] }).steps[0]!.route).toBeNull();
  });
  it("is free to walk", () => {
    const walk = read({ ...real.petrie[0]!, legs: [real.petrie[0]!.legs[0]!] });
    expect(walk.fare).toBe(0);
    expect(sayRoute(walk)).toBe("Walk all the way");
  });
});

describe("choosing a trip", () => {
  const trips = real.petrie.map(read);
  it("prefers a later start over a much earlier arrival", () => {
    // 8:15 to 9:14, over 8:04 to 9:04 and the slower 8:21 to 9:29.
    expect(pickJourney(trips, 570)!.start).toBe(495);
  });
  it("never picks one that arrives late", () => {
    expect(pickJourney(trips, 545)!.end).toBe(544);
    expect(pickJourney(trips, 500)).toBeNull();
  });
});
