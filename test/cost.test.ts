import { describe, expect, it } from "vitest";
import { parkingCost } from "../src/domain/cost.ts";
import type { Zone } from "../src/domain/types.ts";
import { parsePaidHours, parseRestrictions } from "../pipeline/meters.ts";

const at = (h: number) => h * 60;
const WED = "2027-01-13";
const FRI = "2027-01-15";
const SAT = "2027-01-16";
const zone = (over: Partial<Zone> = {}): Zone => ({
  id: "z", street: "", suburb: "", description: "", points: [], bays: 5, maxStayMinutes: 720,
  rates: { weekday: 4.5, offPeak: null }, caps: { weekday: null, weekend: null }, freeFifteen: true,
  paidHours: parsePaidHours("7AM-7PM", "MON-FRI"), restrictions: parseRestrictions("NONE"), issues: [], ...over,
});
const allWeek = zone({
  rates: { weekday: 6.85, offPeak: 3.7 },
  paidHours: parsePaidHours("7AM-7PM,7PM-10PM(MON-FRI),7AM-7PM(SAT,SUN)", "7 DAYS"),
});

describe("parkingCost", () => {
  it("prices the spec's worked example", () => {
    expect(parkingCost(zone(), WED, at(9.5), 180)).toEqual({ dollars: 13.5, freeFifteen: false });
    expect(parkingCost(zone({ rates: { weekday: 6.85, offPeak: null } }), WED, at(9.5), 180)?.dollars).toBe(20.55);
  });

  it("charges only for paid hours", () => {
    expect(parkingCost(zone(), WED, at(18), 180)?.dollars).toBe(4.5);
    expect(parkingCost(zone(), SAT, at(10), 120)?.dollars).toBe(0);
  });

  it("changes to the evening rate at 7 pm", () => {
    expect(parkingCost(allWeek, WED, at(18), 120)?.dollars).toBe(10.55);
  });

  it("uses the weekend rate on Saturday", () => {
    expect(parkingCost(allWeek, SAT, at(10), 120)?.dollars).toBe(7.4);
  });

  it("stops at the daily cap", () => {
    expect(parkingCost(zone({ caps: { weekday: 18.25, weekend: null } }), WED, at(8), 600)?.dollars).toBe(18.25);
  });

  it("applies a weekend cap only at weekends", () => {
    const capped = zone({ ...allWeek, caps: { weekday: 18.25, weekend: 14.25 } });
    expect(parkingCost(capped, SAT, at(8), 600)?.dollars).toBe(14.25);
    expect(parkingCost(capped, WED, at(8), 600)?.dollars).toBe(18.25);
  });

  it("carries a stay past midnight into the next day's prices", () => {
    const late = zone({ rates: { weekday: 6, offPeak: 3 }, paidHours: [{ days: [5], start: at(20), end: at(24) }, { days: [6], start: 0, end: at(2) }] });
    expect(parkingCost(late, FRI, at(22), at(5))?.dollars).toBe(12);
  });

  it("gives 15 free minutes only to short stays", () => {
    expect(parkingCost(zone(), WED, at(9), 15)).toEqual({ dollars: 0, freeFifteen: true });
    expect(parkingCost(zone(), WED, at(9), 30)?.dollars).toBe(2.25);
    expect(parkingCost(zone({ freeFifteen: false }), WED, at(9), 15)?.dollars).toBe(1.13);
  });

  it("does not turn a missing rate into a free one", () => {
    expect(parkingCost(zone({ paidHours: allWeek.paidHours }), WED, at(18), 120)).toBeNull();
  });
});
