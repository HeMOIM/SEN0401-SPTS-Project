/**
 * Crawl runs in words: what a re-crawl, the daily check or a snapshot upload gave for each
 * document, where a version it captured stands now, and when to look again. Pure functions, so
 * the wording is testable; the Review page's tracked apps render them.
 */
import type { CrawlNewVersion, CrawlOutcome, CrawlRun, CrawlTrigger } from "./api";
import { documentName, NBSP } from "./helpers";

/* ------------------------------------------------------------------ the run's own lines */

/** One line of a run's log, read. Unknown lines stay as they are (they still show in the log). */
export type RunLine =
  | { kind: "queued"; by: string }
  | { kind: "unchanged"; url: string; words: number; via: string }
  | { kind: "new"; url: string; versionNo: number; words: number; via: string }
  | { kind: "skip"; url: string; reason: string }
  | { kind: "snapshot"; url: string; versionNo: number | null }
  | { kind: "error"; detail: string }
  | { kind: "other"; text: string };

export function readLine(line: string): RunLine {
  const text = line.trim();
  let m = /^queued by (.+)$/.exec(text);
  if (m) return { kind: "queued", by: m[1] };
  m = /^skip (\S+): (.*)$/.exec(text);
  if (m) return { kind: "skip", url: m[1], reason: m[2] };
  m = /^(\S+): unchanged \((\d+) words, fetched over (\w+)\)$/.exec(text);
  if (m) return { kind: "unchanged", url: m[1], words: Number(m[2]), via: m[3] };
  m = /^(\S+): new version v(\d+) \([0-9a-f]+[.…]*, (\d+) words, fetched over (\w+)\)$/.exec(text);
  if (m) return { kind: "new", url: m[1], versionNo: Number(m[2]), words: Number(m[3]), via: m[4] };
  m = /^snapshot for (\S+): (?:unchanged|new version v(\d+))$/.exec(text);
  if (m) return { kind: "snapshot", url: m[1], versionNo: m[2] ? Number(m[2]) : null };
  m = /^the crawl stopped with an error: (.*)$/.exec(text);
  if (m) return { kind: "error", detail: m[1] };
  return { kind: "other", text };
}

export const isFinal = (outcome: CrawlOutcome) => outcome === "ok" || outcome === "partial" || outcome === "failed";

/* ------------------------------------------------------------------ why a document was not fetched */

/** "5,210 words", "1 word". */
export const wordCount = (n: number) => `${n.toLocaleString("en-GB")} ${n === 1 ? "word" : "words"}`;

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const STATUS_WORDS: Record<string, string> = {
  "400": "bad request",
  "401": "sign-in needed",
  "403": "refused",
  "404": "not found",
  "410": "gone",
  "429": "too many requests",
};

/**
 * A skip reason in plain words. `short` finishes "Privacy policy …" in one line; `why` is the
 * sentence that explains it.
 */
export function skipWords(reason: string): { short: string; why: string } {
  const notFetched = "could not be fetched";
  if (/not on the agreed list/.test(reason))
    return { short: "was not fetched", why: "Its address is not on the agreed list of pages we may capture." };
  if (/robots\.txt disallows/.test(reason))
    return { short: "was not fetched", why: "The site's robots.txt asks crawlers not to fetch it." };
  let m = /redirected off the service's own domain to (\S+)/.exec(reason);
  if (m) return { short: notFetched, why: `It redirected to another site (${host(m[1])}).` };
  m = /only (\d+) words after normalisation/.exec(reason);
  if (m) return { short: notFetched, why: `The page came back almost empty (${wordCount(Number(m[1]))}).` };
  if (/headless fallback needs/.test(reason))
    return { short: notFetched, why: "It needs a browser to read, and the browser fallback is not installed." };
  m = /gave up after (\d+) retries \((.*)\)\s*$/.exec(reason);
  if (m) {
    const tries = `tried ${Number(m[1]) + 1} times`;
    const last = m[2];
    const code = /HTTP (\d{3})/.exec(last)?.[1];
    if (code) {
      const words = STATUS_WORDS[code] ?? (code.startsWith("5") ? "server error" : "");
      return { short: notFetched, why: `The site answered ${code}${words ? ` (${words})` : ""}; ${tries}.` };
    }
    if (/timeout/i.test(last)) return { short: notFetched, why: `The site did not answer in time; ${tries}.` };
    if (/connect|name or service|nodename|getaddrinfo|name resolution|resolve/i.test(last))
      return { short: notFetched, why: `The site could not be reached; ${tries}.` };
    return { short: notFetched, why: `The connection failed; ${tries}.` };
  }
  return { short: notFetched, why: "The page could not be fetched; the log below has the details." };
}

/* ------------------------------------------------------------------ a new version's state */

const VERSION_WORDS: Record<string, string> = {
  captured: "Waiting for the AI step",
  invalid: "Waiting for the AI step",
  extracted: "Read by the AI step, being checked",
  validated: "Checked, about to be published",
  in_review: "In review",
  approved: "Approved, being published",
  published: "Published",
  anchoring: "Being anchored",
  anchored: "Anchored",
  anchor_pending: "Anchor pending",
  rejected: "Rejected",
};

export const versionStateWords = (status: string) => VERSION_WORDS[status] ?? status.replaceAll("_", " ");

/** A version still waiting for the AI step (the run is followed until it leaves). */
export const isWaiting = (v: Pick<CrawlNewVersion, "status">) => v.status === "captured" || v.status === "invalid";

/** Why a version is waiting, in plain words ("" when nothing is known). */
export function waitingWords(reason: string): string {
  const text = reason.trim();
  if (!text) return "";
  if (/rate.?limit/i.test(text)) {
    const after = Number(/retry after (\d+)\s*s/i.exec(text)?.[1] ?? 0);
    return after >= 600
      ? "The AI service's daily limit is used up; it retries automatically."
      : "The AI service is busy; it retries automatically.";
  }
  if (/SHACL|failed the .*check/i.test(text)) return "The AI's reading did not pass the checks; it is tried once more.";
  if (/timed out|timeout/i.test(text)) return "The AI service did not answer in time; it retries automatically.";
  if (/HTTP 40[13]|api.?key|unauthori[sz]ed|forbidden/i.test(text))
    return "The AI service refused the request (check its key); it retries automatically.";
  if (/unexpected response|json/i.test(text))
    return "The AI service sent an answer that could not be read; it retries automatically.";
  return "The AI step stopped with an error; it retries automatically.";
}

/* ------------------------------------------------------------------ one result per document */

export type DocState = "queued" | "fetching" | "waiting" | "unchanged" | "new" | "failed" | "missed";

export interface DocResult {
  url: string;
  /** "Privacy policy", "Terms of service", or the page's own name. */
  name: string;
  state: DocState;
  words?: number;
  versionNo?: number;
  /** For "failed": the one-line ending and the explaining sentence. */
  short?: string;
  why?: string;
  /** For "new": the captured version as it stands now. */
  version?: CrawlNewVersion;
}

const uniq = (items: string[]) => [...new Set(items)];

/**
 * What the run gave for each document, in the app's own order. A snapshot run covers only the
 * page it stored; a re-crawl or daily check covers every policy link of the app.
 */
export function documentResults(run: CrawlRun, policyUrls: readonly string[]): DocResult[] {
  const read = run.lines.map(readLine);
  const byUrl = new Map<string, RunLine>();
  for (const line of read) if ("url" in line) byUrl.set(line.url, line);
  const found = uniq([...byUrl.keys(), ...run.newVersions.map((v) => v.sourceUrl)]);
  const urls = run.trigger === "snapshot" ? uniq([...policyUrls.filter((u) => found.includes(u)), ...found]) : uniq([...policyUrls, ...found]);
  const final = isFinal(run.outcome);
  let fetching = run.outcome === "running";
  return urls.map((url) => {
    const name = documentName(url);
    const line = byUrl.get(url);
    const version = [...run.newVersions].reverse().find((v) => v.sourceUrl === url);
    if (version && (!line || line.kind === "new" || line.kind === "snapshot"))
      return { url, name, state: "new", versionNo: version.versionNo, version, words: line?.kind === "new" ? line.words : undefined };
    if (line?.kind === "new") return { url, name, state: "new", versionNo: line.versionNo, words: line.words };
    if (line?.kind === "unchanged") return { url, name, state: "unchanged", words: line.words };
    if (line?.kind === "snapshot") return { url, name, state: line.versionNo ? "new" : "unchanged", versionNo: line.versionNo ?? undefined };
    if (line?.kind === "skip") return { url, name, state: "failed", ...skipWords(line.reason) };
    if (final) return { url, name, state: "missed" };
    if (run.outcome === "queued") return { url, name, state: "queued" };
    // Running: URLs are fetched in order, so the first one without a result is the one in hand.
    const state: DocState = fetching ? "fetching" : "waiting";
    fetching = false;
    return { url, name, state };
  });
}

/** "privacy policy", "terms", or the page's own name, for the middle of a sentence. */
function inSentence(name: string): string {
  if (name === "Privacy policy") return "privacy policy";
  if (name === "Terms of service") return "terms";
  return name;
}

const joinAnd = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** The run's result in a few words: "both documents unchanged", "new terms version 3", … */
export function runResult(run: CrawlRun, policyUrls: readonly string[]): string {
  const docs = documentResults(run, policyUrls);
  if (!isFinal(run.outcome)) return run.outcome === "queued" ? "queued" : "checking now";
  const parts: string[] = [];
  const added = docs.filter((d) => d.state === "new");
  const failed = docs.filter((d) => d.state === "failed");
  const same = docs.filter((d) => d.state === "unchanged");
  for (const d of added) parts.push(`new ${inSentence(d.name)} version ${d.versionNo}`);
  if (failed.length > 1 && failed.length === docs.length && failed.every((d) => d.short === failed[0].short))
    parts.push(
      failed[0].short === "could not be fetched"
        ? docs.length === 2
          ? "neither document could be fetched"
          : `none of the ${docs.length} documents could be fetched`
        : `no document was fetched`,
    );
  else for (const d of failed) parts.push(`${inSentence(d.name)} ${d.short}`);
  if (same.length && same.length === docs.length)
    parts.push(docs.length === 1 ? `${inSentence(same[0].name)} unchanged` : docs.length === 2 ? "both documents unchanged" : `all ${docs.length} documents unchanged`);
  else if (same.length) parts.push(`${joinAnd(same.map((d) => inSentence(d.name)))} unchanged`);
  if (!parts.length && run.lines.some((l) => readLine(l).kind === "error")) parts.push("the check stopped with an error");
  return parts.join(", ") || "nothing new";
}

/* ------------------------------------------------------------------ when, and by what */

const pad = (n: number) => String(n).padStart(2, "0");

/** "17 Nov, 03:00 UTC" (the year only when it is not this year), unbreakable inside the date. */
export function checkedWhen(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "at an unknown time";
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(date);
  const year = date.getUTCFullYear() === now.getUTCFullYear() ? "" : ` ${date.getUTCFullYear()}`;
  return `${day}${year}, ${clock(iso)}`.replace(/ /g, NBSP).replace(`,${NBSP}`, ", ");
}

/** "03:00 UTC". */
export function clock(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}${NBSP}UTC`;
}

const TRIGGER_WORDS: Record<CrawlTrigger, string> = {
  manual: "Re-crawl",
  scheduled: "Daily check",
  snapshot: "Snapshot upload",
};

/** "Re-crawl by Club operator", "Daily check", "Snapshot upload". */
export function triggerWords(run: Pick<CrawlRun, "trigger" | "lines">): string {
  const base = TRIGGER_WORDS[run.trigger] ?? run.trigger;
  const queued = run.lines.map(readLine).find((l) => l.kind === "queued");
  return queued?.kind === "queued" ? `${base} by ${queued.by}` : base;
}

/** The quiet line under a tracked app: "Checked 17 Nov, 03:00 UTC: both documents unchanged". */
export function lastCheckLine(run: CrawlRun | null | undefined, policyUrls: readonly string[], now: Date = new Date()): string {
  if (!run) return "Not checked yet";
  if (run.outcome === "queued") return `Re-crawl queued at ${clock(run.startedAt)}`;
  if (run.outcome === "running") return `Checking now (started ${clock(run.startedAt)})`;
  const verb = run.trigger === "snapshot" ? "Snapshot added" : "Checked";
  return `${verb} ${checkedWhen(run.endedAt ?? run.startedAt, now)}: ${runResult(run, policyUrls)}`;
}

/** The head of the live status under a row while a re-crawl is followed. */
export function phaseWords(run: CrawlRun): string {
  if (run.outcome === "queued") return "Queued";
  if (run.outcome === "running") return "Fetching";
  // The quiet line above carries the date; the live status only needs the time.
  return `Finished at ${clock(run.endedAt ?? run.startedAt)}`;
}

/** The raw log of a run for the mono view, plus why any captured version is still waiting. */
export function rawLog(run: CrawlRun): string {
  const waiting = run.newVersions
    .filter((v) => v.waitingReason)
    .map((v) => `v${v.versionNo} ${v.status}: ${v.waitingReason}`);
  return [...run.lines, ...waiting].join("\n");
}

/* ------------------------------------------------------------------ following a run */

export const POLL_RUN_MS = 1500;
export const POLL_VERSION_MS = 5000;
/** After the run finishes, a captured version is followed this long. */
export const FOLLOW_MS = 120_000;
/** A run that never finishes is not polled forever. */
export const GIVE_UP_MS = 600_000;

/**
 * When to look at the run again (ms), or null to stop: every 1.5s until it finishes, then every
 * 5s for up to 2 minutes while a version it captured is still waiting for the AI step.
 */
export function nextPoll(run: CrawlRun, watchingSince: number, finishedAt: number | null, now: number): number | null {
  if (!isFinal(run.outcome)) return now - watchingSince >= GIVE_UP_MS ? null : POLL_RUN_MS;
  if (!run.newVersions.some(isWaiting)) return null;
  if (finishedAt !== null && now - finishedAt >= FOLLOW_MS) return null;
  return POLL_VERSION_MS;
}

/** What changes for the reader when the run is fetched again (statuses included). */
export const runFingerprint = (run: CrawlRun) =>
  `${run.id}:${run.outcome}:${run.lines.length}:${run.newVersions.map((v) => `${v.versionId}=${v.status}/${v.waitingReason}`).join(",")}`;
