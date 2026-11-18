import { ViewTransition, type ReactNode, type Ref } from "react";
import {
  FieldError,
  Input,
  Label,
  Text,
  TextArea as AriaTextArea,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from "react-aria-components";
import { ErrorMark } from "./Marks";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

export interface FieldProps extends Omit<AriaTextFieldProps, "children" | "className"> {
  label: ReactNode;
  /** Keep the label for assistive tech but do not draw it (top-bar search only). */
  hideLabel?: boolean;
  hint?: ReactNode;
  /** Error text under the field, in ink with a "!" square; makes the field invalid. */
  error?: string;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  /** The global "/" shortcut focuses this field. */
  slashFocus?: boolean;
  /** Shared-element name: the field morphs into (and back from) the element of the same name on
   * the next page (the asked question and the answer's heading). null keeps the boundary without a
   * name (so naming it later never remounts the input). */
  transitionName?: string | null;
}

/** Label above, 48px field (1.5px hairline at rest, ink when focused), hint and error below. */
export function TextField({
  label,
  hideLabel,
  hint,
  error,
  placeholder,
  className,
  inputClassName,
  inputRef,
  slashFocus,
  transitionName,
  ...props
}: FieldProps & { inputRef?: Ref<HTMLInputElement> }) {
  const input = (
    <Input
      ref={inputRef}
      className={cx("ui-input", inputClassName)}
      placeholder={placeholder}
      data-slash-focus={slashFocus || undefined}
    />
  );
  return (
    <AriaTextField
      {...props}
      validationBehavior="aria"
      isInvalid={Boolean(error) || props.isInvalid}
      className={cx("ui-field", className)}
    >
      <Label className={hideLabel ? "sr-only" : "ui-label"}>{label}</Label>
      {transitionName !== undefined ? (
        <ViewTransition name={transitionName ?? undefined} share="vt-text" default="none">
          {input}
        </ViewTransition>
      ) : (
        input
      )}
      {hint && (
        <Text slot="description" className="ui-hint">
          {hint}
        </Text>
      )}
      <FieldError className="ui-error">
        <ErrorMark />
        <span>{error}</span>
      </FieldError>
    </AriaTextField>
  );
}

/** Multi-line field: grows with its content (no native resize grip). */
export function TextArea({
  label,
  hideLabel,
  hint,
  error,
  placeholder,
  className,
  inputClassName,
  rows = 3,
  textAreaRef,
  slashFocus: _slashFocus,
  transitionName: _transitionName,
  ...props
}: FieldProps & { rows?: number; textAreaRef?: Ref<HTMLTextAreaElement> }) {
  return (
    <AriaTextField
      {...props}
      validationBehavior="aria"
      isInvalid={Boolean(error) || props.isInvalid}
      className={cx("ui-field", className)}
    >
      <Label className={hideLabel ? "sr-only" : "ui-label"}>{label}</Label>
      <AriaTextArea
        ref={textAreaRef}
        rows={rows}
        className={cx("ui-input", "ui-textarea", inputClassName)}
        placeholder={placeholder}
      />
      {hint && (
        <Text slot="description" className="ui-hint">
          {hint}
        </Text>
      )}
      <FieldError className="ui-error">
        <ErrorMark />
        <span>{error}</span>
      </FieldError>
    </AriaTextField>
  );
}
