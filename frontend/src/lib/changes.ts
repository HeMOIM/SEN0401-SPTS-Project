/**
 * The compare list (DESIGN.md / decisions D2): one row per changed clause, in document order (the
 * order of the strip), so the header count always equals the row count. "By category" groups the
 * same rows under category headings; a clause in several categories shows once, in its first
 * category, with the others named on its concept line ("Also: ...").
 */
import type { Change, Comparison } from "./api";
import { changeKey, uniqueChanges } from "./trail";

type ChangeLike = Pick<Change, "changeType" | "oldClause" | "newClause"> & {
  concepts?: readonly { label: string }[];
};

export interface ChangeRow {
  /** The clause the row is about: the new clause id, or the old one when it was removed. */
  id: string;
  changeType: Change["changeType"];
  oldClause: Change["oldClause"];
  newClause: Change["newClause"];
  /** Concept labels, each once. */
  concepts: string[];
  /** Sort key in document order (new positions; a removed clause sits just before the old spot). */
  order: number;
}

/** Rows for the list: one per changed clause, deduplicated, in document order. */
export function changeRows(changes: readonly ChangeLike[]): ChangeRow[] {
  const concepts = new Map<string, string[]>();
  for (const change of changes) {
    const key = changeKey(change);
    const list = concepts.get(key) ?? [];
    for (const concept of change.concepts ?? []) if (!list.includes(concept.label)) list.push(concept.label);
    concepts.set(key, list);
  }
  return uniqueChanges(changes)
    .map((change) => ({
      id: changeKey(change),
      changeType: change.changeType,
      oldClause: change.oldClause,
      newClause: change.newClause,
      concepts: concepts.get(changeKey(change)) ?? [],
      order: change.newClause ? change.newClause.position : (change.oldClause?.position ?? 0) - 0.5,
    }))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export interface CategoryGroup {
  id: string;
  label: string;
  rows: (ChangeRow & { also: string[] })[];
}

export const NO_CATEGORY = "Not in a privacy category";

/**
 * Group rows by category, in the comparison's category order. Each clause appears once, in the
 * first category that holds it; `also` names its other categories. Rows in no category come last.
 */
export function groupByCategory(comparison: Pick<Comparison, "categories" | "changes">): CategoryGroup[] {
  const rows = changeRows(comparison.changes);
  const categoriesOf = new Map<string, string[]>();
  for (const category of comparison.categories)
    for (const change of category.changes) {
      const key = changeKey(change);
      const list = categoriesOf.get(key) ?? [];
      if (!list.includes(category.id)) list.push(category.id);
      categoriesOf.set(key, list);
    }
  const label = new Map(comparison.categories.map((c) => [c.id, c.label]));
  const groups: CategoryGroup[] = [];
  const byId = new Map<string, CategoryGroup>();
  for (const category of comparison.categories) {
    if (byId.has(category.id)) continue;
    const group = { id: category.id, label: category.label, rows: [] };
    byId.set(category.id, group);
    groups.push(group);
  }
  const rest: CategoryGroup = { id: "_none", label: NO_CATEGORY, rows: [] };
  for (const row of rows) {
    const ids = categoriesOf.get(row.id) ?? [];
    const target = ids.length ? byId.get(ids[0]) : undefined;
    const also = ids.slice(1).map((id) => label.get(id) ?? id);
    (target ?? rest).rows.push({ ...row, also });
  }
  return [...groups, rest].filter((group) => group.rows.length > 0);
}
