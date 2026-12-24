import type { ForecastDay, Lot, Zone } from "../domain/types.ts";
import type { River } from "../domain/walk.ts";

export interface Manifest {
  built: string;
  forecast: { from: string; to: string; zones: string[]; source: { modified: string } };
}
export interface Council {
  manifest: Manifest;
  zones: Zone[];
  river: River;
  /** Null when the council has not published a forecast for that date. */
  day: ForecastDay | null;
}

const files = new Map<string, Promise<unknown>>();

function load<T>(file: string): Promise<T> {
  let request = files.get(file);
  if (!request) {
    request = fetch(`${import.meta.env.BASE_URL}data/${file}`).then((response) => {
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      return response.json();
    });
    files.set(file, request);
    // A failed file is forgotten, so "Try again" really tries again.
    request.catch(() => files.delete(file));
  }
  return request as Promise<T>;
}

export const loadZones = (): Promise<Zone[]> => load<Zone[]>("council/zones.json");

export const loadLots = (): Promise<Lot[]> => load<Lot[]>("osm/lots.json");

/** The routes BrisPulse had a page for when this site's data was built. */
export const loadBrisPulseRoutes = async (): Promise<ReadonlySet<string>> => new Set(await load<string[]>("brispulse/routes.json"));

export async function loadCouncil(date: string): Promise<Council> {
  const [manifest, zones, river] = await Promise.all([
    load<Manifest>("manifest.json"),
    loadZones(),
    load<River>("osm/river.json"),
  ]);
  const covered = date >= manifest.forecast.from && date <= manifest.forecast.to;
  return { manifest, zones, river, day: covered ? await load<ForecastDay>(`council/forecast/${date}.json`) : null };
}
