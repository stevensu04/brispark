import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHECKED_SITES } from "../src/domain/checked.ts";
import { metresBetween, type Point } from "../src/domain/geo.ts";
import { badges, headline, lotsToTry, parkMinutes, parkTarget, rideFrom, rideMinutes, shortlist, type Total } from "../src/domain/options.ts";
import type { MaybeFree } from "../src/domain/nearby.ts";
import type { Lot } from "../src/domain/types.ts";
import { endsLate, sayCharged, sayDriveLeave, sayLeave, sayWhen } from "../src/lib/words.ts";

const lots: Lot[] = JSON.parse(readFileSync("test/fixtures/site-data/osm/lots.json", "utf8"));
const kallangur: Point = [-27.251, 152.993];
const southBank: Point = [-27.4776, 153.0215];

describe("choosing park & ride sites", () => {
  const near = lotsToTry(lots, kallangur, southBank);
  it("tries sites nearer than the destination, nearest first, in one request", () => {
    expect(near.length).toBeGreaterThan(10);
    expect(near.length).toBeLessThanOrEqual(40);
    expect(near[0]!.name).toMatch(/Kallangur|Petrie|Murrumba/);
  });
  it("leaves out the second half of the drive, and sites no road reaches", () => {
    const drives = near.map((_, i) => (i === 0 ? null : i < 4 ? 10 : 20));
    const chosen = shortlist(near, drives, 30, southBank);
    expect(chosen).toHaveLength(2);
    for (const { lot, drive } of chosen) {
      expect(drive).toBe(10);
      expect(near.indexOf(lot)).toBeGreaterThan(0);
    }
  });
  it("prefers the site that gets closer for the same drive", () => {
    const [first, second] = shortlist(near, near.map(() => 10), 30, southBank);
    const left = (lot: Lot) => metresBetween(lot.points[0]!, southBank);
    expect(left(first!.lot)).toBeLessThanOrEqual(left(second!.lot) + 500);
  });
  it("has nothing to offer when every site is past halfway", () => {
    expect(shortlist(near, near.map(() => 20), 30, southBank)).toEqual([]);
  });
});

it("counts driving, parking, the ride, and nothing after arriving", () => {
  const ride = rideFrom(lots[0]!, 12, { start: 522, end: 569, walk: 11, fare: 0.5, steps: [] });
  expect(ride.leave).toBe(505); // 8:25 am: 12 minutes' drive and 5 to park before 8:42
  expect(rideMinutes(ride)).toBe(64);
});

describe("parking to compare", () => {
  const uq = { ...CHECKED_SITES.find((site) => site.id === "uq-st-lucia")!, metres: 0 };
  it("shows both prices when students and visitors pay differently", () => {
    const target = parkTarget([], [uq], [], { date: "2027-01-13", arrive: 540, stay: 480 })!;
    expect(target).toMatchObject({ detail: "Blue zone", dollars: 6.15, walk: 10, walkVaries: true, parked: { from: 530, minutes: 500 }, ease: null, kind: "Checked" });
    expect(target.prices.map((p) => p.dollars)).toEqual([6.15, 11]);
    expect(parkMinutes(target, 27)).toBe(42);
  });
  it("counts the walk from Toowong Village against its free 3 hours", () => {
    const village = CHECKED_SITES.find((site) => site.id === "toowong-village")!;
    const price = (metres: number) => parkTarget([], [{ ...village, metres }], [], { date: "2027-01-13", arrive: 540, stay: 180 })!.dollars;
    expect([price(0), price(700)]).toEqual([0, 4]);
  });
  it("offers nothing when the price is not published", () => {
    expect(parkTarget([], [uq], [], { date: "2027-01-26", arrive: 540, stay: 480 })).toBeNull();
  });
});

describe("parking that may be free", () => {
  const street = { zone: { street: "Grey St", suburb: "South Brisbane" }, point: southBank, metres: 300, walk: 5, parked: { from: 595, minutes: 250 } } as unknown as MaybeFree;
  const trip = { date: "2027-01-03", arrive: 600, stay: 240 };
  it("is offered without a price when nothing else fits", () => {
    expect(parkTarget([], [], [street], trip)).toMatchObject({ name: "Grey St, South Brisbane", dollars: null, walk: 5, ease: null, kind: "Location only", maybeFree: 1 });
    expect(parkTarget([], [], [], trip)).toBeNull();
  });
  it("does not replace a place whose price is known", () => {
    const uq = { ...CHECKED_SITES.find((site) => site.id === "uq-st-lucia")!, metres: 0 };
    expect(parkTarget([], [uq], [street], trip)).toMatchObject({ name: "UQ St Lucia campus", dollars: 0, maybeFree: 1 });
  });
});

describe("the summary", () => {
  const total = (kind: Total["kind"], minutes: number, dollars: number | null): Total => ({ kind, minutes, dollars });
  const usual = [total("park", 43, 10.35), total("ride", 64, 1), total("transit", 73, 1)];

  it("tags the fastest and cheapest, including a tie", () => {
    expect(badges(usual, true)).toEqual({ park: ["Fastest"], ride: ["Cheapest"], transit: ["Cheapest"] });
  });
  it("says what the choice costs in time and money", () => {
    expect(headline(usual, true)).toBe("Park & ride saves about $9.35 and takes about 21 min longer than parking nearby.");
  });
  it("says at least when some drivers would pay more", () => {
    expect(headline([{ ...usual[0]!, orMore: true }, usual[1]!], true)).toMatch(/saves at least \$9\.35/);
  });
  it("writes long differences in hours", () => {
    expect(headline([total("park", 30, 10), total("transit", 100, 1)], true)).toMatch(/takes about 1 h 10 min longer/);
  });
  it("does not call anything cheapest when a price is unknown", () => {
    expect(badges([total("park", 30, 10), total("transit", 40, null)], true)).toEqual({ park: ["Fastest"], ride: [], transit: [] });
    expect(headline([total("park", 50, 10), total("transit", 40, null)], true)).toMatch(/we don't know what it costs/);
  });
  it("says so when the quickest is also the cheapest", () => {
    expect(headline([total("park", 20, 0), total("transit", 40, 1)], true)).toBe("Parking nearby is the quickest, and no other option is cheaper.");
  });
  it("does not claim that nothing is cheaper when a price is unknown", () => {
    expect(headline([total("park", 50, null), total("transit", 40, 1)], true)).toBe("Public transport is the quickest, and we don't know what every option costs.");
  });
  it("tags nothing, and says so, when an option is missing its time or price", () => {
    expect(badges(usual.slice(1), false)).toEqual({ park: [], ride: [], transit: [] });
    expect(headline(usual.slice(1), false)).toBe("Of the options we can compare, park & ride is the quickest, and no other option is cheaper.");
  });
  it("does not compare one option with nothing", () => {
    expect(headline([usual[0]!], true)).toBeNull();
    expect(badges([usual[0]!], true).park).toEqual([]);
  });
});

describe("when to leave", () => {
  afterEach(() => void vi.useRealTimers());
  const trip = { name: "A", to: southBank, date: "2026-12-24", arrive: 720, stay: 60 };
  it("says if it is already too late today", () => {
    vi.useFakeTimers({ now: new Date("2026-12-24T01:00:00Z") }); // 11 am in Brisbane
    expect(sayLeave(trip, 650)).toBe("Leave by 10:50 am, which has passed");
    expect(sayLeave(trip, 670)).toBe("Leave by 11:10 am");
    expect(sayLeave({ ...trip, date: "2026-12-25" }, -10)).toBe("Leave by 11:50 pm the day before");
    expect(sayDriveLeave(trip, 650)).toBe("Leave by 10:50 am, which has passed");
    expect(sayDriveLeave(trip, 670)).toBe("Leave by 11:10 am if there is no traffic");
  });
  it("knows a late end, also when the whole trip is at night", () => {
    const ends = (arrive: number, stay: number) => endsLate({ ...trip, arrive, stay });
    expect([ends(1140, 179), ends(1140, 180), ends(1380, 180), ends(60, 120), ends(300, 60)]).toEqual([false, true, true, true, false]);
  });
  it("says what the meter charges for, and which day it is", () => {
    expect(sayCharged({ minutes: 8, until: 1020 })).toBe("The meter stops charging at 5 pm, so you pay for 8 min.");
    expect(sayCharged({ minutes: 120, until: null })).toBe("The meter charges for 2 h of that time.");
    expect([sayWhen(1320), sayWhen(1440 + 374)]).toEqual(["10 pm", "6:14 am the next day"]);
  });
});
