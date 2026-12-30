import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHECKED_SITES, checkedNear, mayBeOutOfDate, siteWalk } from "../src/domain/checked.ts";
import { findNearby, missingStreets, noLongerListed, rank, type Nearby, type Suggestion } from "../src/domain/nearby.ts";
import { parkedFor } from "../src/domain/parking.ts";
import type { ForecastDay, Zone } from "../src/domain/types.ts";
import type { River } from "../src/domain/walk.ts";
import { parsePaidHours, parseRestrictions } from "../pipeline/meters.ts";

const DRY: River = { lines: [], bridges: [] };
const WED = "2027-01-13";
const at = (h: number) => h * 60;
const zone = (id: string, metres: number, over: Partial<Zone> = {}): Zone => ({
  id, street: `Street ${id}`, suburb: "Test", description: "", points: [[-27 + metres / 111_320, 153]], bays: 5,
  maxStayMinutes: 240, rates: { weekday: 4, offPeak: null }, caps: { weekday: null, weekend: null }, freeFifteen: true,
  paidHours: parsePaidHours("7AM-7PM", "MON-FRI"), restrictions: parseRestrictions("NONE"), issues: [], ...over,
});
const find = (zones: Zone[], digits: string, date = WED) => {
  const day: ForecastDay = { date: WED, hours: Array.from({ length: 16 }, (_, i) => i + 7), levels: new Array(16).fill(digits) };
  return findNearby(DRY, zones, zones.map((z) => z.id), day, [-27, 153], date, at(9.5), 180);
};
const ids = (list: Suggestion[]) => list.map((s) => s.zone.id);
const whys = ({ leftOut }: Nearby) => Object.fromEntries(leftOut.map(({ zone, why }) => [zone.id, why]));

describe("findNearby", () => {
  it("looks 800 metres around the destination, and measures from the nearest meter", () => {
    const wide = zone("c", 900, { points: [[-27.05, 153], [-27 + 300 / 111_320, 153]] });
    const result = find([zone("a", 790), zone("b", 810), wide], "111");
    expect(ids(result.suggestions)).toEqual(["a", "c"]);
    expect(result.suggestions[1]!.metres).toBeCloseTo(390, 0);
    expect(result.total).toBe(2);
  });

  it("says why each zone was left out", () => {
    const result = find(
      [
        zone("a", 10),
        zone("b", 20, { maxStayMinutes: 120 }),
        zone("c", 30, { restrictions: parseRestrictions("CLEARWAY 11AM-2PM MON-FRI TOWAWAY") }),
        zone("d", 40),
        zone("e", 50, { issues: ["no-rate"] }),
      ],
      "111-1",
    );
    expect(ids(result.suggestions)).toEqual(["a"]);
    expect(whys(result)).toEqual({ b: "too-long", c: "banned", d: "no-forecast", e: "unusable" });
  });

  it("keeps the streets that do not charge during the stay apart, closest first, once each", () => {
    const off = (id: string, metres: number, street: string) => zone(id, metres, { street, paidHours: parsePaidHours("7AM-9AM", "MON-FRI") });
    const result = find([off("a", 300, "Far St"), off("b", 100, "Near St"), off("c", 200, "Near St"), zone("d", 50)], "1111");
    expect(result.maybeFree.map((item) => item.zone.id)).toEqual(["b", "a"]);
    expect(ids(result.suggestions)).toEqual(["d"]);
    expect(result).toMatchObject({ total: 4, leftOut: [] });
  });

  it("suggests nothing on a public holiday", () => {
    const result = find([zone("a", 10)], "1", "2027-01-26");
    expect(result).toMatchObject({ suggestions: [], maybeFree: [] });
    expect(whys(result)).toEqual({ a: "public-holiday" });
  });
});

describe("streets that are not listed", () => {
  const short = (id: string, metres: number, street: string, hours: number) => zone(id, metres, { street, maxStayMinutes: hours * 60 });
  const zones = [short("a", 10, "Dock St", 1), short("b", 20, "Dock St", 2), short("c", 30, "Peel St", 2), short("d", 40, "Peel St", 4)];

  it("names each once, with its longest limit, and not if part of it fits", () => {
    expect(missingStreets(find(zones, "1111")).map(({ zone }) => zone.id)).toEqual(["b"]);
  });
  it("explains the ones shown before, but not one with another zone that fits", () => {
    const seen = [zones[2]!, zones[0]!, zone("elsewhere", 5)];
    expect(noLongerListed(seen, find(zones, "1111"))).toMatchObject([{ zone: { id: "a" }, why: "too-long", parked: { minutes: 182 } }]);
  });
});

describe("the walk there and back", () => {
  // 660 metres is an 11 minute walk, so 3 hours from 9:30 means parked 9:19 am to 12:41 pm.
  const far = 660;

  it("is part of the time and the price", () => {
    const [found] = find([zone("a", far)], "1").suggestions;
    expect(found).toMatchObject({ walk: 11, parked: { from: 559, minutes: 202 } });
    expect(found!.cost.dollars).toBe(13.47); // 3 h 22 min at $4 an hour
  });

  it("rules out a 3-hour space for 3 hours away from the car", () => {
    expect(find([zone("a", far, { maxStayMinutes: 180 })], "1").leftOut).toMatchObject([{ why: "too-long", parked: { minutes: 202 } }]);
  });

  it("rules out a ban that starts, or has not ended, during a walk", () => {
    const ban = (text: string) => find([zone("a", far, { restrictions: parseRestrictions(text) })], "1");
    expect(whys(ban("CLEARWAY 12:30PM-2PM MON-FRI TOWAWAY"))).toEqual({ a: "banned" });
    expect(whys(ban("CLEARWAY 7AM-9:30AM MON-FRI TOWAWAY"))).toEqual({ a: "banned" });
    expect(ban("CLEARWAY 7AM-9AM MON-FRI TOWAWAY").suggestions).toHaveLength(1);
  });

  it("stays on the trip's date just after midnight", () => {
    expect(parkedFor(5, 60, 11)).toEqual({ from: 0, minutes: 76 });
  });
});

describe("rank", () => {
  const { suggestions } = find(
    [zone("near", 50, { rates: { weekday: 7, offPeak: null } }), zone("cheap", 700, { rates: { weekday: 2, offPeak: null } }), zone("easy", 400)],
    "351",
  );
  it("sorts three ways", () => {
    expect(ids(rank(suggestions, "easiest"))).toEqual(["easy", "near", "cheap"]);
    expect(ids(rank(suggestions, "cheapest"))).toEqual(["cheap", "easy", "near"]);
    expect(ids(rank(suggestions, "closest"))).toEqual(["near", "easy", "cheap"]);
  });

  it("keeps the best zone of each street", () => {
    const same = find([zone("a", 300, { street: "Hope St" }), zone("b", 100, { street: "Hope St" })], "11").suggestions;
    expect(ids(rank(same, "closest"))).toEqual(["b"]);
  });
});

describe("checked sites", () => {
  const uq = CHECKED_SITES.find((s) => s.id === "uq-st-lucia")!;
  const village = CHECKED_SITES.find((s) => s.id === "toowong-village")!;
  const price = (date: string, arrive: number, stay: number, label: string, who: string) =>
    uq.options(date, arrive, stay)!.find((o) => o.label === label)?.prices.find((p) => p.who === who)?.dollars;

  it("charges UQ students the daily cap for a full day", () => {
    expect(price(WED, at(9), 480, "Blue zone", "Student")).toBe(6.15);
    expect(price(WED, at(9), 480, "Red zone", "Student")).toBe(24.8);
  });

  it("raises UQ visitor prices on 11 January 2027, not before", () => {
    expect(price("2027-01-08", at(9), 480, "Blue zone", "Visitor")).toBe(8.2);
    expect(price("2027-01-11", at(9), 480, "Blue zone", "Visitor")).toBe(11);
    expect(price("2027-01-11", at(9), 480, "Blue zone", "Student")).toBe(6.15);
  });

  it("is free at UQ at weekends and after 9 pm, and silent on public holidays", () => {
    expect(price("2027-01-16", at(9), 480, "Grey zone", "Visitor")).toBe(0);
    expect(price(WED, at(20), 120, "Grey zone", "Student")).toBe(2.8);
    expect(uq.options("2027-01-26", at(9), 60)).toBeNull();
  });

  it("charges the next morning after a night at UQ", () => {
    // Wednesday 10 pm to Thursday 8 am: only 7 to 8 am is charged.
    expect(price(WED, at(22), 600, "Blue zone", "Student")).toBe(1.65);
    // Friday night into Saturday costs nothing after 9 pm.
    expect(price("2027-01-15", at(22), 600, "Blue zone", "Student")).toBe(0);
  });

  it("offers the 2-hour yellow zone only for short stays", () => {
    expect(price(WED, at(9), 120, "Yellow zone", "Visitor")).toBe(6.9);
    expect(price(WED, at(9), 121, "Yellow zone", "Visitor")).toBeUndefined();
  });

  it.each([[180, 0], [181, 4], [240, 6], [420, 40], [421, 49]])("prices %i minutes at Toowong Village at $%i", (stay, dollars) => {
    expect(village.options(WED, at(9), stay)![0]!.prices[0]!.dollars).toBe(dollars);
  });

  it("adds a walk only when the destination is somewhere else", () => {
    expect(siteWalk({ metres: 90 })).toBe(0); // 3 hours at the centre itself is still free
    expect(siteWalk({ metres: 700 })).toBe(9);
    expect(siteWalk({ metres: 90, spreadOut: true })).toBe(10);
    expect(siteWalk({ metres: 1400, spreadOut: true })).toBe(18);
  });

  it("appears only near its own place", () => {
    expect(checkedNear(DRY, [-27.4975, 153.0137]).map((s) => s.id)).toEqual(["uq-st-lucia"]);
    expect(checkedNear(DRY, [-27.485, 152.993]).map((s) => s.id)).toEqual(["toowong-village"]);
    expect(checkedNear(DRY, [-27.967, 153.414])).toEqual([]);
  });

  it("admits when a price is old", () => {
    expect(mayBeOutOfDate("2026-12-24", "2027-03-24")).toBe(false);
    expect(mayBeOutOfDate("2026-12-24", "2027-03-25")).toBe(true);
  });
});

it("prices a real morning at South Bank, with the walk there and back", () => {
  const read = <T>(file: string) => JSON.parse(readFileSync(`test/fixtures/site-data/${file}`, "utf8")) as T;
  const { forecast } = read<{ forecast: { zones: string[] } }>("manifest.json");
  const day = read<ForecastDay>("council/forecast/2027-01-13.json");
  const found = findNearby(read<River>("osm/river.json"), read<Zone[]>("council/zones.json"), forecast.zones, day, [-27.4776, 153.0215], WED, at(9.5), 180);
  const prices = found.suggestions.map((s) => `${s.zone.street} ${s.cost.dollars.toFixed(2)}`);
  expect(prices).toEqual(expect.arrayContaining(["Sexton St 11.62", "Hope St 15.15"]));
});
