/** Days as in `Date.getUTCDay()`: 0 is Sunday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A weekly repeating time span, in minutes from midnight. `end` is exclusive, at most 1440. */
export interface Window {
  days: Weekday[];
  start: number;
  end: number;
}

const DAY = 1440;

/** The weekday of a calendar date such as "2027-01-13", independent of the device's time zone. */
export function weekdayOf(date: string): Weekday {
  return new Date(`${date}T00:00:00Z`).getUTCDay() as Weekday;
}

/**
 * True if any part of a stay falls inside a window. Checking the whole stay matters:
 * arriving at 1 pm for four hours is fine until a 4 pm clearway tows the car.
 */
export function stayTouches(windows: Window[], day: Weekday, arrive: number, stay: number): boolean {
  const leave = arrive + stay;
  for (let offset = 0; offset * DAY < leave; offset++) {
    const today = ((day + offset) % 7) as Weekday;
    const from = Math.max(arrive - offset * DAY, 0);
    const to = Math.min(leave - offset * DAY, DAY);
    if (windows.some((w) => w.days.includes(today) && w.start < to && w.end > from)) return true;
  }
  return false;
}

/** The next time a window starts on the same day, at or after `from`. */
export function nextStart(windows: Window[], day: Weekday, from: number): number | null {
  const starts = windows.filter((w) => w.days.includes(day) && w.start >= from).map((w) => w.start);
  return starts.length > 0 ? Math.min(...starts) : null;
}
