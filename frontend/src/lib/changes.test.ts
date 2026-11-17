import { describe, expect, it } from "vitest";
import { changeRows, groupByCategory, NO_CATEGORY } from "./changes";
import { changeCounts, countWords } from "./trail";
import type { CategoryChange, Change, Clause, Comparison } from "./api";

const clause = (versionNo: number, position: number, text = `clause ${position}`): Clause => ({
  id: `v${versionNo}-c${position}`,
  iri: "",
  versionNo,
  position,
  text,
});

const change = (
  changeType: Change["changeType"],
  oldClause: Clause | null,
  newClause: Clause | null,
  concepts: string[] = [],
): Change => ({
  changeType,
  oldClause,
  newClause,
  concepts: concepts.map((label) => ({ id: label, label })),
  citation: (newClause ?? oldClause)?.id ?? "",
});

const inCategory = (c: Change, label: string): CategoryChange => ({
  concept: label,
  conceptLabel: label,
  kind: "data",
  kindLabel: "Data",
  category: label,
  categoryLabel: label,
  changeType: c.changeType,
  oldClause: c.oldClause,
  newClause: c.newClause,
});

// The chatterbox v5 -> v7 shape: the API repeats a clause once per concept and per category.
const location = change("added", null, clause(7, 41), ["Approximate location", "Advertising partners"]);
const retention = change("modified", clause(5, 42), clause(7, 42), ["Messages", "Fixed retention period"]);
const phone = change("added", null, clause(7, 45), ["Contact details"]);
const birth = change("added", null, clause(7, 44), ["Demographics"]);
const dropped = change("removed", clause(5, 12), null, ["Contacts"]);
const comparison: Pick<Comparison, "categories" | "changes"> = {
  changes: [phone, location, location, retention, birth, retention, dropped],
  categories: [
    { id: "Contact", label: "Contact details", kind: "d", kindLabel: "D", changes: [inCategory(phone, "Contact details")] },
    { id: "Location", label: "Location", kind: "d", kindLabel: "D", changes: [inCategory(location, "Location")] },
    { id: "Messages", label: "Messages and communications", kind: "d", kindLabel: "D", changes: [inCategory(retention, "Messages")] },
    { id: "Advertising", label: "Advertising", kind: "p", kindLabel: "P", changes: [inCategory(location, "Advertising")] },
    { id: "Sharing", label: "Third-party sharing", kind: "r", kindLabel: "R", changes: [inCategory(location, "Sharing")] },
    { id: "Retention", label: "Fixed retention period", kind: "t", kindLabel: "T", changes: [inCategory(retention, "Retention")] },
  ],
};

describe("change list", () => {
  it("has one row per changed clause, so the header count equals the row count", () => {
    const rows = changeRows(comparison.changes);
    const counts = changeCounts(comparison.changes);
    expect(rows).toHaveLength(counts.added + counts.removed + counts.modified);
    expect(countWords(counts)).toBe("3 added, 1 removed, 1 changed");
    const ids = rows.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lists rows in document order, a removed clause before the clause now at its place", () => {
    expect(changeRows(comparison.changes).map((r) => r.id)).toEqual([
      "v5-c12",
      "v7-c41",
      "v7-c42",
      "v7-c44",
      "v7-c45",
    ]);
  });

  it("keeps every concept of a repeated clause once", () => {
    const row = changeRows([location, { ...location, concepts: [{ id: "x", label: "Third-party sharing" }] }])[0];
    expect(row.concepts).toEqual(["Approximate location", "Advertising partners", "Third-party sharing"]);
  });
});

describe("by category", () => {
  it("shows each clause once, in its first category, with the other categories as Also", () => {
    const groups = groupByCategory(comparison);
    const ids = groups.flatMap((g) => g.rows.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(changeRows(comparison.changes).map((r) => r.id).sort());
    expect(groups.map((g) => g.label)).toEqual([
      "Contact details",
      "Location",
      "Messages and communications",
      NO_CATEGORY,
    ]);
    const loc = groups[1].rows[0];
    expect(loc.id).toBe("v7-c41");
    expect(loc.also).toEqual(["Advertising", "Third-party sharing"]);
    expect(groups[2].rows[0].also).toEqual(["Fixed retention period"]);
  });

  it("puts clauses outside every category in a last group, in document order", () => {
    const groups = groupByCategory(comparison);
    expect(groups[groups.length - 1].rows.map((r) => r.id)).toEqual(["v5-c12", "v7-c44"]);
  });

  it("drops empty categories", () => {
    const groups = groupByCategory({ changes: [phone], categories: comparison.categories });
    expect(groups.map((g) => g.label)).toEqual(["Contact details"]);
  });
});
