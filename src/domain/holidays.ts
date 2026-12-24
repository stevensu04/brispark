/**
 * Queensland public holidays, from https://www.qld.gov.au/recreation/travel/holidays/public
 * (checked 24 December 2026).
 *
 * They matter because the council's forecast treats them as ordinary weekdays, and the
 * council's website does not say whether meters or clearways apply. So on these dates the
 * app must not show a forecast or a cost; it asks people to read the signs.
 */
const HOLIDAYS: Record<string, string> = {
  "2026-12-25": "Christmas Day",
  "2026-12-26": "Boxing Day",
  "2026-12-28": "Boxing Day holiday",
  "2027-01-01": "New Year's Day",
  "2027-01-26": "Australia Day",
  "2027-03-26": "Good Friday",
  "2027-03-27": "The day after Good Friday",
  "2027-03-28": "Easter Sunday",
  "2027-03-29": "Easter Monday",
  "2027-04-26": "Anzac Day holiday",
  "2027-05-03": "Labour Day",
  "2027-08-11": "Royal Queensland Show (Brisbane)",
  "2027-10-04": "King's Birthday",
  "2027-12-25": "Christmas Day",
  "2027-12-26": "Boxing Day",
  "2027-12-27": "Christmas Day holiday",
  "2027-12-28": "Boxing Day holiday",
};

/** The last date the list above covers. The build fails if a forecast runs past it. */
export const HOLIDAYS_KNOWN_TO = "2027-12-31";

/** The name of the holiday, if the whole date is one. */
export function publicHoliday(date: string): string | null {
  return HOLIDAYS[date] ?? null;
}

const DAY = 1440;

/**
 * The first public holiday that any part of a stay falls on, including stays that run past
 * midnight into one. Every Christmas Eve is a part-day holiday from 6 pm.
 */
export function holidayDuring(date: string, arrive: number, stay: number): string | null {
  const leave = arrive + stay;
  for (let offset = 0; offset * DAY < leave; offset++) {
    const today = new Date(Date.parse(date) + offset * 86_400_000).toISOString().slice(0, 10);
    const whole = publicHoliday(today);
    if (whole) return whole;
    if (today.endsWith("-12-24") && leave - offset * DAY > 18 * 60) return "Christmas Eve, from 6 pm";
  }
  return null;
}
