import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Concept } from "../lib/api";
import { filterConcepts, kindKey, MAX_CONCEPTS, toggleConcept } from "../lib/concepts";
import { moveIndex } from "../lib/keyboard";

/**
 * Searchable multi-select for ontology concepts (ARIA combobox + multi-select listbox).
 * Type to filter, arrows to move, Enter to tick, Escape to close the list (a second Escape calls
 * onEscape). Selection is capped at MAX_CONCEPTS.
 */
export function ConceptPicker({
  concepts,
  value,
  onChange,
  label,
  onEscape,
  autoFocus = false,
}: {
  concepts: Concept[];
  value: string[];
  onChange: (next: string[]) => void;
  label: string;
  onEscape?: () => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const groups = useMemo(() => filterConcepts(concepts, query), [concepts, query]);
  const flat = useMemo(() => groups.flatMap((g) => g.concepts), [groups]);
  const byId = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);
  const full = value.length >= MAX_CONCEPTS;
  const optionId = (conceptId: string) => `${id}-option-${conceptId}`;
  const activeConcept = open ? flat[active] : undefined;

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    if (activeConcept)
      document.getElementById(optionId(activeConcept.id))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- optionId is derived from a stable id
  }, [activeConcept]);

  const toggle = (conceptId: string) => onChange(toggleConcept(value, conceptId));

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        if (!open) setOpen(true);
        else setActive((i) => moveIndex(i, event.key === "ArrowDown" ? 1 : -1, flat.length));
        break;
      case "Enter":
        event.preventDefault();
        if (open && activeConcept) toggle(activeConcept.id);
        else setOpen(true);
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        if (open) setOpen(false);
        else onEscape?.();
        break;
      case "Backspace":
        if (!query && value.length) onChange(value.slice(0, -1));
        break;
    }
  }

  return (
    <div
      className="picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label htmlFor={`${id}-input`} className="field-label">
        {label}
      </label>
      <p className="field-hint" id={`${id}-hint`} aria-live="polite">
        {full
          ? `${value.length} of ${MAX_CONCEPTS} selected. Remove one to add another.`
          : `${value.length} of ${MAX_CONCEPTS} selected. Type to filter, then use the arrow keys and Enter.`}
      </p>
      {value.length > 0 && (
        <ul className="picker-selected" aria-label="Selected concepts">
          {value.map((conceptId) => {
            const concept = byId.get(conceptId);
            const name = concept?.label ?? conceptId;
            return (
              <li key={conceptId}>
                <span className="tag tag-removable" data-kind={kindKey(concept?.kind)}>
                  <span className="tag-marker" aria-hidden="true" />
                  {name}
                  <button
                    type="button"
                    className="tag-remove"
                    aria-label={`Remove ${name}`}
                    onClick={() => {
                      toggle(conceptId);
                      inputRef.current?.focus();
                    }}
                  >
                    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="picker-control">
        <input
          ref={inputRef}
          id={`${id}-input`}
          name="concept-search"
          className="input"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={activeConcept ? optionId(activeConcept.id) : undefined}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search concepts, e.g. location…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {open && (
          <div
            className="picker-pop"
            id={`${id}-list`}
            role="listbox"
            aria-multiselectable="true"
            aria-label={label}
          >
            {groups.length === 0 && (
              <p className="picker-empty">No concept matches “{query}”. Try a broader word.</p>
            )}
            {groups.map((group) => (
              <div role="group" aria-labelledby={`${id}-group-${group.kind}`} key={group.kind}>
                <div className="picker-group" id={`${id}-group-${group.kind}`} role="presentation">
                  {group.label}
                </div>
                {group.concepts.map((concept) => {
                  const checked = value.includes(concept.id);
                  const disabled = !checked && full;
                  return (
                    <div
                      key={concept.id}
                      id={optionId(concept.id)}
                      role="option"
                      className="picker-option"
                      aria-selected={checked}
                      aria-disabled={disabled || undefined}
                      data-active={activeConcept?.id === concept.id || undefined}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseMove={() => setActive(flat.indexOf(concept))}
                      onClick={() => !disabled && toggle(concept.id)}
                    >
                      <span className="checkbox" data-checked={checked || undefined} aria-hidden="true">
                        <svg viewBox="0 0 16 16" width="12" height="12">
                          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" />
                        </svg>
                      </span>
                      <span className="picker-option-label">{concept.label}</span>
                      <span className="tag-marker" data-kind={kindKey(concept.kind)} aria-hidden="true" />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
