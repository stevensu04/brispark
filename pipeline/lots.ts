import { metresBetween, type Point } from "../src/domain/geo.ts";
import type { Lot } from "../src/domain/types.ts";

export interface OsmElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
}

/** Car parks with one name this close together are one station's park & ride. */
const SAME_SITE_METRES = 700;
const NEAREST_STATION_METRES = 600;

const pointOf = (e: OsmElement): Point => [e.lat ?? e.center!.lat, e.lon ?? e.center!.lon];
/** Mappers write this many ways, and one site must have one name. */
const plainQuotes = (text: string) => text.replace(/[‘’]/g, "'").replace(/park 'n' ride/i, "park 'n' ride");
const slug = (text: string) => text.toLowerCase().replace(/&/g, " and ").replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Set-down areas and short-stay bays are mapped as park & ride too, but nobody can leave a car there. */
function allDay(e: OsmElement): boolean {
  return !e.tags.maxstay && !/kiss/i.test(e.tags.name ?? "");
}

export interface LotReport {
  lots: Lot[];
  mapped: number;
  shortStay: number;
  unnamed: number;
}

export function buildLots(elements: OsmElement[]): LotReport {
  const stations = elements.filter((e) => (e.tags.railway === "station" || e.tags.amenity === "bus_station") && e.tags.name);
  const mapped = elements.filter((e) => e.tags.amenity === "parking" && e.tags.park_ride && e.tags.park_ride !== "no");
  const usable = mapped.filter(allDay);

  let unnamed = 0;
  const named: { name: string; point: Point; e: OsmElement }[] = [];
  for (const e of [...usable].sort((a, b) => a.id - b.id)) {
    const point = pointOf(e);
    let name = e.tags.name ? plainQuotes(e.tags.name) : null;
    // "Queensland Rail park 'n' ride" says who runs it, not where it is.
    if (name === null || /^Queensland Rail\b/i.test(name)) {
      const nearest = stations
        .map((s) => ({ name: s.tags.name!, metres: metresBetween(point, pointOf(s)) }))
        .sort((a, b) => a.metres - b.metres)[0];
      name = nearest && nearest.metres <= NEAREST_STATION_METRES
        ? `${plainQuotes(nearest.name).replace(/ (railway |train )?station$/i, "")} park 'n' ride`
        : null;
    }
    if (name === null) unnamed++;
    else named.push({ name, point, e });
  }

  // Join car parks into sites; order does not matter because sites that touch are merged.
  const sites: { name: string; members: typeof named }[] = [];
  for (const item of named) {
    const touching = sites.filter(
      (site) => site.name === item.name && site.members.some((m) => metresBetween(m.point, item.point) <= SAME_SITE_METRES),
    );
    for (const site of touching) sites.splice(sites.indexOf(site), 1);
    sites.push({ name: item.name, members: [...touching.flatMap((site) => site.members), item] });
  }

  const used = new Map<string, number>();
  const lots = sites
    .sort((a, b) => a.name.localeCompare(b.name) || a.members[0]!.e.id - b.members[0]!.e.id)
    .map(({ name, members }): Lot => {
      const counts = members.map((m) => Number(m.e.tags.capacity)).filter((n) => Number.isInteger(n) && n > 0);
      const base = slug(name);
      const seen = (used.get(base) ?? 0) + 1;
      used.set(base, seen);
      return {
        id: seen === 1 ? base : `${base}-${seen}`,
        name,
        points: members.map((m) => m.point),
        capacity: counts.length > 0 ? counts.reduce((sum, n) => sum + n, 0) : null,
        capacityKnown: counts.length === 0 ? "none" : counts.length === members.length ? "all" : "some",
        operator: members.find((m) => m.e.tags.operator)?.e.tags.operator ?? null,
      };
    });
  return { lots, mapped: mapped.length, shortStay: mapped.length - usable.length, unnamed };
}
