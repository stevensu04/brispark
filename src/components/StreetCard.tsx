import { ArrowUpRight, Footprints, Clock, TriangleAlert } from "lucide-react";
import type { MaybeFree, Suggestion } from "../domain/nearby.ts";
import { nextStart, weekdayOf } from "../domain/schedule.ts";
import { sayLimit, sayMoney, sayTime } from "../lib/time.ts";
import type { Trip } from "../lib/trip.ts";
import { sayCharged, sayParked } from "../lib/words.ts";
import type { Point } from "../domain/geo.ts";
import { DataTag, EaseLabel, type DataKind } from "./Labels.tsx";

/** "Hope St between Peel St & Fish Line St in South Brisbane" -> "Between Peel St and Fish Line St" */
function whereabouts(description: string): string | null {
  const match = /\bbetween (.+?) & (.+?)(?: in [^&]+)?$/i.exec(description.trim());
  if (!match) return null;
  // The council writes "End" for the end of a street.
  const [a, b] = [match[1]!, match[2]!].sort((x, y) => Number(x === "End") - Number(y === "End"));
  return `Between ${a} and ${b === "End" ? "the end of the street" : b}`;
}

/** Without a start, Google Maps begins where the person is. */
export const directionsLink = (to: Point, from?: Point): string =>
  `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", ...(from && { origin: from.join(",") }), destination: to.join(","), travelmode: "driving" })}`;

/** A ban later the same day does not touch this stay, but running late would. */
function BanWarning({ item, trip }: { item: MaybeFree; trip: Trip }) {
  const { restrictions } = item.zone;
  const leave = item.parked.from + item.parked.minutes;
  const ban = leave < 1440 ? nextStart(restrictions.windows, weekdayOf(trip.date), leave) : null;
  if (ban === null) return null;
  return (
    <p className="warning">
      <TriangleAlert size={16} aria-hidden="true" />
      <span>
        Leave before {sayTime(ban)}. {restrictions.towAway ? "Cars are towed after that." : "Parking is banned after that."}
      </span>
    </p>
  );
}

const Name = ({ item: { zone } }: { item: MaybeFree }) => {
  const between = whereabouts(zone.description);
  return (
    <div className="card-name">
      <h3>
        {zone.street}, {zone.suburb}
      </h3>
      {between && <p className="small secondary">{between}</p>}
    </div>
  );
};

const Walk = ({ item }: { item: MaybeFree }) => (
  <li>
    <Footprints size={16} aria-hidden="true" />
    About {item.walk} min walk
  </li>
);

const Spaces = ({ item: { zone } }: { item: MaybeFree }) => <li>{zone.bays === 1 ? "1 space" : `${zone.bays} spaces in total`}</li>;

const CardEnd = ({ item, kind }: { item: MaybeFree; kind: DataKind }) => (
  <div className="card-end">
    <DataTag kind={kind} />
    <a href={directionsLink(item.point)} target="_blank" rel="noreferrer">
      Directions<span className="sr-only"> to {item.zone.street} in Google Maps</span>
      <ArrowUpRight size={16} aria-hidden="true" />
    </a>
  </div>
);

/** A street whose meters do not charge during the stay. Only its signs can say that it is free. */
export function FreeCard({ number, item, trip }: { number: number; item: MaybeFree; trip: Trip }) {
  return (
    <li className="card" id={`free-${number}`} tabIndex={-1}>
      <div className="card-top">
        <span className="number" aria-hidden="true">
          F{number}
        </span>
        <Name item={item} />
        <p className="price">May be free</p>
      </div>
      <ul className="facts">
        <Walk item={item} />
        <Spaces item={item} />
      </ul>
      <BanWarning item={item} trip={trip} />
      <CardEnd item={item} kind="Location only" />
    </li>
  );
}

export function StreetCard({ number, item, trip }: { number: number; item: Suggestion; trip: Trip }) {
  const { zone, cost } = item;
  return (
    <li className="card" id={`street-${number}`} tabIndex={-1}>
      <div className="card-top">
        <span className="number" aria-hidden="true">
          {number}
        </span>
        <Name item={item} />
        <p className="price">{cost.dollars === 0 ? "Free" : `About ${sayMoney(cost.dollars)}`}</p>
      </div>
      <EaseLabel ease={item.ease} />
      <ul className="facts">
        <Walk item={item} />
        <li>
          <Clock size={16} aria-hidden="true" />
          {sayLimit(zone.maxStayMinutes!)}
        </li>
        <Spaces item={item} />
      </ul>
      <p className="small secondary">
        {cost.dollars === 0 ? "Parked" : "Price is for"} {sayParked(item.parked)}, with the walk there and back.
        {cost.partly && ` ${sayCharged(cost.partly)}`}
      </p>
      {cost.freeFifteen && <p className="small">The first 15 minutes are free, but you must still enter your number plate.</p>}
      <BanWarning item={item} trip={trip} />
      <CardEnd item={item} kind="Forecast" />
    </li>
  );
}
