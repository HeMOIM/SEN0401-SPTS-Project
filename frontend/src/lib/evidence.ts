import type { Change } from "./api";
import { diffWords, side, type DiffPart } from "./diff";

export type Range = [start: number, end: number];
export interface MarkedPart extends DiffPart {
  cited: boolean;
}

/** Every id an answer may use to cite this change: the citation string and both clause ids. */
export function changeIds(change: Change): string[] {
  const ids = [
    ...change.citation.split(/\s*,\s*/),
    change.oldClause?.id,
    change.newClause?.id,
  ].filter((id): id is string => Boolean(id));
  return [...new Set(ids)];
}

/** Text the answer quotes between curly or straight double quotes (8+ characters). */
export function quotedSegments(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(/[“"]([^”"]{8,})[”"]/g)) out.push(match[1]);
  return out;
}

/** Ranges of `text` that contain one of the quotes (case-insensitive, trailing punctuation ignored). */
export function quoteRanges(text: string, quotes: string[]): Range[] {
  const haystack = text.toLowerCase();
  const ranges: Range[] = [];
  for (const raw of quotes) {
    const quote = raw.trim().replace(/[.,;:]+$/, "").toLowerCase();
    if (!quote) continue;
    const at = haystack.indexOf(quote);
    if (at >= 0) ranges.push([at, at + quote.length]);
  }
  return ranges.sort((a, b) => a[0] - b[0]);
}

/** Split one side of a diff at the cited ranges, merging neighbours with the same marks. */
export function markParts(parts: DiffPart[], ranges: Range[]): MarkedPart[] {
  const out: MarkedPart[] = [];
  const push = (part: MarkedPart) => {
    if (!part.text) return;
    const last = out[out.length - 1];
    if (last && last.type === part.type && last.cited === part.cited) last.text += part.text;
    else out.push(part);
  };
  let offset = 0;
  for (const part of parts) {
    const start = offset,
      end = offset + part.text.length;
    const cuts = new Set([start, end]);
    for (const [a, b] of ranges) {
      if (a > start && a < end) cuts.add(a);
      if (b > start && b < end) cuts.add(b);
    }
    const points = [...cuts].sort((x, y) => x - y);
    for (let k = 0; k < points.length - 1; k++) {
      const a = points[k],
        b = points[k + 1];
      push({
        type: part.type,
        text: part.text.slice(a - start, b - start),
        cited: ranges.some(([x, y]) => a >= x && b <= y),
      });
    }
    offset = end;
  }
  return out;
}

function changedRanges(parts: DiffPart[], type: "added" | "removed"): Range[] {
  const ranges: Range[] = [];
  let offset = 0;
  for (const part of parts) {
    if (part.type === type) ranges.push([offset, offset + part.text.length]);
    offset += part.text.length;
  }
  return ranges;
}

export interface Evidence {
  before: MarkedPart[] | null;
  after: MarkedPart[] | null;
}

/**
 * Word-level redline for both clauses of a change, with the cited words marked for the highlighter:
 * words the answer quotes when it quotes the clause, otherwise the changed words (modified) or the
 * whole clause (added or removed).
 */
export function evidenceParts(
  change: Change,
  sentences: { text: string; citations: string[] }[],
): Evidence {
  const oldText = change.oldClause?.text ?? null,
    newText = change.newClause?.text ?? null;
  const ids = changeIds(change);
  const quotes = sentences
    .filter((s) => ids.some((id) => s.citations.includes(id) || s.text.includes(id)))
    .flatMap((s) => quotedSegments(s.text));
  let before: DiffPart[] | null = null,
    after: DiffPart[] | null = null;
  if (oldText !== null && newText !== null) {
    const parts = diffWords(oldText, newText);
    before = side(parts, "old");
    after = side(parts, "new");
  } else {
    if (oldText !== null) before = [{ type: "removed", text: oldText }];
    if (newText !== null) after = [{ type: "added", text: newText }];
  }
  const citeAfter = after !== null;
  const target = citeAfter ? after : before;
  const targetText = citeAfter ? newText : oldText;
  let ranges = targetText ? quoteRanges(targetText, quotes) : [];
  if (!ranges.length && target)
    ranges = changedRanges(target, citeAfter ? "added" : "removed");
  return {
    before: before && markParts(before, citeAfter ? [] : ranges),
    after: after && markParts(after, citeAfter ? ranges : []),
  };
}
