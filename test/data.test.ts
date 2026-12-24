import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { stayTouches, weekdayOf } from "../src/domain/schedule.ts";
import type { ForecastDay, Lot, Zone } from "../src/domain/types.ts";

/** Checks the files the site will really serve, not samples. */
const read = <T>(file: string) => JSON.parse(readFileSync(`public/data/${file}`, "utf8")) as T;
const { forecast } = read<{ forecast: { from: string; to: string; zones: string[] } }>("manifest.json");
const zones = read<Zone[]>("council/zones.json");
const dates: string[] = [];
for (let t = Date.parse(forecast.from); t <= Date.parse(forecast.to); t += 86_400_000) dates.push(new Date(t).toISOString().slice(0, 10));
const days = dates.map((date) => read<ForecastDay>(`council/forecast/${date}.json`));

it("has every date, each with one digit per zone and hour", () => {
  for (const [i, day] of days.entries()) {
    expect(day.date).toBe(dates[i]);
    expect(day.levels).toHaveLength(day.hours.length);
    for (const line of day.levels) expect(line).toMatch(new RegExp(`^[0-5-]{${forecast.zones.length}}$`));
  }
});

it("agrees with the council about when each zone is open, except the hour charging stops", () => {
  const usable = zones.filter((zone) => zone.issues.length === 0).map((zone) => ({ zone, column: forecast.zones.indexOf(zone.id) }));
  let compared = 0;
  const surprises: string[] = [];
  for (const day of days) {
    const weekday = weekdayOf(day.date);
    for (const [i, hour] of day.hours.entries()) {
      for (const { zone, column } of usable) {
        const digit = day.levels[i]![column]!;
        if (digit === "-") continue;
        compared++;
        const start = hour * 60;
        const open = stayTouches(zone.paidHours!, weekday, start, 60) && !stayTouches(zone.restrictions.windows, weekday, start, 60);
        const openBefore = stayTouches(zone.paidHours!, weekday, start - 60, 60) && !stayTouches(zone.restrictions.windows, weekday, start - 60, 60);
        const closingHour = !open && openBefore && digit !== "0";
        if (open !== (digit !== "0") && !closingHour) surprises.push(`${zone.id} ${day.date} ${hour}:00 is ${digit}`);
      }
    }
  }
  // The forecast gets shorter every day until the next quarter arrives, so this is an average.
  expect(compared / days.length / usable.length).toBeGreaterThan(10);
  expect(surprises).toEqual([]);
});

it("has park & ride sites inside South East Queensland, with unique ids", () => {
  const lots = read<Lot[]>("osm/lots.json");
  expect(new Set(lots.map((lot) => lot.id)).size).toBe(lots.length);
  for (const [lat, lon] of lots.flatMap((lot) => lot.points)) {
    expect(lat).toBeGreaterThan(-28.25);
    expect(lat).toBeLessThan(-26.35);
    expect(lon).toBeGreaterThan(152.55);
    expect(lon).toBeLessThan(153.6);
  }
});
