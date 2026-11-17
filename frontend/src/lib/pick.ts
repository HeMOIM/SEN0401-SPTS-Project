/**
 * Compare pick: a 2-slot set always ordered by date (older = From, newer = To). Activating a
 * picked row unpicks it; a third pick replaces the slot touched least recently; rows that are not
 * published cannot be picked.
 */
export interface Pickable {
  versionNo: number;
  capturedAt: string;
  pickable: boolean;
}

export interface PickState {
  /** versionNo -> logical time it was last touched. At most two entries. */
  slots: { versionNo: number; touched: number }[];
  clock: number;
}

const byDate = (a: Pickable, b: Pickable) =>
  a.capturedAt === b.capturedAt ? a.versionNo - b.versionNo : a.capturedAt < b.capturedAt ? -1 : 1;

export const emptyPick = (): PickState => ({ slots: [], clock: 0 });

/** Start from the URL pair when both are pickable, else the two newest pickable versions. */
export function initialPick(
  versions: readonly Pickable[],
  from?: number | null,
  to?: number | null,
): PickState {
  const pickable = versions.filter((v) => v.pickable);
  const has = (no: number | null | undefined) => no != null && pickable.some((v) => v.versionNo === no);
  if (from !== undefined || to !== undefined) {
    const chosen = [from, to].filter((no): no is number => has(no));
    const unique = [...new Set(chosen)];
    return { slots: unique.map((versionNo, i) => ({ versionNo, touched: i + 1 })), clock: unique.length };
  }
  const newest = [...pickable].sort(byDate).slice(-2);
  return { slots: newest.map((v, i) => ({ versionNo: v.versionNo, touched: i + 1 })), clock: newest.length };
}

export function togglePick(state: PickState, versionNo: number, versions: readonly Pickable[]): PickState {
  const target = versions.find((v) => v.versionNo === versionNo);
  if (!target?.pickable) return state;
  const clock = state.clock + 1;
  if (state.slots.some((slot) => slot.versionNo === versionNo))
    return { slots: state.slots.filter((slot) => slot.versionNo !== versionNo), clock };
  if (state.slots.length < 2) return { slots: [...state.slots, { versionNo, touched: clock }], clock };
  const stale = state.slots.reduce((a, b) => (b.touched < a.touched ? b : a));
  return {
    slots: state.slots.map((slot) => (slot === stale ? { versionNo, touched: clock } : slot)),
    clock,
  };
}

/** The picked versions ordered by date: { from, to } when two, { from } when one. */
export function pickedPair<V extends Pickable>(state: PickState, versions: readonly V[]) {
  const picked = state.slots
    .map((slot) => versions.find((v) => v.versionNo === slot.versionNo))
    .filter((v): v is V => Boolean(v))
    .sort(byDate);
  return { from: picked[0], to: picked[1], count: picked.length };
}

/** "From" / "To" for a row in a full pair, "Picked" for the only pick, undefined otherwise. */
export function pickRole(
  state: PickState,
  versionNo: number,
  versions: readonly Pickable[],
): "From" | "To" | "Picked" | undefined {
  const { from, to } = pickedPair(state, versions);
  if (to?.versionNo === versionNo) return "To";
  if (from?.versionNo === versionNo) return to ? "From" : "Picked";
  return undefined;
}
