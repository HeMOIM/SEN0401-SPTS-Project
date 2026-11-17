import { useId, type ReactNode, type Ref } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import { Link, type LinkProps } from "react-router-dom";

export type ButtonVariant = "primary" | "secondary" | "quiet";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

export interface ButtonProps extends Omit<AriaButtonProps, "children" | "className"> {
  variant?: ButtonVariant;
  children: ReactNode;
  className?: string;
  /** While true the label reads `loadingLabel` at the same width; the button stays focusable. */
  isLoading?: boolean;
  loadingLabel?: string;
  /** Shown as visible text after the button and linked with aria-describedby; implies isDisabled. */
  disabledReason?: string;
  reasonId?: string;
  buttonRef?: Ref<HTMLButtonElement>;
}

/**
 * Primary (ink fill), secondary (1.5px ink stroke) or quiet (link-styled) button, 44px tall.
 * Pressed = content 1px down; disabled = 40% plus a reason in words; loading = label swap, no spinner.
 */
export function Button({
  variant = "secondary",
  children,
  className,
  isLoading = false,
  loadingLabel,
  disabledReason,
  reasonId,
  isDisabled,
  buttonRef,
  ...props
}: ButtonProps) {
  const autoId = useId();
  const reason = disabledReason ? (reasonId ?? `${autoId}-reason`) : undefined;
  const describedBy = [props["aria-describedby"], reason].filter(Boolean).join(" ") || undefined;
  return (
    <>
      <AriaButton
        {...props}
        ref={buttonRef}
        aria-describedby={describedBy}
        isDisabled={isDisabled || Boolean(disabledReason)}
        isPending={isLoading}
        className={cx("ui-button", `ui-button--${variant}`, className)}
      >
        <span className="ui-button-stack">
          <span className="ui-button-label" data-active={!isLoading || !loadingLabel}>
            {children}
          </span>
          {loadingLabel && (
            <span className="ui-button-label" data-active={isLoading} aria-hidden={!isLoading}>
              {loadingLabel}
            </span>
          )}
        </span>
      </AriaButton>
      {disabledReason && (
        <span className="ui-reason" id={reason}>
          {disabledReason}
        </span>
      )}
    </>
  );
}

/** A router link drawn as a button (navigation stays a link). */
export function ButtonLink({
  variant = "secondary",
  className,
  children,
  ...props
}: LinkProps & { variant?: ButtonVariant }) {
  return (
    <Link {...props} className={cx("ui-button", `ui-button--${variant}`, className)}>
      <span className="ui-button-stack">
        <span className="ui-button-label" data-active="true">
          {children}
        </span>
      </span>
    </Link>
  );
}
