import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { searchPlaces } from "../data/places.ts";
import { isNameOf, type Place } from "../domain/places.ts";

interface Props {
  /** The form field's name, so the form can tell an empty box from an unfinished one. */
  name: string;
  label: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
  error: string | null;
  /** Help or buttons shown under the box. */
  children?: ReactNode;
}

/** A text box with suggestions, following the ARIA combobox pattern. */
export function PlaceSearch({ name, label, value, onChange, error, children }: Props) {
  const id = useId();
  const [text, setText] = useState(value?.name ?? "");
  const [places, setPlaces] = useState<Place[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "searching" | "done" | "failed">("idle");
  const typed = useRef(false);

  // A place can also be set from outside, by "Use my location".
  useEffect(() => {
    if (!value) return;
    typed.current = false;
    setText(value.name);
    setState("idle");
  }, [value]);

  useEffect(() => {
    const query = text.trim();
    if (!typed.current || query.length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      setState("searching");
      searchPlaces(query, stop.signal)
        .then((found) => {
          setPlaces(found);
          setActive(-1);
          setState("done");
        })
        .catch(() => {
          if (!stop.signal.aborted) setState("failed");
        });
    }, 400);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [text]);

  const choose = (place: Place) => {
    setOpen(false);
    onChange(place);
  };

  /** Someone who typed a whole name and moved on meant that place, if only one has the name. */
  const leave = () => {
    setOpen(false);
    const named = typed.current && !value ? places.filter((place) => isNameOf(text, place)) : [];
    if (named.length === 1) onChange(named[0]!);
  };

  const listOpen = open && places.length > 0;
  const note =
    state === "failed"
      ? "Place search is unavailable right now. Try again soon, or use an example trip."
      : state === "done" && places.length === 0
        ? "No match in South East Queensland. Try a street, suburb or landmark."
        : null;
  // With the search down there is no list to choose from, and the note above says so.
  const shownError = state === "failed" ? null : error;

  return (
    <div className="field place">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        placeholder="A place or address"
        aria-expanded={listOpen}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={listOpen && active >= 0 ? `${id}-${active}` : undefined}
        aria-invalid={error !== null}
        aria-describedby={shownError ? `${id}-error` : undefined}
        value={text}
        onChange={(event) => {
          typed.current = true;
          setText(event.target.value);
          setOpen(true);
          if (event.target.value.trim().length < 2) {
            setPlaces([]);
            setState("idle");
          }
          if (value) onChange(null);
        }}
        onFocus={() => setOpen(true)}
        onBlur={leave}
        onKeyDown={(event) => {
          if (!listOpen) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((active + step + places.length) % places.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            choose(places[Math.max(active, 0)]!);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      <ul id={`${id}-list`} role="listbox" aria-label="Places" className="options" hidden={!listOpen}>
        {places.map((place, i) => (
          <li
            key={`${place.name}${place.detail}`}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            // Keeps the focus in the text box, so its blur does not close the list first.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(place)}
          >
            <span>{place.name}</span>
            <span className="small secondary">{place.detail}</span>
          </li>
        ))}
      </ul>
      <p className="small secondary" role="status">
        {note}
      </p>
      {shownError && (
        <p id={`${id}-error`} className="small error">
          {shownError}
        </p>
      )}
      {children}
    </div>
  );
}
