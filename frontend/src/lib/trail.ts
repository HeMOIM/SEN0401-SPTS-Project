/**
 * The clause trail model (DESIGN.md "trail"): one row per version, one thin tick per clause at the
 * position where the clause starts, on ONE character scale per document (the longest published
 * version fills the strip), so shorter versions end earlier and the gaps show clause length.
 * Accented (tall) ticks always describe the comparison on screen (accentPlan, readPlan), and
 * connectors join a changed clause to its old position in the row below (connectorPairs).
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

export type DrawnChange = "added" | "modified" | "removed";

/** Which version of a comparison a row draws: the newer one ("new") or the older one ("old"). */
export type Side = "new" | "old";

export interface ChangeInfo {
  changeType: DrawnChange;
  concepts: string[];
  /** Tooltip words after the change word: "since v5" (new side of a pair) or "in v7" (old side). */
  relative?: string;
}

export interface TrailClause {
  id: string;
  /** Characters in the clause text. */
  length: number;
  changed: boolean;
  changeType?: DrawnChange;
  /** Concept labels of the change (for the tick tooltip). */
  concepts?: string[];
  /** "since v5" / "in v7": which comparison the accent belongs to (tooltip). */
  relative?: string;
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

type ChangeWithConcepts = ChangeLike & { concepts?: readonly { label: string }[] };

/**
 * The accents of one side of a comparison, keyed by clause id of that side's version: the new
 * side draws the clauses added or changed (new ids), the old side the clauses removed or changed
 * (old ids). Each carries its change type and concept labels for the tick tooltip.
 */
export function sideInfo(
  changes: readonly ChangeWithConcepts[],
  side: Side,
  relative?: string,
): Map<string, ChangeInfo> {
  const info = new Map<string, ChangeInfo>();
  for (const change of changes) {
    const clause = side === "new" ? change.newClause : change.oldClause;
    const skip = side === "new" ? "removed" : "added";
    if (!clause || change.changeType === skip) continue;
    const entry: ChangeInfo = info.get(clause.id) ?? {
      changeType: change.changeType,
      concepts: [],
      ...(relative ? { relative } : {}),
    };
    for (const concept of change.concepts ?? [])
      if (!entry.concepts.includes(concept.label)) entry.concepts.push(concept.label);
    info.set(clause.id, entry);
  }
  return info;
}

/** Change type and concept labels per clause id of the newer version (for tick tooltips). */
export const changeInfo = (changes: readonly ChangeWithConcepts[]) => sideInfo(changes, "new");

/** Counts of one side: the new side counts added + changed, the old side removed + changed. */
export function sideCounts(changes: readonly ChangeLike[], side: Side): ChangeCounts {
  const counts = changeCounts(changes);
  return side === "new" ? { ...counts, removed: 0 } : { ...counts, added: 0 };
}

/** Where a row's accents come from: the comparison `from` -> `to`, drawn on its `side`. */
export interface AccentSource {
  from: number;
  to: number;
  side: Side;
}

export interface RowAccent {
  /** null: nothing to compare against (the first published version). */
  source: AccentSource | null;
  /** Outside the picked pair: ticks drawn at 30%, words stay readable. */
  dim: boolean;
}

/**
 * Service trail accents (DESIGN.md "trail"). With a From/To pair picked, the To row accents the
 * clauses added or changed in From -> To and the From row the clauses removed or changed there
 * (old side); every other row keeps its own changes since the version before, dimmed. With no
 * full pair, every row accents its changes since the version before, undimmed.
 */
export function accentPlan(
  rows: readonly { versionNo: number; previousVersionNo?: number | null }[],
  pair: { from?: number; to?: number },
): Map<number, RowAccent> {
  const plan = new Map<number, RowAccent>();
  const { from, to } = pair;
  const comparing = from != null && to != null && from !== to;
  for (const row of rows) {
    if (comparing && row.versionNo === to) plan.set(row.versionNo, { source: { from, to, side: "new" }, dim: false });
    else if (comparing && row.versionNo === from)
      plan.set(row.versionNo, { source: { from, to, side: "old" }, dim: false });
    else
      plan.set(row.versionNo, {
        source:
          row.previousVersionNo != null ? { from: row.previousVersionNo, to: row.versionNo, side: "new" } : null,
        dim: comparing,
      });
  }
  return plan;
}

/**
 * Answer map accents: the versions read of one document, newest first. The oldest is the
 * baseline (no accents); each later row accents its changes against the next older row read.
 */
export function readPlan(versions: readonly { versionNo: number }[]): Map<number, AccentSource | null> {
  return new Map(
    versions.map((version, i) => [
      version.versionNo,
      i + 1 < versions.length ? { from: versions[i + 1].versionNo, to: version.versionNo, side: "new" as const } : null,
    ]),
  );
}

export interface LinkRow {
  versionNo: number;
  /** The previous published version of the same document (from the timeline). */
  previousVersionNo?: number | null;
  published: boolean;
  /** Dimmed (outside the picked pair or outside "since"): never linked. */
  dim: boolean;
  /** Behind "Show N earlier versions": never linked. */
  hidden?: boolean;
}

export interface RowLinks {
  /** Indexes into the rows: the newer row and the row directly below it. */
  upper: number;
  lower: number;
  /** One per changed clause: its id in the upper row and its old id in the lower row. */
  links: { newId: string; oldId: string }[];
}

/**
 * Connectors between adjacent rows only: the upper row's comparison with the row directly below
 * (which must be its previous published version, both shown and undimmed) maps each changed
 * clause to its old clause. Added and removed clauses have no partner, so no connector.
 */
export function connectorPairs(
  rows: readonly LinkRow[],
  changesOf: (from: number, to: number) => readonly ChangeLike[] | undefined,
): RowLinks[] {
  const out: RowLinks[] = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    const upper = rows[i];
    const lower = rows[i + 1];
    if (!upper.published || !lower.published || upper.dim || lower.dim || upper.hidden || lower.hidden) continue;
    if (upper.previousVersionNo !== lower.versionNo) continue;
    const changes = changesOf(lower.versionNo, upper.versionNo);
    if (!changes) continue;
    const links = uniqueChanges(changes).flatMap((change) =>
      change.changeType === "modified" && change.oldClause && change.newClause
        ? [{ newId: change.newClause.id, oldId: change.oldClause.id }]
        : [],
    );
    if (links.length) out.push({ upper: i, lower: i + 1, links });
  }
  return out;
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
        ...(isChanged && info
          ? { changeType: info.changeType, concepts: info.concepts, ...(info.relative ? { relative: info.relative } : {}) }
          : {}),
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

/** The drawn tick holding clause `id`: its centre x and whether it is accented, or null. */
export function tickAt(ticks: readonly Tick[], id: string, width: number): { x: number; changed: boolean } | null {
  const tick = ticks.find((t) => t.ids.includes(id));
  if (!tick) return null;
  return { x: tickX(tick, width) + (tick.changed ? TICK_WIDTH_CHANGED : TICK_WIDTH) / 2, changed: tick.changed };
}

/**
 * Where a tick tooltip of width `tip` sits inside a strip of width `strip`: centred on the tick,
 * clamped to the strip's x-range. Returns the shift of the tooltip's centre from the strip's centre.
 */
export function tipShift(tickCentre: number, strip: number, tip: number): number {
  const w = Math.min(tip, strip);
  const left = Math.max(0, Math.min(tickCentre - w / 2, strip - w));
  return left + w / 2 - strip / 2;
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
 * The versions an answer reads for one document, mirroring the API's rule: every adjacent pair from
 * a baseline = the last version captured on or before `since` (else the oldest) up to the newest;
 * with no `since` ("Any time"), the whole published history (baseline = the oldest). Everything
 * from the baseline up is "in range".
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
  } else if (asc.length > 1) baseline = asc[0];
  const from = baseline ? asc.indexOf(baseline) : asc.length - 1;
  return { inRange: new Set(asc.slice(from).map((v) => v.versionNo)), baseline, target };
}

/**
 * The published versions an ask reads, per document: everything in range (baseline up to the
 * newest) of each document that has something to compare. The trail's since caption counts the
 * same set, so the screen gives one number.
 */
export function versionsRead<V extends TrailVersion>(
  allVersions: readonly V[],
  since: string | null,
): number {
  return readByDocument(allVersions, since).reduce((sum, doc) => sum + doc.count, 0);
}

/** Per document with something to compare: its source URL and how many versions are in range. */
export function readByDocument<V extends TrailVersion>(
  allVersions: readonly V[],
  since: string | null,
): { sourceUrl: string; count: number }[] {
  const pub = allVersions.filter((v) => published(v.status));
  const out: { sourceUrl: string; count: number }[] = [];
  for (const url of new Set(pub.map((v) => v.sourceUrl))) {
    const { baseline, target, inRange } = sinceRange(
      pub.filter((v) => v.sourceUrl === url),
      since,
    );
    if (baseline && target && baseline.versionNo !== target.versionNo) out.push({ sourceUrl: url, count: inRange.size });
  }
  return out;
}
