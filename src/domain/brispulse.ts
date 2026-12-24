import type { Journey, Step } from "./journey.ts";

/** BrisPulse, the companion site, shows where services are right now. */
export const BRISPULSE = "https://brispulse.onrender.com/";

/** "444 bus", "F1 ferry", "Cleveland train" */
export function serviceName(step: Step): string {
  const kind = (step.vehicle ?? "Service").toLowerCase();
  const name = step.line ?? step.towards?.replace(/ station$/i, "");
  return name ? `${name} ${kind}` : kind;
}

/** The services of a trip that BrisPulse can show, each once. */
export function liveSteps(journey: Journey): Step[] {
  const seen = new Set<string>();
  return journey.steps.filter((step) => step.route !== null && !seen.has(step.route) && seen.add(step.route));
}

/**
 * The page for one route. Codes change a little with each timetable, so one that BrisPulse
 * did not list when this site was built goes to its list of routes instead of an error.
 */
export function routePage(step: Step, known: ReadonlySet<string>): { url: string; exact: boolean } {
  const exact = step.route !== null && known.has(step.route);
  return { url: `${BRISPULSE}#/routes${exact ? `/${encodeURIComponent(step.route!)}` : ""}`, exact };
}
