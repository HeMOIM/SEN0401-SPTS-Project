import { useEffect, useRef, useState } from "react";
import { diffWords } from "../lib/diff";
import type { MarkedPart } from "../lib/evidence";

/** One redline run: struck removals, underlined insertions, with words for screen readers. */
function Mark({ part }: { part: { type: string; text: string } }) {
  if (part.type === "removed")
    return (
      <del>
        <span className="sr-only">[removed: </span>
        {part.text}
        <span className="sr-only">]</span>
      </del>
    );
  if (part.type === "added")
    return (
      <ins>
        <span className="sr-only">[added: </span>
        {part.text}
        <span className="sr-only">]</span>
      </ins>
    );
  return <>{part.text}</>;
}

/** A clause as one redline paragraph: word-level for modified pairs, whole clause otherwise. */
export function InlineRedline({ before, after }: { before?: string | null; after?: string | null }) {
  const parts =
    before != null && after != null
      ? diffWords(before, after)
      : before != null
        ? [{ type: "removed" as const, text: before }]
        : [{ type: "added" as const, text: after ?? "" }];
  return (
    <p className="clause redline">
      {parts.map((part, i) => (
        <Mark key={i} part={part} />
      ))}
    </p>
  );
}

/** One side of an evidence clause, with cited words under the highlighter. */
export function ClauseText({ parts }: { parts: MarkedPart[] }) {
  return (
    <p className="clause redline">
      {parts.map((part, i) =>
        part.cited ? (
          <mark className="hl" key={i}>
            <Mark part={part} />
          </mark>
        ) : (
          <Mark key={i} part={part} />
        ),
      )}
    </p>
  );
}

/** Adds `is-seen` the first time the element scrolls into view (drives the highlighter sweep). */
export function useSeenOnce<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}
