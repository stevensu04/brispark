import type { NoParking } from "../data/useComparison.ts";
import type { Journey, Step } from "../domain/journey.ts";
import type { Cost } from "../domain/cost.ts";
import { rideMinutes, type Ride } from "../domain/options.ts";
import type { Parked } from "../domain/parking.ts";
import type { Lot } from "../domain/types.ts";
import type { Trip } from "./trip.ts";
import { brisbaneNow, sayMinutes, sayTime } from "./time.ts";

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

/** Why a long stay can cost so little. Without it, 60 cents for two hours looks like a mistake. */
export const sayCharged = ({ minutes, until }: NonNullable<Cost["partly"]>): string =>
  until === null
    ? `The meter charges for ${sayMinutes(minutes)} of that time.`
    : `The meter stops charging at ${sayTime(until)}, so you pay for ${sayMinutes(minutes)}.`;

export const sayStreets = (n: number): string => (n === 1 ? "1 street" : `${n} streets`);

/** A time that may be after midnight: "6:14 am the next day" */
export const sayWhen = (minutes: number): string => `${sayTime(minutes)}${minutes >= 1440 ? " the next day" : ""}`;

/** The end of the stay is at night, when few services run. */
export function endsLate(trip: Trip): boolean {
  const end = (trip.arrive + trip.stay) % 1440;
  return end >= 22 * 60 || end < 5 * 60;
}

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

export const lowerFirst = (text: string) => text[0]!.toLowerCase() + text.slice(1);

/** "then train, bus 220" */
export const sayThen = (ride: Ride): string => `then ${lowerFirst(sayRoute(ride.journey))}`;

/** "Or park at Strathpine park 'n' ride, then 2 trains: 1 h 6 min" */
export const sayOther = (ride: Ride): string => `Or park at ${ride.lot.name}, ${sayThen(ride)}: ${sayMinutes(rideMinutes(ride))}`;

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

/** The same for a drive. Its length is for empty roads, so the time is the latest it could be. */
export const sayDriveLeave = (trip: Trip, leave: number): string =>
  hasPassed(trip, leave) ? sayLeave(trip, leave) : `${sayLeave(trip, leave)} if there is no traffic`;
