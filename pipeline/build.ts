import { cp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { HOLIDAYS_KNOWN_TO, publicHoliday } from "../src/domain/holidays.ts";
import type { ForecastDay } from "../src/domain/types.ts";
import { buildDays, checkWeekRhythm, HOURS, restoreDates } from "./forecast.ts";
import { buildLots } from "./lots.ts";
import { buildZones } from "./meters.ts";
import { buildRiver } from "./river.ts";
import { datasetInfo, fetchForecast, fetchBrisPulseRoutes, fetchMeters, fetchParkAndRide, fetchRiver } from "./sources.ts";

const OUT = "public/data";
const NEXT = "public/data.next";
const CURRENT = "parking-occupancy-forecasting";

const brisbaneToday = () => new Date(Date.now() + 10 * 3_600_000).toISOString().slice(0, 10);
const dayBefore = (date: string) => new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10);

async function write(file: string, value: unknown): Promise<void> {
  const path = join(NEXT, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value) + "\n");
}

async function buildCouncil(today: string) {
  const [info, meterInfo, meters] = await Promise.all([
    datasetInfo(CURRENT),
    datasetInfo("brisbane-parking-meters"),
    fetchMeters(),
  ]);
  const rows = await fetchForecast(CURRENT, info.modified);
  const repair = restoreDates(rows.map((row) => row.date));
  const quarter = [...repair.dates.values()].sort();
  const first = quarter[0]!;

  // The next quarter replaces the current one about two weeks early. Until it starts, the
  // days in between come from the yearly file. They always fall after the 12th, so the
  // exchanged day and month cannot affect them.
  const gapEnd = dayBefore(first);
  const hasGap = today <= gapEnd;
  if (hasGap && Number(today.slice(8)) <= 12) {
    throw new Error(`The forecast starts ${first}, too far ahead of today (${today}) to fill the gap safely`);
  }
  const gapSet = `${CURRENT}-${today.slice(0, 4)}`;
  const gapRows = hasGap
    ? await fetchForecast(gapSet, info.modified, `date>=date'${today}' and date<=date'${gapEnd}'`)
    : [];

  const zoneIds = [...new Set([...rows, ...gapRows].map((row) => row.zone))].sort();
  const days: ForecastDay[] = [
    ...buildDays(gapRows, new Map(gapRows.map((row) => [row.date, row.date])), zoneIds),
    ...buildDays(rows, repair.dates, zoneIds),
  ];
  checkWeekRhythm(days);
  const last = days.at(-1)!.date;
  if (last > HOLIDAYS_KNOWN_TO) throw new Error(`Add public holidays after ${HOLIDAYS_KNOWN_TO}; the forecast runs to ${last}`);

  const zones = buildZones(meters, new Set(zoneIds));
  await write("council/zones.json", zones);
  await Promise.all(days.map((day) => write(`council/forecast/${day.date}.json`, day)));
  const usable = zones.filter((zone) => zone.issues.length === 0).length;
  console.log(`forecast  ${days[0]!.date} to ${last}: ${days.length} days, ${zoneIds.length} zones, dates ${repair.mode}`);
  console.log(`zones     ${zones.length} zones from ${meters.length} meters, ${usable} can be recommended`);
  return {
    forecast: {
      from: days[0]!.date,
      to: last,
      hours: HOURS,
      zones: zoneIds,
      dateRepair: repair.mode,
      publicHolidays: Object.fromEntries(days.flatMap(({ date }) => (publicHoliday(date) ? [[date, publicHoliday(date)]] : []))),
      source: { url: `https://data.brisbane.qld.gov.au/explore/dataset/${CURRENT}`, ...info },
    },
    zones: {
      total: zones.length,
      usable,
      source: { url: "https://data.brisbane.qld.gov.au/explore/dataset/brisbane-parking-meters", ...meterInfo },
    },
  };
}

async function buildMap(today: string) {
  const [carParks, riverWays] = await Promise.all([fetchParkAndRide(), fetchRiver()]);
  const report = buildLots(carParks);
  const river = buildRiver(riverWays);
  if (river.lines.length === 0 || river.bridges.length < 8) throw new Error(`Only ${river.bridges.length} river crossings found; expected at least 8`);
  // Far below the usual number means the map query was cut short, not that car parks closed.
  if (report.lots.length < 100) throw new Error(`Only ${report.lots.length} park & ride sites found; expected over 100`);
  await write("osm/lots.json", report.lots);
  await write("osm/river.json", river);
  await writeFile(
    join(NEXT, "osm/LICENCE.txt"),
    "Contains data from OpenStreetMap contributors, https://www.openstreetmap.org/copyright\n" +
      "This folder is made available under the Open Database Licence 1.0, https://opendatacommons.org/licenses/odbl/1-0/\n",
  );
  const count = (known: string) => report.lots.filter((lot) => lot.capacityKnown === known).length;
  console.log(
    `lots      ${report.lots.length} sites from ${report.mapped} mapped car parks ` +
      `(left out: ${report.shortStay} short-stay, ${report.unnamed} without a place name); ` +
      `capacity known for all of ${count("all")}, part of ${count("some")}, none of ${count("none")}`,
  );
  console.log(`river     ${river.bridges.length} places to walk across`);
  return {
    lots: { total: report.lots.length, source: { url: "https://www.openstreetmap.org/copyright", fetched: today, licence: "ODbL 1.0" } },
  };
}

async function buildBrisPulse(today: string) {
  const routes = await fetchBrisPulseRoutes();
  if (routes.length < 300) throw new Error(`Only ${routes.length} routes found; expected over 300`);
  await write("brispulse/routes.json", routes);
  console.log(`brispulse ${routes.length} routes have a page to link to`);
  return { brispulse: { routes: routes.length, source: { url: "https://brispulse.onrender.com/", fetched: today } } };
}

/**
 * Each source is refreshed on its own. If one fails, its last good files stay in place and
 * the command exits with an error, so a scheduled run reports it without breaking the site.
 */
async function main(): Promise<void> {
  const today = brisbaneToday();
  const previous = JSON.parse(await readFile(join(OUT, "manifest.json"), "utf8").catch(() => "{}")) as Record<string, unknown>;
  await rm(NEXT, { recursive: true, force: true });
  await cp(OUT, NEXT, { recursive: true }).catch(() => undefined);

  const parts = [
    { folder: "council", build: buildCouncil, keys: ["forecast", "zones"] },
    { folder: "osm", build: buildMap, keys: ["lots"] },
    { folder: "brispulse", build: buildBrisPulse, keys: ["brispulse"] },
  ];
  const manifest: Record<string, unknown> = { ...previous };
  let failed = false;
  const results = await Promise.allSettled(
    parts.map(async ({ folder, build }) => {
      await rm(join(NEXT, folder), { recursive: true, force: true });
      return build(today);
    }),
  );
  for (const [i, result] of results.entries()) {
    const { folder, keys } = parts[i]!;
    if (result.status === "fulfilled") {
      Object.assign(manifest, result.value);
      continue;
    }
    failed = true;
    console.error(`FAILED    ${folder}: ${(result.reason as Error).message}`);
    if (!keys.every((key) => key in previous)) throw new Error(`No earlier ${folder} data to fall back on`);
    await rm(join(NEXT, folder), { recursive: true, force: true });
    await cp(join(OUT, folder), join(NEXT, folder), { recursive: true });
    console.error(`          kept the earlier ${folder} files`);
  }
  if (results.some((result) => result.status === "fulfilled")) {
    await writeFile(join(NEXT, "manifest.json"), JSON.stringify({ ...manifest, built: today }, null, 2) + "\n");
    await rm(OUT, { recursive: true, force: true });
    await rename(NEXT, OUT);
  } else {
    await rm(NEXT, { recursive: true, force: true });
  }
  if (failed) process.exitCode = 1;
}

await main();
