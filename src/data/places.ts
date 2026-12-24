import { inSouthEastQueensland, type Point } from "../domain/geo.ts";

export interface Place {
  name: string;
  detail: string;
  point: Point;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Partial<Record<"name" | "street" | "housenumber" | "district" | "city" | "osm_value", string>>;
}

/** Searches OpenStreetMap through Photon, a shared free service: callers must debounce. */
export async function searchPlaces(text: string, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ q: text, limit: "8", lang: "en", bbox: "152.55,-28.25,153.6,-26.35" });
  const response = await fetch(`https://photon.komoot.io/api/?${params}`, { signal });
  if (!response.ok) throw new Error(`Place search: HTTP ${response.status}`);
  const { features } = (await response.json()) as { features: PhotonFeature[] };
  const seen = new Set<string>();
  return features
    .filter((f) => f.properties.osm_value !== "bus_stop")
    .map(({ geometry, properties: p }): Place => {
      const address = [p.housenumber, p.street].filter(Boolean).join(" ");
      const name = p.name ?? address;
      const detail = [name === address ? null : address, p.district, p.city].filter(Boolean).join(", ");
      return { name, detail, point: [geometry.coordinates[1], geometry.coordinates[0]] };
    })
    .filter((place) => {
      const key = `${place.name}|${place.detail}`;
      return place.name !== "" && inSouthEastQueensland(place.point) && !seen.has(key) && seen.add(key);
    })
    .slice(0, 5);
}
