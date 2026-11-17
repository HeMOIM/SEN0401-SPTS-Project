/**
 * The clause trail model (DESIGN.md "trail"): one row per version, one thin tick per clause at the
 * position where the clause starts, on ONE character scale per document (the longest published
 * version fills the strip), so shorter versions end earlier and the gaps show clause length.
 * Clauses added or changed since the previous published version stand tall in the accent.
 * Pure functions; the Service and Answer pages draw them.
 */
import type { Change, Status } from "./api";
import { documentName, published } from "./helpers";

/** Tick widths and the smallest distance between two ticks before they merge, in px. */
export const TICK_WIDTH = 2;
export const TICK_WIDTH_CHANGED = 3;
export const TICK_MIN_GAP = 3;
/** Width of the pointer target around a changed tick (24px minimum target). */
export const TICK_TARGET = 24;

export interface ClauseLike {
  id: string;
  position: number;
  text: string;
  concepts?: readonly { label: string }[];
}

export type DrawnChange = "added" | "modified";

export interface ChangeInfo {
  changeType: DrawnChange;
  concepts: string[];
}

export interface TrailClause {
  id: string;
  /** Characters in the clause text. */
  length: number;
  changed: boolean;
  changeType?: DrawnChange;
  /** Concept labels of the change (for the tick tooltip). */
  concepts?: string[];
  /** First words of the clause (for the tick tooltip). */
  excerpt?: string;
}

/** One drawn tick: one clause, or neighbours closer than TICK_MIN_GAP merged (changed wins). */
export interface Tick {
  x: number;
  changed: boolean;
  /** Every clause id in the tick, in document order. */
  ids: string[];
  /** The changed clause ids in the tick. */
  changedIds: string[];
  /** Index of the first clause in this tick and how many clauses it holds. */
  first: number;
  count: number;
}

export interface ChangeCounts {
  added: number;
  removed: number;
  modified: number;
}

type ChangeLike = Pick<Change, "changeType" | "oldClause" | "newClause">;

/** The clause a change row is about: the new clause, or the old one when it was removed. */
export const changeKey = (change: ChangeLike) => (change.newClause ?? change.oldClause)?.id ?? "";

/**
 * One entry per changed clause: category groups and concept rows repeat the same clause, so the
 * list, the counts and the header all come from this one deduplicated set.
 */
export function uniqueChanges<T extends ChangeLike>(changes: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const change of changes) {
    const key = changeKey(change);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(change);
  }
  return out;
}

export function changeCounts(changes: readonly ChangeLike[]): ChangeCounts {
  const counts: ChangeCounts = { added: 0, removed: 0, modified: 0 };
  for (const change of uniqueChanges(changes)) counts[change.changeType]++;
  return counts;
}

/** Ids of the clauses drawn tall in the newer row: added or modified there (removed ones are not drawn). */
export function changedIds(changes: readonly ChangeLike[]): Set<string> {
  const ids = new Set<string>();
  for (const change of changes)
    if (change.changeType !== "removed" && change.newClause) ids.add(change.newClause.id);
  return ids;
}

/** Change type and concept labels per clause id of the newer version (for tick tooltips). */
export function changeInfo(
  changes: readonly (ChangeLike & { concepts?: readonly { label: string }[] })[],
): Map<string, ChangeInfo> {
  const info = new Map<string, ChangeInfo>();
  for (const change of changes) {
    if (change.changeType === "removed" || !change.newClause) continue;
    const entry = info.get(change.newClause.id) ?? { changeType: change.changeType, concepts: [] };
    for (const concept of change.concepts ?? [])
      if (!entry.concepts.includes(concept.label)) entry.concepts.push(concept.label);
    info.set(change.newClause.id, entry);
  }
  return info;
}

/** "3 added, 2 removed, 9 changed" (zero counts left out); "" when nothing changed. */
export function countWords(counts: ChangeCounts): string {
  return [
    counts.added && `${counts.added} added`,
    counts.removed && `${counts.removed} removed`,
    counts.modified && `${counts.modified} changed`,
  ]
    .filter(Boolean)
    .join(", ");
}

const excerptOf = (text: string, words = 8) => {
  const parts = text.trim().split(/\s+/);
  return parts.length > words ? `${parts.slice(0, words).join(" ")}…` : parts.join(" ");
};

/**
 * Per-row alignment: clauses in document order, ids deduped, each with its length in characters;
 * tall (changed) when its id is in `changed` (a set of ids, or ids with their change info).
 */
export function alignRow(
  clauses: readonly ClauseLike[],
  changed: ReadonlySet<string> | ReadonlyMap<string, ChangeInfo>,
): TrailClause[] {
  const seen = new Set<string>();
  return [...clauses]
    .sort((a, b) => a.position - b.position)
    .filter((clause) => (seen.has(clause.id) ? false : (seen.add(clause.id), true)))
    .map((clause) => {
      const info = changed instanceof Map ? changed.get(clause.id) : undefined;
      const isChanged = changed.has(clause.id);
      return {
        id: clause.id,
        length: clause.text.length,
        changed: isChanged,
        ...(isChanged && info ? { changeType: info.changeType, concepts: info.concepts } : {}),
        ...(isChanged ? { excerpt: excerptOf(clause.text) } : {}),
      };
    });
}

/** Characters in a row's document (the sum of its clause lengths). */
export const docLength = (clauses: readonly { length: number }[]) =>
  clauses.reduce((sum, clause) => sum + Math.max(0, clause.length), 0);

/** Pixels per character for one document: the longest published version fills the strip. */
export function charScale(width: number, longestChars: number): number {
  return width > 0 && longestChars > 0 ? width / longestChars : 0;
}

/**
 * Lay out one row on the document's character scale: tick i sits at (characters before clause i)
 * x scale; the baseline ends at the row's own length. Ticks closer than TICK_MIN_GAP to the last
 * drawn tick merge into it, and a merged tick is changed when any clause in it changed.
 */
export function layoutTicks(clauses: readonly TrailClause[], scale: number): { ticks: Tick[]; end: number } {
  if (!clauses.length || scale <= 0) return { ticks: [], end: 0 };
  const ticks: Tick[] = [];
  let offset = 0;
  clauses.forEach((clause, index) => {
    const x = offset * scale;
    offset += Math.max(0, clause.length);
    const last = ticks[ticks.length - 1];
    if (last && x - last.x < TICK_MIN_GAP) {
      last.ids.push(clause.id);
      last.count++;
      if (clause.changed) {
        last.changed = true;
        last.changedIds.push(clause.id);
      }
      return;
    }
    ticks.push({
      x,
      changed: clause.changed,
      ids: [clause.id],
      changedIds: clause.changed ? [clause.id] : [],
      first: index,
      count: 1,
    });
  });
  return { ticks, end: offset * scale };
}

/** Where a tick is drawn: its start x, kept inside the strip. */
export function tickX(tick: Tick, width: number): number {
  const w = tick.changed ? TICK_WIDTH_CHANGED : TICK_WIDTH;
  return Math.max(0, Math.min(tick.x, width - w));
}

export interface TickTarget {
  /** Index into the row's ticks. */
  tick: number;
  left: number;
  width: number;
}

/**
 * Pointer targets for the changed ticks: TICK_TARGET wide around each tick, split at the midpoint
 * when two changed ticks are closer than that, and kept inside the strip (no overlaps).
 */
export function tickTargets(ticks: readonly Tick[], width: number): TickTarget[] {
  const changed = ticks.map((tick, index) => ({ tick, index })).filter(({ tick }) => tick.changed);
  const centre = (tick: Tick) => tickX(tick, width) + TICK_WIDTH_CHANGED / 2;
  return changed.map(({ tick, index }, k) => {
    const c = centre(tick);
    const before = k > 0 ? (centre(changed[k - 1].tick) + c) / 2 : -Infinity;
    const after = k < changed.length - 1 ? (c + centre(changed[k + 1].tick)) / 2 : Infinity;
    const left = Math.max(0, before, c - TICK_TARGET / 2);
    const right = Math.min(width, after, c + TICK_TARGET / 2);
    return { tick: index, left, width: Math.max(0, right - left) };
  });
}

/** Numbered labels above quoted ticks (Answer map); labels closer than `gap` px merge ("1,2"). */
export function numberLabels(
  ticks: readonly Tick[],
  numbers: ReadonlyMap<string, readonly number[]>,
  width: number,
  gap = 16,
): { x: number; numbers: number[] }[] {
  const labels: { x: number; numbers: number[] }[] = [];
  for (const tick of ticks) {
    const found = [...new Set(tick.ids.flatMap((id) => numbers.get(id) ?? []))].sort((a, b) => a - b);
    if (!found.length) continue;
    const x = tickX(tick, width);
    const last = labels[labels.length - 1];
    if (last && x - last.x < gap) last.numbers = [...new Set([...last.numbers, ...found])].sort((a, b) => a - b);
    else labels.push({ x, numbers: found });
  }
  return labels;
}

/** The n concepts that occur most often in a version, in order of first appearance on ties. */
export function topConcepts(clauses: readonly ClauseLike[], n = 4): string[] {
  const counts = new Map<string, { count: number; first: number }>();
  let order = 0;
  for (const clause of [...clauses].sort((a, b) => a.position - b.position))
    for (const concept of clause.concepts ?? []) {
      const entry = counts.get(concept.label);
      if (entry) entry.count++;
      else counts.set(concept.label, { count: 1, first: order++ });
    }
  return [...counts.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[1].first - b[1].first)
    .slice(0, n)
    .map(([label]) => label);
}

/* ------------------------------------------------------------ documents */

export interface TrailVersion {
  versionNo: number;
  capturedAt: string;
  sourceUrl: string;
  status: Status;
  anchorTx?: string | null;
  blockTime?: string | null;
  previousVersionNo?: number | null;
}

export interface TrailDocument<V extends TrailVersion = TrailVersion> {
  key: string;
  sourceUrl: string;
  name: string;
  /** Newest first. */
  versions: V[];
}

const byDateAsc = (a: TrailVersion, b: TrailVersion) =>
  a.capturedAt === b.capturedAt ? a.versionNo - b.versionNo : a.capturedAt < b.capturedAt ? -1 : 1;

const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "document";

/** Split an app's versions by document (sourceUrl), in policy-link order; versions newest first. */
export function splitDocuments<V extends TrailVersion>(
  policyUrls: readonly string[],
  versions: readonly V[],
): TrailDocument<V>[] {
  const urls = [...policyUrls];
  for (const version of [...versions].sort(byDateAsc))
    if (!urls.includes(version.sourceUrl)) urls.push(version.sourceUrl);
  const used = new Set<string>();
  return urls.map((sourceUrl) => {
    const name = documentName(sourceUrl);
    let key = slugify(name);
    for (let n = 2; used.has(key); n++) key = `${slugify(name)}-${n}`;
    used.add(key);
    return {
      key,
      sourceUrl,
      name,
      versions: versions
        .filter((v) => v.sourceUrl === sourceUrl)
        .sort(byDateAsc)
        .reverse(),
    };
  });
}

/** The tab to open first: the document with the newest published version, else the newest capture. */
export function defaultDocument<V extends TrailVersion>(
  documents: readonly TrailDocument<V>[],
): TrailDocument<V> | undefined {
  const newest = (doc: TrailDocument<V>, onlyPublished: boolean) =>
    doc.versions.find((v) => !onlyPublished || published(v.status))?.capturedAt ?? "";
  for (const onlyPublished of [true, false]) {
    const ranked = documents
      .filter((doc) => newest(doc, onlyPublished))
      .sort((a, b) => (newest(a, onlyPublished) < newest(b, onlyPublished) ? 1 : -1));
    if (ranked.length) return ranked[0];
  }
  return documents[0];
}

/* ------------------------------------------------------------ since */

const day = (iso: string) => iso.slice(0, 10);

/**
 * The versions an answer reads for one document, mirroring the API's rule: the newest published
 * version against a baseline = the last version captured on or before `since` (else the oldest);
 * with no `since`, the version before the newest. Everything from the baseline up is "in range".
 */
export function sinceRange<V extends TrailVersion>(publishedVersions: readonly V[], since: string | null) {
  const asc = [...publishedVersions].sort(byDateAsc);
  if (!asc.length)
    return {
      inRange: new Set<number>(),
      baseline: undefined as V | undefined,
      target: undefined as V | undefined,
    };
  const target = asc[asc.length - 1];
  let baseline: V | undefined;
  if (since) {
    const earlier = asc.filter((v) => day(v.capturedAt) <= since);
    baseline = earlier.length ? earlier[earlier.length - 1] : asc.length > 1 ? asc[0] : undefined;
  } else if (asc.length > 1) baseline = asc[asc.length - 2];
  const from = baseline ? asc.indexOf(baseline) : asc.length - 1;
  return { inRange: new Set(asc.slice(from).map((v) => v.versionNo)), baseline, target };
}

/** How many published versions an ask compares across all of an app's documents (baseline + newest each). */
export function versionsRead<V extends TrailVersion>(
  allVersions: readonly V[],
  since: string | null,
): number {
  const pub = allVersions.filter((v) => published(v.status));
  let count = 0;
  for (const url of new Set(pub.map((v) => v.sourceUrl))) {
    const { baseline, target } = sinceRange(
      pub.filter((v) => v.sourceUrl === url),
      since,
    );
    if (baseline && target && baseline.versionNo !== target.versionNo) count += 2;
  }
  return count;
}
