import type { Status } from "./api";
import { sha256Bytes } from "./sha256";

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * SHA-256 of the UTF-8 text as 64 hex characters. Uses crypto.subtle when the page is a secure
 * context; over plain http (no crypto.subtle) it falls back to the TypeScript implementation.
 * Every Verify hashing path (tracked copy and uploads) goes through here.
 */
export async function sha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof subtle.digest === "function")
    return toHex(new Uint8Array(await subtle.digest("SHA-256", bytes)));
  return toHex(sha256Bytes(bytes));
}
export const normaliseHash = (hash: string) =>
  hash.replace(/^0x/i, "").toLowerCase();
export function hashesEqual(a: string, b: string): boolean {
  const left = normaliseHash(a),
    right = normaliseHash(b);
  return (
    /^[0-9a-f]{64}$/.test(left) &&
    /^[0-9a-f]{64}$/.test(right) &&
    left === right
  );
}
/** Zero-based index of the first differing character of two hashes, or -1 when they are equal. */
export function firstDifference(a: string, b: string): number {
  const left = normaliseHash(a),
    right = normaliseHash(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) if (left[i] !== right[i]) return i;
  return -1;
}
export type CitationPart =
  | { type: "text"; text: string }
  | { type: "citation"; id: string };
const CITATION_GROUP = /(\[v\d+-c\d+(?:\s*,\s*v\d+-c\d+)*\])/g;
const IS_GROUP = /^\[v\d+-c\d+(?:\s*,\s*v\d+-c\d+)*\]$/;
/** Split "text [v7-c41] more [v6-c41, v7-c42]" into text and one citation part per id. */
export function splitCitations(text: string): CitationPart[] {
  const out: CitationPart[] = [];
  for (const part of text.split(CITATION_GROUP).filter(Boolean)) {
    if (IS_GROUP.test(part))
      for (const id of part.slice(1, -1).split(/\s*,\s*/))
        out.push({ type: "citation", id });
    else out.push({ type: "text", text: part });
  }
  return out;
}
/** "5 Oct 2026" (UTC) with non-breaking spaces, so a date never wraps; or the UTC time stamp. */
export function formatDate(
  value: string | null | undefined,
  includeTime = false,
): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return includeTime
    ? date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC")
    : new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
        .format(date)
        .replace(/ /g, NBSP);
}
/** Joins a date to what follows it so the pair never breaks across lines ("5 Oct 2026 (v7)"). */
export const NBSP = "\u00a0";
/** "5 Oct 2026 (v7)", unbreakable. */
export const versionDate = (capturedAt: string, versionNo: number) => `${formatDate(capturedAt)}${NBSP}(v${versionNo})`;
/** Block time from the contract (seconds) as "YYYY-MM-DD HH:MM:SS UTC". */
export const formatBlockTime = (seconds: bigint) =>
  formatDate(new Date(Number(seconds) * 1000).toISOString(), true);
export const published = (status: string) =>
  ["published", "anchoring", "anchored", "anchor_pending"].includes(status);
const STATUS_LABELS: Record<Status, string> = {
  captured: "Captured",
  extracted: "Extracted",
  invalid: "Invalid",
  rejected: "Rejected",
  validated: "Validated",
  in_review: "In review",
  approved: "Approved",
  published: "Published",
  anchoring: "Anchoring",
  anchored: "Anchored",
  anchor_pending: "Anchor pending",
};
export const statusLabel = (status: Status) =>
  STATUS_LABELS[status] ?? status.replaceAll("_", " ");
/**
 * "Privacy policy", "Terms of service", or the last path segment of a policy URL; an opaque
 * segment (a number or an id, e.g. help.instagram.com/581066165581870) reads as its host instead.
 */
export function documentName(source: string): string {
  try {
    const url = new URL(source);
    const host = url.hostname.replace(/^www\./, "");
    const name = url.pathname.split("/").filter(Boolean).pop() || host;
    const where = `${url.pathname}${url.search}`; // e.g. youtube.com/static?template=terms
    return /privacy/i.test(where) || /privacy/i.test(url.hostname)
      ? "Privacy policy"
      : /terms|\btos\b|user-agreement|eula/i.test(where)
        ? "Terms of service"
        : /[a-z]{3}/i.test(name) && name.length <= 32
          ? name
          : host;
  } catch {
    return source;
  }
}
/** Host and path without the scheme, e.g. "chatterbox.example/privacy". */
export function shortUrl(source: string): string {
  try {
    const url = new URL(source);
    return `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/$/, "")}`;
  } catch {
    return source;
  }
}
export const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Try again in a moment.";
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${new Intl.NumberFormat("en-GB").format(count)} ${count === 1 ? one : many}`;
