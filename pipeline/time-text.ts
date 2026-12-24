import type { Weekday } from "../src/domain/schedule.ts";

/** Reads the times and days in the council's hand-typed meter text. */

export interface TimeToken {
  type: "time";
  start: number;
  end: number;
}
export interface DaysToken {
  type: "days";
  days: Weekday[];
}
export interface TextToken {
  type: "text";
  text: string;
}
export type Token = TimeToken | DaysToken | TextToken;

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5];
export const EVERY_DAY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

const DAY_WORDS: [RegExp, Weekday[]][] = [
  [/^(MON|M)-(FRI|F)$/, WEEKDAYS],
  [/^SCHOOL DAYS$/, WEEKDAYS],
  [/^MON-SAT$/, [1, 2, 3, 4, 5, 6]],
  [/^(SAT[-,]SUN|S-S)$/, [0, 6]],
  [/^SAT$/, [6]],
  [/^SUN$/, [0]],
  [/^7 DAYS$/, EVERY_DAY],
];

const TIME = String.raw`(\d{1,2})(?::(\d{2}))?\s*(AM|PM|NOON)?\s*-\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM|NOON)\b`;
const DAYS = String.raw`\b(?:MON-FRI|MON-SAT|M-FRI|M-F|SAT[-,]SUN|S-S|SAT|SUN|7 DAYS|SCHOOL DAYS)\b`;

function minutes(hour: string, minute: string | undefined, half: string): number {
  const h = Number(hour) % 12;
  return (half === "AM" ? h : h + 12) * 60 + Number(minute ?? 0);
}

export function daysFrom(text: string): Weekday[] | null {
  return DAY_WORDS.find(([pattern]) => pattern.test(text.trim().toUpperCase()))?.[1] ?? null;
}

export function tokenise(raw: string): Token[] {
  const text = raw.toUpperCase();
  const tokens: Token[] = [];
  let last = 0;
  const push = (from: number, to: number) => {
    const between = text.slice(from, to).replace(/[\s,&().]+/g, " ").trim();
    if (between) tokens.push({ type: "text", text: between });
  };
  for (const match of text.matchAll(new RegExp(`${TIME}|${DAYS}`, "g"))) {
    push(last, match.index);
    last = match.index + match[0].length;
    const [, h1, m1, half1, h2, m2, half2] = match;
    if (h1 === undefined || h2 === undefined || half2 === undefined) {
      tokens.push({ type: "days", days: daysFrom(match[0])! });
      continue;
    }
    // "2-7PM" leaves the first half out: assume the same half, unless that runs backwards.
    let start = minutes(h1, m1, half1 ?? half2);
    // Midnight at the end of a span is the end of that day, not its start.
    const end = minutes(h2, m2, half2) || 1440;
    if (half1 === undefined && start >= end) start -= 720;
    tokens.push({ type: "time", start, end });
  }
  push(last, text.length);
  return tokens;
}
