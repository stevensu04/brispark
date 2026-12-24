import { describe, expect, it } from "vitest";
import { brisbaneNow, nextWorkday, sayLimit, sayStay, sayTime } from "../src/lib/time.ts";
import { readTrip, tripLink } from "../src/lib/trip.ts";

describe("links and wording", () => {
  it("reads back the trip it wrote", () => {
    const query = tripLink({ name: "Café & Bar", to: [-27.4776, 153.0215], date: "2027-01-13", arrive: 570, stay: 180 }).split("?")[1]!;
    expect(readTrip(query)).toEqual({ name: "Café & Bar", to: [-27.4776, 153.0215], date: "2027-01-13", arrive: 570, stay: 180 });
  });

  it.each(["", "name=A&to=1&date=2027-01-13&at=09:30&stay=60", "name=A&to=-27,153&date=2027-13-45&at=09:30&stay=60", "name=A&to=-27,153&date=2027-01-13&at=25:00&stay=60", "name=A&to=-27,153&date=2027-01-13&at=09:30&stay=999999", "name=A&to=,&date=2027-01-13&at=09:30&stay=60"])(
    "refuses a broken link: %s",
    (query) => expect(readTrip(query)).toBeNull(),
  );

  it("keeps Brisbane time wherever the device is", () => {
    expect(brisbaneNow(Date.parse("2026-12-24T14:05:00Z"))).toEqual({ date: "2026-12-25", minutes: 5 });
  });

  it("skips Christmas and the weekend for example trips", () => {
    expect(nextWorkday("2026-12-24")).toBe("2026-12-29");
  });

  it("writes times and lengths the way people say them", () => {
    expect([sayTime(570), sayTime(720), sayTime(1440), sayTime(960)]).toEqual(["9:30 am", "noon", "midnight", "4 pm"]);
    expect([sayStay(15), sayStay(60), sayStay(90)]).toEqual(["15 minutes", "1 hour", "1.5 hours"]);
    expect([sayLimit(240), sayLimit(90)]).toEqual(["4-hour limit", "90-minute limit"]);
  });
});
