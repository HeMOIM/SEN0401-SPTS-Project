import type { ReactNode } from "react";
import { diffWords } from "../../lib/diff";

export type ProofState = "anchored" | "pending" | "none" | "mismatch";

const PROOF_WORDS: Record<ProofState, string> = {
  anchored: "Anchored",
  pending: "Anchor pending",
  none: "Not anchored",
  mismatch: "Mismatch",
};

/** Proof is a word plus a square: filled = anchored, dashed = pending, hollow = not anchored, ≠ = mismatch. */
export function ProofMark({ state, children }: { state: ProofState; children?: ReactNode }) {
  return (
    <span className="ui-proof" data-state={state}>
      {state === "mismatch" ? (
        <span className="ui-proof-ne" aria-hidden="true">
          ≠
        </span>
      ) : (
        <svg
          className="ui-proof-square"
          viewBox="0 0 10 10"
          width="10"
          height="10"
          aria-hidden="true"
          focusable="false"
        >
          {state === "anchored" ? (
            <rect x="0" y="0" width="10" height="10" fill="currentColor" />
          ) : (
            <rect
              x="0.75"
              y="0.75"
              width="8.5"
              height="8.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray={state === "pending" ? "2 1.5" : undefined}
            />
          )}
        </svg>
      )}
      <span>{children ?? PROOF_WORDS[state]}</span>
    </span>
  );
}

/** The "!" square that leads every error line. */
export function ErrorMark() {
  return (
    <svg
      className="ui-error-mark"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="0.75"
        y="0.75"
        width="14.5"
        height="14.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path d="M8 4v5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M8 10.75v1.5" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

/** An error line: the "!" square plus the message in ink, announced when it appears. */
export function ErrorLine({ message, id, className }: { message?: string; id?: string; className?: string }) {
  if (!message) return null;
  return (
    <p className={className ? `ui-error ${className}` : "ui-error"} role="alert" id={id}>
      <ErrorMark />
      <span>{message}</span>
    </p>
  );
}

/** One word-level run: added = accent tint + 2px ink underline, removed = struck and muted; both named for screen readers. */
function Run({ type, text }: { type: "equal" | "added" | "removed"; text: string }) {
  if (type === "added")
    return (
      <ins className="ui-word-added">
        <span className="sr-only">Added: </span>
        {text}
      </ins>
    );
  if (type === "removed")
    return (
      <del className="ui-word-removed">
        <span className="sr-only">Removed: </span>
        {text}
      </del>
    );
  return <>{text}</>;
}

/** A clause with word marks: word-level for a modified pair, the whole clause for an added or removed one. */
export function ClauseDiff({ before, after }: { before?: string | null; after?: string | null }) {
  const parts =
    before != null && after != null
      ? diffWords(before, after)
      : before != null
        ? [{ type: "removed" as const, text: before }]
        : [{ type: "added" as const, text: after ?? "" }];
  return (
    <>
      {parts.map((part, i) => (
        <Run key={i} type={part.type} text={part.text} />
      ))}
    </>
  );
}
