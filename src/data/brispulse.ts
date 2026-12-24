import { useEffect, useState } from "react";
import { BRISPULSE } from "../domain/brispulse.ts";
import { loadBrisPulseRoutes } from "./council.ts";

const NONE: ReadonlySet<string> = new Set();

/** Null while loading. If the list cannot be loaded, links go to BrisPulse's own list of routes. */
export function useBrisPulseRoutes(): ReadonlySet<string> | null {
  const [routes, setRoutes] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    let current = true;
    loadBrisPulseRoutes().then(
      (found) => current && setRoutes(found),
      () => current && setRoutes(NONE),
    );
    return () => {
      current = false;
    };
  }, []);
  return routes;
}

let woken = false;

/**
 * BrisPulse sleeps when nobody uses it and needs up to two minutes to start. When someone is about
 * to leave, one empty request starts it early. It says nothing about the trip, and its answer is not read.
 */
export function wakeBrisPulse(): void {
  if (woken) return;
  woken = true;
  fetch(`${BRISPULSE}api/v1/status`, { mode: "no-cors", credentials: "omit" }).catch(() => undefined);
}
