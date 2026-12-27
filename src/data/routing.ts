import { metresBetween, type Point } from "../domain/geo.ts";
import { readJourney, type ApiItinerary, type Journey } from "../domain/journey.ts";
import type { Drive } from "../domain/options.ts";
import { atMinutes } from "../lib/time.ts";

/**
 * Trip times from Transitous, a free service run by volunteers. Its rules are to stay light:
 * a comparison makes four requests and the way back one more, each answer is kept, and a refusal is
 * retried only once.
 * https://transitous.org/api/
 */
export const API = "https://api.transitous.org/api";

/** The date is outside the timetables the trip planner has loaded. */
export class NoTimetable extends Error {}

const answers = new Map<string, Promise<unknown>>();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(url: string, retry = true): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (response.status === 429 && retry) {
    await wait(3_000);
    return request(url, false);
  }
  if (response.status === 400 && (await response.clone().text()).includes("timetable window")) throw new NoTimetable();
  if (!response.ok) throw new Error(`Trip planner: HTTP ${response.status}`);
  return response.json();
}

function ask<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = `${API}/${path}?${new URLSearchParams(params)}`;
  let answer = answers.get(url);
  if (!answer) {
    answer = request(url);
    answers.set(url, answer);
    answer.catch(() => answers.delete(url));
  }
  return answer as Promise<T>;
}

/** The drive from one place to each of the others, without traffic. Null means no road was found. */
export async function drivesFrom(from: Point, to: readonly Point[]): Promise<(Drive | null)[]> {
  const rows = await ask<{ duration?: number; distance?: number }[]>("v1/one-to-many", {
    one: from.join(";"),
    many: to.map((point) => point.join(";")).join(","),
    mode: "CAR",
    max: "10800",
    maxMatchingDistance: "250",
    arriveBy: "false",
    withDistance: "true",
  });
  return to.map((point, i) => {
    const { duration, distance } = rows[i] ?? {};
    if (duration === undefined) return null;
    // Without a distance we use the straight line plus 20%, the middle of 47 trips we compared.
    return { minutes: Math.max(1, Math.round(duration / 60)), km: (distance ?? metresBetween(from, point) * 1.2) / 1000 };
  });
}

/** The longest walk we accept before the first service and after the last one. */
export const LONGEST_WALK_MINUTES = 20;

interface Place {
  name: string;
  point: Point;
}

/** Trips that arrive by the given time, including walking all the way if that is reasonable. */
export const planJourneys = (from: Place, to: Place, date: string, arrive: number): Promise<Journey[]> => plan(from, to, date, arrive, true);

/** Trips that leave at the given time or later. When nothing runs at night, these are the first ones the next morning. */
export const planJourneysAfter = (from: Place, to: Place, date: string, leave: number): Promise<Journey[]> => plan(from, to, date, leave, false);

async function plan(from: Place, to: Place, date: string, minutes: number, arriveBy: boolean): Promise<Journey[]> {
  const answer = await ask<{ itineraries: ApiItinerary[]; direct: ApiItinerary[] }>("v6/plan", {
    fromPlace: from.point.join(","),
    toPlace: to.point.join(","),
    time: atMinutes(date, minutes).toISOString(),
    arriveBy: String(arriveBy),
    directModes: "WALK",
    numItineraries: "3",
    // Leaves out the map lines and turn-by-turn directions, which are 95% of the answer.
    detailedLegs: "false",
    maxPreTransitTime: String(LONGEST_WALK_MINUTES * 60),
    maxPostTransitTime: String(LONGEST_WALK_MINUTES * 60),
  });
  return [...answer.direct, ...answer.itineraries].map((itinerary) => readJourney(itinerary, date, from.name, to.name));
}
