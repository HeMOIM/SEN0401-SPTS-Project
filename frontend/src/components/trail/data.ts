import { useCallback, useEffect, useRef, useState } from "react";
import type { Comparison, Version, VersionDetail } from "../../lib/api";
import { memoApi, recallAll } from "../../lib/memo";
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

/** What this session already holds for an app: its fetched versions and comparisons. */
function seed(slug: string) {
  const details = new Map<number, Loaded<VersionDetail>>();
  const comparisons = new Map<string, Loaded<Comparison>>();
  for (const [no, detail] of recallAll<VersionDetail>(`version:${slug}:`)) details.set(Number(no), detail);
  for (const [pair, comparison] of recallAll<Comparison>(`compare:${slug}:`)) comparisons.set(pair, comparison);
  return { details, comparisons };
}

/**
 * Per-version clauses and per-pair comparisons for one app, fetched once and shared by the trail
 * rows, the compare list and the Answer map (GET /versions/{no} and /compare only). It starts from
 * what the session already fetched (lib/memo), so a page drawn right after another one shows the
 * same strips on its first render.
 */
export function useTrailCache(slug: string) {
  const [details, setDetails] = useState(() => seed(slug).details);
  const [comparisons, setComparisons] = useState(() => seed(slug).comparisons);
  const inflight = useRef(new Set<string>());
  // Comparisons run one at a time: the API's SPARQL parser is not safe under concurrent cold starts
  // (observed: parallel /compare calls returning 500 on a fresh demo API), and rows fill in order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const seededFor = useRef(slug);
  useEffect(() => {
    if (seededFor.current === slug) return;
    seededFor.current = slug;
    const next = seed(slug);
    setDetails(next.details);
    setComparisons(next.comparisons);
    inflight.current = new Set();
    queue.current = Promise.resolve();
  }, [slug]);
  const needDetail = useCallback(
    (no: number) => {
      const key = `d${no}`;
      if (inflight.current.has(key)) return;
      inflight.current.add(key);
      memoApi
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
        memoApi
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
