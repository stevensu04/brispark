import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readMatches, type Match } from "../src/data/places.ts";
import { isNameOf, meterStreets, pickPlaces, wordsOf } from "../src/domain/places.ts";

const read = (file: string) => JSON.parse(readFileSync(`test/fixtures/${file}`, "utf8"));
const streets = meterStreets(read("site-data/council/zones.json"));
/** Real answers from the search service, kept on 24 and 26 December 2026. */
const answers: Record<string, Match[]> = read("place-search.json");
const search = (text: string) => pickPlaces(text, readMatches(answers[text] ?? []), streets);
const names = (text: string) => search(text).map((p) => `${p.name}, ${p.detail.split(",")[0]}`);

describe("place search", () => {
  it.each([
    ["queen street mall", "Queen Street Mall, Brisbane City"],
    ["queen st", "Queen St, Brisbane City"],
    ["gabba", "The Gabba, Woolloongabba"],
    ["uq", "UQ St Lucia, St Lucia"],
    ["qut", "QUT Gardens Point, Brisbane City"],
    ["indro", "Indooroopilly Shopping Centre, Indooroopilly"],
    ["southbank", "South Bank Parklands, South Brisbane"],
    ["james st fortitude valley", "James St, Fortitude Valley"],
    ["george st brisbane city", "George St, Brisbane City"],
    ["hope street south brisbane", "Hope St, South Brisbane"],
    ["city hall", "Brisbane City Hall, Brisbane City"],
    ["griffith uni nathan", "Griffith University Nathan Campus, Nathan"],
    ["racecourse rd ascot", "Racecourse Road, Ascot"],
    ["mt coot-tha", "Mt. Coot-tha, Mount Coot-tha"],
    ["the mater", "Mater Hospital Brisbane, South Brisbane"],
    ["museum south bank", "Queensland Museum, South Bank"],
    ["art gallery", "Queensland Art Gallery, South Bank"],
    ["convention centre", "Brisbane Convention and Exhibition Centre, South Bank"],
    ["the wesley", "The Wesley Hospital, Auchenflower"],
    ["brisbane airport", "Brisbane Airport, Domestic Terminal, City of Brisbane"],
    ["movie world", "Warner Bros. Movie World Entry, Oxenford"],
  ])("puts the right place first for “%s”", (text, first) => {
    expect(names(text)[0]).toBe(first);
  });

  it("shows the hospital, not its helipad", () => {
    expect(search("pa hospital")[0]!.point).toEqual([-27.5001, 153.0293]);
  });

  it("falls back to the street when the map does not have the house number", () => {
    expect(names("12 hope st south brisbane")[0]).toBe("Hope St, South Brisbane");
  });

  it("keeps the service's own guesses when nothing has every word, as with a typing mistake", () => {
    const robina = { name: "Robina", detail: "Gold Coast City", point: [-28.07, 153.38] as [number, number] };
    expect(pickPlaces("robiina", [robina], streets)).toEqual([robina]);
  });

  it("does not list one street twice, or take part of a number for the whole", () => {
    const hope = { name: "Hope Street", detail: "South Brisbane, City of Brisbane", point: [-27.476, 153.016] as [number, number] };
    expect(pickPlaces("hope st south brisbane", [hope], streets)).toHaveLength(1);
    const far = { ...hope, name: "125 Hope Street" };
    const right = { ...hope, name: "12 Hope Street" };
    expect(pickPlaces("12 hope st", [far, right], [])).toEqual([right]);
  });

  it("lists a place of our own once, though the map names another suburb", () => {
    const gallery = search("art gallery").filter((p) => p.name === "Queensland Art Gallery");
    expect(gallery).toHaveLength(1);
    // Two streets with one name, close together, are still two streets.
    const ann = (suburb: string, lat: number) => ({ name: "Ann St", detail: `${suburb}, City of Brisbane`, point: [lat, 153.03] as [number, number] });
    expect(pickPlaces("ann st", [], [ann("Brisbane City", -27.465), ann("Fortitude Valley", -27.46)])).toHaveLength(2);
  });

  it("asks which terminal, and does not choose one for you", () => {
    expect(search("brisbane airport").filter((p) => isNameOf("airport", p))).toHaveLength(2);
  });

  it("knows a whole name from part of one", () => {
    const mall = search("queen street mall")[0]!;
    expect(isNameOf("Queen St Mall", mall)).toBe(true);
    expect(isNameOf("queen st", mall)).toBe(false);
    expect(isNameOf("uq", search("uq")[0]!)).toBe(true);
    expect(wordsOf("Mt. Coot-tha")).toEqual(wordsOf("mount coot tha"));
  });

  it("puts each council street on one of its own meters", () => {
    expect(streets).toHaveLength(318);
    const george = streets.find((s) => s.name === "George St")!;
    expect(george.point[0]).toBeCloseTo(-27.471, 2);
  });
});
