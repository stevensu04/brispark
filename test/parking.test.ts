import { describe, expect, it } from "vitest";
import { holidayDuring } from "../src/domain/holidays.ts";
import { checkParking } from "../src/domain/parking.ts";
import { stayTouches } from "../src/domain/schedule.ts";
import type { ForecastDay, Zone } from "../src/domain/types.ts";
import { parsePaidHours, parseRestrictions } from "../pipeline/meters.ts";

const WED = "2027-01-13";
const at = (h: number) => h * 60;
const zone = (over: Partial<Zone> = {}): Zone => ({
  id: "z", street: "", suburb: "", description: "", points: [], bays: 5, maxStayMinutes: 240,
  rates: { weekday: 4.5, offPeak: null }, caps: { weekday: null, weekend: null }, freeFifteen: true,
  paidHours: parsePaidHours("7AM-7PM", "MON-FRI"), restrictions: parseRestrictions("NONE"), issues: [], ...over,
});
const day: ForecastDay = { date: WED, hours: Array.from({ length: 16 }, (_, i) => i + 7), levels: new Array(16).fill("2") };
const check = (z: Zone, arrive: number, stay: number, date = WED, d: ForecastDay | null = day) => checkParking(z, ["z"], d, date, arrive, stay);
const clearway = zone({
  paidHours: parsePaidHours("9AM-4PM", "MON-FRI"),
  restrictions: parseRestrictions("CLEARWAY 7AM-9AM,4PM-7PM MON-FRI TOWAWAY"),
});

describe("checkParking", () => {
  it("gives the forecast level for a stay that fits", () => {
    expect(check(zone(), at(9.5), 180)).toEqual({ status: "ok", level: 2 });
  });

  it("never sends a car into a clearway, though the forecast shows a level at 4 pm", () => {
    expect(check(clearway, at(16), 30)).toEqual({ status: "banned", towAway: true });
  });

  it("looks at the whole stay, not only the arrival", () => {
    expect(check(clearway, at(13), 180).status).toBe("ok");
    expect(check(clearway, at(13), 181).status).toBe("banned");
  });

  it("does not use the forecast for the hour after charging stops", () => {
    expect(check(zone(), at(19), 60).status).toBe("not-charging");
  });

  it("tells a stay with no charge at all from one where charging starts later", () => {
    expect(check(zone(), at(19), at(12)).status).toBe("not-charging"); // until 7 am, when charging starts
    expect(check(zone(), at(19), at(12) + 1).status).toBe("outside-hours");
    expect(check(zone(), at(10), 240, "2027-01-16").status).toBe("not-charging"); // Saturday
  });

  it("does not call a banned street free, though its meter is off", () => {
    expect(check(clearway, at(16.5), 60).status).toBe("banned");
  });

  it("does not use the forecast on public holidays", () => {
    expect(check(zone(), at(10), 60, "2027-01-26")).toEqual({ status: "public-holiday", name: "Australia Day" });
  });

  it("knows Christmas Eve is a holiday from 6 pm", () => {
    const eve = (arrive: number, stay: number) =>
      check(zone(), arrive, stay, "2026-12-24", { ...day, date: "2026-12-24" }).status;
    expect(eve(at(16), 120)).toBe("ok");
    expect(eve(at(16), 121)).toBe("public-holiday");
  });

  it("notices a stay that runs past midnight into a holiday", () => {
    expect(holidayDuring("2026-12-31", at(22), at(2))).toBeNull();
    expect(holidayDuring("2026-12-31", at(22), at(3))).toBe("New Year's Day");
  });

  it("respects the time limit", () => {
    expect(check(zone(), at(9), 241)).toEqual({ status: "too-long", limitMinutes: 240 });
  });

  it("says when there is no forecast, and never reads one day as another", () => {
    expect(check(zone(), at(9), 60, WED, null).status).toBe("no-forecast");
    expect(check(zone(), at(9), 60, "2027-01-14").status).toBe("no-forecast");
    expect(check(zone(), at(9), 60, WED, { ...day, levels: new Array(16).fill("-") }).status).toBe("no-forecast");
  });

  it("never recommends a zone with incomplete data", () => {
    expect(check(zone({ issues: ["restriction-unknown"] }), at(9), 60).status).toBe("unusable");
  });
});

describe("stayTouches", () => {
  it("follows a stay past midnight into the next day", () => {
    const saturday = [{ days: [6 as const], start: at(1), end: at(2) }];
    expect(stayTouches(saturday, 5, at(22), at(4))).toBe(true);
    expect(stayTouches(saturday, 5, at(22), at(3))).toBe(false);
  });
});
