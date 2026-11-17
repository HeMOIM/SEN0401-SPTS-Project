import type { ReactNode } from "react";
import {
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  type Key,
  type TabListProps,
  type TabPanelProps,
  type TabProps,
  type TabsProps,
} from "react-aria-components";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** Text tabs with a 3px ink underline on the selected one; arrow keys move, one Tab stop. */
export function Tabs({ className, ...props }: Omit<TabsProps, "className"> & { className?: string }) {
  return <AriaTabs {...props} className={cx("ui-tabs", className)} />;
}

export function TabList<T extends object>({
  className,
  ...props
}: Omit<TabListProps<T>, "className"> & { className?: string }) {
  return <AriaTabList {...props} className={cx("ui-tablist", className)} />;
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
