import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  ViewTransition,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button as AriaButton, Focusable, Tooltip as AriaTooltip, TooltipTrigger } from "react-aria-components";
import {
  charScale,
  layoutTicks,
  numberLabels,
  TICK_WIDTH,
  TICK_WIDTH_CHANGED,
  tickAt,
  tickTargets,
  tickX,
  tipShift,
  type RowLinks,
  type Tick,
  type TrailClause,
} from "../../lib/trail";
import { entryLength, rowDelay, stagger, tickDelay } from "../../lib/motion";
import { ProofMark, type ProofState } from "../ui/Marks";
import { TextBar } from "../ui/Overlay";
import { InfoTip } from "../ui/InfoTip";
import { MotionLink } from "../ui/motion";
import { Check, Chevron } from "../ui/icons";

/** Width of an element, kept current with a ResizeObserver (0 until measured). */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Keep the last real width: a transient 0 (e.g. while a screenshot tool resizes) must not blank the strip.
    const take = (value: number) => value > 0 && setWidth(Math.floor(value));
    take(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => take(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Tick heights (DESIGN.md tick / tick-changed) and the room for citation numbers on the Answer map. */
export const TALL = 44;
export const SHORT = 20;
const NUMBER_ROOM = 20;
/** Tick tooltips: at most this wide, and never wider than the strip column. */
const TIP_WIDTH = 360;

const CHANGE_WORD = { added: "Added", modified: "Changed", removed: "Removed" } as const;

/** Tooltip and accessible name of a changed tick: "v7-c41 · Added since v5 · Approximate location". */
function tickWords(tick: Tick, byId: ReadonlyMap<string, TrailClause>) {
  const ids = tick.changedIds;
  const first = byId.get(ids[0]);
  if (ids.length > 1)
    return { title: `${ids.join(", ")} · ${ids.length} changed clauses`, excerpt: first?.excerpt ?? "" };
  const word = first?.changeType ? CHANGE_WORD[first.changeType] : "Changed";
  const relative = first?.relative ? ` ${first.relative}` : "";
  const concepts = first?.concepts?.length ? ` · ${first.concepts.join(", ")}` : "";
  return { title: `${ids[0]} · ${word}${relative}${concepts}`, excerpt: first?.excerpt ?? "" };
}

export interface StripInteraction {
  /** Index of the tick target that holds the Tab stop, or -1. */
  tabbable: number;
  register: (k: number, el: HTMLButtonElement | null) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, k: number) => void;
  onFocus: (k: number) => void;
  onJump: (ids: string[]) => void;
}

/**
 * One row's strip on the document's character scale: a 1px baseline as long as the row's
 * document, a 2x20px tick where each clause starts, accented ticks 3x44px. Every tick keeps both
 * marks (grey under, accent over), so a change of comparison cross-fades the accent (120ms) and
 * rises or lowers it instead of swapping shapes. On first paint (`enter`) the baseline draws left
 * to right and the changed ticks rise as it reaches them (rows 40ms apart). A selected tick keeps
 * its colour and gains a 2px ink cap and a shade column the height of its row; a hovered or
 * focused changed tick grows 4px from its baseline. With `interaction`, each accented tick is a
 * button with a tooltip (above the strip column, inside its x-range) that jumps to its change;
 * with `numbers` (Answer map) quoted ticks carry their citation number and a 2px ink cap, and
 * pointing at one lights its citation (`onLight`). Under reduced motion every state is final.
 */
export function Strip({
  clauses,
  longestChars,
  rowIndex = 0,
  selected,
  numbers,
  lit,
  onLight,
  interaction,
  endCap,
  enter = true,
}: {
  clauses: TrailClause[];
  /** Characters of the document's longest published version: one scale per document. */
  longestChars: number;
  rowIndex?: number;
  /** Clause ids selected from elsewhere (their change row is hovered or focused). */
  selected?: ReadonlySet<string>;
  numbers?: ReadonlyMap<string, readonly number[]>;
  /** Citation number lit by a hovered or focused citation. */
  lit?: number | null;
  /** Answer map: the pointer over a quoted tick lights its citation number (null when it leaves). */
  onLight?: (n: number | null) => void;
  interaction?: StripInteraction;
  /** Verify: a 2px ink cap at the document's end (the whole text is what was fingerprinted). */
  endCap?: boolean;
  /** Draw in on mount. Off for a strip that is on its page's first render (it arrives whole). */
  enter?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const anchor = useRef<HTMLSpanElement>(null);
  const [entering, setEntering] = useState(enter);
  useEffect(() => {
    if (!enter) return;
    const timer = window.setTimeout(() => setEntering(false), entryLength(rowIndex) + 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);
  const [hot, setHot] = useState<number | null>(null);
  const scale = charScale(width, Math.max(longestChars, 1));
  const { ticks, end } = useMemo(() => layoutTicks(clauses, scale), [clauses, scale]);
  const targets = useMemo(() => (interaction ? tickTargets(ticks, width) : []), [interaction, ticks, width]);
  const quotedIn = (tick: Tick) => (numbers ? [...new Set(tick.ids.flatMap((id) => numbers.get(id) ?? []))] : []);
  const anyQuoted = Boolean(numbers && clauses.some((clause) => numbers.has(clause.id)));
  const labels = useMemo(
    () => (numbers && anyQuoted ? numberLabels(ticks, numbers, width) : []),
    [numbers, anyQuoted, ticks, width],
  );
  const byId = useMemo(() => new Map(clauses.map((clause) => [clause.id, clause])), [clauses]);
  // Only a row with quoted ticks reserves the band for their numbers.
  const top = anyQuoted ? NUMBER_ROOM : 0;
  const height = top + TALL;
  const tipWidth = Math.min(TIP_WIDTH, width);
  const drawn = ticks.map((tick, index) => {
    const quoted = quotedIn(tick);
    const isLit = lit != null && quoted.includes(lit);
    const isSelected = Boolean(selected && tick.ids.some((id) => selected.has(id))) || isLit;
    const tall = tick.changed || quoted.length > 0;
    const greyX = Math.max(0, Math.min(tick.x, width - TICK_WIDTH));
    const accentX = Math.max(0, Math.min(tick.x, width - TICK_WIDTH_CHANGED));
    return {
      tick,
      index,
      quoted,
      isLit,
      isSelected,
      tall,
      greyX,
      accentX,
      x: tick.changed ? accentX : greyX,
      w: tick.changed ? TICK_WIDTH_CHANGED : TICK_WIDTH,
      // Quoted ticks rise in citation order (40ms apart, capped); changed ticks as the line reaches them.
      quoteDelay: quoted.length ? stagger(Math.min(...quoted) - 1) : 0,
      riseDelay: tickDelay(rowIndex, tick.x, width),
    };
  });
  const loseHot = (index: number) => setHot((now) => (now === index ? null : now));
  return (
    <div
      className="tr-strip"
      ref={ref}
      data-numbered={anyQuoted || undefined}
      data-entering={entering || undefined}
      style={{ height, "--row-delay": `${rowDelay(rowIndex)}ms` } as CSSProperties}
    >
      {/* The tooltip anchor: the strip column, raised over the date line on phones (--tip-rise). */}
      <span className="tr-tip-anchor" ref={anchor} aria-hidden="true" />
      {drawn
        .filter((d) => d.isSelected)
        .map((d) => (
          <span
            key={`col-${d.x}`}
            className="tr-column"
            aria-hidden="true"
            style={{ left: d.x - 4, width: d.w + 8 }}
          />
        ))}
      {width > 0 && (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
          <g className="tr-marks">
            <rect className="tr-base" x={0} y={height - 1} width={Math.max(0, end)} height={1} />
            {endCap && end > 0 && (
              <rect className="tr-endcap" x={Math.max(0, Math.min(end, width) - 2)} y={0} width={2} height={height} />
            )}
            {drawn.map((d) => {
              const quoted = d.quoted.length > 0;
              const greyH = quoted && !d.tick.changed ? TALL : SHORT;
              return (
                <g key={d.tick.ids[0]} className={hot === d.index ? "tr-grow is-hot" : "tr-grow"}>
                  <rect
                    className={quoted && !d.tick.changed ? "tr-tick is-quoted" : "tr-tick"}
                    x={d.greyX}
                    y={height - greyH}
                    width={TICK_WIDTH}
                    height={greyH}
                    style={quoted && !d.tick.changed ? { animationDelay: `${d.quoteDelay}ms` } : undefined}
                  />
                  <rect
                    className={["tr-accent", d.tick.changed && "is-on", quoted && "is-quoted"].filter(Boolean).join(" ")}
                    x={d.accentX}
                    y={height - TALL}
                    width={TICK_WIDTH_CHANGED}
                    height={TALL}
                    style={
                      quoted
                        ? { animationDelay: `${d.quoteDelay}ms` }
                        : entering
                          ? { transitionDelay: `${d.riseDelay}ms` }
                          : undefined
                    }
                  />
                  {(quoted || d.isSelected) && (
                    <rect
                      className={d.isLit ? "tr-cap is-lit" : quoted ? "tr-cap" : "tr-cap is-selected"}
                      x={d.x - 2}
                      y={height - (d.tall ? TALL : SHORT) - 2}
                      width={d.w + 4}
                      height={2}
                      style={quoted ? { animationDelay: `${d.quoteDelay}ms` } : undefined}
                    />
                  )}
                </g>
              );
            })}
            {labels.map((label) => (
              <text
                key={label.x}
                className={lit != null && label.numbers.includes(lit) ? "tr-number is-lit" : "tr-number"}
                x={Math.min(Math.max(label.x, 0), Math.max(0, width - 8 * label.numbers.join(",").length))}
                y={14}
                style={{ animationDelay: `${stagger(label.numbers[0] - 1)}ms` }}
              >
                {label.numbers.join(",")}
              </text>
            ))}
          </g>
          {onLight &&
            drawn
              .filter((d) => d.quoted.length > 0)
              .map((d) => (
                <rect
                  key={`light-${d.tick.ids[0]}`}
                  className="tr-light"
                  x={d.x - 6}
                  y={0}
                  width={d.w + 12}
                  height={height}
                  onPointerEnter={() => onLight(Math.min(...d.quoted))}
                  onPointerLeave={() => onLight(null)}
                />
              ))}
        </svg>
      )}
      {interaction &&
        targets.map((target, k) => {
          const tick = ticks[target.tick];
          const words = tickWords(tick, byId);
          const centre = tickX(tick, width) + TICK_WIDTH_CHANGED / 2;
          return (
            <TooltipTrigger key={`${target.tick}-${tick.ids[0]}`} delay={400} closeDelay={0}>
              <Focusable>
                <button
                  type="button"
                  className="tr-hit"
                  style={{ left: target.left, width: target.width }}
                  ref={(el) => interaction.register(k, el)}
                  tabIndex={interaction.tabbable === k ? 0 : -1}
                  aria-label={`${words.title}. Show this change in the list.`}
                  onKeyDown={(event) => interaction.onKeyDown(event, k)}
                  onFocus={() => {
                    setHot(target.tick);
                    interaction.onFocus(k);
                  }}
                  onBlur={() => loseHot(target.tick)}
                  onPointerEnter={() => setHot(target.tick)}
                  onPointerLeave={() => loseHot(target.tick)}
                  onClick={() => interaction.onJump(tick.changedIds)}
                />
              </Focusable>
              <AriaTooltip
                className="ui-tooltip tr-tip"
                triggerRef={anchor}
                offset={8}
                crossOffset={tipShift(centre, width, tipWidth)}
                containerPadding={8}
                placement="top"
                style={{ width: tipWidth }}
              >
                <span className="tr-tip-title">{words.title}</span>
                {words.excerpt && <span className="tr-tip-text">{words.excerpt}</span>}
              </AriaTooltip>
            </TooltipTrigger>
          );
        })}
    </div>
  );
}

export interface RowView {
  versionNo: number;
  date: string;
  dateIso: string;
  kind: "published" | "unpublished";
  /** Published rows of a document with two or more published versions can be picked for compare. */
  pickable: boolean;
  /** Unpublished rows: the status in words ("In review: not published yet"). */
  statusWords?: string;
  clauses?: TrailClause[];
  loading: boolean;
  /** Counts column, line 1: "45 clauses" (or "Not published"). */
  size?: string;
  /** Counts column, line 2: "3 added, 1 changed since v5" / "No earlier published version". */
  changes?: string;
  /** One muted line under the strip: changed categories or "Covers: ...". */
  under?: string;
  proof: ProofState;
  verifyTo?: string;
  summary: string;
  role?: "From" | "To" | "Picked";
  /** Outside "since": dimmed, and its counts say so. */
  outside: boolean;
  /** Outside the picked pair: ticks dimmed to 30%, words stay readable. */
  dim?: boolean;
  /** The oldest row in the since range: the 2px cut is drawn below it. */
  cut?: boolean;
  /** Clause ids selected from the change list. */
  selected?: ReadonlySet<string>;
  /** Shared-element name of the strip (lib/motion stripName): the same version on another page. */
  stripName?: string;
}

interface FocusPoint {
  row: number;
  /** -1 = the row label, k = the k-th changed tick of the row. */
  tick: number;
}

interface Geometry {
  /** Strip cells by row index, relative to the trail box. */
  cells: Map<number, { left: number; top: number; bottom: number; width: number }>;
  /** Text and links a connector must pass behind, relative to the trail box. */
  obstacles: { left: number; top: number; right: number; bottom: number }[];
  width: number;
  height: number;
}

/** Whether the segment (x1,y1)-(x2,y2) passes through any of the rectangles (Liang-Barsky). */
function crossesAny(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rects: readonly { left: number; top: number; right: number; bottom: number }[],
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return rects.some((r) => {
    let t0 = 0;
    let t1 = 1;
    for (const [p, q] of [
      [-dx, x1 - r.left],
      [dx, r.right - x1],
      [-dy, y1 - r.top],
      [dy, r.bottom - y1],
    ]) {
      if (p === 0) {
        if (q < 0) return false;
      } else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    return t0 < t1;
  });
}

/**
 * The trail: an <ol>, one <li> per version, newest on top, capped to the newest `cap` rows with
 * a disclosure for the rest. One Tab stop: Up/Down/Home/End move between rows, Right/Left move
 * across the accented ticks of the row, Enter/Space on a row label toggles the compare pick (an
 * 18px toggle drawn at its left) and on a tick jumps to its change. A 2px ink bracket in the left
 * gutter joins From and To; 1px accent connectors join each changed clause to its old position in
 * the row directly below; the since cut is a 2px ink line drawn between rows (no reflow). While
 * an answer is being read (`scanning`), a 1px ink line passes across the in-range strips.
 */
export function Trail({
  rows,
  longestChars,
  onPick,
  onJump,
  label,
  cap,
  instruction,
  links = [],
  footer,
  scanning = false,
}: {
  rows: RowView[];
  longestChars: number;
  onPick: (versionNo: number) => void;
  onJump: (versionNo: number, ids: string[]) => void;
  label: string;
  cap: number;
  /** "Select two versions to compare them.", directly above the rows on the toggle column. */
  instruction?: string;
  /** Connector pairs between adjacent rows (indexes into `rows`). */
  links?: readonly RowLinks[];
  footer?: ReactNode;
  /** An answer is being read: the in-range strips carry the scan line. */
  scanning?: boolean;
}) {
  const labels = useRef<(HTMLButtonElement | null)[]>([]);
  const ticks = useRef(new Map<number, (HTMLButtonElement | null)[]>());
  const cells = useRef<(HTMLDivElement | null)[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  const comparable = rows.some((row) => row.pickable);

  // Strips already there on the first render (fetched by the page before) arrive whole; strips
  // that load later draw in. A compare pick never remounts a strip: its accents cross-fade.
  const presentAtMount = useRef<Set<number> | null>(null);
  if (presentAtMount.current === null)
    presentAtMount.current = new Set(rows.filter((r) => r.clauses).map((r) => r.versionNo));

  // Row cap: the newest `cap` rows, plus any older picked row. The since cut never adds rows.
  const [expanded, setExpanded] = useState(false);
  const needed = rows.reduce((last, row, i) => (row.role ? i : last), -1);
  const shown = expanded ? rows.length : Math.min(rows.length, Math.max(cap, needed + 1));
  const hidden = rows.length - shown;

  const firstPicked = rows.findIndex((row) => row.role);
  const [focus, setFocus] = useState<FocusPoint>({ row: Math.max(0, firstPicked), tick: -1 });
  const row = Math.min(focus.row, Math.max(0, shown - 1));
  useLayoutEffect(() => {
    if (focus.row !== row) setFocus({ row, tick: -1 });
    else if (focus.tick >= 0 && !ticks.current.get(row)?.[focus.tick]) setFocus({ row, tick: -1 });
  });

  const focusLabel = (index: number) => {
    setFocus({ row: index, tick: -1 });
    labels.current[index]?.focus();
  };
  const focusTick = (index: number, k: number) => {
    const el = ticks.current.get(index)?.[k];
    if (!el) return false;
    setFocus({ row: index, tick: k });
    el.focus();
    return true;
  };
  const moveRows = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = shown - 1;
    const next =
      event.key === "ArrowDown"
        ? Math.min(last, index + 1)
        : event.key === "ArrowUp"
          ? Math.max(0, index - 1)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return false;
    event.preventDefault();
    focusLabel(next);
    return true;
  };
  const onLabelKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (moveRows(event, index)) return;
    if (event.key === "ArrowRight" && focusTick(index, 0)) event.preventDefault();
  };
  const onTickKey = (index: number) => (event: KeyboardEvent<HTMLButtonElement>, k: number) => {
    if (moveRows(event, index)) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusTick(index, k + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (k === 0 || !focusTick(index, k - 1)) focusLabel(index);
    } else if (event.key === "Escape") {
      event.preventDefault();
      focusLabel(index);
    }
  };

  // The From/To bracket and the connectors are measured from the rendered rows.
  const [bracket, setBracket] = useState<{ top: number; height: number; single: boolean } | null>(null);
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const linked = links.filter((pair) => pair.lower < shown);
  const roleKey = rows.map((r) => `${r.versionNo}:${r.role ?? ""}:${r.clauses ? 1 : 0}:${r.under ?? ""}`).join(",");
  const linkKey = linked.map((pair) => `${pair.upper}-${pair.lower}`).join(",");
  useLayoutEffect(() => {
    const measure = () => {
      const box = wrap.current?.getBoundingClientRect();
      if (!box) return;
      const ends = rows
        .map((r, i) => (r.role && i < shown ? labels.current[i] : null))
        .filter((el): el is HTMLButtonElement => Boolean(el));
      if (!ends.length) setBracket(null);
      else {
        const a = ends[0].getBoundingClientRect();
        const b = ends[ends.length - 1].getBoundingClientRect();
        const next = { top: a.top - box.top, height: b.bottom - a.top, single: ends.length === 1 };
        setBracket((now) =>
          now && Math.abs(now.top - next.top) < 0.5 && Math.abs(now.height - next.height) < 0.5 && now.single === next.single
            ? now
            : next,
        );
      }
      if (!linked.length) return setGeometry(null);
      const rel = (r: DOMRect) => ({
        left: r.left - box.left,
        top: r.top - box.top,
        right: r.right - box.left,
        bottom: r.bottom - box.top,
      });
      const cellMap = new Map<number, { left: number; top: number; bottom: number; width: number }>();
      for (const pair of linked)
        for (const index of [pair.upper, pair.lower]) {
          const el = cells.current[index]?.querySelector(".tr-strip");
          if (!el) continue;
          const r = rel(el.getBoundingClientRect());
          cellMap.set(index, { left: r.left, top: r.top, bottom: r.bottom, width: r.right - r.left });
        }
      const obstacles = [
        ...(wrap.current?.querySelectorAll(
          ".tr-under-text, .tr-check, .tr-date, .tr-role, .tr-vno, .tr-proof > *, .tr-counts > *",
        ) ?? []),
      ]
        .map((el) => rel(el.getBoundingClientRect()))
        .filter((r) => r.right > r.left && r.bottom > r.top)
        .map((r) => ({ left: r.left - 4, top: r.top - 2, right: r.right + 4, bottom: r.bottom + 2 }));
      setGeometry({ cells: cellMap, obstacles, width: box.width, height: box.height });
    };
    measure();
    if (typeof ResizeObserver === "undefined" || !wrap.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(wrap.current);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roleKey, linkKey and shown cover the rows that matter
  }, [roleKey, linkKey, shown]);

  // Connector lines: from the changed tick's foot in the upper row to the top of its old tick below.
  const paths: { key: string; d: string }[] = [];
  if (geometry)
    for (const pair of linked) {
      const upperCell = geometry.cells.get(pair.upper);
      const lowerCell = geometry.cells.get(pair.lower);
      const upper = rows[pair.upper].clauses;
      const lower = rows[pair.lower].clauses;
      if (!upperCell || !lowerCell || !upper || !lower) continue;
      const scale = charScale(Math.floor(upperCell.width), Math.max(longestChars, 1));
      const upperTicks = layoutTicks(upper, scale).ticks;
      const lowerTicks = layoutTicks(lower, scale).ticks;
      for (const link of pair.links) {
        const from = tickAt(upperTicks, link.newId, Math.floor(upperCell.width));
        const to = tickAt(lowerTicks, link.oldId, Math.floor(lowerCell.width));
        if (!from || !to) continue;
        const x1 = upperCell.left + from.x;
        const y1 = upperCell.bottom;
        const x2 = lowerCell.left + to.x;
        const y2 = lowerCell.bottom - (to.changed ? TALL : SHORT);
        // A connector never crosses text: one that would pass behind a label is left out whole.
        if (crossesAny(x1, y1, x2, y2, geometry.obstacles)) continue;
        paths.push({
          key: `${pair.upper}-${link.newId}`,
          d: `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`,
        });
      }
    }

  return (
    <div className="tr" ref={wrap}>
      {geometry && paths.length > 0 && (
        <svg
          className="tr-links"
          width={geometry.width}
          height={geometry.height}
          viewBox={`0 0 ${geometry.width} ${geometry.height}`}
          aria-hidden="true"
          focusable="false"
        >
          {paths.map((path) => (
            <path key={path.key} d={path.d} pathLength={1} />
          ))}
        </svg>
      )}
      {/* The bracket glides between picks: its bar and two caps move by transform only. */}
      {bracket && (
        <span className="tr-bracket" aria-hidden="true" data-single={bracket.single || undefined}>
          <span
            className="tr-bracket-bar"
            style={{ transform: `translateY(${bracket.top}px) scaleY(${bracket.height})` }}
          />
          <span className="tr-bracket-cap" style={{ transform: `translateY(${bracket.top}px)` }} />
          <span
            className="tr-bracket-cap"
            style={{ transform: `translateY(${bracket.top + bracket.height - 2}px)` }}
          />
        </span>
      )}
      {instruction && <p className="tr-instruction">{instruction}</p>}
      <ol className="tr-rows" aria-label={label} id="trail-rows">
        {rows.map((view, index) => {
          const summaryId = `tr-summary-${view.versionNo}`;
          const locked = !view.pickable;
          const isHidden = index >= shown;
          const tabbableTick = !isHidden && index === row ? focus.tick : -1;
          const picked = view.role === "From" || view.role === "To" || view.role === "Picked";
          return (
            <li
              key={view.versionNo}
              className="tr-row"
              hidden={isHidden}
              data-kind={view.kind}
              data-role={view.role ? view.role.toLowerCase() : undefined}
              data-outside={view.outside || undefined}
              data-dim={view.dim || undefined}
              data-cut={view.cut && index < rows.length - 1 ? true : undefined}
            >
              <button
                ref={(el) => {
                  labels.current[index] = el;
                }}
                type="button"
                className="tr-label"
                tabIndex={!isHidden && index === row && focus.tick < 0 ? 0 : -1}
                aria-pressed={locked ? undefined : picked}
                aria-disabled={locked || undefined}
                aria-describedby={summaryId}
                onFocus={() => setFocus({ row: index, tick: -1 })}
                onKeyDown={(event) => onLabelKey(event, index)}
                onClick={() => !locked && onPick(view.versionNo)}
              >
                <span className="tr-line" data-plain={!comparable || undefined}>
                  {comparable &&
                    (view.pickable ? (
                      <span className="tr-check" data-picked={picked || undefined} aria-hidden="true">
                        {picked && <Check size={14} />}
                      </span>
                    ) : (
                      <span className="tr-check tr-check--none" aria-hidden="true" />
                    ))}
                  <time className="tr-date" dateTime={view.dateIso}>
                    {view.date}
                  </time>
                  {view.role && view.role !== "Picked" && (
                    <span className="tr-role">
                      <span className="sr-only">, </span>
                      {view.role}
                    </span>
                  )}
                  <span className="tr-vno" aria-hidden="true">
                    v{view.versionNo}
                  </span>
                  <span className="sr-only">
                    , version {view.versionNo}
                    {view.role === "Picked" ? ", picked" : ""}
                  </span>
                </span>
              </button>

              <div
                className="tr-strip-cell"
                ref={(el) => {
                  cells.current[index] = el;
                }}
              >
                {view.kind === "unpublished" ? (
                  <div className="tr-dashed" aria-hidden="true">
                    <span>{view.statusWords}</span>
                  </div>
                ) : view.clauses ? (
                  <ViewTransition name={isHidden ? undefined : view.stripName} share="vt-strip" default="none">
                    <Strip
                      clauses={view.clauses}
                      longestChars={longestChars}
                      rowIndex={index}
                      enter={!presentAtMount.current?.has(view.versionNo)}
                      selected={view.selected}
                      interaction={
                        isHidden
                          ? undefined
                          : {
                              tabbable: tabbableTick,
                              register: (k, el) => {
                                const list = ticks.current.get(index) ?? [];
                                list[k] = el;
                                if (!el) list.length = Math.min(list.length, k);
                                ticks.current.set(index, list);
                              },
                              onKeyDown: onTickKey(index),
                              onFocus: (k) => setFocus({ row: index, tick: k }),
                              onJump: (ids) => onJump(view.versionNo, ids),
                            }
                      }
                    />
                  </ViewTransition>
                ) : (
                  <div className="tr-loading" aria-hidden="true">
                    <span>{view.loading ? "Reading clauses…" : "Clauses could not load"}</span>
                  </div>
                )}
                {scanning && view.kind === "published" && view.clauses && !view.outside && !isHidden && (
                  <span className="tr-scan" aria-hidden="true" />
                )}
              </div>

              <p className="tr-under" aria-hidden="true">
                {(view.size || view.changes || view.under) && (
                  <span className="tr-under-text">
                    <span className="tr-under-counts">
                      {[view.size, view.changes].filter(Boolean).join(" · ")}
                      {view.under && (view.size || view.changes) ? " · " : ""}
                    </span>
                    {view.under}
                  </span>
                )}
              </p>

              <p className="tr-counts" aria-hidden="true">
                {view.loading && !view.size ? (
                  <>
                    <TextBar width="72%" />
                    <TextBar width="52%" />
                  </>
                ) : (
                  <>
                    <span>{view.size}</span>
                    <span className="tr-counts-changes">{view.changes}</span>
                  </>
                )}
              </p>

              <div className="tr-proof" data-state={view.proof}>
                <span aria-hidden="true">
                  <ProofMark state={view.proof} />
                </span>
                {view.verifyTo && (
                  <MotionLink direction="forward" className="tr-verify" to={view.verifyTo}>
                    Verify
                    <span className="sr-only">
                      {" "}
                      version {view.versionNo}, {view.date}
                    </span>
                  </MotionLink>
                )}
              </div>

              <p className="sr-only" id={summaryId}>
                {view.summary}
              </p>
            </li>
          );
        })}
      </ol>
      {(hidden > 0 || expanded) && (
        <AriaButton
          className="ui-disclosure-trigger tr-more"
          aria-expanded={expanded}
          aria-controls="trail-rows"
          onPress={() => setExpanded((now) => !now)}
        >
          <Chevron direction="right" className="ui-disclosure-chevron" />
          <span>
            {expanded
              ? "Show only the newest versions"
              : `Show ${hidden} earlier ${hidden === 1 ? "version" : "versions"}`}
          </span>
        </AriaButton>
      )}
      {footer && <p className="tr-foot">{footer}</p>}
    </div>
  );
}

/**
 * One-line visual key (glyphs, not prose). On the trail: clause, the accent's meaning (said for
 * the comparison on screen; left out when nothing can differ), anchored, and a fixed slot for the
 * since caption (it keeps its height when empty, so picking a date reflows nothing). On the Answer
 * map (`map`): clause, changed and, when there are quotes, the numbered quoted mark. The longer
 * explanations sit in the tooltip on the "i" button.
 */
export function TrailKey({
  changed = "changed since the version before",
  map,
  numbered,
  sinceSlot,
  since,
}: {
  /** Words for the accent, or null when no row can carry one. */
  changed?: string | null;
  map?: boolean;
  numbered?: boolean;
  /** Reserve the since caption's slot (documents with two or more published versions). */
  sinceSlot?: boolean;
  since?: string;
}) {
  return (
    <div className="tr-key">
      <span className="tr-key-item">
        <svg width="2" height="20" viewBox="0 0 2 20" aria-hidden="true" focusable="false">
          <rect className="tr-key-tick" width="2" height="20" />
        </svg>
        clause
      </span>
      {changed !== null && (
        <span className="tr-key-item">
          <svg width="3" height="22" viewBox="0 0 3 22" aria-hidden="true" focusable="false">
            <rect className="tr-key-changed" width="3" height="22" />
          </svg>
          {map ? "changed since the row below" : changed}
        </span>
      )}
      {map ? (
        numbered && (
          <span className="tr-key-item">
            <svg width="11" height="22" viewBox="0 0 11 22" aria-hidden="true" focusable="false">
              <rect className="tr-key-cap" x="2" y="0" width="7" height="2" />
              <rect className="tr-key-quoted" x="4" y="2" width="3" height="20" />
            </svg>
            quoted, numbered
          </span>
        )
      ) : (
        <span className="tr-key-item">
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
            <rect className="tr-key-anchor" width="10" height="10" />
          </svg>
          anchored on Ethereum
        </span>
      )}
      <InfoTip className="tr-key-info" label="How to read these rows">
        {map
          ? "Rows are the versions read, newest on top. The oldest is the starting point; tall marks changed since the row below it; numbered marks are the quoted clauses. "
          : "Each row is one version, newest on top; each mark is where a clause starts. Tall marks show what differs between the From and To versions; other rows are dimmed and show their changes since the version before. A thin line joins a changed clause to where it was in the row below. "}
        Version numbers count all of this app’s documents, so they can skip. Anchored means the version’s
        fingerprint is recorded on Ethereum.
      </InfoTip>
      {sinceSlot && (
        <p className="tr-key-since" aria-live="polite">
          {since}
        </p>
      )}
    </div>
  );
}

/** Loading rows before the timeline is known: dashed strips and grey text bars. */
export function TrailSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="tr tr--skeleton" aria-hidden="true">
      <ol className="tr-rows">
        {Array.from({ length: rows }, (_, i) => (
          <li className="tr-row" key={i}>
            <div className="tr-label tr-label--skeleton">
              <TextBar width="96px" />
              <TextBar width="28px" />
            </div>
            <div className="tr-strip-cell">
              <div className="tr-loading" />
            </div>
            <p className="tr-under">
              <TextBar width="40%" />
            </p>
            <p className="tr-counts">
              <TextBar width="72%" />
              <TextBar width="52%" />
            </p>
            <div className="tr-proof">
              <TextBar width="96px" />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
