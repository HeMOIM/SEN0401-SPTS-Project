import type { CSSProperties, ReactElement, ReactNode } from "react";
import {
  Button,
  Disclosure as AriaDisclosure,
  DisclosurePanel,
  ProgressBar,
  Tooltip as AriaTooltip,
  TooltipTrigger,
} from "react-aria-components";
import { Chevron } from "./icons";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** Ink tooltip, 13px, on hover and on focus after 400ms (truncated hashes, shortcut hints). */
export function Tooltip({ children, content }: { children: ReactElement; content: ReactNode }) {
  return (
    <TooltipTrigger delay={400} closeDelay={0}>
      {children}
      <AriaTooltip className="ui-tooltip" offset={6} placement="top">
        {content}
      </AriaTooltip>
    </TooltipTrigger>
  );
}

/** Static tooltip drawing for the gallery. */
export function TooltipPreview({ children }: { children: ReactNode }) {
  return (
    <span className="ui-tooltip ui-tooltip--preview" aria-hidden="true">
      {children}
    </span>
  );
}

/** "Show report" row with a drawn chevron that turns 90 degrees when open. */
export function Disclosure({
  title,
  children,
  defaultExpanded,
  onExpandedChange,
  className,
  triggerClassName,
}: {
  title: ReactNode;
  children: ReactNode;
  defaultExpanded?: boolean;
  /** Load what the panel shows when it first opens. */
  onExpandedChange?: (expanded: boolean) => void;
  className?: string;
  triggerClassName?: string;
}) {
  return (
    <AriaDisclosure
      className={cx("ui-disclosure", className)}
      defaultExpanded={defaultExpanded}
      onExpandedChange={onExpandedChange}
    >
      <Button slot="trigger" className={cx("ui-disclosure-trigger", triggerClassName)}>
        <Chevron direction="right" className="ui-disclosure-chevron" />
        <span>{title}</span>
      </Button>
      <DisclosurePanel className="ui-disclosure-panel">{children}</DisclosurePanel>
    </AriaDisclosure>
  );
}

/** Indeterminate 2px ink line (asking); hidden under reduced motion, where the text carries it. */
export function ProgressLine({ label, className }: { label: string; className?: string }) {
  return (
    <ProgressBar className={cx("ui-progress-line", className)} isIndeterminate aria-label={label}>
      <span className="ui-progress-line-run" />
    </ProgressBar>
  );
}

/** Review progress as two segments, decided and pending, with the numbers in words. */
export function TwoSegmentProgress({
  decided,
  total,
  label,
}: {
  decided: number;
  total: number;
  label: string;
}) {
  const pending = Math.max(0, total - decided);
  const words =
    pending === 0
      ? `All ${total} clauses decided`
      : `${pending} of ${total} ${total === 1 ? "clause needs" : "clauses need"} a decision`;
  return (
    <ProgressBar
      className="ui-two-seg"
      value={decided}
      minValue={0}
      maxValue={Math.max(total, 1)}
      aria-label={label}
      valueLabel={words}
    >
      <span className="ui-two-seg-text">{words}</span>
      <span className="ui-two-seg-bar" aria-hidden="true">
        <span className="ui-two-seg-decided" style={{ "--share": total > 0 ? decided / total : 0 } as CSSProperties} />
      </span>
      <span className="ui-two-seg-legend" aria-hidden="true">
        <span>
          <i className="ui-two-seg-key ui-two-seg-key--decided" />
          {decided} decided
        </span>
        <span>
          <i className="ui-two-seg-key ui-two-seg-key--pending" />
          {pending} pending
        </span>
      </span>
    </ProgressBar>
  );
}

/** Grey text bar for loading text. */
export function TextBar({ width = "60%", className }: { width?: string; className?: string }) {
  return <span className={cx("ui-textbar", className)} style={{ width }} aria-hidden="true" />;
}
