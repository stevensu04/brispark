import { describe, expect, it } from "vitest";
import { brisbaneNow, nextWorkday, sayLimit, sayStay, sayTime } from "../src/lib/time.ts";
import { readTrip, tripLink, type Trip } from "../src/lib/trip.ts";

describe("links and wording", () => {
  it.each([1, 4])("reads back the trip it wrote, for %i", (people) => {
    const trip: Trip = { name: "Café & Bar", to: [-27.4776, 153.0215], date: "2027-01-13", arrive: 570, stay: 180, people };
    expect(readTrip(tripLink(trip).split("?")[1]!)).toEqual(trip);
  });

  it("takes a link from before we asked how many people there are as one person", () => {
    expect(readTrip("name=A&to=-27,153&date=2027-01-13&at=09:30&stay=60")!.people).toBe(1);
  });

  it.each(["0", "6", "1.5", "two", ""])("refuses a link for this many people: %s", (people) => {
    expect(readTrip(`name=A&to=-27,153&date=2027-01-13&at=09:30&stay=60&people=${people}`)).toBeNull();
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
