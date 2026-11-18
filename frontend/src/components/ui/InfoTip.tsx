import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, Dialog, Popover } from "react-aria-components";

const PEEK_OPEN = 150;
const PEEK_CLOSE = 150;

/**
 * The (i) help. Hover or keyboard focus shows a peek (non-modal; focus stays on the (i); Escape
 * or leaving closes it; the pointer may move onto it). Click, tap or Enter opens the same words
 * as a popover dialog: focus moves in, Escape or a tap outside closes it, and focus returns to
 * the (i). Phones have no hover, so tapping is the way in there.
 */
export function InfoTip({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [peek, setPeek] = useState(false);
  const [pinned, setPinned] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  // Focus coming back from the dialog is not a request for the peek.
  const closedAt = useRef(0);
  const id = useId();
  const peekId = `${id}-peek`;

  const clear = () => window.clearTimeout(timer.current);
  const later = (open: boolean, ms: number) => {
    clear();
    timer.current = window.setTimeout(() => setPeek(open), ms);
  };
  useEffect(() => clear, []);

  // Escape dismisses the peek wherever focus is (WCAG 1.4.13).
  useEffect(() => {
    if (!peek) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        clear();
        setPeek(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [peek]);

  return (
    <>
      <Button
        ref={triggerRef}
        className={className}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={pinned}
        aria-describedby={peek && !pinned ? peekId : undefined}
        onPress={() => {
          clear();
          setPeek(false);
          setPinned(true);
        }}
        onHoverStart={() => later(true, PEEK_OPEN)}
        onHoverEnd={() => later(false, PEEK_CLOSE)}
        onFocus={(event) => {
          if (Date.now() - closedAt.current < 1000) return;
          if ((event.target as HTMLElement).matches(":focus-visible")) {
            clear();
            setPeek(true);
          }
        }}
        onBlur={() => {
          clear();
          setPeek(false);
        }}
      >
        <span aria-hidden="true">i</span>
      </Button>
      <Popover
        triggerRef={triggerRef}
        isOpen={peek && !pinned}
        onOpenChange={(open) => !open && setPeek(false)}
        isNonModal
        placement="top"
        offset={8}
        className="ui-tooltip ui-tooltip--prose ui-infotip"
      >
        <div role="tooltip" id={peekId} onMouseEnter={clear} onMouseLeave={() => later(false, PEEK_CLOSE)}>
          {children}
        </div>
      </Popover>
      <Popover
        triggerRef={triggerRef}
        isOpen={pinned}
        onOpenChange={(open) => {
          if (open) return;
          closedAt.current = Date.now();
          setPinned(false);
        }}
        placement="top"
        offset={8}
        className="ui-tooltip ui-tooltip--prose ui-infotip"
      >
        <Dialog className="ui-infotip-dialog" aria-label={label}>
          {children}
        </Dialog>
      </Popover>
    </>
  );
}
