import type { NoParking } from "../data/useComparison.ts";
import type { Journey, Step } from "../domain/journey.ts";
import type { Parked } from "../domain/parking.ts";
import type { Lot } from "../domain/types.ts";
import type { Trip } from "./trip.ts";
import { brisbaneNow, sayTime } from "./time.ts";

export const NO_PARKING: Record<NoParking, string> = {
  "no-data": "We have no parking data here yet.",
  holiday: "Public holiday. Check the signs.",
  "no-forecast": "No forecast for this date yet.",
  "nothing-fits": "No parking we know of fits this stay.",
};

export const NO_TIMES = "Trip times are unavailable right now.";
export const NO_TIMETABLE = "There is no timetable for this date yet.";

/** "9:19 am to 12:41 pm" */
export const sayParked = ({ from, minutes }: Parked): string => `${sayTime(from)} to ${sayTime(from + minutes)}`;

export function sayCapacity(lot: Lot): string {
  if (lot.capacity === null) return "Capacity unknown";
  return lot.capacityKnown === "all" ? `${lot.capacity} spaces` : `At least ${lot.capacity} spaces`;
}

/** "Bus 680", "Train towards Ipswich" */
export function sayService(step: Step): string {
  const towards = step.towards?.replace(/ station$/i, "");
  if (step.line) return `${step.vehicle} ${step.line}`;
  return towards ? `${step.vehicle} towards ${towards}` : String(step.vehicle);
}

/** "Bus 680, 2 trains", or "Walk all the way" */
export function sayRoute(journey: Journey): string {
  const rides = journey.steps.filter((step) => step.vehicle);
  if (rides.length === 0) return "Walk all the way";
  const groups: { name: string; count: number }[] = [];
  for (const step of rides) {
    const name = [step.vehicle!.toLowerCase(), step.line].filter(Boolean).join(" ");
    const last = groups.at(-1);
    if (last?.name === name) last.count++;
    else groups.push({ name, count: 1 });
  }
  const text = groups.map(({ name, count }) => (count === 1 ? name : `${count} ${name}${name === "bus" ? "es" : "s"}`)).join(", ");
  return text[0]!.toUpperCase() + text.slice(1);
}

export function hasPassed(trip: Trip, leave: number): boolean {
  const now = brisbaneNow();
  return trip.date === now.date && leave < now.minutes;
}

/** Leaving within the hour, or already on the way. */
export function leavesSoon(trip: Trip, leave: number): boolean {
  const now = brisbaneNow();
  const midnight = (Date.parse(trip.date) - Date.parse(now.date)) / 60_000;
  return midnight + leave - now.minutes <= 60 && midnight + trip.arrive > now.minutes;
}

/** When to leave, and a plain warning if it is already too late. */
export function sayLeave(trip: Trip, leave: number): string {
  const when = `Leave by ${sayTime(leave)}${leave < 0 ? " the day before" : ""}`;
  return hasPassed(trip, leave) ? `${when}, which has passed` : when;
}
