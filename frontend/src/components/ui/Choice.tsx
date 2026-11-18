import { useRef, type ReactNode } from "react";
import {
  Checkbox as AriaCheckbox,
  Label,
  Radio,
  RadioGroup,
  Text,
  type CheckboxProps as AriaCheckboxProps,
} from "react-aria-components";
import { Bar, Check } from "./icons";
import { useSlide } from "./slide";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** 18px square, 1.5px ink stroke; checked = ink fill with a drawn check; indeterminate = a bar. */
export function Checkbox({
  children,
  className,
  ...props
}: Omit<AriaCheckboxProps, "children" | "className"> & { children: ReactNode; className?: string }) {
  return (
    <AriaCheckbox {...props} className={cx("ui-checkbox", className)}>
      {({ isSelected, isIndeterminate }) => (
        <>
          <span className="ui-checkbox-box" aria-hidden="true">
            {isIndeterminate ? <Bar size={14} /> : isSelected ? <Check size={14} /> : null}
          </span>
          <span className="ui-checkbox-label">{children}</span>
        </>
      )}
    </AriaCheckbox>
  );
}

export interface ChoiceOption {
  id: string;
  label: string;
  isDisabled?: boolean;
  /** Gallery only: draw a forced state. */
  className?: string;
}

/**
 * Radio group drawn as a joined set of 44px segments inside a 1.5px field border; the selected
 * segment is shaded with a 3px ink underline (unlike document tabs, which are bare text).
 * (e.g. Verify source: Tracked copy | Upload a file). Arrow keys move the choice. One selected
 * background slides between the segments (transform only, drawn in place on first paint).
 */
export function SegmentedChoice({
  label,
  options,
  value,
  onChange,
  hint,
  isDisabled,
  className,
  hideLabel,
}: {
  label: ReactNode;
  options: ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  isDisabled?: boolean;
  className?: string;
  /** Keep the group label for assistive tech only (the options say enough on screen). */
  hideLabel?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const { box, mode } = useSlide(frame, ".ui-segment[data-selected]", value);
  return (
    <RadioGroup
      className={cx("ui-field", "ui-segmented", className)}
      orientation="horizontal"
      value={value}
      onChange={onChange}
      isDisabled={isDisabled}
    >
      <Label className={hideLabel ? "sr-only" : "ui-label"}>{label}</Label>
      <div className="ui-segments" ref={frame} data-slide={mode}>
        {box && (
          <>
            <span
              className="ui-segment-fill"
              aria-hidden="true"
              style={{ transform: `translate(${box.x}px, ${box.y}px) scale(${box.w}, ${box.h})` }}
            />
            <span
              className="ui-segment-bar"
              aria-hidden="true"
              style={{ transform: `translate(${box.x}px, ${box.y + box.h - 3}px) scaleX(${box.w})` }}
            />
          </>
        )}
        {options.map((option) => (
          <Radio
            key={option.id}
            value={option.id}
            isDisabled={option.isDisabled}
            className={cx("ui-segment", option.className)}
          >
            {option.label}
          </Radio>
        ))}
      </div>
      {hint && (
        <Text slot="description" className="ui-hint">
          {hint}
        </Text>
      )}
    </RadioGroup>
  );
}

/** The same radio group as a vertical list with drawn dots, for longer option labels. */
export function RadioList({
  label,
  options,
  value,
  onChange,
  hint,
  isDisabled,
  className,
}: {
  label: ReactNode;
  options: ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  isDisabled?: boolean;
  className?: string;
}) {
  return (
    <RadioGroup
      className={cx("ui-field", "ui-radios", className)}
      value={value}
      onChange={onChange}
      isDisabled={isDisabled}
    >
      <Label className="ui-label">{label}</Label>
      {options.map((option) => (
        <Radio
          key={option.id}
          value={option.id}
          isDisabled={option.isDisabled}
          className={cx("ui-radio", option.className)}
        >
          <span className="ui-radio-dot" aria-hidden="true" />
          <span>{option.label}</span>
        </Radio>
      ))}
      {hint && (
        <Text slot="description" className="ui-hint">
          {hint}
        </Text>
      )}
    </RadioGroup>
  );
}
