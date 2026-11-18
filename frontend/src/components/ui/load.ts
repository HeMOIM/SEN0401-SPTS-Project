import { startTransition, useEffect, useState, type DependencyList } from "react";
import { errorMessage } from "../../lib/helpers";
import { isDemo } from "../../lib/demo";

export interface LoadState<T> {
  data?: T;
  error?: string;
  loading: boolean;
}

/** Load data for a view; keeps the previous data while reloading (callers decide whether to show it). */
export function useLoad<T>(loader: () => Promise<T>, deps: DependencyList): LoadState<T> {
  const [state, setState] = useState<LoadState<T>>({ loading: true });
  useEffect(() => {
    let active = true;
    setState((previous) => ({ data: previous.data, loading: true }));
    loader()
      .then((data) => {
        if (active) startTransition(() => setState({ data, loading: false }));
      })
      .catch((error: unknown) => {
        if (active) startTransition(() => setState({ error: errorMessage(error), loading: false }));
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are supplied by the caller
  }, deps);
  return state;
}

/** The site's name in document titles: "ClauseTrail", or "ClauseTrail demo" under /demo. */
export const SITE_TITLE = isDemo ? "ClauseTrail demo" : "ClauseTrail";

/** Document title: "<title> | ClauseTrail", or just "ClauseTrail". */
export function useTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE_TITLE}` : SITE_TITLE;
  }, [title]);
}
