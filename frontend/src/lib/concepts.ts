import type { Concept, ConceptChip, Timeline } from "./api";

export const MAX_CONCEPTS = 8;
export type KindKey = "data" | "purpose" | "recipient" | "retention" | "right" | "other";
const KIND_ORDER: KindKey[] = ["data", "purpose", "recipient", "retention", "right", "other"];

/** "DataCategory", "Data category", "data_category" -> "data" (used for the tag marker colour). */
export function kindKey(kind?: string | null): KindKey {
  const k = (kind || "").toLowerCase().replace(/[^a-z]/g, "");
  if (k.startsWith("data")) return "data";
  if (k.startsWith("purpose")) return "purpose";
  if (k.startsWith("recipient")) return "recipient";
  if (k.startsWith("retention")) return "retention";
  if (k.includes("right")) return "right";
  return "other";
}

export const KIND_LABELS: Record<KindKey, string> = {
  data: "Data category",
  purpose: "Purpose",
  recipient: "Recipient",
  retention: "Retention",
  right: "User right",
  other: "Other",
};

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

export interface ConceptGroup {
  kind: KindKey;
  label: string;
  concepts: Concept[];
}

/** Concepts matching the query (label, alternative labels or id), grouped by kind in a fixed order. */
export function filterConcepts(concepts: Concept[], query: string): ConceptGroup[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const matches = concepts.filter((c) => {
    if (c.deprecated) return false;
    const haystack = fold([c.label, c.id, ...(c.altLabels || [])].join(" "));
    return terms.every((t) => haystack.includes(t));
  });
  return KIND_ORDER.map((kind) => ({
    kind,
    label: KIND_LABELS[kind],
    concepts: matches
      .filter((c) => kindKey(c.kind) === kind)
      .sort((x, y) => x.label.localeCompare(y.label)),
  })).filter((g) => g.concepts.length > 0);
}

/** Add or remove one concept; adding past the maximum is ignored. */
export function toggleConcept(selected: string[], id: string, max = MAX_CONCEPTS): string[] {
  if (selected.includes(id)) return selected.filter((s) => s !== id);
  return selected.length >= max ? selected : [...selected, id];
}

const lowerFirst = (label: string) =>
  /^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;

/** Up to `limit` example questions from the categories this service actually changed, newest first. */
export function exampleQuestions(timeline: Timeline[], limit = 4): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const version of [...timeline].reverse()) {
    for (const chip of version.changedCategories || []) {
      if (seen.has(chip.id)) continue;
      seen.add(chip.id);
      out.push(`What changed about ${lowerFirst(chip.label)}?`);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** Distinct chips by id, keeping first-seen order. */
export function uniqueChips(chips: ConceptChip[]): ConceptChip[] {
  const seen = new Set<string>();
  return chips.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
}
