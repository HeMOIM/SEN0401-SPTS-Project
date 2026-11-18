import { describe, expect, it } from "vitest";
import { answerHref, changeQuestionHref, choiceFor, sinceFor, sinceOptions, withAsk } from "./ask";

// quickbite's privacy policy, newest first: v3 (10 Nov 2026), v2 (1 Feb 2026), v1 (1 Jan 2026)
const rows = [
  { versionNo: 3, capturedAt: "2026-11-10T09:00:00Z" },
  { versionNo: 2, capturedAt: "2026-02-01T09:00:00Z" },
  { versionNo: 1, capturedAt: "2026-01-01T09:00:00Z" },
];

/** What the page restores from an address: the question and the Since choice it would send. */
function restore(search: string) {
  const params = new URLSearchParams(search.slice(search.indexOf("?")));
  const { choice, date } = choiceFor(params.get("since"), rows);
  return { q: params.get("q") ?? "", choice, date, since: sinceFor(choice, date, rows) };
}

describe("ask state in the address", () => {
  it("offers Any time, every published version but the newest, and a date", () => {
    expect(sinceOptions(rows).map((o) => o.id)).toEqual(["any", "v2", "v1", "date"]);
  });

  it("round-trips the question and every Since choice through ?q=&since=", () => {
    const q = "What changed about my location data?";
    for (const [choice, date] of [
      ["any", ""],
      ["v2", ""],
      ["v1", ""],
      ["date", "2026-03-15"],
    ] as const) {
      const since = sinceFor(choice, date, rows);
      const search = withAsk(new URLSearchParams("doc=privacy-policy&from=2&to=3"), q, since);
      const back = restore(`?${search}`);
      expect(back).toEqual({ q, choice, date, since });
      // the compare pick and the document stay in the address
      expect(search.get("doc")).toBe("privacy-policy");
      expect(search.get("to")).toBe("3");
    }
  });

  it("clears an old Since when the question is asked for any time", () => {
    const search = withAsk(new URLSearchParams("q=old&since=2026-02-01"), "new", null);
    expect(search.has("since")).toBe(false);
    expect(search.get("q")).toBe("new");
  });

  it("restores Any time for a missing or malformed date", () => {
    expect(choiceFor(null, rows)).toEqual({ choice: "any", date: "" });
    expect(choiceFor("yesterday", rows)).toEqual({ choice: "any", date: "" });
    // the newest version's day is not a Since option: it comes back as a date
    expect(choiceFor("2026-11-10", rows)).toEqual({ choice: "date", date: "2026-11-10" });
  });

  it("builds the Answer and Change-the-question addresses from the same values", () => {
    const q = "Does it sell my data & location?";
    expect(answerHref("quickbite", q, "2026-02-01")).toBe(
      "/service/quickbite/answer?q=Does+it+sell+my+data+%26+location%3F&since=2026-02-01",
    );
    const change = changeQuestionHref("quickbite", q, "2026-02-01", "privacy-policy");
    expect(change).toBe("/service/quickbite?doc=privacy-policy&q=Does+it+sell+my+data+%26+location%3F&since=2026-02-01");
    expect(restore(change)).toEqual({ q, choice: "v2", date: "", since: "2026-02-01" });
    expect(restore(changeQuestionHref("quickbite", q, null))).toEqual({ q, choice: "any", date: "", since: null });
  });
});
