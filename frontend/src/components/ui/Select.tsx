import type { ReactNode } from "react";
import {
  Button,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select as AriaSelect,
  SelectValue,
  Text,
  type Key,
} from "react-aria-components";
import { Check, Chevron } from "./icons";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

export interface SelectOption {
  id: string;
  label: string;
  isDisabled?: boolean;
}

export interface SelectProps {
  label: ReactNode;
  options: SelectOption[];
  value: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: ReactNode;
  isDisabled?: boolean;
  /** Extra ids for aria-describedby (e.g. a reason printed elsewhere). */
  describedBy?: string;
  className?: string;
  /** Class names on the trigger, for the gallery's forced hover/focus states. */
  triggerClassName?: string;
  name?: string;
}

/**
 * Select-only combobox drawn by the app: trigger with value + chevron, listbox popover below
 * (40px options; focused = band, selected = shade + check). Type-ahead, Home/End and Escape come
 * from react-aria.
 */
export function Select({
  label,
  options,
  value,
  onChange,
  placeholder = "Choose one",
  hint,
  isDisabled,
  describedBy,
  className,
  triggerClassName,
  name,
}: SelectProps) {
  return (
    <AriaSelect
      className={cx("ui-field", "ui-select", className)}
      value={value}
      onChange={(key: Key | null) => key !== null && onChange(String(key))}
      placeholder={placeholder}
      isDisabled={isDisabled}
      aria-describedby={describedBy}
      name={name}
    >
      <Label className="ui-label">{label}</Label>
      <Button className={cx("ui-select-trigger", triggerClassName)}>
        <SelectValue className="ui-select-value" />
        <Chevron className="ui-select-chevron" />
      </Button>
      {hint && (
        <Text slot="description" className="ui-hint">
          {hint}
        </Text>
      )}
      <Popover className="ui-popover ui-select-popover" offset={4} placement="bottom start">
        <OptionList options={options} />
      </Popover>
    </AriaSelect>
  );
}

/** The listbox inside the popover; also drawn alone in the /_ui gallery to show the open state. */
export function OptionList({
  options,
  focusedId,
  ...props
}: {
  options: SelectOption[];
  focusedId?: string;
  "aria-label"?: string;
  selectedKeys?: string[];
}) {
  return (
    <ListBox
      className="ui-listbox"
      items={options}
      aria-label={props["aria-label"]}
      selectionMode={props.selectedKeys ? "single" : undefined}
      selectedKeys={props.selectedKeys}
    >
      {(option) => (
        <ListBoxItem
          id={option.id}
          textValue={option.label}
          isDisabled={option.isDisabled}
          className={cx("ui-option", option.id === focusedId && "is-focus")}
        >
          {({ isSelected }) => (
            <>
              <span className="ui-option-label">{option.label}</span>
              {isSelected && <Check className="ui-option-check" />}
            </>
          )}
        </ListBoxItem>
      )}
    </ListBox>
  );
}
