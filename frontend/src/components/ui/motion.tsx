import { addTransitionType, startTransition, useCallback, ViewTransition, type MouseEvent, type ReactNode } from "react";
import { Link, NavLink, useNavigate, type LinkProps, type NavigateOptions, type NavLinkProps, type To } from "react-router-dom";
import { prefersReducedMotion } from "../trail/data";

/**
 * Route continuity (DESIGN.md "Motion"). A navigation carries its direction as a transition type:
 * forward (deeper: Home to an app, an app to its answer or Verify), back (up: an answer back to its
 * app), lateral (top-bar sections). The page boundary picks its animation from the type; an
 * untyped navigation (the browser's own Back and Forward) cross-fades.
 */
export type NavDirection = "forward" | "back" | "lateral";

const PAGE = {
  "nav-forward": "page-forward",
  "nav-back": "page-back",
  "nav-lateral": "page-fade",
  default: "page-fade",
};

/** One page: enters and leaves with the navigation's direction; silent on in-page updates. */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={PAGE} exit={PAGE} default="none">
      {children}
    </ViewTransition>
  );
}

/** navigate() inside a transition tagged with its direction, so pages and shared elements animate. */
export function useGo() {
  const navigate = useNavigate();
  return useCallback(
    (to: To, direction: NavDirection, options?: NavigateOptions) =>
      startTransition(() => {
        addTransitionType(`nav-${direction}`);
        navigate(to, options);
      }),
    [navigate],
  );
}

/** An in-page change inside a transition with a type (e.g. "nav-lateral" for document tabs). */
export function transitionAs(type: string, update: () => void) {
  startTransition(() => {
    addTransitionType(type);
    update();
  });
}

const plainClick = (event: MouseEvent<HTMLAnchorElement>, target?: string) =>
  !event.defaultPrevented &&
  event.button === 0 &&
  !event.metaKey &&
  !event.altKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  (!target || target === "_self");

/** The click handler of a router link that navigates with a direction (modified clicks untouched). */
function useDirectedClick(
  direction: NavDirection,
  to: To,
  options: NavigateOptions,
  target: string | undefined,
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void,
) {
  const go = useGo();
  return (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (!plainClick(event, target)) return;
    event.preventDefault();
    go(to, direction, options);
  };
}

/** A router link whose navigation carries its direction. */
export function MotionLink({ direction, onClick, ...props }: LinkProps & { direction: NavDirection }) {
  const handle = useDirectedClick(
    direction,
    props.to,
    { state: props.state, replace: props.replace, preventScrollReset: props.preventScrollReset },
    props.target,
    onClick,
  );
  return <Link {...props} onClick={handle} />;
}

/** The same for NavLink (top bar: keeps aria-current on the section you are in). */
export function MotionNavLink({ direction, onClick, ...props }: NavLinkProps & { direction: NavDirection }) {
  const handle = useDirectedClick(direction, props.to, { state: props.state, replace: props.replace }, props.target, onClick);
  return <NavLink {...props} onClick={handle} />;
}

/**
 * The browser's own Back and Forward. React renders a popstate navigation synchronously (so the
 * browser can restore scroll), which skips view transitions. The page resets its scroll anyway, so
 * the popstate is handed to the router one task later, where it renders as an ordinary (untyped)
 * transition: the pages cross-fade and shared elements still carry over (DESIGN.md "Motion").
 * Call once, before the router subscribes to popstate.
 */
export function crossFadeHistory() {
  if (typeof document === "undefined" || typeof document.startViewTransition !== "function") return;
  let replaying = false;
  window.addEventListener(
    "popstate",
    (event) => {
      if (replaying || prefersReducedMotion()) return;
      event.stopImmediatePropagation();
      window.setTimeout(() => {
        replaying = true;
        try {
          window.dispatchEvent(new PopStateEvent("popstate", { state: event.state }));
        } finally {
          replaying = false;
        }
      }, 0);
    },
    { capture: true },
  );
}

/** Sweep a band across `el` (DESIGN.md: where a jump landed); restarts if it is already sweeping. */
export function sweep(el: HTMLElement) {
  el.classList.remove("is-sweep");
  void el.offsetWidth; // restart the animation
  el.classList.add("is-sweep");
  window.setTimeout(() => el.classList.remove("is-sweep"), 700);
}

/**
 * Bring `el` into view (smoothly, or at once under reduced motion) and sweep it once it is there:
 * when the page has to scroll, the sweep waits for the scroll to end (never longer than 900ms).
 */
export function scrollToAndSweep(el: HTMLElement) {
  const reduced = prefersReducedMotion();
  const box = el.getBoundingClientRect();
  const visible = box.top >= 0 && box.bottom <= window.innerHeight;
  el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  if (visible || reduced) return sweep(el);
  let done = false;
  const land = () => {
    if (done) return;
    done = true;
    window.removeEventListener("scrollend", land);
    sweep(el);
  };
  window.addEventListener("scrollend", land, { once: true });
  window.setTimeout(land, 900);
}
