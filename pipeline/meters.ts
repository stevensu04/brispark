import type { Restrictions, Zone, ZoneIssue } from "../src/domain/types.ts";
import type { Weekday, Window } from "../src/domain/schedule.ts";
import { daysFrom, EVERY_DAY, tokenise } from "./time-text.ts";

/** A row of the council's "Parking — Meter locations" dataset (only the fields used). */
export interface MeterRow {
  meter_no: string;
  street: string;
  suburb: string;
  max_stay_hrs: string | null;
  restrictions: string | null;
  operational_day: string | null;
  operational_time: string | null;
  tar_zone: string | null;
  tar_rate_weekday: number | null;
  tar_rate_ah_we: string | number | null;
  max_cap_chg: string | null;
  loc_desc: string | null;
  veh_bays_int: number | null;
  latitude: number;
  longitude: number;
  mobile_zone: string;
}

/**
 * When a meter charges. Times are listed before the days they belong to
 * ("9AM-4PM,7PM-10PM(MON-FRI),7AM-7PM(SAT,SUN)"); times with no days after them use the
 * meter's own day field. Returns null if any part of the text is not understood.
 */
export function parsePaidHours(time: string | null, day: string | null): Window[] | null {
  if (!time) return null;
  const windows: Window[] = [];
  let pending: { start: number; end: number }[] = [];
  const assign = (days: Weekday[]) => {
    for (const span of pending) windows.push({ days, ...span });
    pending = [];
  };
  for (const token of tokenise(time)) {
    if (token.type === "text") return null;
    if (token.type === "time") {
      if (token.start >= token.end) return null;
      pending.push({ start: token.start, end: token.end });
    } else {
      if (pending.length === 0) return null;
      assign(token.days);
    }
  }
  if (pending.length > 0) {
    const days = day ? daysFrom(day) : null;
    if (!days) return null;
    assign(days);
  }
  return windows.length > 0 ? windows : null;
}

// Every word allowed in a restriction that bans parking for part of the week.
const BAN_WORDS =
  /CLEARWAY|C\/WAY|C\/W|NO STOPPING|N\/S|(2MIN )?(PASSENGER )?(LOADING|LOAD) ZONE|\bLZ\b|BUS ZONE|\bBZ\b/g;
const FILLER = /TOWAWAY|T'AWAY|\bONLY\b/g;

/**
 * When parking is banned. The text mixes several signs in one line, so it is read on the
 * safe side: every time listed applies on every day listed. Anything not fully understood
 * is "unknown", and an unknown zone is never recommended.
 */
export function parseRestrictions(raw: string | null): Restrictions {
  const result = (kind: Restrictions["kind"], windows: Window[] = []): Restrictions => ({
    kind,
    windows,
    towAway: raw !== null && /CLEARWAY|C\/W|T'?O?W?AWAY/i.test(raw),
    source: raw === null ? [] : [raw],
  });
  if (raw === null) return result("unknown");
  const text = raw.trim().toUpperCase();
  if (text === "NONE" || text === "NIL") return result("none");
  // Another use applies at all other times, or the bays are for motorcycles.
  if (/\bAOT\b|ALL OTHER TIMES|^M\/C PARKING ONLY$/.test(text)) return result("never");

  const spans: { start: number; end: number }[] = [];
  const days = new Set<Weekday>();
  let bans = 0;
  for (const token of tokenise(text)) {
    if (token.type === "time") {
      if (token.start >= token.end) return result("unknown");
      spans.push({ start: token.start, end: token.end });
    } else if (token.type === "days") {
      for (const day of token.days) days.add(day);
    } else {
      bans += token.text.match(BAN_WORDS)?.length ?? 0;
      if (token.text.replace(BAN_WORDS, "").replace(FILLER, "").trim()) return result("unknown");
    }
  }
  if (bans === 0 || spans.length === 0) return result("unknown");
  const on = days.size > 0 ? [...days].sort() : EVERY_DAY;
  return result("windows", spans.map((span) => ({ days: on, ...span })));
}

const KIND_ORDER: Restrictions["kind"][] = ["none", "windows", "unknown", "never"];

/** Meters in one zone can carry different signs; the zone takes all of them. */
function mergeRestrictions(all: Restrictions[]): Restrictions {
  return {
    kind: all.reduce<Restrictions["kind"]>(
      (worst, r) => (KIND_ORDER.indexOf(r.kind) > KIND_ORDER.indexOf(worst) ? r.kind : worst),
      "none",
    ),
    windows: all.flatMap((r) => r.windows),
    towAway: all.some((r) => r.towAway),
    source: [...new Set(all.flatMap((r) => r.source))],
  };
}

const titleCase = (text: string) =>
  text.toLowerCase().replace(/(^|[\s\-/(])([a-z])/g, (_, before, letter) => before + letter.toUpperCase());

function dollars(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

const TERMS = [
  "max_stay_hrs",
  "operational_day",
  "operational_time",
  "tar_zone",
  "tar_rate_weekday",
  "tar_rate_ah_we",
  "max_cap_chg",
] as const satisfies (keyof MeterRow)[];

export function buildZones(rows: MeterRow[], forecastZones: ReadonlySet<string>): Zone[] {
  const groups = Map.groupBy(rows, (row) => row.mobile_zone);
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, meters]) => {
      const first = meters[0]!;
      for (const term of TERMS) {
        if (meters.some((meter) => meter[term] !== first[term])) {
          throw new Error(`Zone ${id}: its meters disagree on ${term}, so it has no single price or limit`);
        }
      }
      const stay = Number(first.max_stay_hrs);
      const [capWeekday, capWeekend] = (first.max_cap_chg ?? "").split("/");
      const restrictions = mergeRestrictions(meters.map((meter) => parseRestrictions(meter.restrictions)));
      const zone: Omit<Zone, "issues"> = {
        id,
        street: titleCase(first.street),
        suburb: titleCase(first.suburb),
        description: first.loc_desc ?? "",
        points: meters.map((meter) => [meter.latitude, meter.longitude]),
        bays: meters.reduce((sum, meter) => sum + (meter.veh_bays_int ?? 0), 0),
        maxStayMinutes: stay > 0 ? stay * 60 : null,
        rates: { weekday: dollars(first.tar_rate_weekday), offPeak: dollars(first.tar_rate_ah_we) },
        caps: { weekday: dollars(capWeekday), weekend: dollars(capWeekend) },
        freeFifteen: /15 MIN FREE/i.test(first.tar_zone ?? ""),
        paidHours: parsePaidHours(first.operational_time, first.operational_day),
        restrictions,
      };
      const issues: ZoneIssue[] = [];
      if (!forecastZones.has(id)) issues.push("no-forecast");
      if (zone.rates.weekday === null) issues.push("no-rate");
      if (zone.bays === 0) issues.push("no-bays");
      if (zone.maxStayMinutes === null) issues.push("stay-unknown");
      if (zone.paidHours === null) issues.push("hours-unknown");
      if (restrictions.kind === "unknown") issues.push("restriction-unknown");
      if (restrictions.kind === "never") issues.push("not-for-cars");
      return { ...zone, issues };
    });
}
