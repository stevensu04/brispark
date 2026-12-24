import { describe, expect, it } from "vitest";
import text from "./fixtures/meter-text.json" with { type: "json" };
import { buildZones, parsePaidHours, parseRestrictions, type MeterRow } from "../pipeline/meters.ts";

const WEEK = [1, 2, 3, 4, 5];
const at = (h: number) => h * 60;

describe("paid hours", () => {
  it("uses the meter's day field when the time has no days", () => {
    expect(parsePaidHours("7AM-7PM", "MON-FRI")).toEqual([{ days: WEEK, start: at(7), end: at(19) }]);
  });

  it("gives earlier times to the days that follow them", () => {
    expect(parsePaidHours("9AM-4PM,7PM-10PM(MON-FRI),7AM-7PM(SAT,SUN)", "7 DAYS")).toEqual([
      { days: WEEK, start: at(9), end: at(16) },
      { days: WEEK, start: at(19), end: at(22) },
      { days: [0, 6], start: at(7), end: at(19) },
    ]);
  });

  it.each([
    ["7PM-10PM MON-FRI,12noon-7PM SAT & 7AM-7PM SUN", 12, 19, 6],
    ["10AM-3PM & 7-10PM M-FRI, 7AM-7PM SAT-SUN", 19, 22, 1],
  ])("reads %s", (raw, start, end, day) => {
    expect(parsePaidHours(raw, "7 DAYS")).toContainEqual(
      expect.objectContaining({ start: at(start), end: at(end), days: expect.arrayContaining([day]) }),
    );
  });

  it("reads half hours", () => {
    expect(parsePaidHours("9AM-5:30PM", "MON-FRI")).toEqual([{ days: WEEK, start: at(9), end: at(17.5) }]);
  });

  it("understands every wording in the real dataset except one, which it refuses", () => {
    const refused = text.paidHours.filter(([day, time]) => parsePaidHours(time!, day!) === null);
    expect(refused).toEqual([["7 DAYS", "7AM-7PM MON-FRI 4P SAT-SUN 7AM-7PM 12P"]]);
  });

  it("refuses text it does not fully understand", () => {
    expect(parsePaidHours("7AM-7PM EXCEPT EVENTS", "MON-FRI")).toBeNull();
    expect(parsePaidHours("7AM-7PM", null)).toBeNull();
    expect(parsePaidHours(null, "MON-FRI")).toBeNull();
  });
});

describe("restrictions", () => {
  it("reads a tow-away clearway", () => {
    expect(parseRestrictions("CLEARWAY 7AM-9AM,4PM-7PM MON-FRI TOWAWAY")).toMatchObject({
      kind: "windows",
      towAway: true,
      windows: [
        { days: WEEK, start: at(7), end: at(9) },
        { days: WEEK, start: at(16), end: at(19) },
      ],
    });
  });

  it("fills in the half of the day that is left out", () => {
    const { windows } = parseRestrictions("C/W 7-11AM,2-7PM MON-SAT TOWAWAY");
    expect(windows.map((w) => [w.start, w.end])).toEqual([[at(7), at(11)], [at(14), at(19)]]);
  });

  it("applies to every day when no days are given", () => {
    expect(parseRestrictions("7AM-9AM & 4PM-7PM NO STOPPING").windows[0]!.days).toHaveLength(7);
  });

  it("never offers bays that are for something else the rest of the time", () => {
    expect(parseRestrictions("NO STOPPING 3PM-7PM MON-FRI, LZ AOT").kind).toBe("never");
    expect(parseRestrictions("M/C PARKING ONLY").kind).toBe("never");
  });

  it("calls missing text unknown, not unrestricted", () => {
    expect(parseRestrictions(null).kind).toBe("unknown");
    expect(parseRestrictions("").kind).toBe("unknown");
  });

  it("treats only NONE and NIL as unrestricted in the real dataset", () => {
    const kinds = Map.groupBy(text.restrictions, (raw) => parseRestrictions(raw).kind);
    expect(kinds.get("none")).toEqual(["NIL", "NONE"]);
    expect(kinds.get("unknown")).toEqual([
      "30MIN FREE PARKING 6AM-10AM,3PM-5PM MON-FRI",
      "CLEARWAY 7AM-9AM,4PM-7PM M-F T'AWAY,TAXI S&S",
      "JAZZ CLUB AUTHORISED VEHICLES EXCEPTED 5:30PM-12AM",
      "NONE/SPECIAL TMP - NO STOPPING - AUTH VEHICLE EXC",
    ]);
  });
});

describe("zones", () => {
  const meter: MeterRow = {
    meter_no: "1", street: "HOPE ST", suburb: "SOUTH BRISBANE", max_stay_hrs: "4", restrictions: "NONE",
    operational_day: "MON-FRI", operational_time: "7AM-7PM", tar_zone: "Zone 1, 15 min free",
    tar_rate_weekday: 4.5, tar_rate_ah_we: null, max_cap_chg: null, loc_desc: "", veh_bays_int: 4,
    latitude: -27.47, longitude: 153.01, mobile_zone: "4000001",
  };
  const forecast = new Set(["4000001"]);

  it("joins meters that share a zone", () => {
    const [zone] = buildZones([meter, { ...meter, meter_no: "2", veh_bays_int: 6 }], forecast);
    expect(zone).toMatchObject({ street: "Hope St", bays: 10, maxStayMinutes: 240, freeFifteen: true, issues: [] });
    expect(zone!.points).toHaveLength(2);
  });

  it("keeps the strictest sign in the zone", () => {
    const [zone] = buildZones([meter, { ...meter, restrictions: "M/C PARKING ONLY" }], forecast);
    expect(zone!.issues).toEqual(["not-for-cars"]);
  });

  it("records what is missing instead of guessing", () => {
    const [zone] = buildZones([{ ...meter, tar_rate_weekday: null, veh_bays_int: 0 }], new Set());
    expect(zone!.issues).toEqual(["no-forecast", "no-rate", "no-bays"]);
  });

  it("stops if meters in one zone have different prices", () => {
    expect(() => buildZones([meter, { ...meter, tar_rate_weekday: 6.85 }], forecast)).toThrow(/disagree on tar_rate_weekday/);
  });

  it("reads separate weekday and weekend caps", () => {
    const [zone] = buildZones([{ ...meter, max_cap_chg: "18.25/14.25" }], forecast);
    expect(zone!.caps).toEqual({ weekday: 18.25, weekend: 14.25 });
  });
});
