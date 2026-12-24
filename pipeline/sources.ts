import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseForecastCsv, type ForecastRow } from "./forecast.ts";
import type { OsmElement } from "./lots.ts";
import type { OsmWay } from "./river.ts";
import type { MeterRow } from "./meters.ts";

const COUNCIL = "https://data.brisbane.qld.gov.au/api/explore/v2.1/catalog/datasets";
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const USER_AGENT = "parking-data-build/0.1 (open-source, non-commercial)";
const BRISPULSE = "https://brispulse.onrender.com/api/v1/routes";
const CACHE = ".cache";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(url: string, init: RequestInit = {}, attempts = 3): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        headers: { "User-Agent": USER_AGENT, ...init.headers },
        signal: AbortSignal.timeout(90_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      if (attempt === attempts) throw new Error(`${url.split("?")[0]}: ${(error as Error).message}`);
      await wait(attempt * 3000);
    }
  }
}

const query = (params: Record<string, string>) => new URLSearchParams(params).toString();

export interface DatasetInfo {
  modified: string;
  licence: string;
}

export async function datasetInfo(dataset: string): Promise<DatasetInfo> {
  const { metas } = JSON.parse(await get(`${COUNCIL}/${dataset}`)) as {
    metas: { default: { modified: string; license: string } };
  };
  return { modified: metas.default.modified, licence: metas.default.license };
}

export async function fetchMeters(): Promise<MeterRow[]> {
  return JSON.parse(await get(`${COUNCIL}/brisbane-parking-meters/exports/json`)) as MeterRow[];
}

/**
 * Downloads forecast rows in four parallel parts (one request for the whole quarter takes
 * minutes) and checks the total against the council's own count, so a cut-off download can
 * never pass as a complete one. Parts are kept in `.cache` until the dataset changes.
 */
export async function fetchForecast(
  dataset: string,
  modified: string,
  where?: string,
  cache = CACHE,
): Promise<ForecastRow[]> {
  const parts = ["hour<=10", "hour>=11 and hour<=14", "hour>=15 and hour<=18", "hour>=19"];
  const counted = JSON.parse(
    await get(`${COUNCIL}/${dataset}/records?${query({ limit: "1", ...(where && { where }) })}`),
  ) as { total_count: number };

  await mkdir(cache, { recursive: true });
  const chunks = await Promise.all(
    parts.map(async (part, i) => {
      const key = [dataset, modified, where ?? "all", i].join("_").replace(/[^\w.-]+/g, "-");
      const file = join(cache, `${key}.csv`);
      const cached = await readFile(file, "utf8").catch(() => null);
      if (cached !== null) return parseForecastCsv(cached);
      const csv = await get(
        `${COUNCIL}/${dataset}/exports/csv?${query({
          select: "mobile_zone,date,hour,occupancy_pred",
          where: where ? `${where} and ${part}` : part,
          delimiter: ",",
        })}`,
      );
      const rows = parseForecastCsv(csv);
      await writeFile(file, csv);
      return rows;
    }),
  );
  const rows = chunks.flat();
  if (rows.length !== counted.total_count) {
    throw new Error(`${dataset}: got ${rows.length} rows, the council lists ${counted.total_count}`);
  }
  return rows;
}

/** Asks each Overpass server in turn until one answers. */
async function askMap<T>(data: string): Promise<T[]> {
  let last: unknown;
  for (const server of OVERPASS) {
    try {
      const text = await get(server, { method: "POST", body: new URLSearchParams({ data }) }, 2);
      return (JSON.parse(text) as { elements: T[] }).elements;
    } catch (error) {
      last = error;
    }
  }
  throw last;
}

/** Park & ride car parks and stations in the same area BrisPulse covers: TransLink's SEQ network. */
export function fetchParkAndRide(): Promise<OsmElement[]> {
  const box = "(-28.25,152.55,-26.35,153.6)";
  return askMap(
    `[out:json][timeout:60];(nwr["amenity"="parking"]["park_ride"]["park_ride"!="no"]${box};nwr["railway"="station"]["name"]${box};nwr["amenity"="bus_station"]["name"]${box};);out center tags;`,
  );
}

/** The river through the area the council's meters cover, with every bridge near it. */
export function fetchRiver(): Promise<OsmWay[]> {
  const box = "(-27.56,152.94,-27.40,153.10)";
  return askMap(
    `[out:json][timeout:60];way["waterway"="river"]["name"="Brisbane River"]${box}->.r;.r out geom;way(around.r:60)["bridge"]["highway"]${box};out geom;`,
  );
}

/** The codes of every route BrisPulse has a page for. It sleeps when unused and can take two minutes to answer. */
export async function fetchBrisPulseRoutes(): Promise<string[]> {
  const { data } = JSON.parse(await get(BRISPULSE, {}, 10)) as { data: { route_id: string }[] };
  return data.map((route) => route.route_id).sort();
}
