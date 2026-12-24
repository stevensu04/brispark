import { ArrowUpRight, Footprints, Clock, TriangleAlert } from "lucide-react";
import type { Suggestion } from "../domain/nearby.ts";
import { nextStart, weekdayOf } from "../domain/schedule.ts";
import { sayLimit, sayMoney, sayTime } from "../lib/time.ts";
import type { Trip } from "../lib/trip.ts";
import { sayParked } from "../lib/words.ts";
import { DataTag, EaseLabel } from "./Labels.tsx";

/** "Hope St between Peel St & Fish Line St in South Brisbane" -> "Between Peel St and Fish Line St" */
function whereabouts(description: string): string | null {
  const match = /\bbetween (.+?) & (.+?)(?: in [^&]+)?$/i.exec(description.trim());
  if (!match) return null;
  // The council writes "End" for the end of a street.
  const [a, b] = [match[1]!, match[2]!].sort((x, y) => Number(x === "End") - Number(y === "End"));
  return `Between ${a} and ${b === "End" ? "the end of the street" : b}`;
}

export const directionsLink = ([lat, lon]: [number, number]): string =>
  `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: `${lat},${lon}`, travelmode: "driving" })}`;

export function StreetCard({ number, item, trip }: { number: number; item: Suggestion; trip: Trip }) {
  const { zone, cost } = item;
  const between = whereabouts(zone.description);
  // A ban later the same day does not touch this stay, but running late would.
  const leave = item.parked.from + item.parked.minutes;
  const ban = leave < 1440 ? nextStart(zone.restrictions.windows, weekdayOf(trip.date), leave) : null;
  return (
    <li className="card" id={`street-${number}`} tabIndex={-1}>
      <div className="card-top">
        <span className="number" aria-hidden="true">
          {number}
        </span>
        <div className="card-name">
          <h3>
            {zone.street}, {zone.suburb}
          </h3>
          {between && <p className="small secondary">{between}</p>}
        </div>
        <p className="price">{cost.dollars === 0 ? "Free" : `About ${sayMoney(cost.dollars)}`}</p>
      </div>
      <EaseLabel ease={item.ease} />
      <ul className="facts">
        <li>
          <Footprints size={16} aria-hidden="true" />
          About {item.walk} min walk
        </li>
        <li>
          <Clock size={16} aria-hidden="true" />
          {sayLimit(zone.maxStayMinutes!)}
        </li>
        <li>{zone.bays === 1 ? "1 space" : `${zone.bays} spaces in total`}</li>
      </ul>
      <p className="small secondary">
        {cost.dollars === 0 ? "Parked" : "Price is for"} {sayParked(item.parked)}, with the walk there and back.
      </p>
      {cost.freeFifteen && <p className="small">The first 15 minutes are free, but you must still enter your number plate.</p>}
      {ban !== null && (
        <p className="warning">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>
            Leave before {sayTime(ban)}. {zone.restrictions.towAway ? "Cars are towed after that." : "Parking is banned after that."}
          </span>
        </p>
      )}
      <div className="card-end">
        <DataTag kind="Forecast" />
        <a href={directionsLink(item.point)} target="_blank" rel="noreferrer">
          Directions<span className="sr-only"> to {zone.street} in Google Maps</span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </div>
    </li>
  );
}
