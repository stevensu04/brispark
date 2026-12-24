import { LocateFixed } from "lucide-react";
import { useState, type FormEvent } from "react";
import { inSouthEastQueensland, type Point } from "../domain/geo.ts";
import type { Place } from "../domain/places.ts";
import { brisbaneNow, fromClock, sayStay, toClock } from "../lib/time.ts";
import { roughly, tripLink, type Trip } from "../lib/trip.ts";
import { PlaceSearch } from "./PlaceSearch.tsx";

const STAYS = [15, 30, 60, 90, 120, 180, 240, 300, 360, 480, 600];

export function TripForm({ trip }: { trip?: Trip }) {
  const now = brisbaneNow();
  // Late enough that public transport can still get there.
  const soon = Math.min(Math.ceil((now.minutes + 90) / 15) * 15, 1425);
  const [place, setPlace] = useState<Place | null>(trip ? { name: trip.name, detail: "", point: trip.to } : null);
  const [from, setFrom] = useState<Place | null>(trip?.from ? { ...trip.from, detail: "" } : null);
  const [locating, setLocating] = useState(false);
  const [date, setDate] = useState(trip?.date ?? now.date);
  const [time, setTime] = useState(toClock(trip?.arrive ?? soon));
  const [stay, setStay] = useState(trip?.stay ?? 120);
  const [errors, setErrors] = useState<{ place?: string; from?: string; when?: string }>({});
  const stays = STAYS.includes(stay) ? STAYS : [...STAYS, stay].sort((a, b) => a - b);

  /** Asks for the location only when the button is pressed. */
  const locate = () => {
    const say = (message?: string) => {
      setLocating(false);
      setErrors((old) => ({ ...old, from: message }));
    };
    if (!navigator.geolocation) return say("This browser cannot share your location. Type your starting point instead.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point: Point = roughly([coords.latitude, coords.longitude]);
        if (!inSouthEastQueensland(point)) return say("You are outside South East Queensland. Type your starting point instead.");
        setFrom({ name: "My location", detail: "", point });
        say();
      },
      () => say("Your location is not available. Type your starting point instead."),
      { timeout: 10_000, maximumAge: 300_000 },
    );
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const arrive = fromClock(time);
    const found: typeof errors = {};
    if (!place) found.place = "Choose a place from the list.";
    if (!from && String(new FormData(event.currentTarget).get("from") ?? "").trim()) {
      found.from = "Choose a place from the list, or clear this box.";
    }
    if (!date || arrive === null) found.when = "Choose a date and time.";
    else if (date < now.date) found.when = "Choose today or a later date.";
    setErrors(found);
    if (place && arrive !== null && !found.when && !found.from) {
      const start = from ? { from: { name: from.name, point: from.point } } : {};
      window.location.hash = tripLink({ name: place.name, to: place.point, date, arrive, stay, ...start });
    }
  };

  return (
    <form className="trip" onSubmit={submit} noValidate aria-label="Your trip">
      <PlaceSearch name="to" label="Where to?" value={place} onChange={setPlace} error={errors.place ?? null} />
      <PlaceSearch name="from" label="From" value={from} onChange={setFrom} error={errors.from ?? null}>
        <button type="button" className="text-button" onClick={locate} disabled={locating}>
          <LocateFixed size={16} aria-hidden="true" />
          {locating ? "Finding you…" : "Use my location"}
        </button>
        <p className="small secondary">Rounded to about 100 metres. Leave empty to see parking only.</p>
      </PlaceSearch>
      <div className="field">
        <label htmlFor="trip-date">Date</label>
        <input id="trip-date" type="date" min={now.date} value={date} aria-invalid={!!errors.when} aria-describedby={errors.when ? "when-error" : undefined} onChange={(e) => setDate(e.target.value)} />
        {errors.when && (
          <p id="when-error" className="small error">
            {errors.when}
          </p>
        )}
      </div>
      <div className="field">
        <label htmlFor="trip-time">Arrive by</label>
        <input id="trip-time" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="trip-stay">Stay for</label>
        <select id="trip-stay" value={stay} onChange={(e) => setStay(Number(e.target.value))}>
          {stays.map((minutes) => (
            <option key={minutes} value={minutes}>
              {sayStay(minutes)}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="primary">
        Compare
      </button>
    </form>
  );
}
