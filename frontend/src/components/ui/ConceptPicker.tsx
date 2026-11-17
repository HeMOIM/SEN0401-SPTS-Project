import { useMemo, useState, type ReactElement } from "react";
import {
  Autocomplete,
  Dialog,
  DialogTrigger,
  Header,
  Heading,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Popover,
  type Selection,
} from "react-aria-components";
import type { Concept } from "../../lib/api";
import { filterConcepts, MAX_CONCEPTS } from "../../lib/concepts";
import { Button } from "./Button";
import { TextField } from "./TextField";
import { Check } from "./icons";

/** New picked order: the kept ids in their old order, newly ticked ones appended, at most `max`. */
export function nextPicked(previous: readonly string[], selection: Selection, max = MAX_CONCEPTS): string[] {
  if (selection === "all") return [...previous];
  const next = [...selection].map(String);
  return [...previous.filter((id) => next.includes(id)), ...next.filter((id) => !previous.includes(id))].slice(0, max);
}

/**
 * The concept picker, opened from a "Correct" button in a popover: a filter field over a checkbox
 * list grouped by kind (arrow keys move, Enter or a click ticks), at most 8 concepts, Save and Cancel.
 * Escape closes it and focus returns to the button.
 */
export function ConceptPicker({
  trigger,
  isOpen,
  onOpenChange,
  concepts,
  initial,
  title,
  onSave,
}: {
  trigger: ReactElement;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  concepts: Concept[];
  initial: string[];
  title: string;
  onSave: (ids: string[]) => void;
}) {
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={onOpenChange}>
      {trigger}
      <Popover className="ui-popover ui-picker-popover" placement="bottom start" offset={4}>
        <Dialog className="ui-picker">
          {({ close }) => (
            <PickerBody
              concepts={concepts}
              initial={initial}
              title={title}
              onSave={(ids) => {
                onSave(ids);
                close();
              }}
              onCancel={close}
            />
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

function PickerBody({
  concepts,
  initial,
  title,
  onSave,
  onCancel,
}: {
  concepts: Concept[];
  initial: string[];
  title: string;
  onSave: (ids: string[]) => void;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>(() => initial.slice(0, MAX_CONCEPTS));
  const groups = useMemo(() => filterConcepts(concepts, query), [concepts, query]);
  const labels = useMemo(() => new Map(concepts.map((c) => [c.id, c.label])), [concepts]);
  const full = picked.length >= MAX_CONCEPTS;
  const disabledKeys = full ? concepts.filter((c) => !picked.includes(c.id)).map((c) => c.id) : [];
  return (
    // One Escape closes the picker, also from the filter field (which would otherwise clear first).
    <div
      className="ui-picker-body"
      onKeyDownCapture={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <Heading slot="title" className="ui-picker-title">
        {title}
      </Heading>
      <Autocomplete inputValue={query} onInputChange={setQuery}>
        <TextField
          className="ui-picker-filter"
          label="Filter concepts"
          placeholder="Type a word, e.g. location"
          autoFocus
          autoComplete="off"
          spellCheck="false"
        />
        <ListBox
          className="ui-listbox ui-picker-list"
          aria-label="Concepts, grouped by kind"
          selectionMode="multiple"
          selectedKeys={picked}
          disabledKeys={disabledKeys}
          onSelectionChange={(selection) => setPicked((previous) => nextPicked(previous, selection))}
          renderEmptyState={() => <p className="ui-listbox-empty">No concept matches “{query}”. Try a broader word.</p>}
        >
          {groups.map((group) => (
            <ListBoxSection key={group.kind} id={group.kind} className="ui-picker-section">
              <Header className="ui-picker-group">{group.label}</Header>
              {group.concepts.map((concept) => (
                <ListBoxItem
                  key={concept.id}
                  id={concept.id}
                  textValue={concept.label}
                  className="ui-option ui-picker-option"
                >
                  {({ isSelected }) => (
                    <>
                      <span className="ui-picker-box" aria-hidden="true">
                        {isSelected && <Check size={14} />}
                      </span>
                      <span className="ui-option-label">{concept.label}</span>
                    </>
                  )}
                </ListBoxItem>
              ))}
            </ListBoxSection>
          ))}
        </ListBox>
      </Autocomplete>
      <p className="ui-picker-count" aria-live="polite">
        {picked.length} of {MAX_CONCEPTS} selected
        {full ? ". Remove one to add another." : ""}
      </p>
      {picked.length > 0 && (
        <p className="ui-picker-picked">{picked.map((id) => labels.get(id) ?? id).join(", ")}</p>
      )}
      <div className="ui-picker-actions">
        <Button
          variant="primary"
          onPress={() => onSave(picked)}
          disabledReason={picked.length === 0 ? "Tick at least one concept." : undefined}
        >
          Save
        </Button>
        <Button variant="secondary" onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
