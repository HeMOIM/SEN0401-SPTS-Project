import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Button as AriaButton, Focusable, Tooltip as AriaTooltip, TooltipTrigger } from "react-aria-components";
import {
  charScale,
  layoutTicks,
  numberLabels,
  TICK_WIDTH,
  TICK_WIDTH_CHANGED,
  tickTargets,
  tickX,
  type Tick,
  type TrailClause,
} from "../../lib/trail";
import { ProofMark, type ProofState } from "../ui/Marks";
import { TextBar } from "../ui/Overlay";
import { Chevron } from "../ui/icons";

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

const TALL = 40;
const SHORT = 16;
const NUMBER_ROOM = 20;

const CHANGE_WORD = { added: "Added", modified: "Changed" } as const;

/** Tooltip and accessible name of a changed tick: "v7-c41 · Added · Approximate location". */
function tickWords(tick: Tick, byId: ReadonlyMap<string, TrailClause>) {
  const ids = tick.changedIds;
  const first = byId.get(ids[0]);
  if (ids.length > 1)
    return { title: `${ids.join(", ")} · ${ids.length} changed clauses`, excerpt: first?.excerpt ?? "" };
  const word = first?.changeType ? CHANGE_WORD[first.changeType] : "Changed";
  const concepts = first?.concepts?.length ? ` · ${first.concepts.join(", ")}` : "";
  return { title: `${ids[0]} · ${word}${concepts}`, excerpt: first?.excerpt ?? "" };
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
 * document, a thin tick where each clause starts, changed ticks tall in the accent (they rise in,
 * 160ms with a 40ms stagger, none under reduced motion). With `interaction`, each changed tick is
 * a button with a tooltip that jumps to its change; with `numbers` (Answer map) quoted ticks carry
 * their citation number and a 2px ink cap.
 */
export function Strip({
  clauses,
  longestChars,
  rowIndex = 0,
  lifted,
  numbers,
  lit,
  interaction,
  endCap,
}: {
  clauses: TrailClause[];
  /** Characters of the document's longest published version: one scale per document. */
  longestChars: number;
  rowIndex?: number;
  /** Clause ids drawn lifted (ink, tall) while their change row is hovered. */
  lifted?: ReadonlySet<string>;
  numbers?: ReadonlyMap<string, readonly number[]>;
  /** Citation number lit by a hovered or focused citation. */
  lit?: number | null;
  interaction?: StripInteraction;
  /** Verify: a 2px ink cap at the document's end (the whole text is what was fingerprinted). */
  endCap?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const scale = charScale(width, Math.max(longestChars, 1));
  const { ticks, end } = useMemo(() => layoutTicks(clauses, scale), [clauses, scale]);
  const targets = useMemo(() => (interaction ? tickTargets(ticks, width) : []), [interaction, ticks, width]);
  const labels = useMemo(() => (numbers ? numberLabels(ticks, numbers, width) : []), [numbers, ticks, width]);
  const byId = useMemo(() => new Map(clauses.map((clause) => [clause.id, clause])), [clauses]);
  const top = numbers ? NUMBER_ROOM : 0;
  const height = top + TALL;
  let changedIndex = 0;
  return (
    <div className="tr-strip" ref={ref} data-numbered={numbers ? true : undefined} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
          <rect className="tr-base" x={0} y={height - 1} width={Math.max(0, end)} height={1} />
          {endCap && end > 0 && (
            <rect className="tr-endcap" x={Math.max(0, Math.min(end, width) - 2)} y={0} width={2} height={height} />
          )}
          {ticks.map((tick, i) => {
            const quoted = numbers ? [...new Set(tick.ids.flatMap((id) => numbers.get(id) ?? []))] : [];
            const isLifted = Boolean(lifted && tick.ids.some((id) => lifted.has(id)));
            const tall = tick.changed || isLifted || quoted.length > 0;
            const w = tick.changed ? TICK_WIDTH_CHANGED : TICK_WIDTH;
            const x = tickX(tick, width);
            const h = tall ? TALL : SHORT;
            const isLit = lit != null && quoted.includes(lit);
            const delay = quoted.length
              ? (Math.min(...quoted) - 1) * 60
              : tick.changed
                ? Math.min(rowIndex * 40 + changedIndex++ * 40, 480)
                : 0;
            const className = [
              "tr-tick",
              tick.changed && "is-changed",
              quoted.length > 0 && "is-quoted",
              isLifted && "is-lifted",
              isLit && "is-lit",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <g key={i}>
                <rect
                  className={className}
                  x={x}
                  y={height - h}
                  width={w}
                  height={h}
                  style={tall && (tick.changed || quoted.length) ? { animationDelay: `${delay}ms` } : undefined}
                />
                {quoted.length > 0 && (
                  <rect
                    className={isLit ? "tr-cap is-lit" : "tr-cap"}
                    x={x - 2}
                    y={height - h - 2}
                    width={w + 4}
                    height={2}
                    style={{ animationDelay: `${delay}ms` }}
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
              style={{ animationDelay: `${(label.numbers[0] - 1) * 60}ms` }}
            >
              {label.numbers.join(",")}
            </text>
          ))}
        </svg>
      )}
      {interaction &&
        targets.map((target, k) => {
          const tick = ticks[target.tick];
          const words = tickWords(tick, byId);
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
                  onFocus={() => interaction.onFocus(k)}
                  onClick={() => interaction.onJump(tick.changedIds)}
                />
              </Focusable>
              <AriaTooltip className="ui-tooltip tr-tip" offset={8} placement="top">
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
  /** Counts column, line 2: "2 added, 1 changed" / "First published version". */
  changes?: string;
  /** One muted line under the strip: changed categories or "Covers: ...". */
  under?: string;
  proof: ProofState;
  verifyTo?: string;
  summary: string;
  role?: "From" | "To" | "Picked";
  outside: boolean;
  cut?: string;
  lifted?: ReadonlySet<string>;
}

interface FocusPoint {
  row: number;
  /** -1 = the row label, k = the k-th changed tick of the row. */
  tick: number;
}

/**
 * The trail: an <ol>, one <li> per version, newest on top, capped to the newest `cap` rows with
 * a disclosure for the rest. One Tab stop: Up/Down/Home/End move between rows, Right/Left move
 * across the changed ticks of the row, Enter/Space on a row label toggles the compare pick and on a
 * tick jumps to its change. A 2px ink bracket in the left gutter joins the From and To rows.
 */
export function Trail({
  rows,
  longestChars,
  onPick,
  onJump,
  label,
  cap,
  footer,
}: {
  rows: RowView[];
  longestChars: number;
  onPick: (versionNo: number) => void;
  onJump: (versionNo: number, ids: string[]) => void;
  label: string;
  cap: number;
  footer?: ReactNode;
}) {
  const labels = useRef<(HTMLButtonElement | null)[]>([]);
  const ticks = useRef(new Map<number, (HTMLButtonElement | null)[]>());
  const wrap = useRef<HTMLDivElement>(null);

  // A row that becomes From or To remounts its strip, so its changed ticks rise again.
  const riseKeys = useRef(new Map<number, number>());
  const lastRoles = useRef(new Map<number, string | undefined>());
  for (const row of rows) {
    const seen = lastRoles.current.has(row.versionNo);
    if (seen && row.role && row.role !== lastRoles.current.get(row.versionNo))
      riseKeys.current.set(row.versionNo, (riseKeys.current.get(row.versionNo) ?? 0) + 1);
    lastRoles.current.set(row.versionNo, row.role);
  }

  // Row cap: the newest `cap` rows, plus any older row that is picked or carries the since cut.
  const [expanded, setExpanded] = useState(false);
  const needed = rows.reduce((last, row, i) => (row.role || row.cut ? i : last), -1);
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

  // The From/To bracket: measured from the picked row labels, moved with a 160ms transition.
  const [bracket, setBracket] = useState<{ top: number; height: number; single: boolean } | null>(null);
  const roleKey = rows.map((r) => `${r.versionNo}:${r.role ?? ""}:${r.cut ? 1 : 0}`).join(",");
  useLayoutEffect(() => {
    const measure = () => {
      const box = wrap.current?.getBoundingClientRect();
      const ends = rows
        .map((r, i) => (r.role && i < shown ? labels.current[i] : null))
        .filter((el): el is HTMLButtonElement => Boolean(el));
      if (!box || !ends.length) return setBracket(null);
      const a = ends[0].getBoundingClientRect();
      const b = ends[ends.length - 1].getBoundingClientRect();
      const next = { top: a.top - box.top, height: b.bottom - a.top, single: ends.length === 1 };
      setBracket((now) =>
        now && Math.abs(now.top - next.top) < 0.5 && Math.abs(now.height - next.height) < 0.5 && now.single === next.single
          ? now
          : next,
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined" || !wrap.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(wrap.current);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roleKey and shown cover the rows that matter
  }, [roleKey, shown]);

  return (
    <div className="tr" ref={wrap}>
      {bracket && (
        <span
          className="tr-bracket"
          aria-hidden="true"
          data-single={bracket.single || undefined}
          style={{ top: bracket.top, height: bracket.height }}
        />
      )}
      <ol className="tr-rows" aria-label={label} id="trail-rows">
        {rows.map((view, index) => {
          const summaryId = `tr-summary-${view.versionNo}`;
          const locked = !view.pickable;
          const isHidden = index >= shown;
          const tabbableTick = !isHidden && index === row ? focus.tick : -1;
          return (
            <li
              key={view.versionNo}
              className="tr-row"
              hidden={isHidden}
              data-kind={view.kind}
              data-role={view.role ? view.role.toLowerCase() : undefined}
              data-outside={view.outside || undefined}
              data-cut={view.cut ? true : undefined}
            >
              <button
                ref={(el) => {
                  labels.current[index] = el;
                }}
                type="button"
                className="tr-label"
                tabIndex={!isHidden && index === row && focus.tick < 0 ? 0 : -1}
                aria-pressed={locked ? undefined : Boolean(view.role)}
                aria-disabled={locked || undefined}
                aria-describedby={summaryId}
                onFocus={() => setFocus({ row: index, tick: -1 })}
                onKeyDown={(event) => onLabelKey(event, index)}
                onClick={() => !locked && onPick(view.versionNo)}
              >
                <time className="tr-date" dateTime={view.dateIso}>
                  {view.date}
                </time>
                <span className="tr-meta">
                  <span className="tr-vno" aria-hidden="true">
                    v{view.versionNo}
                  </span>
                  <span className="sr-only">, version {view.versionNo}</span>
                  {view.role && (
                    <span className="tr-role">
                      <span className="sr-only">, </span>
                      {view.role}
                    </span>
                  )}
                </span>
              </button>

              <div className="tr-strip-cell">
                {view.kind === "unpublished" ? (
                  <div className="tr-dashed" aria-hidden="true">
                    <span>{view.statusWords}</span>
                  </div>
                ) : view.clauses ? (
                  <Strip
                    key={riseKeys.current.get(view.versionNo) ?? 0}
                    clauses={view.clauses}
                    longestChars={longestChars}
                    rowIndex={riseKeys.current.has(view.versionNo) ? 0 : index}
                    lifted={view.lifted}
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
                ) : (
                  <div className="tr-loading" aria-hidden="true">
                    <span>{view.loading ? "Reading clauses…" : "Clauses could not load"}</span>
                  </div>
                )}
              </div>

              <p className="tr-under" aria-hidden="true">
                <span className="tr-under-counts">
                  {[view.size, view.changes].filter(Boolean).join(" · ")}
                  {view.under && (view.size || view.changes) ? " · " : ""}
                </span>
                {view.under}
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
                  <Link className="tr-verify" to={view.verifyTo}>
                    Verify
                    <span className="sr-only">
                      {" "}
                      version {view.versionNo}, {view.date}
                    </span>
                  </Link>
                )}
              </div>

              <p className="sr-only" id={summaryId}>
                {view.summary}
              </p>
              {view.cut && <p className="tr-cut">{view.cut}</p>}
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
 * One-line visual key (glyphs, not prose). On the trail: clause, changed, anchored; on the Answer
 * map (`map`): clause, changed and, when there are quotes, the numbered quoted mark. The longer
 * explanations (version numbers, anchoring) sit in the tooltip on the "i" button.
 */
export function TrailKey({
  compareHint,
  map,
  numbered,
}: {
  compareHint?: boolean;
  map?: boolean;
  numbered?: boolean;
}) {
  return (
    <p className="tr-key">
      <span className="tr-key-item">
        <svg width="2" height="16" viewBox="0 0 2 16" aria-hidden="true" focusable="false">
          <rect className="tr-key-tick" width="2" height="16" />
        </svg>
        clause
      </span>
      <span className="tr-key-item">
        <svg width="3" height="20" viewBox="0 0 3 20" aria-hidden="true" focusable="false">
          <rect className="tr-key-changed" width="3" height="20" />
        </svg>
        {map ? "changed" : "changed since the version before"}
      </span>
      {map ? (
        numbered && (
          <span className="tr-key-item">
            <svg width="11" height="20" viewBox="0 0 11 20" aria-hidden="true" focusable="false">
              <rect className="tr-key-cap" x="2" y="0" width="7" height="2" />
              <rect className="tr-key-quoted" x="4" y="2" width="3" height="18" />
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
      <TooltipTrigger delay={400} closeDelay={0}>
        <AriaButton className="tr-key-info" aria-label="How to read these rows">
          <span aria-hidden="true">i</span>
        </AriaButton>
        <AriaTooltip className="ui-tooltip ui-tooltip--prose" offset={8} placement="top">
          {map
            ? "Rows are the versions read, newest on top. Tall marks changed since the version before; numbered marks are the quoted clauses. "
            : "Each row is one version, newest on top; each mark is where a clause starts. "}
          Version numbers count all of this app’s documents, so they can skip. Anchored means the version’s
          fingerprint is recorded on Ethereum.
        </AriaTooltip>
      </TooltipTrigger>
      {compareHint && <span className="tr-key-hint">Select two versions to compare them.</span>}
    </p>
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
