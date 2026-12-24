import type { ForecastDay } from "../src/domain/types.ts";
import { weekdayOf } from "../src/domain/schedule.ts";

export const HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 7 am to 10 pm starts

export interface ForecastRow {
  zone: string;
  date: string;
  hour: number;
  level: number;
}

export function parseForecastCsv(csv: string): ForecastRow[] {
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0] !== "mobile_zone,date,hour,occupancy_pred") {
    throw new Error(`Forecast columns changed: ${lines[0]}`);
  }
  const rows: ForecastRow[] = [];
  for (const line of lines.slice(1)) {
    if (!line) continue;
    const [zone, date, hour, level] = line.split(",");
    const row = { zone: zone!, date: (date ?? "").slice(0, 10), hour: Number(hour), level: Number(level) };
    const valid =
      zone && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && level !== "" && level !== undefined &&
      Number.isInteger(row.level) && row.level >= 0 && row.level <= 5 && HOURS.includes(row.hour);
    if (!valid) throw new Error(`Forecast row not understood: ${line}`);
    rows.push(row);
  }
  return rows;
}

/** Every date of the calendar quarter that contains `date`. */
function quarterOf(date: string): string[] {
  const [year, month] = date.split("-").map(Number) as [number, number];
  const first = Math.floor((month - 1) / 3) * 3;
  const days: string[] = [];
  for (let t = Date.UTC(year, first, 1); t < Date.UTC(year, first + 3, 1); t += 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

function isWholeQuarter(dates: string[]): boolean {
  if (dates.length === 0) return false;
  const have = new Set(dates);
  const want = quarterOf(dates[0]!);
  return have.size === dates.length && have.size === want.length && want.every((date) => have.has(date));
}

/** "2027-05-01" -> "2027-01-05". Days above 12 cannot be a month, so they are already right. */
export function swapDayAndMonth(date: string): string {
  const [year, month, day] = date.split("-") as [string, string, string];
  return Number(day) <= 12 ? `${year}-${day}-${month}` : date;
}

/**
 * The council's quarterly file stores days 1 to 12 with the day and month exchanged.
 * Repairing that is only safe if it can be proved, so the result must be exactly one
 * calendar quarter. If the file is already right (the council fixed it), it is left alone.
 */
export function restoreDates(stored: string[]): { mode: "as-is" | "swapped"; dates: Map<string, string> } {
  const unique = [...new Set(stored)].sort();
  if (isWholeQuarter(unique)) return { mode: "as-is", dates: new Map(unique.map((d) => [d, d])) };
  const swapped = unique.map(swapDayAndMonth);
  if (isWholeQuarter([...swapped].sort())) {
    return { mode: "swapped", dates: new Map(unique.map((d, i) => [d, swapped[i]!])) };
  }
  throw new Error(`Forecast dates are not one whole quarter, as stored or repaired (${unique.length} dates)`);
}

export function buildDays(rows: ForecastRow[], dates: ReadonlyMap<string, string>, zones: string[]): ForecastDay[] {
  const position = new Map(zones.map((zone, i) => [zone, i]));
  const grids = new Map<string, string[][]>();
  for (const row of rows) {
    const date = dates.get(row.date);
    if (date === undefined) throw new Error(`No calendar date for stored date ${row.date}`);
    let grid = grids.get(date);
    if (!grid) grids.set(date, (grid = HOURS.map(() => new Array<string>(zones.length).fill("-"))));
    const column = position.get(row.zone);
    if (column === undefined) throw new Error(`Zone ${row.zone} is not in the zone list`);
    const line = grid[row.hour - HOURS[0]!]!;
    if (line[column] !== "-") throw new Error(`Two forecasts for zone ${row.zone}, ${date}, ${row.hour}:00`);
    line[column] = String(row.level);
  }
  return [...grids]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, grid]) => ({ date, hours: HOURS, levels: grid.map((line) => line.join("")) }));
}

/** Share of zones with no charge at 11 am. Most meters rest at weekends, so this tells days apart. */
export function closedShare(day: ForecastDay): number {
  const line = day.levels[day.hours.indexOf(11)]!;
  const known = line.replaceAll("-", "");
  return [...known].filter((level) => level === "0").length / known.length;
}

/** Catches a wrong date repair: every weekend must look like a weekend, every weekday must not. */
export function checkWeekRhythm(days: ForecastDay[]): void {
  for (const day of days) {
    const weekend = [0, 6].includes(weekdayOf(day.date));
    if (closedShare(day) > 0.5 !== weekend) {
      throw new Error(`${day.date} does not look like a ${weekend ? "weekend" : "weekday"}; the dates are wrong`);
    }
  }
}
