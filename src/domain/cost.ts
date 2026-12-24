import { weekdayOf, type Weekday } from "./schedule.ts";
import type { Zone } from "./types.ts";

const DAY = 1440;
/** The council charges its weekday rate until 7 pm, then the evening and weekend rate. */
const EVENING = 19 * 60;

export interface Cost {
  dollars: number;
  /** True for the free 15 minutes, which still need a number plate entered. */
  freeFifteen: boolean;
}

/**
 * What a stay costs, counting only the hours the meter charges.
 * Returns null when a rate it needs is not published: an unknown price is not a free one.
 */
export function parkingCost(zone: Zone, date: string, arrive: number, stay: number): Cost | null {
  if (!zone.paidHours) return null;
  if (zone.freeFifteen && stay <= 15) return { dollars: 0, freeFifteen: true };
  let total = 0;
  for (let offset = 0; offset * DAY < arrive + stay; offset++) {
    const day = ((weekdayOf(date) + offset) % 7) as Weekday;
    const from = Math.max(arrive - offset * DAY, 0);
    const to = Math.min(arrive + stay - offset * DAY, DAY);
    const weekend = day === 0 || day === 6;
    let weekdayPart = 0;
    let offPeakPart = 0;
    for (const w of zone.paidHours) {
      if (!w.days.includes(day)) continue;
      const start = Math.max(w.start, from);
      const end = Math.min(w.end, to);
      if (end <= start) continue;
      const daytime = weekend ? 0 : Math.max(0, Math.min(end, EVENING) - start);
      weekdayPart += daytime;
      offPeakPart += end - start - daytime;
    }
    if ((weekdayPart > 0 && zone.rates.weekday === null) || (offPeakPart > 0 && zone.rates.offPeak === null)) return null;
    const daytimeCost = Math.min((weekdayPart / 60) * (zone.rates.weekday ?? 0), zone.caps.weekday ?? Infinity);
    const offPeakCost = (offPeakPart / 60) * (zone.rates.offPeak ?? 0);
    total += daytimeCost + (weekend ? Math.min(offPeakCost, zone.caps.weekend ?? Infinity) : offPeakCost);
  }
  return { dollars: Math.round(total * 100) / 100, freeFifteen: false };
}
