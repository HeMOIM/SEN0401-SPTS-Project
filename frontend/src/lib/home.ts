/**
 * Home (Explore) model: one row per tracked app, sorted by latest change. Pure functions; the Home
 * page fetches GET /services and each app's GET /services/{slug}/versions and draws these rows.
 * Rows say their state in words and never read "0 versions" or "Not available".
 */
import type { ServiceSummary, Status, Version } from "./api";
import { documentName, published } from "./helpers";

/** A change counts as recent for this many days ("Changed recently"). */
export const RECENT_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

/** The newest capture's state, when nothing of the app is published yet. */
export const WAITING_WORDS: Record<Status, string> = {
  captured: "Captured, waiting for processing",
  extracted: "Processing, not published yet",
  validated: "Processing, not published yet",
  invalid: "Failed a clause check, not published",
  in_review: "In review",
  approved: "Approved, not published yet",
  rejected: "Rejected in review, not published",
  published: "Published",
  anchoring: "Published",
  anchored: "Published",
  anchor_pending: "Published",
};

export interface HomeStrip {
  versionNo: number;
  /** The published version before it in the same document (its changes are the tall ticks). */
  previousVersionNo: number | null;
  docName: string;
}

export interface HomeApp {
  slug: string;
  name: string;
  category: string;
  /** published: has a published version; waiting: only unpublished captures; none: nothing captured. */
  kind: "published" | "waiting" | "none" | "unknown";
  /** Waiting or unknown apps: their state in words. */
  statusWords?: string;
  /** The date the row shows and sorts on (ISO): newest published capture, else newest capture. */
  date?: string;
  verb?: "Changed" | "Published" | "Captured";
  /** Changed (a published version that differs from the one before) within RECENT_DAYS. */
  recent: boolean;
  /** Per-document status lines: ["Terms: 1 version published", "Privacy policy: in review"]. */
  docs: string[];
  strip?: HomeStrip;
}

/** "Terms of service" reads "Terms" in the narrow status column. */
export const shortDocName = (name: string) => (name === "Terms of service" ? "Terms" : name);

const newestFirst = (a: Version, b: Version) =>
  a.capturedAt === b.capturedAt ? b.versionNo - a.versionNo : a.capturedAt < b.capturedAt ? 1 : -1;

/** The same states, short, after a document's name in the status column. */
const SHORT_WAITING: Record<Status, string> = {
  captured: "waiting for processing",
  extracted: "being processed",
  validated: "being processed",
  invalid: "failed a clause check",
  in_review: "in review",
  approved: "approved, not published",
  rejected: "rejected in review",
  published: "published",
  anchoring: "published",
  anchored: "published",
  anchor_pending: "published",
};

/** One document's status: "Privacy policy: 3 versions published, 2 in review" / "Terms: in review". */
function documentStatus(name: string, versions: Version[]): string {
  const pub = versions.filter((v) => published(v.status));
  if (!pub.length) return `${name}: ${SHORT_WAITING[versions[0].status]}`;
  const newest = pub[0];
  const later = versions.filter((v) => !published(v.status) && newestFirst(v, newest) < 0);
  const review = later.filter((v) => v.status === "in_review").length;
  const processing = later.filter((v) => ["captured", "extracted", "validated", "approved"].includes(v.status)).length;
  return [
    `${name}: ${pub.length} ${pub.length === 1 ? "version" : "versions"} published`,
    review && `${review} in review`,
    processing && `${processing} being processed`,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * The row for one app. `versions` is every captured version (all states) or null when that list
 * could not load; then the published summary from /services is used where it says enough.
 */
export function homeApp(summary: ServiceSummary, versions: Version[] | null, now: number): HomeApp {
  const base = { slug: summary.slug, name: summary.name, category: summary.category, recent: false, docs: [] };
  if (!versions) {
    const latest = summary.latestVersion;
    if (!latest || summary.versionCount < 1)
      return { ...base, kind: "unknown", statusWords: "Status could not load" };
    const docName = documentName(latest.sourceUrl);
    return {
      ...base,
      kind: "published",
      date: latest.capturedAt,
      verb: "Published",
      docs: [`${summary.versionCount} ${summary.versionCount === 1 ? "version" : "versions"} published`],
      strip: { versionNo: latest.versionNo, previousVersionNo: null, docName },
    };
  }
  if (!versions.length) return { ...base, kind: "none", statusWords: "No version yet" };

  const all = [...versions].sort(newestFirst);
  const urls = [...new Set(all.map((v) => v.sourceUrl))];
  const byDoc = urls.map((url) => ({ name: documentName(url), versions: all.filter((v) => v.sourceUrl === url) }));
  const pub = all.filter((v) => published(v.status));

  if (!pub.length) {
    return {
      ...base,
      kind: "waiting",
      statusWords: WAITING_WORDS[all[0].status],
      date: all[0].capturedAt,
      verb: "Captured",
      // The middle column already says the state; here only which documents (each with its own
      // state when they differ).
      docs:
        new Set(byDoc.map((d) => d.versions[0].status)).size > 1
          ? byDoc.map((d) => documentStatus(shortDocName(d.name), d.versions))
          : [byDoc.map((d) => shortDocName(d.name)).join(", ")],
    };
  }

  const newest = pub[0];
  // Same rule as the API timeline: the newest earlier published version of the same document.
  const previous = pub
    .filter((v) => v.sourceUrl === newest.sourceUrl && v.versionNo < newest.versionNo)
    .sort((a, b) => b.versionNo - a.versionNo)[0];
  const verb = previous ? "Changed" : "Published";
  const age = now - new Date(newest.capturedAt).getTime();
  return {
    ...base,
    kind: "published",
    date: newest.capturedAt,
    verb,
    recent: verb === "Changed" && age >= 0 && age <= RECENT_DAYS * DAY,
    docs: byDoc.map((d) => documentStatus(shortDocName(d.name), d.versions)),
    strip: {
      versionNo: newest.versionNo,
      previousVersionNo: previous?.versionNo ?? null,
      docName: documentName(newest.sourceUrl),
    },
  };
}

const RANK: Record<HomeApp["kind"], number> = { published: 0, waiting: 1, none: 2, unknown: 2 };

/** Latest change first; apps with nothing published after them; then by name. */
export function sortApps(apps: readonly HomeApp[]): HomeApp[] {
  return [...apps].sort(
    (a, b) =>
      RANK[a.kind] - RANK[b.kind] ||
      (b.date ?? "").localeCompare(a.date ?? "") ||
      a.name.localeCompare(b.name, "en-GB"),
  );
}

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** Apps whose name, slug or category contains every word of the query (same fields as the API search). */
export function matchApps(apps: readonly HomeApp[], query: string): HomeApp[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [...apps];
  return apps.filter((app) => {
    const haystack = fold(`${app.name} ${app.slug} ${app.category}`);
    return terms.every((term) => haystack.includes(term));
  });
}
