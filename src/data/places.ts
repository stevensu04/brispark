import { inSouthEastQueensland } from "../domain/geo.ts";
import { meterStreets, pickPlaces, type Place } from "../domain/places.ts";
import { loadZones } from "./council.ts";
import { API } from "./routing.ts";

/** What we read of a match. Areas run from the country (level 2) through the council (6) to the suburb (9 or more). */
export interface Match {
  type: string;
  name: string;
  lat: number;
  lon: number;
  category?: string;
  modes?: string[];
  areas: { name: string; adminLevel: number }[];
}

/** Bus stops have the names of the streets and centres people look for, and would crowd them out of a short list. */
const onlyBuses = ({ type, modes }: Match): boolean => type === "STOP" && (modes ?? []).every((mode) => mode === "BUS" || mode === "COACH");

/** The matches someone could travel to, in the words the list shows. */
export function readMatches(matches: Match[]): Place[] {
  return matches
    .filter((match) => !onlyBuses(match) && !match.category?.startsWith("helipad"))
    .map(({ name, lat, lon, areas }): Place => {
      const suburb = areas.findLast((a) => a.adminLevel >= 9)?.name;
      const council = areas.find((a) => a.adminLevel === 6)?.name;
      return { name, detail: [suburb, council].filter((area) => area && area !== name).join(", "), point: [lat, lon] };
    })
    .filter((place) => place.name !== "" && inSouthEastQueensland(place.point));
}

/** Searches OpenStreetMap and station names through Transitous, a shared free service: callers must debounce. */
async function ask(text: string, signal: AbortSignal): Promise<Place[]> {
  // It searches the whole world. A bias of 5 leans it towards Brisbane; at 10, Ipswich and Robina start to drop out.
  const params = new URLSearchParams({ text, language: "en", place: "-27.4698,153.0251", placeBias: "5" });
  const response = await fetch(`${API}/v1/geocode?${params}`, { signal });
  if (!response.ok) throw new Error(`Place search: HTTP ${response.status}`);
  return readMatches((await response.json()) as Match[]);
}

/** Looks in our own street names too, so the common places are found even when the service is down. */
export async function searchPlaces(text: string, signal: AbortSignal): Promise<Place[]> {
  const streets = loadZones().then(meterStreets, () => []);
  // The service finds nothing for two letters, such as "UQ".
  const [found] = await Promise.allSettled([text.length < 3 ? [] : ask(text, signal)]);
  const places = pickPlaces(text, found.status === "fulfilled" ? found.value : [], await streets);
  if (found.status === "rejected" && places.length === 0) throw found.reason;
  return places;
}
