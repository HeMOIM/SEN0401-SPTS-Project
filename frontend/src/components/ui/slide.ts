import { useEffect, useLayoutEffect, useState, type RefObject } from "react";

/** The selected option's box inside its frame (padding-box coordinates). */
export interface SlideBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const near = (a: SlideBox, b: SlideBox) =>
  Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;

/**
 * Where the selected option (`selector`, inside `frame`) sits, for one indicator that slides
 * between options. `mode` is "place" for the first measurement (drawn in place, never grown from
 * zero) and "move" once it has been drawn, so later changes glide. Re-measured when `selected`
 * changes and when the frame or the option resizes (fonts loading, a narrower window).
 */
export function useSlide(frame: RefObject<HTMLElement | null>, selector: string, selected: unknown) {
  const [box, setBox] = useState<SlideBox | null>(null);
  const [moving, setMoving] = useState(false);
  useLayoutEffect(() => {
    const el = frame.current;
    // react-aria also renders collections off-document to read their items: nothing to measure there.
    if (!el || !el.ownerDocument.defaultView) return;
    const measure = () => {
      const target = el.querySelector<HTMLElement>(selector);
      if (!target) return setBox(null);
      const f = el.getBoundingClientRect();
      const r = target.getBoundingClientRect();
      const style = getComputedStyle(el);
      const next = {
        x: r.left - f.left - (parseFloat(style.borderLeftWidth) || 0),
        y: r.top - f.top - (parseFloat(style.borderTopWidth) || 0),
        w: r.width,
        h: r.height,
      };
      setBox((now) => (now && near(now, next) ? now : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    const target = el.querySelector<HTMLElement>(selector);
    if (target) observer.observe(target);
    return () => observer.disconnect();
  }, [frame, selector, selected]);
  useEffect(() => {
    if (!box || moving) return;
    const frameId = window.requestAnimationFrame(() => setMoving(true));
    return () => window.cancelAnimationFrame(frameId);
  }, [box, moving]);
  return { box, mode: box ? (moving ? "move" : "place") : undefined };
}
