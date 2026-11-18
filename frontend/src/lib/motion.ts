/**
 * Motion timing and names (DESIGN.md "Motion"). Pure helpers so the stagger caps and the
 * view-transition names are testable; the durations mirror the motion tokens in tokens.css.
 */

/** --stagger-tick: items in reading order start 40ms apart. */
export const STAGGER_MS = 40;
/** --duration-tick: a tick rising, a check or stroke drawing. */
export const TICK_MS = 160;
/** The baseline draw on first paint (--duration-tick): short enough that a row, its last tick's
 * rise and the row stagger together stay inside one 400ms sequence. */
export const DRAW_MS = 160;
/** --duration-sequence: no sequence (stagger included) runs past this. */
export const SEQUENCE_MS = 400;
/** First-paint rows are 40ms apart, at most this many steps (the newest three rows; older rows
 * start with the third). */
export const ROW_STEPS = 2;

/** Delay of the i-th item of a sequence whose items last `duration`: 40ms apart, capped so the
 * last item still ends by 400ms. */
export function stagger(index: number, duration = TICK_MS): number {
  return Math.max(0, Math.min(index * STAGGER_MS, SEQUENCE_MS - duration));
}

/** When a trail row starts drawing on first paint: rows 40ms apart, newest first. */
export function rowDelay(row: number): number {
  return Math.min(Math.max(0, row), ROW_STEPS) * STAGGER_MS;
}

/** A changed tick rises as the row's baseline (drawn left to right over 160ms) reaches it. */
export function tickDelay(row: number, x: number, width: number): number {
  const share = width > 0 ? Math.min(1, Math.max(0, x / width)) : 0;
  return rowDelay(row) + Math.round(share * DRAW_MS);
}

/** How long a strip stays in its first-paint state (draw + the last tick's rise). */
export function entryLength(row: number): number {
  return rowDelay(row) + DRAW_MS + TICK_MS;
}

/** A view-transition-name safe form of an id or slug. */
const ident = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "_");

/** The shared-element name of one version's strip: the same on Home, the trail and back. */
export const stripName = (slug: string, versionNo: number) => `strip-${ident(slug)}-v${versionNo}`;

/** The list-identity name of one change row (it glides between the two orders). */
export const changeName = (id: string) => `chg-${ident(id)}`;

/** The asked question and the answer's heading are one element across the two pages. */
export const QUESTION_NAME = "ask-question";
