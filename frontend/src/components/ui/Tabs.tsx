import { useContext, useRef, type ReactNode } from "react";
import {
  Tab as AriaTab,
  TabList as AriaTabList,
  TabListStateContext,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  type Key,
  type TabListProps,
  type TabPanelProps,
  type TabProps,
  type TabsProps,
} from "react-aria-components";
import { useSlide } from "./slide";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** Text tabs with a 3px ink underline on the selected one; arrow keys move, one Tab stop. */
export function Tabs({ className, ...props }: Omit<TabsProps, "className"> & { className?: string }) {
  return <AriaTabs {...props} className={cx("ui-tabs", className)} />;
}

/**
 * The tab row with one underline that slides to the selected tab (transform only; drawn in place
 * on first paint, never grown from zero). `className` places the row in its parent's layout.
 */
export function TabList<T extends object>({
  className,
  ...props
}: Omit<TabListProps<T>, "className"> & { className?: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const state = useContext(TabListStateContext);
  const { box, mode } = useSlide(frame, '[role="tab"][aria-selected="true"]', state?.selectedKey);
  return (
    <div className={cx("ui-tablist-frame", className)} ref={frame} data-slide={mode}>
      <AriaTabList {...props} className="ui-tablist" />
      {box && (
        <span
          className="ui-tab-indicator"
          aria-hidden="true"
          style={{ transform: `translateX(${box.x}px) scaleX(${box.w})` }}
        />
      )}
    </div>
  );
}

export function Tab({
  className,
  children,
  ...props
}: Omit<TabProps, "className" | "children"> & { className?: string; children: ReactNode; id: Key }) {
  return (
    <AriaTab {...props} className={cx("ui-tab", className)}>
      {children}
    </AriaTab>
  );
}

export function TabPanel({ className, ...props }: Omit<TabPanelProps, "className"> & { className?: string }) {
  return <AriaTabPanel {...props} className={cx("ui-tabpanel", className)} />;
}
