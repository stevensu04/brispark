import type { Point } from "./geo.ts";
import { holidayDuring } from "./holidays.ts";
import { weekdayOf } from "./schedule.ts";
import { walkMetres, walkMinutes, type River } from "./walk.ts";

/**
 * Car parks the council's data does not cover, copied by hand from their official pages.
 * When you update a price, open the source page, change the numbers and set `checkedOn`.
 */

export interface PriceOption {
  label: string;
  note: string;
  /** Dollars for the stay, for each kind of driver. */
  prices: { who: string; dollars: number }[];
}

export interface CheckedSite {
  id: string;
  name: string;
  point: Point;
  /** Shown when the walk to the destination is at most this long. */
  withinMetres: number;
  /** A campus rather than one car park, so the walk depends on the zone. */
  spreadOut?: true;
  checkedOn: string;
  source: string;
  how: string;
  /** What it costs to park from `arrive` for `stay` minutes, walk included, or null if the published prices do not cover the date. */
  options: (date: string, arrive: number, stay: number) => PriceOption[] | null;
}

interface UqZone {
  label: string;
  note: string;
  maxStay: number;
  student: [hourly: number, cap: number];
  visitor: [hourly: number, cap: number];
  /** Visitor prices from 11 January 2027. */
  visitorNew: [hourly: number, cap: number];
}

const NO_CAP = Infinity;
const UQ_ZONES: UqZone[] = [
  { label: "Blue zone", note: "Outdoor", maxStay: 14 * 60, student: [1.65, 6.15], visitor: [1.65, 8.2], visitorNew: [2.2, 11] },
  { label: "Grey zone", note: "Undercover", maxStay: 14 * 60, student: [2.8, 8.65], visitor: [2.8, 11.5], visitorNew: [3.75, 15.45] },
  { label: "Red zone", note: "Outdoor and undercover, closest to the centre", maxStay: 14 * 60, student: [3.1, 30.3], visitor: [3.1, 30.3], visitorNew: [4.15, 40.65] },
  { label: "Yellow zone", note: "Outdoor, 2 hours at most", maxStay: 120, student: [3.1, NO_CAP], visitor: [3.45, NO_CAP], visitorNew: [3.45, NO_CAP] },
];

const cents = (dollars: number) => Math.round(dollars * 100) / 100;

function uqOptions(date: string, arrive: number, stay: number): PriceOption[] | null {
  // UQ's page gives Monday to Friday, 7 am to 9 pm, and does not mention public holidays.
  if (holidayDuring(date, arrive, stay)) return null;
  // Minutes charged on each calendar day, because the cap is a daily one.
  const paid: number[] = [];
  for (let offset = 0; offset * 1440 < arrive + stay; offset++) {
    if (((weekdayOf(date) + offset) % 7) % 6 === 0) continue;
    const from = Math.max(arrive - offset * 1440, 7 * 60);
    const to = Math.min(arrive + stay - offset * 1440, 21 * 60);
    paid.push(Math.max(0, to - from));
  }
  const price = ([hourly, cap]: [number, number]) =>
    cents(paid.reduce((sum, minutes) => sum + Math.min((minutes / 60) * hourly, cap), 0));
  return UQ_ZONES.filter((zone) => stay <= zone.maxStay).map((zone) => ({
    label: zone.label,
    note: zone.note,
    prices: [
      { who: "Student", dollars: price(zone.student) },
      { who: "Visitor", dollars: price(date >= "2027-01-11" ? zone.visitorNew : zone.visitor) },
    ],
  }));
}

/** [longest stay in minutes, dollars] */
const VILLAGE: [number, number][] = [
  [180, 0], [210, 4], [240, 6], [270, 10], [300, 15], [330, 20], [360, 25], [390, 35], [420, 40], [Infinity, 49],
];

export const CHECKED_SITES: CheckedSite[] = [
  {
    id: "uq-st-lucia",
    name: "UQ St Lucia campus",
    point: [-27.4975, 153.0137],
    withinMetres: 1500,
    spreadOut: true,
    checkedOn: "2026-12-24",
    source: "https://about.uq.edu.au/campuses-facilities/parking-transport-and-maps/parking-zones-rates-and-permits/parking-st-lucia",
    how: "UQ charges Monday to Friday, 7 am to 9 pm. Pay with PayStay. Students must link their UQ ID in the app, or they pay the visitor price.",
    options: uqOptions,
  },
  {
    id: "toowong-village",
    name: "Toowong Village",
    point: [-27.4848, 152.9927],
    withinMetres: 1040,
    checkedOn: "2026-12-24",
    source: "https://toowongvillage.com.au/centre-information/parking",
    how: "No ticket: cameras read your number plate. Pay by card at a pay station or the exit.",
    options: (_date, _arrive, stay) => [
      {
        label: "Centre car parks",
        note: "First 3 hours free",
        prices: [{ who: "Everyone", dollars: VILLAGE.find(([longest]) => stay <= longest)![1] }],
      },
    ],
  },
];

export type NearbySite = CheckedSite & { metres: number };

/** Allowed for the walk across a large site, where it depends on the zone you choose. */
const SITE_WALK_MINUTES = 10;
/** Closer than this, the site is the destination. */
const SAME_PLACE_METRES = 150;

export function siteWalk({ metres, spreadOut }: Pick<NearbySite, "metres" | "spreadOut">): number {
  if (spreadOut) return Math.max(SITE_WALK_MINUTES, walkMinutes(metres));
  return metres <= SAME_PLACE_METRES ? 0 : walkMinutes(metres);
}

export function checkedNear(river: River, to: Point): NearbySite[] {
  return CHECKED_SITES.map((site) => ({ ...site, metres: walkMetres(river, to, site.point) ?? Infinity }))
    .filter((site) => site.metres <= site.withinMetres)
    .sort((a, b) => a.metres - b.metres);
}

/** Prices change, so after 90 days the label admits they may be old. */
export function mayBeOutOfDate(checkedOn: string, today: string): boolean {
  return Date.parse(today) - Date.parse(checkedOn) > 90 * 86_400_000;
}
