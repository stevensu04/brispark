import { ArrowLeft, Pencil } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { BRAND } from "../config/brand.ts";
import { inSouthEastQueensland } from "../domain/geo.ts";
import { brisbaneNow, sayDate, sayPeople, sayStay, sayTime } from "../lib/time.ts";
import { tripLink, type Option, type Trip } from "../lib/trip.ts";
import { TripForm } from "./TripForm.tsx";

interface Props {
  trip: Trip;
  title: string;
  /** Set on the details of one option. */
  option?: Option;
  children: ReactNode;
}

/** The top of every page about one trip, and the checks they share. */
export function TripPage({ trip, title, option, children }: Props) {
  const [editing, setEditing] = useState(false);
  const change = useRef<HTMLButtonElement>(null);
  // Without a starting point there is no comparison to go back to.
  const details = trip.from && option;
  const covered = inSouthEastQueensland(trip.to) && (!trip.from || inSouthEastQueensland(trip.from.point));
  return (
    <div className="stack">
      {details && (
        <a className="back" href={tripLink(trip)}>
          <ArrowLeft size={16} aria-hidden="true" />
          Compare all options
        </a>
      )}
      <div className="trip-head">
        <div>
          <h1>{title}</h1>
          <p className="secondary">
            {trip.from && `From ${trip.from.name}. `}
            {sayDate(trip.date)}, {sayTime(trip.arrive)} to {sayTime(trip.arrive + trip.stay)} <span className="nowrap">({sayStay(trip.stay)})</span>
            {/* Parking costs the same for everyone in the car. */}
            {trip.from && trip.people > 1 && <>, <span className="nowrap">{sayPeople(trip.people)}</span></>}
          </p>
        </div>
        <button ref={change} type="button" className="secondary-button" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <Pencil size={16} aria-hidden="true" />
          Change trip
        </button>
      </div>
      {editing && (
        <TripForm
          trip={trip}
          {...(details && { stayOn: details })}
          onDone={() => {
            setEditing(false);
            change.current?.focus();
          }}
        />
      )}
      {!covered ? (
        <p className="notice">{BRAND.name} covers South East Queensland. Choose places between Noosa and the Gold Coast.</p>
      ) : trip.date < brisbaneNow().date ? (
        <p className="notice">This trip is in the past. Change the date to see your options.</p>
      ) : (
        children
      )}
    </div>
  );
}
