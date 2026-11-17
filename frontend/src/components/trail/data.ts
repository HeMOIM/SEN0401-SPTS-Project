import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Comparison, type Version, type VersionDetail } from "../../lib/api";
import { errorMessage, published } from "../../lib/helpers";
import type { ProofState } from "../ui/Marks";

/** Proof state of a version: anchored, anchor pending, or not anchored (unpublished ones never are). */
export function proofOf(row: Pick<Version, "status" | "anchorTx">): ProofState {
  if (!published(row.status)) return "none";
  if (row.anchorTx && row.status === "anchored") return "anchored";
  if (row.status === "anchor_pending" || row.status === "anchoring") return "pending";
  return row.anchorTx ? "anchored" : "none";
}

export type Loaded<T> = T | Error;

export const isLoaded = <T,>(value: Loaded<T> | undefined): value is T =>
  value !== undefined && !(value instanceof Error);

/**
 * Per-version clauses and per-pair comparisons for one app, fetched once and shared by the trail
 * rows, the compare list and the Answer map (GET /versions/{no} and /compare only).
 */
export function useTrailCache(slug: string) {
  const [details, setDetails] = useState(new Map<number, Loaded<VersionDetail>>());
  const [comparisons, setComparisons] = useState(new Map<string, Loaded<Comparison>>());
  const inflight = useRef(new Set<string>());
  // Comparisons run one at a time: the API's SPARQL parser is not safe under concurrent cold starts
  // (observed: parallel /compare calls returning 500 on a fresh demo API), and rows fill in order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    setDetails(new Map());
    setComparisons(new Map());
    inflight.current = new Set();
    queue.current = Promise.resolve();
  }, [slug]);
  const needDetail = useCallback(
    (no: number) => {
      const key = `d${no}`;
      if (inflight.current.has(key)) return;
      inflight.current.add(key);
      api
        .version(slug, no)
        .then(
          (detail) => detail,
          (error: unknown) => new Error(errorMessage(error)),
        )
        .then((value) => setDetails((map) => new Map(map).set(no, value)));
    },
    [slug],
  );
  const needComparison = useCallback(
    (from: number, to: number) => {
      const key = `${from}-${to}`;
      if (inflight.current.has(key)) return;
      inflight.current.add(key);
      queue.current = queue.current.then(() =>
        api
          .compare(slug, from, to)
          .then(
            (comparison) => comparison,
            (error: unknown) => new Error(errorMessage(error)),
          )
          .then((value) => setComparisons((map) => new Map(map).set(key, value))),
      );
    },
    [slug],
  );
  return { details, comparisons, needDetail, needComparison };
}

export type TrailCache = ReturnType<typeof useTrailCache>;

/** True while the media query matches (kept current). */
export function useMedia(query: string): boolean {
  const get = () => typeof window !== "undefined" && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
