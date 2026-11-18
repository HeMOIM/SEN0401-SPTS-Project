/**
 * Answer page model: quotes numbered in the order the answer first cites them, one number per
 * quoted change; the map marks each quoted clause (the new clause, the old one when removed, and
 * both sides of a changed clause) with its number.
 */
import type { Answer, Change } from "./api";
import { changeIds } from "./evidence";
import { formatDate, published, splitCitations } from "./helpers";
import { splitDocuments, type TrailVersion } from "./trail";

export interface Quote {
  number: number;
  change: Change;
}

export function numberQuotes(answer: Pick<Answer, "sentences" | "changes">) {
  const indexOf = new Map<string, number>();
  answer.changes.forEach((change, i) =>
    changeIds(change).forEach((id) => indexOf.has(id) || indexOf.set(id, i)),
  );
  const order: number[] = [];
  const take = (index: number | undefined) => index !== undefined && !order.includes(index) && order.push(index);
  for (const sentence of answer.sentences) {
    for (const part of splitCitations(sentence.text)) if (part.type === "citation") take(indexOf.get(part.id));
    for (const id of sentence.citations) take(indexOf.get(id));
  }
  answer.changes.forEach((_, i) => take(i));
  const quotes: Quote[] = order.map((index, k) => ({ number: k + 1, change: answer.changes[index] }));
  /** Citation id (either clause id or the citation string) -> quote number. */
  const numberOf = new Map<string, number>();
  for (const quote of quotes)
    for (const id of changeIds(quote.change)) if (!numberOf.has(id)) numberOf.set(id, quote.number);
  /** Clause id -> numbers drawn on the map. */
  const marks = new Map<string, number[]>();
  const mark = (id: string | undefined, n: number) => {
    if (!id) return;
    marks.set(id, [...(marks.get(id) ?? []), n]);
  };
  for (const quote of quotes) {
    mark(quote.change.newClause?.id, quote.number);
    mark(quote.change.oldClause?.id, quote.number);
  }
  return { quotes, numberOf, marks };
}

/** "cookies and trackers or location" from the concepts the question matched. */
export function conceptWords(concepts: readonly { label: string }[]): string {
  const words = concepts.map((c) => c.label.charAt(0).toLowerCase() + c.label.slice(1));
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
}

/**
 * The version that made a change (the newer side of its pair), for the quote's date and proof:
 * an added or changed clause carries it (its new clause's version); a removed clause was dropped
 * by the next version read of the same document. Undefined when that version is not known.
 */
export function madeBy(
  change: Pick<Change, "oldClause" | "newClause">,
  read: readonly Pick<TrailVersion, "versionNo" | "capturedAt" | "sourceUrl">[],
): number | undefined {
  if (change.newClause) return change.newClause.versionNo;
  const old = read.find((v) => v.versionNo === change.oldClause?.versionNo);
  if (!old) return undefined;
  const later = (v: Pick<TrailVersion, "versionNo" | "capturedAt">) =>
    v.capturedAt === old.capturedAt ? v.versionNo > old.versionNo : v.capturedAt > old.capturedAt;
  return read
    .filter((v) => v.sourceUrl === old.sourceUrl && later(v))
    .sort((a, b) => (a.capturedAt === b.capturedAt ? a.versionNo - b.versionNo : a.capturedAt < b.capturedAt ? -1 : 1))[0]
    ?.versionNo;
}

/**
 * When no document of the app has two published versions yet, the documents that have one (with
 * that version); otherwise null. Answers report changes between published versions, so this is
 * the honest "no change to report yet" case rather than "no supported change found".
 */
export function singlePublished<V extends TrailVersion>(policyUrls: readonly string[], versions: readonly V[]) {
  const docs = splitDocuments(
    policyUrls,
    versions.filter((v) => published(v.status)),
  ).filter((doc) => doc.versions.length > 0);
  if (!docs.length || docs.some((doc) => doc.versions.length >= 2)) return null;
  return docs.map((doc) => ({ name: doc.name, version: doc.versions[0] }));
}

/** "WhatsApp has one published version of its terms of service (published 17 Nov 2026)". */
export function singlePublishedWords(app: string, docs: readonly { name: string; version: TrailVersion }[]): string {
  const part = (doc: { name: string; version: TrailVersion }) =>
    `its ${doc.name.toLowerCase()} (published ${formatDate(doc.version.capturedAt)})`;
  return `${app} has one published version of ${docs.map(part).join(" and one of ")}`;
}

/**
 * The ask bar's notice when no document of the app has two published versions yet (DESIGN.md
 * `notice`): "WhatsApp has one published version of its terms of service; questions get answers
 * once a second version is published."
 */
export function oneVersionNotice(app: string, docs: readonly { name: string }[]): string {
  const names = docs.map((doc) => doc.name.toLowerCase());
  const what = names.length === 1 ? `its ${names[0]}` : `its ${names.slice(0, -1).join(", its ")} and one of its ${names[names.length - 1]}`;
  const second = names.length === 1 ? "a second version is published" : "one of them has a second published version";
  return `${app} has one published version of ${what}; questions get answers once ${second}.`;
}
