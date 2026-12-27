import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { tripLink, type Trip, type TripFrom } from "../../src/lib/trip.ts";

/** The site's own data changes every day, so these tests use a copy kept from this day, and stop the clock on it. */
const NOW = new Date("2026-12-24T01:00:00Z");
export const network = {
  offline: false,
  /** What the place search finds. Null means it is down. */
  places: [] as unknown[] | null,
  /** How the trip planner behaves, and what it was asked. */
  planner: "ok" as "ok" | "down" | "no-timetable" | "no-service",
  asked: [] as URL[],
  /** Minutes from the end of the stay until the first service back. Null means there is none. */
  wait: 10 as number | null,
  /** Minutes to the destination by car. */
  drive: 30,
  /** Requests sent to BrisPulse to wake it. */
  woken: [] as string[],
};

const journeys = JSON.parse(readFileSync("test/fixtures/journeys.json", "utf8"));

function planner(url: URL): Response {
  network.asked.push(url);
  if (network.planner === "down") return new Response("", { status: 503 });
  if (url.pathname.endsWith("one-to-many")) {
    // A kilometre a minute: half an hour to the destination and its parking, then 4, 5, 6… minutes to each site.
    const minutes = (i: number) => (i < 2 ? network.drive : i + 2);
    return Response.json(url.searchParams.get("many")!.split(",").map((_, i) => ({ duration: minutes(i) * 60, distance: minutes(i) * 1000 })));
  }
  if (network.planner === "no-timetable") {
    return Response.json({ error: "query time 2027-03-23 23:30 is outside of loaded timetable window [2026-11-22 00:00, 2027-03-13 00:00[" }, { status: 400 });
  }
  const time = Date.parse(url.searchParams.get("time")!);
  if (url.searchParams.get("arriveBy") === "false") {
    return Response.json({ direct: [], itineraries: network.wait === null ? [] : moved(time + network.wait * 60_000 - Date.parse(journeys.petrie[0].startTime)) });
  }
  // The kept trips are for 13 January. Another day gets the same timetable.
  const days = Math.floor((time + 10 * HOUR) / (24 * HOUR)) - Date.parse("2027-01-13") / (24 * HOUR);
  return Response.json({ direct: [], itineraries: network.planner === "ok" ? moved(days * 24 * HOUR) : [] });
}

const HOUR = 3_600_000;
/** The kept trips, this many milliseconds later. */
const moved = (by: number) =>
  JSON.parse(JSON.stringify(journeys.petrie), (key, value) => (/^(start|end)Time$/.test(key) ? new Date(Date.parse(value) + by).toISOString() : value));

beforeEach(() => {
  network.offline = false;
  network.places = [];
  network.planner = "ok";
  network.asked = [];
  network.wait = 10;
  network.drive = 30;
  network.woken = [];
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubGlobal("scrollTo", vi.fn());
  // Kept data files, and a stand-in for the place search.
  vi.stubGlobal("fetch", async (url: string) => {
    if (network.offline) throw new TypeError("offline");
    if (url.includes("/geocode")) return network.places ? Response.json(network.places) : new Response("", { status: 503 });
    if (url.startsWith("https://brispulse")) return network.woken.push(url), new Response();
    if (url.includes("transitous")) return planner(new URL(url));
    return new Response(readFileSync(`test/fixtures/site-data/${url.replace(/^\.?\/data\//, "")}`));
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

export const trip = (over: Partial<Trip> = {}): string =>
  tripLink({ name: "South Bank", to: [-27.4776, 153.0215], date: "2027-01-13", arrive: 570, stay: 180, people: 1, ...over });

/** A start and destination a little different each time, so no test sees another's remembered answer. */
let started = 0;
export function start(): Pick<TripFrom, "from" | "to"> {
  started++;
  return { from: { name: "Kallangur", point: [-27.2 - started / 1000, 152.99] }, to: [-27.4776 - started / 100_000, 153.0215] };
}

export function open(hash: string, Page = App) {
  window.location.hash = hash;
  return render(<Page />);
}

export async function accessible(container: HTMLElement): Promise<void> {
  // Colour contrast needs real layout, so it is checked in a browser instead.
  const { violations } = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}
