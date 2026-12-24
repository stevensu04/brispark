import { ArrowUpRight } from "lucide-react";
import { useEffect } from "react";
import { useBrisPulseRoutes, wakeBrisPulse } from "../data/brispulse.ts";
import { routePage, serviceName } from "../domain/brispulse.ts";
import type { Step } from "../domain/journey.ts";

/** `soon`: within the hour. BrisPulse shows only the present, so a later trip is told to look again before leaving. */
export function BrisPulseLink({ step, soon, className = "out" }: { step: Step; soon: boolean; className?: string }) {
  const routes = useBrisPulseRoutes();
  useEffect(() => {
    if (soon) wakeBrisPulse();
  }, [soon]);
  if (!routes) return null;
  const { url, exact } = routePage(step, routes);
  const name = serviceName(step);
  return (
    <a className={className} href={url} target="_blank" rel="noreferrer">
      <span>
        {!exact ? `Find the ${name}` : soon ? `See the ${name} live` : `Before you leave, check the ${name}`} on{" "}
        {/* The arrow stays with the last word when a long link wraps. */}
        <span className="together">
          BrisPulse
          <ArrowUpRight size={16} aria-hidden="true" />
        </span>
      </span>
    </a>
  );
}
