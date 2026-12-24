import { BadgeCheck, CalendarClock, ChartColumn, CircleHelp, MapPin, type LucideIcon } from "lucide-react";
import type { Ease } from "../domain/nearby.ts";

export const EASE_WORDS: Record<Ease, string> = { easy: "Usually easy", tight: "Can be tight", hard: "Usually hard" };
const BARS: Record<Ease, number> = { easy: 1, tight: 2, hard: 3 };

/** Difficulty as bars and words. One colour only: red and green already mean data status in BrisPulse. */
export function EaseLabel({ ease }: { ease: Ease }) {
  return (
    <span className="ease">
      <svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <rect key={i} x={i * 7} y={10 - i * 5} width="5" height={6 + i * 5} rx="1.5" className={i < BARS[ease] ? "on" : "off"} />
        ))}
      </svg>
      {EASE_WORDS[ease]}
    </span>
  );
}

const KINDS = { Forecast: ChartColumn, Checked: BadgeCheck, "Location only": MapPin, Timetable: CalendarClock, "No data": CircleHelp } satisfies Record<string, LucideIcon>;
export type DataKind = keyof typeof KINDS;

/** Where a number comes from. Shown on every option. */
export function DataTag({ kind, detail }: { kind: DataKind; detail?: string }) {
  const Icon = KINDS[kind];
  return (
    <span className="tag">
      <Icon size={14} aria-hidden="true" />
      {kind}
      {detail && ` ${detail}`}
    </span>
  );
}
