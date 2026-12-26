import { metresBetween, type Point } from "./geo.ts";
import type { Zone } from "./types.ts";

export interface Place {
  name: string;
  /** The suburb and council. */
  detail: string;
  point: Point;
}

const WRITTEN_OUT: Record<string, string> = {
  st: "street", rd: "road", ave: "avenue", av: "avenue", dr: "drive", tce: "terrace", pde: "parade", cres: "crescent", hwy: "highway", ln: "lane",
  pl: "place", mt: "mount", uni: "university", stn: "station", hosp: "hospital", qld: "queensland", ctr: "centre", center: "centre", southbank: "south bank",
};

/** The words to compare: "Mt. Coot-tha" and "mount coot tha" give the same ones, and so do "The Gabba" and "gabba". */
export const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/['’.]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "" && word !== "the")
    .flatMap((word) => (WRITTEN_OUT[word] ?? word).split(" "));

/**
 * Places people look for by a name the search service does not know, or ranks too low to show: a nickname,
 * a word such as "museum", or a name with "South Bank" after it, which finds only things called South Bank.
 */
const KNOWN: (Place & { also: string[] })[] = [
  { name: "UQ St Lucia", detail: "St Lucia, City of Brisbane", point: [-27.4975, 153.0137], also: ["uq", "university of queensland"] },
  { name: "QUT Gardens Point", detail: "Brisbane City, City of Brisbane", point: [-27.4772, 153.0284], also: ["qut"] },
  { name: "QUT Kelvin Grove", detail: "Kelvin Grove, City of Brisbane", point: [-27.4548, 153.0124], also: ["qut"] },
  { name: "South Bank Parklands", detail: "South Brisbane, City of Brisbane", point: [-27.4776, 153.0215], also: ["south bank"] },
  { name: "Brisbane City", detail: "City of Brisbane", point: [-27.469, 153.0235], also: ["city", "cbd", "brisbane cbd"] },
  { name: "Fortitude Valley", detail: "City of Brisbane", point: [-27.4562, 153.0358], also: ["valley"] },
  { name: "PA Hospital", detail: "Woolloongabba, City of Brisbane", point: [-27.5001, 153.0293], also: ["pa", "princess alexandra hospital"] },
  { name: "Royal Brisbane and Women’s Hospital", detail: "Herston, City of Brisbane", point: [-27.4458, 153.0261], also: ["rbwh", "royal brisbane hospital"] },
  { name: "Mater Hospital Brisbane", detail: "South Brisbane, City of Brisbane", point: [-27.4849, 153.0266], also: ["mater", "mater hospital"] },
  { name: "Queensland Children’s Hospital", detail: "South Brisbane, City of Brisbane", point: [-27.4838, 153.0258], also: ["childrens hospital"] },
  { name: "The Wesley Hospital", detail: "Auchenflower, City of Brisbane", point: [-27.4791, 152.9978], also: ["wesley"] },
  { name: "Queensland Museum", detail: "South Bank, South Brisbane", point: [-27.4723, 153.0175], also: ["museum"] },
  { name: "Queensland Art Gallery", detail: "South Bank, South Brisbane", point: [-27.4721, 153.0178], also: ["art gallery"] },
  { name: "Gallery of Modern Art", detail: "South Bank, South Brisbane", point: [-27.4706, 153.0165], also: ["goma"] },
  { name: "State Library of Queensland", detail: "South Bank, South Brisbane", point: [-27.4717, 153.0181], also: ["state library"] },
  { name: "QPAC", detail: "South Bank, South Brisbane", point: [-27.4739, 153.0195], also: ["queensland performing arts centre"] },
  { name: "Brisbane Convention and Exhibition Centre", detail: "South Bank, South Brisbane", point: [-27.4767, 153.0201], also: ["convention centre", "bcec"] },
  { name: "Brisbane Showgrounds", detail: "Bowen Hills, City of Brisbane", point: [-27.4507, 153.029], also: ["ekka", "showgrounds"] },
  { name: "Brisbane Airport, Domestic Terminal", detail: "City of Brisbane", point: [-27.3864, 153.1185], also: ["airport", "brisbane airport", "domestic airport"] },
  { name: "Brisbane Airport, International Terminal", detail: "City of Brisbane", point: [-27.4029, 153.1088], also: ["airport", "brisbane airport", "international airport"] },
  { name: "Westfield Mt Gravatt", detail: "Upper Mount Gravatt, City of Brisbane", point: [-27.5625, 153.0796], also: ["garden city"] },
  { name: "Indooroopilly Shopping Centre", detail: "Indooroopilly, City of Brisbane", point: [-27.4977, 152.9725], also: ["indro", "indro shopping centre", "westfield indooroopilly"] },
];

/** Whether each word typed starts a word of the place. The last one may still be unfinished. A number must be whole. */
const covers = (typed: string[], words: string[]): boolean => typed.every((t) => words.some((w) => (/^\d+$/.test(t) ? w === t : w.startsWith(t))));

/** How well a place fits what was typed: 0 is its exact name, more is worse, and Infinity means a word is missing. */
function fit(typed: string[], place: Place & { also?: string[] }): number {
  const name = wordsOf(place.name);
  const text = typed.join(" ");
  if (name.join(" ") === text || place.also?.includes(text)) return 0;
  const extra = name.filter((word) => !typed.some((t) => word.startsWith(t))).length;
  if (covers(typed, name)) return 1 + extra;
  return covers(typed, [...name, ...wordsOf(place.detail)]) ? 100 + extra : Infinity;
}

/** Whether the text is the place's whole name, so it can be chosen without asking. */
export const isNameOf = (text: string, place: Place): boolean => fit(wordsOf(text), KNOWN.find((k) => k.name === place.name) ?? place) === 0;

/** One place found twice. Our own list may describe its suburb in other words, so there the distance decides. */
const isSame = (listed: Place, place: Place): boolean =>
  wordsOf(listed.name).join(" ") === wordsOf(place.name).join(" ") &&
  (listed.detail === place.detail || (KNOWN.some((known) => known.name === listed.name) && metresBetween(listed.point, place.point) < 1000));

/** Every street with a council meter, at the meter nearest the middle of it. */
export function meterStreets(zones: Zone[]): Place[] {
  const streets = new Map<string, Zone[]>();
  for (const zone of zones) {
    const key = `${zone.street}|${zone.suburb}`;
    streets.set(key, [...(streets.get(key) ?? []), zone]);
  }
  return [...streets.values()].map((parts) => {
    const points = parts.flatMap((zone) => zone.points);
    const mean = (axis: 0 | 1) => points.reduce((sum, p) => sum + p[axis], 0) / points.length;
    const middle: Point = [mean(0), mean(1)];
    const point = points.reduce((best, p) => (metresBetween(p, middle) < metresBetween(best, middle) ? p : best));
    return { name: parts[0]!.street, detail: `${parts[0]!.suburb}, City of Brisbane`, point };
  });
}

/**
 * The best five places for what was typed. The search service orders by its own score, which puts a cafe
 * "at The Gabba" before the stadium and loses a street when its suburb is typed too, so this orders again.
 */
export function pickPlaces(text: string, found: Place[], streets: Place[]): Place[] {
  const typed = wordsOf(text);
  if (typed.length === 0) return [];
  const fitting = (words: string[], places: Place[]) =>
    places
      .map((place) => ({ place, score: fit(words, place) }))
      .filter(({ score }) => score < Infinity)
      .sort((a, b) => a.score - b.score)
      .map(({ place }) => place);
  let best = fitting(typed, [...KNOWN, ...streets, ...found]);
  if (best.length === 0) {
    // A house number the map does not have still leaves the street. After that, the service's own guesses, for typing mistakes.
    const street = /^\d/.test(typed[0]!) && typed.length > 1 ? fitting(typed.slice(1), [...streets, ...found]) : [];
    best = [...street, ...found];
  }
  const chosen: Place[] = [];
  for (const place of best) if (!chosen.some((other) => isSame(other, place))) chosen.push(place);
  return chosen
    .slice(0, 5)
    .map(({ name, detail, point }) => ({ name, detail, point }));
}
