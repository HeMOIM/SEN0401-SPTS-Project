/**
 * Ask state in the app page URL (?q=&since=): written when a question is asked, so browser Back
 * and the Answer page's "Change the question" link bring back the question and its Since choice.
 * Pure.
 */
import { versionDate } from "./helpers";

export interface SinceRow {
  versionNo: number;
  capturedAt: string;
}

const day = (iso: string) => iso.slice(0, 10);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "Any time", one option per published version except the newest (rows newest first), "A date…". */
export function sinceOptions(publishedNewestFirst: readonly SinceRow[]): { id: string; label: string }[] {
  return [
    { id: "any", label: "Any time" },
    ...publishedNewestFirst.slice(1).map((r) => ({ id: `v${r.versionNo}`, label: versionDate(r.capturedAt, r.versionNo) })),
    { id: "date", label: "A date…" },
  ];
}

/** The date an ask sends for a Since choice: a version option's day, the picked date, or null (any time). */
export function sinceFor(choice: string, date: string, publishedNewestFirst: readonly SinceRow[]): string | null {
  if (choice === "date") return date || null;
  if (choice.startsWith("v")) {
    const row = publishedNewestFirst.find((r) => `v${r.versionNo}` === choice);
    return row ? day(row.capturedAt) : null;
  }
  return null;
}

/**
 * The Since choice that asks the same thing as `since` (from the URL): the version option of that
 * day (the newest one that day, as the API's baseline is the last version on or before the date),
 * else "A date…" with the date, else "Any time" (no or malformed date).
 */
export function choiceFor(
  since: string | null | undefined,
  publishedNewestFirst: readonly SinceRow[],
): { choice: string; date: string } {
  if (!since || !ISO_DAY.test(since)) return { choice: "any", date: "" };
  const row = publishedNewestFirst.slice(1).find((r) => day(r.capturedAt) === since);
  return row ? { choice: `v${row.versionNo}`, date: "" } : { choice: "date", date: since };
}

/** The app page's search params with the asked question and Since kept (other params untouched). */
export function withAsk(current: URLSearchParams, question: string, since: string | null): URLSearchParams {
  const next = new URLSearchParams(current);
  next.set("q", question);
  if (since) next.set("since", since);
  else next.delete("since");
  return next;
}

/** The Answer page address for a question. */
export function answerHref(slug: string, question: string, since: string | null): string {
  const search = new URLSearchParams({ q: question });
  if (since) search.set("since", since);
  return `/service/${encodeURIComponent(slug)}/answer?${search}`;
}

/** "Change the question": the app page (on the document read, when one) with question and Since restored. */
export function changeQuestionHref(slug: string, question: string, since: string | null, doc?: string): string {
  const search = new URLSearchParams();
  if (doc) search.set("doc", doc);
  return `/service/${encodeURIComponent(slug)}?${withAsk(search, question, since)}`;
}
