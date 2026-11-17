import { describe, expect, it } from "vitest";
import { initialPick, pickedPair, pickRole, togglePick, type Pickable } from "./pick";

const rows: Pickable[] = [
  { versionNo: 9, capturedAt: "2026-03-14T03:00:00Z", pickable: false }, // in review (dashed)
  { versionNo: 7, capturedAt: "2026-03-12T03:00:00Z", pickable: true },
  { versionNo: 5, capturedAt: "2026-02-02T03:00:00Z", pickable: true },
  { versionNo: 3, capturedAt: "2025-11-09T03:00:00Z", pickable: true },
  { versionNo: 1, capturedAt: "2025-01-03T03:00:00Z", pickable: true },
];
const pair = (state: ReturnType<typeof initialPick>) => {
  const { from, to } = pickedPair(state, rows);
  return [from?.versionNo, to?.versionNo];
};

describe("compare pick", () => {
  it("defaults to the two newest published versions", () => {
    expect(pair(initialPick(rows))).toEqual([5, 7]);
  });

  it("keeps two slots ordered by date, whatever the pick order", () => {
    let state = initialPick(rows, null, null);
    expect(state.slots).toHaveLength(0);
    state = togglePick(state, 7, rows);
    state = togglePick(state, 1, rows);
    expect(pair(state)).toEqual([1, 7]);
    expect(pickRole(state, 1, rows)).toBe("From");
    expect(pickRole(state, 7, rows)).toBe("To");
  });

  it("unpicks a picked row, leaving one pick", () => {
    let state = initialPick(rows);
    state = togglePick(state, 5, rows);
    expect(pair(state)).toEqual([7, undefined]);
    expect(pickRole(state, 7, rows)).toBe("Picked");
    expect(pickedPair(state, rows).count).toBe(1);
  });

  it("lets a third pick replace the slot touched least recently", () => {
    let state = initialPick(rows, null, null);
    state = togglePick(state, 3, rows); // touched first
    state = togglePick(state, 7, rows);
    state = togglePick(state, 1, rows); // replaces v3
    expect(pair(state)).toEqual([1, 7]);
    state = togglePick(state, 5, rows); // now v7 is the stalest: replaced
    expect(pair(state)).toEqual([1, 5]);
  });

  it("does not let dashed (unpublished) rows be picked", () => {
    const state = initialPick(rows);
    expect(togglePick(state, 9, rows)).toBe(state);
    expect(pair(initialPick(rows, 9, 7))).toEqual([7, undefined]);
  });

  it("reads the pair from the URL when both versions are pickable", () => {
    expect(pair(initialPick(rows, 3, 5))).toEqual([3, 5]);
    expect(pair(initialPick(rows, 5, 3))).toEqual([3, 5]);
  });
});
