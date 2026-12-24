import type { Window } from "./schedule.ts";

/** Why a zone must not be recommended. An empty list means it can be. */
export type ZoneIssue =
  | "no-forecast"
  | "no-rate"
  | "no-bays"
  | "stay-unknown"
  | "hours-unknown"
  | "restriction-unknown"
  | "not-for-cars";

export interface Restrictions {
  /** `windows`: parking is banned at those times. `never`: no ordinary car parking at all. */
  kind: "none" | "windows" | "never" | "unknown";
  windows: Window[];
  towAway: boolean;
  /** The council's own wording, kept so it can be shown and checked. */
  source: string[];
}

/** One council mobile payment zone: one or more meters that share the same terms. */
export interface Zone {
  id: string;
  street: string;
  suburb: string;
  description: string;
  /** Meter positions as [lat, lon]; walking distance is measured to the nearest one. */
  points: [number, number][];
  bays: number;
  maxStayMinutes: number | null;
  /** Dollars per hour. `offPeak` covers weekday evenings from 7 pm, and weekends. */
  rates: { weekday: number | null; offPeak: number | null };
  /** The most a stay can cost, where the council publishes a cap. */
  caps: { weekday: number | null; weekend: number | null };
  freeFifteen: boolean;
  paidHours: Window[] | null;
  restrictions: Restrictions;
  issues: ZoneIssue[];
}

/** One date of the council's forecast. `levels[i]` is hour `hours[i]`, one digit per zone. */
export interface ForecastDay {
  date: string;
  hours: number[];
  /** Digits follow `Manifest.forecast.zones`; "-" means the zone is missing that day. */
  levels: string[];
}

/** One park & ride site, which may be several mapped car parks. */
export interface Lot {
  id: string;
  name: string;
  /** Entrances to route to: one [lat, lon] per mapped car park. */
  points: [number, number][];
  /** Spaces counted so far. With `capacityKnown: "some"` this is a minimum. */
  capacity: number | null;
  capacityKnown: "all" | "some" | "none";
  operator: string | null;
}
