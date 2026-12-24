import { useCallback, useEffect, useState } from "react";
import { loadCouncil, type Council } from "./council.ts";

export type CouncilState = { status: "loading" } | { status: "failed" } | { status: "ready"; council: Council };

export function useCouncil(date: string): [CouncilState, retry: () => void] {
  const [state, setState] = useState<CouncilState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    loadCouncil(date).then(
      (council) => current && setState({ status: "ready", council }),
      () => current && setState({ status: "failed" }),
    );
    return () => {
      current = false;
    };
  }, [date, attempt]);
  return [state, useCallback(() => setAttempt((n) => n + 1), [])];
}
