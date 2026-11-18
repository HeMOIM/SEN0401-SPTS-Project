import { describe, expect, it } from "vitest";
import { conceptWords, numberQuotes, oneVersionNotice, singlePublished, singlePublishedWords } from "./answer";
import type { Change, Clause } from "./api";

const clause = (versionNo: number, position: number): Clause => ({
  id: `v${versionNo}-c${position}`,
  iri: "",
  versionNo,
  position,
  text: "text",
});
const change = (type: Change["changeType"], oldClause: Clause | null, newClause: Clause | null): Change => ({
  changeType: type,
  oldClause,
  newClause,
  concepts: [],
  citation: (newClause ?? oldClause)?.id ?? "",
});

describe("answer quotes", () => {
  const changes = [
    change("added", null, clause(7, 41)),
    change("modified", clause(5, 42), clause(7, 42)),
    change("removed", clause(5, 12), null),
  ];
  it("numbers quotes in the order the sentences first cite them", () => {
    const { quotes, numberOf } = numberQuotes({
      changes,
      sentences: [
        { text: "Retention went up [v7-c42].", citations: ["v7-c42"] },
        { text: "Location is shared [v7-c41] and [v7-c42].", citations: ["v7-c41", "v7-c42"] },
      ],
    });
    expect(quotes.map((q) => [q.number, q.change.citation])).toEqual([
      [1, "v7-c42"],
      [2, "v7-c41"],
      [3, "v5-c12"],
    ]);
    expect(numberOf.get("v5-c42")).toBe(1);
    expect(numberOf.get("v7-c41")).toBe(2);
  });

  it("marks both sides of a changed clause and the old side of a removed one", () => {
    const { marks } = numberQuotes({ changes, sentences: [] });
    expect(marks.get("v7-c41")).toEqual([1]);
    expect(marks.get("v5-c42")).toEqual([2]);
    expect(marks.get("v7-c42")).toEqual([2]);
    expect(marks.get("v5-c12")).toEqual([3]);
  });

  it("names the matched concepts in words", () => {
    expect(conceptWords([{ label: "Cookies and trackers" }])).toBe("cookies and trackers");
    expect(conceptWords([{ label: "Location" }, { label: "Payments" }, { label: "Contacts" }])).toBe(
      "location, payments or contacts",
    );
  });
});

describe("one published version", () => {
  const terms = "https://www.whatsapp.com/legal/terms-of-service";
  const privacy = "https://www.whatsapp.com/legal/privacy-policy";
  const v = (versionNo: number, sourceUrl: string, status: "anchored" | "invalid" | "captured", capturedAt: string) => ({
    versionNo,
    sourceUrl,
    status,
    capturedAt,
  });
  it("finds the documents with exactly one published version when none has two", () => {
    const docs = singlePublished(
      [privacy, terms],
      [v(1, privacy, "invalid", "2026-11-17T15:57:36Z"), v(2, terms, "anchored", "2026-11-17T15:57:41Z")],
    );
    expect(docs?.map((d) => [d.name, d.version.versionNo])).toEqual([["Terms of service", 2]]);
    expect(singlePublishedWords("WhatsApp", docs ?? [])).toBe(
      "WhatsApp has one published version of its terms of service (published 17\u00a0Nov\u00a02026)",
    );
    expect(oneVersionNotice("WhatsApp", docs ?? [])).toBe(
      "WhatsApp has one published version of its terms of service; questions get answers once a second version is published.",
    );
    expect(oneVersionNotice("Telegram", [{ name: "Privacy policy" }, { name: "Terms of service" }])).toBe(
      "Telegram has one published version of its privacy policy and one of its terms of service; questions get answers once one of them has a second published version.",
    );
  });
  it("keeps the generic wording once a document has two published versions, or none is published", () => {
    expect(
      singlePublished(
        [terms],
        [v(2, terms, "anchored", "2026-11-17T00:00:00Z"), v(3, terms, "anchored", "2026-12-01T00:00:00Z")],
      ),
    ).toBeNull();
    expect(singlePublished([terms], [v(2, terms, "captured", "2026-11-17T00:00:00Z")])).toBeNull();
  });
});
