import { useEffect, useState, type DependencyList } from "react";
import type { Clause, ConceptChip } from "./lib/api";
import { errorMessage } from "./lib/helpers";
export function useLoad<T>(loader: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<{
    data?: T;
    error?: string;
    loading: boolean;
  }>({ loading: true });
  useEffect(() => {
    let active = true;
    setState({ loading: true });
    loader()
      .then((data) => {
        if (active) setState({ data, loading: false });
      })
      .catch((error) => {
        if (active) setState({ error: errorMessage(error), loading: false });
      });
    return () => {
      active = false;
    };
  }, deps);
  return state;
}
export function ErrorNotice({ message }: { message?: string }) {
  return message ? (
    <p className="notice error" role="alert">
      {message}
    </p>
  ) : null;
}
export function Loading() {
  return (
    <p className="muted" role="status">
      Loading…
    </p>
  );
}
export function Chips({ items }: { items: ConceptChip[] }) {
  return (
    <span className="chips">
      {items.map((item) => (
        <span
          key={item.id}
          className="chip"
          data-kind={item.kind?.replaceAll(" ", "")}
        >
          {item.label}
        </span>
      ))}
    </span>
  );
}
export function Badge({ children }: { children: string }) {
  return <span className="badge">{children.replaceAll("_", " ")}</span>;
}
export function ClausePair({
  oldClause,
  newClause,
}: {
  oldClause: Clause | null;
  newClause: Clause | null;
}) {
  return (
    <div className="clause-pair">
      {[
        { label: "Before", clause: oldClause },
        { label: "After", clause: newClause },
      ].map(({ label, clause }) => (
        <div key={label} className="clause">
          <span className="eyebrow">{label}</span>
          {clause ? (
            <>
              <code>{clause.id}</code>
              <p>{clause.text}</p>
            </>
          ) : (
            <p className="muted">No clause</p>
          )}
        </div>
      ))}
    </div>
  );
}
