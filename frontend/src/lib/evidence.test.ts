import { describe, expect, it } from "vitest";
import type { Change } from "./api";
import { changeIds, evidenceParts, markParts, quoteRanges, quotedSegments } from "./evidence";

const clause = (id: string, text: string) => ({
  id,
  text,
  iri: "",
  versionNo: Number(id.slice(1, id.indexOf("-"))),
  position: 1,
});

const modified: Change = {
  changeType: "modified",
  oldClause: clause("v6-c41", "We keep your messages for 90 days."),
  newClause: clause("v7-c42", "We keep your messages for 180 days."),
  concepts: [],
  citation: "v6-c41, v7-c42",
};

const added: Change = {
  changeType: "added",
  oldClause: null,
  newClause: clause(
    "v7-c41",
    "We share your approximate location with our advertising partners to show you more relevant ads.",
  ),
  concepts: [],
  citation: "v7-c41",
};

describe("citations and quotes", () => {
  it("collects every id of a change", () => {
    expect(changeIds(modified)).toEqual(["v6-c41", "v7-c42"]);
  });
  it("finds quoted text and its range in the clause", () => {
    const quotes = quotedSegments("Added: “We share your approximate location.” [v7-c41].");
    expect(quotes).toEqual(["We share your approximate location."]);
    expect(quoteRanges(added.newClause!.text, quotes)).toEqual([[0, 34]]);
  });
});

describe("markParts", () => {
  it("splits parts at range boundaries and merges equal neighbours", () => {
    expect(
      markParts(
        [
          { type: "equal", text: "abc " },
          { type: "added", text: "def" },
        ],
        [[2, 7]],
      ),
    ).toEqual([
      { type: "equal", text: "ab", cited: false },
      { type: "equal", text: "c ", cited: true },
      { type: "added", text: "def", cited: true },
    ]);
  });
});

describe("evidenceParts", () => {
  it("highlights the changed words of a modified clause when nothing is quoted", () => {
    const sentences = [
      {
        text: "Message retention increased from 90 days to 180 days [v6-c41, v7-c42].",
        citations: ["v6-c41", "v7-c42"],
      },
    ];
    const { before, after } = evidenceParts(modified, sentences);
    expect(before).toEqual([
      { type: "equal", text: "We keep your messages for ", cited: false },
      { type: "removed", text: "90", cited: false },
      { type: "equal", text: " days.", cited: false },
    ]);
    expect(after?.filter((p) => p.cited)).toEqual([
      { type: "added", text: "180", cited: true },
    ]);
  });
  it("highlights only the quoted words of an added clause", () => {
    const { before, after } = evidenceParts(added, [
      {
        text: "Added in version 7: “We share your approximate location with our advertising partners” [v7-c41].",
        citations: ["v7-c41"],
      },
    ]);
    expect(before).toBeNull();
    expect(after).toEqual([
      {
        type: "added",
        text: "We share your approximate location with our advertising partners",
        cited: true,
      },
      { type: "added", text: " to show you more relevant ads.", cited: false },
    ]);
  });
  it("highlights a whole added clause when the answer does not quote it", () => {
    const { after } = evidenceParts(added, []);
    expect(after).toEqual([{ type: "added", text: added.newClause!.text, cited: true }]);
  });
});
