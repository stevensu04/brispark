import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pickJourney, pickWayBack, readJourney, type ApiItinerary } from "../src/domain/journey.ts";
import { sayRoute, sayService } from "../src/lib/words.ts";

// Real answers from Transitous for Wednesday 13 January 2027.
const real: Record<"petrie" | "airport" | "night", ApiItinerary[]> = JSON.parse(readFileSync("test/fixtures/journeys.json", "utf8"));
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
  it("prefers a direct train to one a minute quicker with a change", () => {
    // Cleveland to Fortitude Valley: both leave at 7:34 am, and the direct train gets there at 8:53, not 8:52.
    const [ride, walk] = [trips[0]!.steps[1]!, trips[0]!.steps[0]!];
    const change = { ...trips[0]!, start: 454, end: 532, steps: [walk, ride, walk, ride, walk] };
    const direct = { ...change, end: 533, steps: [walk, ride, walk] };
    expect(pickJourney([change, direct], 540)).toBe(direct);
    expect(pickWayBack([change, direct], 450)!.journey).toBe(direct);
    // Ten minutes is worth a change.
    expect(pickJourney([change, { ...direct, start: 444 }], 540)).toBe(change);
  });
  it("never picks one that arrives late", () => {
    expect(pickJourney(trips, 545)!.end).toBe(544);
    expect(pickJourney(trips, 500)).toBeNull();
  });
});

describe("choosing the way back", () => {
  const trips = real.petrie.map(read);
  it("prefers an early start, but not one that is much slower", () => {
    const back = pickWayBack(trips, 480)!;
    expect(back.journey.start).toBe(484); // 8:04 am
    expect(back.later.every((start, i, all) => start > (all[i - 1] ?? 484))).toBe(true);
    const slow = { ...trips[0]!, end: trips[0]!.end + 40 };
    expect(pickWayBack([slow, trips[1]!], 480)!.journey).toBe(trips[1]);
  });
  it("never picks one that has left", () => {
    expect(pickWayBack(trips, 485)!.journey.start).toBeGreaterThanOrEqual(485);
    expect(pickWayBack(trips, 1200)).toBeNull();
  });
  it("shows the first morning trip when nothing runs at night", () => {
    // A real answer: from Fortitude Valley to Kallangur after 10 pm on Friday 15 January 2027.
    const night = real.night.map((itinerary) => readJourney(itinerary, "2027-01-15", "Fortitude Valley", "Kallangur"));
    const back = pickWayBack(night, 1320)!;
    expect(back.journey.start).toBe(1440 + 374); // 6:14 am on Saturday
    expect(back.later).toEqual([1440 + 404, 1440 + 434]);
  });
  it("has nothing later to catch when walking all the way", () => {
    const walk = { ...trips[0]!, start: 480, end: 493, steps: trips[0]!.steps.slice(0, 1) };
    expect(pickWayBack([walk], 480)).toEqual({ journey: walk, later: [] });
  });
});
