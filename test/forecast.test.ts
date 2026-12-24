import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDays, checkWeekRhythm, HOURS, parseForecastCsv, restoreDates, swapDayAndMonth } from "../pipeline/forecast.ts";
import { fetchForecast } from "../pipeline/sources.ts";
import { weekdayOf } from "../src/domain/schedule.ts";

const datesFrom = (month: number) => {
  const days: string[] = [];
  for (let t = Date.UTC(2027, month, 1); t < Date.UTC(2027, month + 3, 1); t += 86_400_000) days.push(new Date(t).toISOString().slice(0, 10));
  return days;
};
const quarter = datesFrom(0);

describe("repairing the council's dates", () => {
  it.each([
    ["2027-05-01", "2027-01-05"],
    ["2027-01-02", "2027-02-01"],
    ["2027-12-03", "2027-03-12"],
    ["2027-01-16", "2027-01-16"],
    ["2027-02-23", "2027-02-23"],
  ])("%s is really %s", (stored, real) => expect(swapDayAndMonth(stored)).toBe(real));

  // The council's mistake, written out separately so the repair is not tested against itself.
  const asStored = (date: string) => {
    const [y, m, d] = date.split("-");
    return d! > "12" ? date : `${y}-${d}-${m}`;
  };

  it.each([0, 3, 6, 9])("restores a whole quarter starting in month index %i", (month) => {
    const real = datesFrom(month);
    const { mode, dates } = restoreDates(real.map(asStored));
    expect(mode).toBe("swapped");
    for (const date of real) expect(dates.get(asStored(date))).toBe(date);
  });

  it("leaves the file alone once the council has fixed it", () => {
    const { mode, dates } = restoreDates(quarter);
    expect(mode).toBe("as-is");
    expect(dates.get("2027-02-01")).toBe("2027-02-01");
  });

  it("refuses dates that do not make one whole quarter", () => {
    expect(() => restoreDates(quarter.map(swapDayAndMonth).slice(1))).toThrow(/not one whole quarter/);
    expect(() => restoreDates([])).toThrow();
  });
});

describe("reading the forecast", () => {
  const head = "\uFEFFmobile_zone,date,hour,occupancy_pred\n";

  it("reads rows", () => {
    expect(parseForecastCsv(`${head}4000847,2027-02-25,14,1\n`)).toEqual([
      { zone: "4000847", date: "2027-02-25", hour: 14, level: 1 },
    ]);
  });

  it.each(["4000847,2027-02-25,14,6", "4000847,2027-02-25,14,", "4000847,2027-02-25,3,1", "4000847,2027-02"])(
    "stops at a bad row: %s",
    (row) => expect(() => parseForecastCsv(head + row)).toThrow(/not understood/),
  );

  it("stops if the columns change", () => {
    expect(() => parseForecastCsv("zone,date\n")).toThrow(/columns changed/);
  });

  const row = { zone: "b", date: "x", hour: 9, level: 4 };
  const dates = new Map([["x", "2027-01-13"]]);

  it("marks a missing zone as missing, not as 0", () => {
    const [day] = buildDays([row], dates, ["a", "b"]);
    expect(day!.levels[HOURS.indexOf(9)]).toBe("-4");
    expect(day!.levels[HOURS.indexOf(10)]).toBe("--");
  });

  it("stops if a zone has two forecasts for one hour", () => {
    expect(() => buildDays([row, row], dates, ["b"])).toThrow(/Two forecasts/);
  });

  it("notices when weekends and weekdays do not line up", () => {
    const make = (date: string, open: boolean) =>
      buildDays(HOURS.map((hour) => ({ zone: "a", date, hour, level: open ? 2 : 0 })), new Map([[date, date]]), ["a"])[0]!;
    expect(weekdayOf("2027-01-16")).toBe(6);
    expect(() => checkWeekRhythm([make("2027-01-15", true), make("2027-01-16", false)])).not.toThrow();
    expect(() => checkWeekRhythm([make("2027-01-16", true)])).toThrow(/does not look like a weekend/);
  });
});

describe("downloading", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rejects a download that was cut short", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      new Response(url.includes("/exports/") ? "mobile_zone,date,hour,occupancy_pred\n4000847,2027-02-25,14,1\n" : '{"total_count":5}'),
    );
    const cache = await mkdtemp(join(tmpdir(), "parking-test-"));
    await expect(fetchForecast("test", "now", undefined, cache)).rejects.toThrow("got 4 rows, the council lists 5");
  });
});
