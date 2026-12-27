import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drivesFrom, NoTimetable, planJourneys, planJourneysAfter } from "../src/data/routing.ts";
import { readTrip, tripLink, type Trip } from "../src/lib/trip.ts";

let replies: Response[];
let asked: URL[];
beforeEach(() => {
  asked = [];
  vi.stubGlobal("fetch", async (url: string) => (asked.push(new URL(url)), replies.shift()!));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const plan = (lat: number) => planJourneys({ name: "A", point: [lat, 153] }, { name: "B", point: [-27.47, 153.02] }, "2027-01-13", 570);

describe("the trip planner", () => {
  it("asks for arrival in Brisbane time, and remembers the answer", async () => {
    replies = [Response.json({ direct: [], itineraries: [] })];
    await plan(-27.1);
    await plan(-27.1);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.searchParams.get("time")).toBe("2027-01-12T23:30:00.000Z");
    expect(asked[0]!.searchParams.get("arriveBy")).toBe("true");
  });
  it("asks for a departure when going back, also after midnight", async () => {
    replies = [Response.json({ direct: [], itineraries: [] })];
    await planJourneysAfter({ name: "B", point: [-27.47, 153.02] }, { name: "A", point: [-27.1, 153] }, "2027-01-13", 1470);
    expect(asked[0]!.searchParams.get("time")).toBe("2027-01-13T14:30:00.000Z"); // 12:30 am on the 14th
    expect(asked[0]!.searchParams.get("arriveBy")).toBe("false");
  });
  it("gives null, not zero, for a place no road reaches", async () => {
    replies = [Response.json([{ duration: 389, distance: 12_500 }, {}])];
    expect(await drivesFrom([-27.2, 153], [[-27.3, 153], [-27.4, 153.4]])).toEqual([{ minutes: 6, km: 12.5 }, null]);
    expect(asked[0]!.searchParams.get("withDistance")).toBe("true");
  });
  it("estimates the distance when the answer has none, so fuel is never free by mistake", async () => {
    replies = [Response.json([{ duration: 389 }])];
    const [drive] = await drivesFrom([-27.21, 153], [[-27.31, 153]]);
    expect(drive!.km).toBeCloseTo(13.36, 1); // 11.1 km in a straight line
  });
  it("waits and tries once more when told to slow down, then gives up", async () => {
    vi.useFakeTimers();
    replies = [new Response("", { status: 429 }), new Response("", { status: 429 }), Response.json({ direct: [], itineraries: [] })];
    const refused = expect(plan(-27.3)).rejects.toThrow("429");
    await vi.runAllTimersAsync();
    await refused;
    expect(asked).toHaveLength(2);
    // A failure is not remembered, so "Try again" can work.
    expect(await plan(-27.3)).toEqual([]);
  });
  it("tells a missing timetable from a fault", async () => {
    replies = [Response.json({ error: "query time is outside of loaded timetable window [..." }, { status: 400 })];
    await expect(plan(-27.4)).rejects.toBeInstanceOf(NoTimetable);
  });
});

describe("links with a starting point", () => {
  const trip: Trip = { name: "South Bank", to: [-27.4776, 153.0215], date: "2027-01-13", arrive: 570, stay: 180, people: 1, from: { name: "12 Example St", point: [-27.251234, 152.992788] } };
  const query = (link: string) => link.split("?")[1]!;
  it("never contain the exact starting point", () => {
    expect(readTrip(query(tripLink(trip)))!.from).toEqual({ name: "12 Example St", point: [-27.251, 152.993] });
    expect(tripLink(trip, "ride")).toMatch(/^#\/compare\/ride\?/);
    expect(tripLink(trip)).not.toContain("27.2512");
  });
  it("round a starting point typed into the address by hand", () => {
    expect(readTrip(query(tripLink(trip)).replace("-27.251", "-27.2512345"))!.from!.point[0]).toBe(-27.251);
  });
  it("still work without one, and refuse a broken one", () => {
    const { from: _, ...old } = trip;
    expect(readTrip(query(tripLink(old)))).toEqual(old);
    expect(readTrip(`${query(tripLink(old))}&from=,`)).toBeNull();
  });
});
