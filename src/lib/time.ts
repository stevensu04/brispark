import { publicHoliday } from "../domain/holidays.ts";
import { weekdayOf } from "../domain/schedule.ts";

/** Queensland has no daylight saving, so Brisbane is always 10 hours ahead of UTC. */
export function brisbaneNow(now = Date.now()): { date: string; minutes: number } {
  const local = new Date(now + 10 * 3_600_000);
  return { date: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** A moment in Brisbane, in minutes from midnight on `date`. The minutes may run into the next day. */
export const atMinutes = (date: string, minutes: number): Date => new Date(Date.parse(`${date}T00:00:00+10:00`) + minutes * 60_000);

/** The first ordinary working day after `date`: used for the example trips. */
export function nextWorkday(date: string): string {
  let next = addDays(date, 1);
  while (weekdayOf(next) % 6 === 0 || publicHoliday(next)) next = addDays(next, 1);
  return next;
}

/** 570 -> "09:30", as time inputs want it. */
export const toClock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function fromClock(text: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 570 -> "9:30 am", 720 -> "noon" */
export function sayTime(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  if (m === 0) return "midnight";
  if (m === 720) return "noon";
  const hour = Math.floor(m / 60);
  const rest = m % 60;
  return `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, "0")}` : ""} ${hour < 12 ? "am" : "pm"}`;
}

/** 75 -> "1 h 15 min", for travel times. */
export const sayMinutes = (minutes: number): string =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;

/** 90 -> "1.5 hours" */
export function sayStay(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;
  const hours = minutes / 60;
  return `${Number(hours.toFixed(2))} ${hours === 1 ? "hour" : "hours"}`;
}

export const sayPeople = (people: number): string => (people === 1 ? "1 person" : `${people} people`);

/** 240 -> "4-hour limit" */
export const sayLimit = (minutes: number): string =>
  minutes % 60 === 0 ? `${minutes / 60}-hour limit` : `${minutes}-minute limit`;

export const sayDate = (date: string): string =>
  new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(date));

export const sayMoney = (dollars: number): string => (dollars === 0 ? "Free" : `$${dollars.toFixed(2)}`);
/** Estimates, such as fuel, have no cents. */
export const sayDollars = (dollars: number): string => `$${Math.round(dollars)}`;

export const sayDistance = (metres: number): string =>
  metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;
