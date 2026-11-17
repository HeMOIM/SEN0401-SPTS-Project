import type { ReactNode } from "react";
import {
  Button,
  Calendar as AriaCalendar,
  CalendarCell,
  CalendarGrid,
  DateInput,
  DatePicker as AriaDatePicker,
  DateSegment,
  Dialog,
  FieldError,
  Group,
  Heading,
  Label,
  Popover,
  Text,
  type DateValue,
} from "react-aria-components";
import { parseDate } from "@internationalized/date";
import { Chevron } from "./icons";
import { ErrorMark } from "./Marks";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** "2026-02-02" -> CalendarDate, or null for an empty or malformed value. */
export function toDateValue(iso: string | null | undefined): DateValue | null {
  if (!iso) return null;
  try {
    return parseDate(iso.slice(0, 10));
  } catch {
    return null;
  }
}

export interface DatePickerProps {
  label: ReactNode;
  /** ISO date "YYYY-MM-DD" or "" for empty. */
  value: string;
  onChange: (iso: string) => void;
  hint?: ReactNode;
  error?: string;
  isDisabled?: boolean;
  minValue?: string;
  maxValue?: string;
  describedBy?: string;
  className?: string;
  groupClassName?: string;
}

/** Segmented date field (day / month / year) with a calendar popover behind a drawn chevron. */
export function DatePicker({
  label,
  value,
  onChange,
  hint,
  error,
  isDisabled,
  minValue,
  maxValue,
  describedBy,
  className,
  groupClassName,
}: DatePickerProps) {
  // The wrapper also holds react-aria's hidden form <input type="date">, rendered beside the picker.
  return (
    <div className={cx("ui-date-wrap", className)}>
      <AriaDatePicker
        className="ui-field ui-date"
        value={toDateValue(value)}
        onChange={(date) => onChange(date ? date.toString() : "")}
        granularity="day"
        isDisabled={isDisabled}
        isInvalid={Boolean(error)}
        validationBehavior="aria"
        minValue={toDateValue(minValue) ?? undefined}
        maxValue={toDateValue(maxValue) ?? undefined}
        aria-describedby={describedBy}
      >
        <Label className="ui-label">{label}</Label>
        <Group className={cx("ui-date-group", groupClassName)}>
          <DateInput className="ui-date-input">
            {(segment) => <DateSegment segment={segment} className="ui-date-segment" />}
          </DateInput>
          <Button className="ui-date-button">
            <Chevron />
          </Button>
        </Group>
        {hint && (
          <Text slot="description" className="ui-hint">
            {hint}
          </Text>
        )}
        <FieldError className="ui-error">
          <ErrorMark />
          <span>{error}</span>
        </FieldError>
        <Popover className="ui-popover ui-date-popover" offset={4} placement="bottom start">
          <Dialog className="ui-calendar-dialog" aria-label="Choose a date">
            <CalendarView />
          </Dialog>
        </Popover>
      </AriaDatePicker>
    </div>
  );
}

/** Month grid: month switch, today underlined, selected day ink-filled. Used in the popover and alone. */
export function CalendarView({
  value,
  standalone = false,
  label,
  focusedValue,
}: {
  value?: string;
  standalone?: boolean;
  label?: string;
  focusedValue?: string;
}) {
  const props = standalone
    ? {
        "aria-label": label,
        defaultValue: toDateValue(value) ?? undefined,
        defaultFocusedValue: toDateValue(focusedValue ?? value) ?? undefined,
      }
    : {};
  return (
    <AriaCalendar className="ui-calendar" {...props}>
      <header className="ui-calendar-head">
        <Button slot="previous" className="ui-calendar-nav">
          <Chevron direction="left" />
        </Button>
        <Heading className="ui-calendar-title" />
        <Button slot="next" className="ui-calendar-nav">
          <Chevron direction="right" />
        </Button>
      </header>
      <CalendarGrid className="ui-calendar-grid" weekdayStyle="short">
        {(date) => <CalendarCell date={date} className="ui-calendar-cell" />}
      </CalendarGrid>
    </AriaCalendar>
  );
}
