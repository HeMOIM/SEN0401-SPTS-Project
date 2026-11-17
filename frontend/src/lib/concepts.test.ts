import { describe, expect, it } from "vitest";
import type { Concept, Timeline } from "./api";
import {
  exampleQuestions,
  filterConcepts,
  kindKey,
  toggleConcept,
  uniqueChips,
} from "./concepts";

const concept = (id: string, label: string, kind: string, altLabels: string[] = []): Concept => ({
  id,
  label,
  kind,
  kindLabel: kind,
  altLabels,
  iri: `https://example.test/${id}`,
  definition: "",
  scheme: "",
  broader: null,
  top: id,
  deprecated: false,
  kvkk: null,
  gdpr: null,
});

const concepts = [
  concept("PreciseLocation", "Precise location", "DataCategory", ["GPS"]),
  concept("ApproximateLocation", "Approximate location", "DataCategory"),
  concept("Advertising", "Personalised advertising", "Purpose"),
  concept("AdPartners", "Advertising partners", "Recipient"),
  { ...concept("Old", "Old location", "DataCategory"), deprecated: true },
];

describe("filterConcepts", () => {
  it("groups matches by kind in a fixed order and sorts by label", () => {
    const groups = filterConcepts(concepts, "");
    expect(groups.map((g) => g.kind)).toEqual(["data", "purpose", "recipient"]);
    expect(groups[0].concepts.map((c) => c.id)).toEqual([
      "ApproximateLocation",
      "PreciseLocation",
    ]);
  });
  it("matches labels, alternative labels and ids, ignoring case and accents", () => {
    expect(filterConcepts(concepts, "gps")[0].concepts.map((c) => c.id)).toEqual([
      "PreciseLocation",
    ]);
    expect(
      filterConcepts(concepts, "ADVERT").flatMap((g) => g.concepts.map((c) => c.id)),
    ).toEqual(["Advertising", "AdPartners"]);
    expect(filterConcepts(concepts, "locatión precise")).toHaveLength(1);
    expect(filterConcepts(concepts, "nothing here")).toEqual([]);
  });
});

describe("toggleConcept", () => {
  it("adds and removes", () => {
    expect(toggleConcept(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleConcept(["a", "b"], "a")).toEqual(["b"]);
  });
  it("stops at the maximum", () => {
    const eight = ["1", "2", "3", "4", "5", "6", "7", "8"];
    expect(toggleConcept(eight, "9")).toBe(eight);
    expect(toggleConcept(eight, "8")).toHaveLength(7);
  });
});

describe("kindKey", () => {
  it("normalises kind names and labels", () => {
    expect(kindKey("DataCategory")).toBe("data");
    expect(kindKey("Data category")).toBe("data");
    expect(kindKey("User right")).toBe("right");
    expect(kindKey("UserRight")).toBe("right");
    expect(kindKey("Retention")).toBe("retention");
    expect(kindKey(undefined)).toBe("other");
  });
});

describe("exampleQuestions", () => {
  const version = (no: number, labels: string[]): Timeline => ({
    id: no,
    iri: "",
    versionNo: no,
    capturedAt: "",
    sourceUrl: "",
    docHash: "",
    status: "anchored",
    changedCategories: labels.map((label) => ({ id: label, label })),
  });
  it("uses the newest changed categories first, at most four, without repeats", () => {
    const timeline = [
      version(1, []),
      version(2, ["Location", "Fixed retention period"]),
      version(3, ["Contact details", "Location", "Third-party sharing", "Advertising"]),
    ];
    expect(exampleQuestions(timeline)).toEqual([
      "What changed about contact details?",
      "What changed about location?",
      "What changed about third-party sharing?",
      "What changed about advertising?",
    ]);
    expect(exampleQuestions([version(1, ["GPS data"])])).toEqual([
      "What changed about GPS data?",
    ]);
    expect(exampleQuestions([version(1, [])])).toEqual([]);
  });
  it("dedupes chips", () => {
    expect(
      uniqueChips([
        { id: "a", label: "A" },
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ]).map((c) => c.id),
    ).toEqual(["a", "b"]);
  });
});
