/** One public transport trip, read from the trip planner's answer (Transitous, MOTIS v6). */

export interface ApiLeg {
  mode: string;
  from: { name: string };
  to: { name: string };
  duration: number;
  startTime: string;
  headsign?: string;
  routeShortName?: string;
  routeId?: string;
}
export interface ApiItinerary {
  startTime: string;
  endTime: string;
  legs: ApiLeg[];
}

export type Vehicle = "Bus" | "Train" | "Tram" | "Ferry" | "Service";

export interface Step {
  /** Null means walking. */
  vehicle: Vehicle | null;
  /** "444" for a bus. Trains have only internal codes, so they are named by where they go. */
  line: string | null;
  /** Translink's own code for the route, such as "444-4". Null for walking and other companies. */
  route: string | null;
  towards: string | null;
  from: string;
  to: string;
  /** Minutes from midnight on the trip's date; negative the evening before. */
  start: number;
  minutes: number;
}

export interface Journey {
  start: number;
  end: number;
  walk: number;
  /** Dollars one way, or null when Translink's flat fare does not cover the whole trip. */
  fare: number | null;
  steps: Step[];
}

/** Translink's flat fare, transfers included. Checked 24 December 2026. */
export const FARE = 0.5;
export const FARE_SOURCE = "https://translink.com.au/tickets-and-fares/50-cent-fares";
const TRANSLINK = "au-qld-Translink-SEQ_";

const VEHICLES: [RegExp, Vehicle][] = [
  [/BUS|COACH/, "Bus"],
  [/TRAM/, "Tram"],
  [/RAIL|SUBWAY|METRO|SUBURBAN/, "Train"],
  [/FERRY/, "Ferry"],
];
const vehicleOf = (mode: string): Vehicle | null =>
  mode === "WALK" ? null : (VEHICLES.find(([pattern]) => pattern.test(mode))?.[1] ?? "Service");

const midnight = (date: string) => Date.parse(`${date}T00:00:00+10:00`);
const minutesOn = (date: string, iso: string) => Math.round((Date.parse(iso) - midnight(date)) / 60_000);

/** The trip planner calls the two ends START and END. */
const placeName = (name: string, start: string, end: string) => (name === "START" ? start : name === "END" ? end : name);

function fareOf(legs: ApiLeg[]): number | null {
  const rides = legs.filter((leg) => leg.mode !== "WALK");
  if (rides.length === 0) return 0;
  // Airtrain runs the airport line and sets its own, much higher fare.
  const airtrain = rides.some(
    (leg) => vehicleOf(leg.mode) === "Train" && [leg.from.name, leg.to.name].some((name) => /\bairport station\b/i.test(name)),
  );
  // Translink joins at most four rides into one fare.
  return !airtrain && rides.length <= 4 && rides.every((leg) => leg.routeId?.startsWith(TRANSLINK)) ? FARE : null;
}

export function readJourney(itinerary: ApiItinerary, date: string, start: string, end: string): Journey {
  const steps = itinerary.legs.map((leg): Step => {
    const vehicle = vehicleOf(leg.mode);
    return {
      vehicle,
      route: leg.routeId?.startsWith(TRANSLINK) ? leg.routeId.slice(TRANSLINK.length) : null,
      line: vehicle && vehicle !== "Train" ? leg.routeShortName || null : null,
      towards: vehicle ? leg.headsign || null : null,
      from: placeName(leg.from.name, start, end),
      to: placeName(leg.to.name, start, end),
      start: minutesOn(date, leg.startTime),
      minutes: Math.max(1, Math.round(leg.duration / 60)),
    };
  });
  return {
    start: minutesOn(date, itinerary.startTime),
    end: minutesOn(date, itinerary.endTime),
    walk: steps.reduce((sum, step) => sum + (step.vehicle ? 0 : step.minutes), 0),
    fare: fareOf(itinerary.legs),
    steps,
  };
}

/**
 * A change can go wrong, so when we choose, each one counts as this much longer, on top of its own walk and wait.
 * Studies put it at 4 to 20 minutes on a train or bus. https://research.tudelft.nl/files/187269156/1-s2.0-S1077291X24000092-main.pdf
 */
export const CHANGE_MINUTES = 5;
/** What the changes add. Without it, two changes beat a direct train that takes a minute longer. */
export const changing = (journey: Journey): number => CHANGE_MINUTES * Math.max(0, journey.steps.filter((step) => step.vehicle).length - 1);

/**
 * The best trip that arrives in time. Waiting at the destination counts for half: leaving six
 * minutes later is not worth a train that takes ten minutes longer and arrives with a minute to spare.
 */
export function pickJourney(journeys: readonly Journey[], arrive: number): Journey | null {
  const score = (j: Journey) => j.end - j.start + changing(j) + (arrive - j.end) / 2;
  return journeys.filter((j) => j.end <= arrive).reduce<Journey | null>((best, j) => (!best || score(j) < score(best) ? j : best), null);
}

export interface WayBack {
  journey: Journey;
  /** When the later trips leave, soonest first. */
  later: number[];
}

/** The best trip from `leave` onwards. As above, waiting before it starts counts for half. */
export function pickWayBack(journeys: readonly Journey[], leave: number): WayBack | null {
  const possible = journeys.filter((j) => j.start >= leave);
  const score = (j: Journey) => j.end - j.start + changing(j) + (j.start - leave) / 2;
  const journey = possible.reduce<Journey | null>((best, j) => (!best || score(j) < score(best) ? j : best), null);
  if (!journey) return null;
  // Someone who can walk the whole way has no departure to catch.
  const later = possible.filter((j) => j.start > journey.start && j.steps.some((step) => step.vehicle)).map((j) => j.start);
  return { journey, later: [...new Set(later)].sort((a, b) => a - b) };
}
