import { holidayDuring } from "./holidays.ts";
import { stayTouches, weekdayOf } from "./schedule.ts";
import type { ForecastDay, Zone } from "./types.ts";

export type ParkingCheck =
  /** Fine for the whole stay. `level` is the council's 1 (easy) to 5 (hard). */
  | { status: "ok"; level: number }
  /** The zone's own data is incomplete, or it is not for ordinary cars. */
  | { status: "unusable" }
  | { status: "public-holiday"; name: string }
  | { status: "banned"; towAway: boolean }
  | { status: "too-long"; limitMinutes: number }
  /** No charge at any time in the stay. It may be free, but only the signs can say. */
  | { status: "not-charging" }
  /** No charge at arrival, but it starts during the stay. The forecast says nothing about that time. */
  | { status: "outside-hours" }
  | { status: "no-forecast" };

/** When the car is in its space, in minutes from midnight on the trip's date. */
export interface Parked {
  from: number;
  minutes: number;
}

/**
 * A stay is time at the destination, so the car is parked for that and the walk each way.
 * Three hours at a museum 11 minutes away is 3 h 22 min: too long for a 3-hour space.
 */
export function parkedFor(arrive: number, stay: number, walk: number): Parked {
  // Just after midnight the walk would start the day before. No meter charges then, so midnight will do.
  const from = Math.max(0, arrive - walk);
  return { from, minutes: arrive + stay + walk - from };
}

/**
 * Can a car stay in this zone from `arrive` (minutes from midnight) for `stay` minutes?
 * Both are about the car, so include the walk: see `parkedFor`.
 *
 * The meter's own hours and bans always come before the forecast. The forecast still gives
 * a normal level for the hour that starts when charging stops, so by itself it would send
 * someone into a 4 pm tow-away clearway at 4 pm.
 */
export function checkParking(
  zone: Zone,
  zoneIds: readonly string[],
  day: ForecastDay | null,
  date: string,
  arrive: number,
  stay: number,
): ParkingCheck {
  if (zone.issues.some((issue) => issue !== "no-forecast") || !zone.paidHours || !zone.maxStayMinutes) {
    return { status: "unusable" };
  }
  const holiday = holidayDuring(date, arrive, stay);
  if (holiday) return { status: "public-holiday", name: holiday };
  const weekday = weekdayOf(date);
  if (stayTouches(zone.restrictions.windows, weekday, arrive, stay)) {
    return { status: "banned", towAway: zone.restrictions.towAway };
  }
  if (!stayTouches(zone.paidHours, weekday, arrive, stay)) return { status: "not-charging" };
  if (!stayTouches(zone.paidHours, weekday, arrive, 1)) return { status: "outside-hours" };
  if (stay > zone.maxStayMinutes) return { status: "too-long", limitMinutes: zone.maxStayMinutes };

  const column = zoneIds.indexOf(zone.id);
  const line = day?.date === date ? day.levels[day.hours.indexOf(Math.floor(arrive / 60))] : undefined;
  const level = Number(column < 0 ? NaN : line?.[column]);
  return level >= 1 ? { status: "ok", level } : { status: "no-forecast" };
}
