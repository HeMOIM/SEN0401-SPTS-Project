import {
  startTransition,
  useEffect,
  useState,
  ViewTransition,
  type DependencyList,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import type { ConceptChip, Change } from "../lib/api";
import { KIND_LABELS, kindKey } from "../lib/concepts";
import { errorMessage } from "../lib/helpers";

export interface LoadState<T> {
  data?: T;
  error?: string;
  loading: boolean;
}

/**
 * Load data for a view. Keeps the previous data while reloading (callers decide whether to show
 * it) and commits results inside a transition so <ViewTransition> reveals can animate.
 */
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
        if (active)
          startTransition(() => setState({ error: errorMessage(error), loading: false }));
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are supplied by the caller
  }, deps);
  return state;
}

/** Route-level view transition: a short fade between pages (none with reduced motion). */
export function Page({ title, children }: { title?: string; children: ReactNode }) {
  useEffect(() => {
    document.title = title ? `${title} | ClauseTrail` : "ClauseTrail";
  }, [title]);
  return (
    <ViewTransition enter="page-enter" exit="page-exit" default="none">
      <div className="page">{children}</div>
    </ViewTransition>
  );
}

/** Fade loaded content in when it replaces its skeleton. */
export function Reveal({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="reveal" default="none">
      {children}
    </ViewTransition>
  );
}

export function ErrorIcon() {
  return (
    <svg className="notice-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M8 1.5 15 14H1L8 1.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 6v3.6M8 11.4v.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function ErrorNotice({ message, id }: { message?: string; id?: string }) {
  if (!message) return null;
  return (
    <p className="notice notice-error" role="alert" id={id}>
      <ErrorIcon />
      <span>{message}</span>
    </p>
  );
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function Skeleton({ className = "", width }: { className?: string; width?: string }) {
  return <span className={`skeleton ${className}`} style={width ? { width } : undefined} aria-hidden="true" />;
}

/** Wraps skeleton markup: hidden from assistive tech, with one polite "Loading…" status. */
export function Loading({ label = "Loading…", children }: { label?: string; children: ReactNode }) {
  return (
    <div className="loading" aria-busy="true">
      <p className="sr-only" role="status">
        {label}
      </p>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

export function ConceptTag({ chip }: { chip: ConceptChip }) {
  const kind = kindKey(chip.kind);
  return (
    <span className="tag" data-kind={kind} title={chip.kind ? KIND_LABELS[kind] : undefined}>
      <span className="tag-marker" aria-hidden="true" />
      {chip.label}
    </span>
  );
}

export function Tags({ items, label }: { items: ConceptChip[]; label?: string }) {
  if (!items.length) return null;
  return (
    <ul className="tags" aria-label={label}>
      {items.map((item) => (
        <li key={item.id}>
          <ConceptTag chip={item} />
        </li>
      ))}
    </ul>
  );
}

const CHANGE_LABELS: Record<Change["changeType"], string> = {
  added: "Added",
  removed: "Removed",
  modified: "Modified",
};
export function ChangeTypeTag({ type }: { type: Change["changeType"] }) {
  return (
    <span className="change-type" data-type={type}>
      {CHANGE_LABELS[type]}
    </span>
  );
}

export function ExternalLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="breadcrumb">
      <ol>
        {items.map((item, i) => (
          <li key={`${item.label}-${i}`}>
            {item.to ? (
              <Link to={item.to}>{item.label}</Link>
            ) : (
              <span aria-current="page">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** First and last characters of a long hex id, e.g. "0xf5d9…4b00". */
export const shortHash = (hash: string, keep = 6) =>
  hash.length > keep * 2 + 3 ? `${hash.slice(0, keep)}…${hash.slice(-4)}` : hash;
