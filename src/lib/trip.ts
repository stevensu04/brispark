import type { Point } from "../domain/geo.ts";
import { fromClock, toClock } from "./time.ts";

export interface Origin {
  name: string;
  point: Point;
}

export interface Trip {
  name: string;
  to: Point;
  date: string;
  arrive: number;
  stay: number;
  /** Everyone who pays a fare, in one car. */
  people: number;
  /** Without a starting point there is nothing to compare, only parking to show. */
  from?: Origin;
}
export type TripFrom = Trip & { from: Origin };

/** One average car has five seats. */
export const MOST_PEOPLE = 5;

/** The pages of one trip: the comparison itself, and the details of each option. */
export const OPTIONS = ["park", "ride", "transit"] as const;
export type Option = (typeof OPTIONS)[number];

/** Three decimals is about 100 metres, so a home address never leaves the browser exactly. */
export const roughly = ([lat, lon]: Point): Point => [Number(lat.toFixed(3)), Number(lon.toFixed(3))];

/**
 * The trip lives after the "#", which browsers never send to a server, so a shared link
 * works without the website's host learning where anyone is going.
 */
export function tripLink(trip: Trip, option?: Option): string {
  const params = new URLSearchParams({
    name: trip.name,
    to: trip.to.map((n) => n.toFixed(5)).join(","),
    date: trip.date,
    at: toClock(trip.arrive),
    stay: String(trip.stay),
  });
  if (trip.people > 1) params.set("people", String(trip.people));
  if (trip.from) {
    params.set("from", roughly(trip.from.point).join(","));
    params.set("start", trip.from.name);
  }
  return `#/compare${option ? `/${option}` : ""}?${params}`;
}

function readPoint(text: string): Point | null {
  // Number("") is 0, so an empty part must be refused before it becomes a place in the ocean.
  const parts = text.split(",").map((part) => (part.trim() ? Number(part) : NaN));
  return parts.length === 2 && parts.every(Number.isFinite) ? (parts as unknown as Point) : null;
}
const readName = (text: string | null) => (text ?? "").trim().slice(0, 120);

/** Links can be edited or cut short, so anything that is not a sensible trip gives null. */
export function readTrip(query: string): Trip | null {
  const params = new URLSearchParams(query);
  const to = readPoint(params.get("to") ?? "");
  const date = params.get("date") ?? "";
  const arrive = fromClock(params.get("at") ?? "");
  const stay = Number(params.get("stay"));
  const people = Number(params.get("people") ?? 1);
  const name = readName(params.get("name"));
  const realDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date));
  if (!name || !to || !realDate || arrive === null) return null;
  if (!Number.isInteger(stay) || stay < 5 || stay > 1440) return null;
  if (!Number.isInteger(people) || people < 1 || people > MOST_PEOPLE) return null;
  const trip: Trip = { name, to, date, arrive, stay, people };
  if (!params.has("from")) return trip;
  const from = readPoint(params.get("from")!);
  return from && { ...trip, from: { name: readName(params.get("start")) || "your starting point", point: roughly(from) } };
}
