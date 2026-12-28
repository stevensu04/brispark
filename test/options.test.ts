import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHECKED_SITES } from "../src/domain/checked.ts";
import { metresBetween, type Point } from "../src/domain/geo.ts";
import type { Journey, Step } from "../src/domain/journey.ts";
import { answer, badges, fuelFor, headline, lotsToTry, parkDollars, parkMinutes, parkTarget, rankRides, rideFrom, rideMinutes, shortlist, type Total } from "../src/domain/options.ts";
import type { MaybeFree } from "../src/domain/nearby.ts";
import type { Lot } from "../src/domain/types.ts";
import { endsLate, sayCharged, sayDriveLeave, sayLeave, sayOther, sayWhen } from "../src/lib/words.ts";

const lots: Lot[] = JSON.parse(readFileSync("test/fixtures/site-data/osm/lots.json", "utf8"));
const kallangur: Point = [-27.251, 152.993];
const southBank: Point = [-27.4776, 153.0215];

const drive = (minutes: number) => ({ minutes, km: minutes });

describe("choosing park & ride sites", () => {
  const near = lotsToTry(lots, kallangur, southBank);
  it("tries sites nearer than the destination, nearest first, in one request", () => {
    expect(near.length).toBeGreaterThan(10);
    expect(near.length).toBeLessThanOrEqual(40);
    expect(near[0]!.name).toMatch(/Kallangur|Petrie|Murrumba/);
  });
  it("leaves out the second half of the drive, and sites no road reaches", () => {
    const drives = near.map((_, i) => (i === 0 ? null : drive(i < 4 ? 10 : 20)));
    const chosen = shortlist(near, drives, 30, southBank, 1);
    expect(chosen).toHaveLength(2);
    for (const { lot, ...rest } of chosen) {
      expect(rest).toEqual({ drive: 10, km: 10 });
      expect(near.indexOf(lot)).toBeGreaterThan(0);
    }
  });
  it("prefers the site that gets closer for the same drive", () => {
    const [first, second] = shortlist(near, near.map(() => drive(10)), 30, southBank, 1);
    const left = (lot: Lot) => metresBetween(lot.points[0]!, southBank);
    expect(left(first!.lot)).toBeLessThanOrEqual(left(second!.lot) + 500);
  });
  it("has nothing to offer when every site is past halfway", () => {
    expect(shortlist(near, near.map(() => drive(20)), 30, southBank, 1)).toEqual([]);
  });

  // Real drives from Kallangur, whose own trains are a few minutes away.
  const named = (name: string) => near.find((lot) => lot.name === `${name} park 'n' ride`)!;
  const real = { Petrie: [3, 2], Kallangur: [4, 2], "Bald Hills": [9, 10], Strathpine: [9, 8], Carseldine: [12, 14], "Aspley bus station": [12, 15] } as const;
  const names = Object.keys(real) as (keyof typeof real)[];
  const choose = (people: number) =>
    shortlist(names.map(named), names.map((name) => ({ minutes: real[name][0], km: real[name][1] })), 26, southBank, people).map(({ lot }) => lot.name);
  it("looks at the station near home before one that is a long drive in", () => {
    expect(choose(1)[0]).toBe("Petrie park 'n' ride");
    expect(choose(1)).not.toContain("Aspley bus station park 'n' ride");
  });
  it("does not send a family from Robina up the motorway to Pimpama", () => {
    const real = { Robina: [2, 2], Nerang: [10, 12], Helensvale: [15, 21], Coomera: [20, 29], Pimpama: [23, 33], Ormeau: [25, 37] } as const;
    const some = Object.keys(real).map((name) => lots.find((lot) => lot.name === `${name} park 'n' ride`)!);
    const chosen = shortlist(some, Object.values(real).map(([minutes, km]) => ({ minutes, km })), 53, [-27.4723, 153.0175], 3);
    expect(chosen.map(({ lot }) => lot.name)).toEqual(["Robina park 'n' ride", "Nerang park 'n' ride"]);
  });
  it("asks about two different places, not two car parks of one station", () => {
    // Phillips Lane is beside Petrie station, and Strathpine is the next station but one.
    const [a, b] = [named("Petrie"), named("Phillips Lane")];
    const far = named("Strathpine");
    expect(shortlist([a, b, far], [drive(3), drive(3), drive(9)], 26, southBank, 1).map(({ lot }) => lot)).toEqual([b, far]);
    expect(shortlist([a, b], [drive(3), drive(3)], 26, southBank, 1)).toHaveLength(2); // better than none
  });
});

describe("choosing between two park & ride trips", () => {
  const step = (vehicle: Step["vehicle"]) => ({ vehicle, line: null }) as Step;
  /** Door to door, with this many services. */
  const ride = (minutes: number, driving: number, km: number, services: number) =>
    rideFrom(
      { lot: { ...lots[0]!, name: `${minutes}` }, drive: driving, km },
      { start: 480, end: 480 + minutes - driving - 5, walk: 5, fare: 0.5, steps: Array(services).fill(step("Train")) } as Journey,
    );
  const best = (people: number, ...rides: ReturnType<typeof ride>[]) => rideMinutes(rankRides(rides, people)[0]!);
  it("does not drive 25 minutes further to save five", () => {
    expect(best(1, ride(108, 25, 37, 2), ride(113, 2, 2, 2))).toBe(113); // Robina to the museum
  });
  it("gives up a few minutes for fewer changes, but not many", () => {
    expect(best(1, ride(62, 9, 10, 3), ride(64, 9, 10, 1))).toBe(64);
    expect(best(1, ride(62, 9, 10, 3), ride(80, 9, 10, 1))).toBe(62);
  });
  it("counts everyone's time, but one car's fuel", () => {
    const rides = [ride(105, 31, 40, 1), ride(114, 17, 19, 1)]; // Caloundra to the city
    expect([best(1, ...rides), best(4, ...rides)]).toEqual([114, 105]);
  });
  it("says what the other one is", () => {
    expect(sayOther(ride(66, 9, 8, 2))).toBe("Or park at 66, then 2 trains: 1 h 6 min");
  });
});

it("counts driving, parking, the ride, and nothing after arriving", () => {
  const ride = rideFrom({ lot: lots[0]!, drive: 12, km: 10 }, { start: 522, end: 569, walk: 11, fare: 0.5, steps: [] });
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

describe("fuel", () => {
  it("is for both ways, in whole dollars, and never nothing", () => {
    expect([fuelFor(81.75), fuelFor(30), fuelFor(0.5)]).toEqual([34, 13, 1]);
  });
  it("is added to parking, also when parking may be free", () => {
    const uq = { ...CHECKED_SITES.find((site) => site.id === "uq-st-lucia")!, metres: 0 };
    const target = parkTarget([], [uq], [], { date: "2027-01-13", arrive: 540, stay: 480 })!;
    expect(parkDollars(target, 30)).toBe(19); // $6.15 and $13
    expect(parkDollars({ ...target, dollars: null }, 30)).toBe(13);
  });
});

const total = (kind: Total["kind"], minutes: number, dollars: number | null, more: Partial<Total> = {}): Total => ({ kind, minutes, dollars, ...more });
const usual = [total("park", 43, 23, { drive: 30 }), total("ride", 64, 9, { drive: 10 }), total("transit", 73, 1)];

describe("the answer", () => {
  const say = (totals: Total[], complete = true, people = 1) => {
    const said = answer(totals, complete, people);
    return said && [said.pick, `${said.what} ${said.why}`];
  };

  it("sends someone to public transport when it saves enough for the extra time", () => {
    expect(say(usual)).toEqual(["transit", "Take public transport. It saves about $22 and takes about 30 min longer each way than driving all the way."]);
  });
  it("sends someone to their car when the time is worth more than the saving", () => {
    expect(say([total("park", 35, 13), total("transit", 87, 1)])).toEqual(["park", "Drive and park nearby. It is about 52 min quicker each way than public transport, and costs about $12 more."]);
  });
  it("can choose the one in the middle, and says what park & ride is", () => {
    expect(say([total("park", 40, 40), total("ride", 55, 10), total("transit", 100, 1)])).toEqual([
      "ride",
      "Use park & ride: drive part of the way, then take public transport. It saves about $30 over driving all the way, and about 45 min each way over public transport.",
    ]);
  });
  it("counts an hour as $20, on the way there and on the way back", () => {
    const pick = (longer: number) => answer([total("park", 30, 21), total("transit", 30 + longer, 1)], true, 1)!.pick;
    expect([pick(29), pick(31)]).toEqual(["transit", "park"]);
  });
  it("counts everyone's time, so the same trip can suit a family's car and one person's train", () => {
    const [park, , transit] = usual;
    expect(say([park!, transit!], true, 1)![0]).toBe("transit");
    // Four fares there and back are $4, and four people lose the half hour.
    expect(say([park!, { ...transit!, dollars: 4 }], true, 4)).toEqual(["park", "Drive and park nearby. It is about 30 min quicker each way than public transport, and costs about $19 more."]);
  });
  it("needs no reason beyond being quickest and cheapest, also when tied", () => {
    expect(say([total("park", 20, 3), total("transit", 40, 3)])).toEqual(["park", "Drive and park nearby. No other option is quicker or cheaper."]);
  });
  it("says at least when some people would pay more, or parking may not be free", () => {
    expect(say([total("park", 43, 23, { orMore: true }), usual[2]!])![1]).toMatch(/saves at least \$22/);
    expect(say([total("park", 20, 5, { maybeFree: true }), usual[2]!])).toEqual([
      "park",
      "Drive and park nearby, if the signs say it is free. It is about 53 min quicker each way than public transport, and costs at least $4 more.",
    ]);
  });
  it("says when heavy traffic could change it", () => {
    const close = [total("park", 45, 15, { drive: 35 }), total("transit", 65, 1)];
    expect(answer(close, true, 1)).toMatchObject({ pick: "transit", traffic: null });
    expect(answer([{ ...close[0]!, dollars: 10 }, close[1]!], true, 1)).toMatchObject({
      pick: "park",
      traffic: "In heavy traffic, public transport may be the better choice. Check the traffic before you leave.",
    });
    expect(answer([total("park", 45, 10, { drive: 35 }), total("transit", 150, 1)], true, 1)!.traffic).toBeNull();
  });
  it("tells someone to walk when that is the whole trip", () => {
    expect(say([total("park", 14, 5), total("transit", 18, 0, { onFoot: true })])![1]).toBe("Walk. It saves about $5 and takes about 4 min longer each way than driving all the way.");
  });
  it("still answers when nothing else gets there in time", () => {
    expect(say([usual[0]!])![1]).toBe("Drive and park nearby. We found no public transport that arrives in time.");
  });
  it("does not guess when a time or price is missing", () => {
    expect(say(usual.slice(1), false)).toBeNull();
    expect(say([usual[0]!, total("transit", 40, null)])).toBeNull();
    expect(say([])).toBeNull();
  });
});

describe("the labels, and the sentence when there is no answer", () => {
  it("tags the fastest and cheapest, including a tie", () => {
    expect(badges(usual, true)).toEqual({ park: ["Fastest"], ride: [], transit: ["Cheapest"] });
    expect(badges([usual[0]!, total("ride", 64, 1), usual[2]!], true)).toEqual({ park: ["Fastest"], ride: ["Cheapest"], transit: ["Cheapest"] });
  });
  it("says what the choice costs in time and money", () => {
    expect(headline(usual, true)).toBe("Public transport saves about $22 and takes about 30 min longer each way than driving all the way.");
    expect(headline([total("park", 30, 10), total("transit", 100, 1)], true)).toMatch(/takes about 1 h 10 min longer each way/);
  });
  it("does not call anything cheapest when a price is unknown", () => {
    const totals = [total("park", 50, 10), total("transit", 40, null)];
    expect(badges(totals, true)).toEqual({ park: [], ride: [], transit: ["Fastest"] });
    expect(headline(totals, true)).toBe("Public transport is the quickest, but we don't know what every option costs.");
  });
  it("does not call parking cheapest when only the signs can say that it is free", () => {
    expect(badges([total("park", 20, 1, { maybeFree: true }), total("transit", 40, 2)], true)).toEqual({ park: ["Fastest"], ride: [], transit: [] });
    // Even free parking costs more than this fare.
    expect(badges([total("park", 20, 5, { maybeFree: true }), total("transit", 40, 1)], true).transit).toEqual(["Cheapest"]);
  });
  it("tags nothing, and says so, when an option is missing its time or price", () => {
    expect(badges(usual.slice(1), false)).toEqual({ park: [], ride: [], transit: [] });
    expect(headline(usual.slice(0, 2), false)).toBe("Of the options we can compare, park & ride saves about $14 and takes about 21 min longer each way than driving all the way.");
  });
  it("says that parking is what we do not know", () => {
    expect(headline(usual.slice(1), false)).toBe(
      "We don't know enough about parking there to say if you should drive. Of the other options, public transport saves about $8 and takes about 9 min longer each way than park & ride.",
    );
  });
  it("does not compare one option with nothing", () => {
    expect(headline([usual[0]!], true)).toBeNull();
    expect(badges([usual[0]!], true).park).toEqual([]);
  });
});

describe("when to leave", () => {
  afterEach(() => void vi.useRealTimers());
  const trip = { name: "A", to: southBank, date: "2026-12-24", arrive: 720, stay: 60, people: 1 };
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
