import { useSyncExternalStore } from "react";

function subscribe(listener: () => void): () => void {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

/** "#/compare?to=1,2" -> { path: "/compare", query: "to=1,2" } */
export function useRoute(): { path: string; query: string } {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => "");
  const [path, query] = hash.replace(/^#/, "").split(/\?(.*)/s);
  return { path: path || "/", query: query ?? "" };
}
