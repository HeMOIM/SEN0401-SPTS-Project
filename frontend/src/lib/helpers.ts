export async function sha256(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
export function hashesEqual(a: string, b: string): boolean {
  const normalise = (hash: string) => hash.replace(/^0x/i, "").toLowerCase();
  const left = normalise(a),
    right = normalise(b);
  return (
    /^[0-9a-f]{64}$/.test(left) &&
    /^[0-9a-f]{64}$/.test(right) &&
    left === right
  );
}
export type CitationPart =
  { type: "text"; text: string } | { type: "citation"; id: string };
export function splitCitations(text: string): CitationPart[] {
  return text
    .split(/(\[v\d+-c\d+\])/g)
    .filter(Boolean)
    .map((part) =>
      /^\[v\d+-c\d+\]$/.test(part)
        ? { type: "citation", id: part.slice(1, -1) }
        : { type: "text", text: part },
    );
}
export function formatDate(
  value: string | null | undefined,
  includeTime = false,
): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return includeTime
    ? date.toISOString().replace("T", " ").replace(".000Z", " UTC")
    : new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(date);
}
export const published = (status: string) =>
  ["published", "anchoring", "anchored", "anchor_pending"].includes(status);
export function documentName(source: string): string {
  try {
    const url = new URL(source);
    const name = url.pathname.split("/").filter(Boolean).pop() || url.hostname;
    return /privacy/i.test(name)
      ? `Privacy policy · ${name}`
      : /terms/i.test(name)
        ? `Terms · ${name}`
        : name;
  } catch {
    return source;
  }
}
export const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
