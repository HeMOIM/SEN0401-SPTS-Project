import { describe, expect, it } from "vitest";
import { diffCounts, diffWords, side, tokenize } from "./diff";

const join = (parts: { text: string }[]) => parts.map((p) => p.text).join("");

describe("tokenize", () => {
  it("keeps every character, including whitespace and punctuation", () => {
    const text = "We keep  your messages,\tfor 90 days (or longer).\n";
    expect(tokenize(text).join("")).toBe(text);
    expect(tokenize("third-party don’t 1,000")).toEqual([
      "third-party",
      " ",
      "don’t",
      " ",
      "1,000",
    ]);
  });
});

describe("diffWords", () => {
  it("marks a single changed word", () => {
    expect(
      diffWords(
        "We keep your messages for 90 days.",
        "We keep your messages for 180 days.",
      ),
    ).toEqual([
      { type: "equal", text: "We keep your messages for " },
      { type: "removed", text: "90" },
      { type: "added", text: "180" },
      { type: "equal", text: " days." },
    ]);
  });

  it("groups neighbouring changed words into one struck and one inserted phrase", () => {
    expect(
      diffWords(
        "We share your data with partners.",
        "We sell your data to data brokers.",
      ),
    ).toEqual([
      { type: "equal", text: "We " },
      { type: "removed", text: "share" },
      { type: "added", text: "sell" },
      { type: "equal", text: " your data " },
      { type: "removed", text: "with partners" },
      { type: "added", text: "to data brokers" },
      { type: "equal", text: "." },
    ]);
  });

  it("preserves whitespace and punctuation on both sides", () => {
    const before = "We collect:  name, email\nand phone.";
    const after = "We collect:  name,  email\nand location!";
    const parts = diffWords(before, after);
    expect(join(side(parts, "old"))).toBe(before);
    expect(join(side(parts, "new"))).toBe(after);
  });

  it("treats a whole new or removed clause as one part", () => {
    expect(diffWords("", "We use your phone number.")).toEqual([
      { type: "added", text: "We use your phone number." },
    ]);
    expect(diffWords("We sell data.", "")).toEqual([
      { type: "removed", text: "We sell data." },
    ]);
  });

  it("returns one equal part for identical text", () => {
    expect(diffWords("Same text.", "Same text.")).toEqual([
      { type: "equal", text: "Same text." },
    ]);
    expect(diffCounts(diffWords("a b", "a c"))).toEqual({ removed: 1, added: 1 });
  });

  it("falls back to a whole-clause change for very long inputs", () => {
    const before = Array.from({ length: 700 }, (_, i) => `w${i}`).join(" ");
    const after = Array.from({ length: 700 }, (_, i) => `x${i}`).join(" ");
    const parts = diffWords(before, after);
    expect(join(side(parts, "old"))).toBe(before);
    expect(join(side(parts, "new"))).toBe(after);
  });
});
