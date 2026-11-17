import { describe, expect, it } from "vitest";
import {
  alignRow,
  changeCounts,
  changedIds,
  changeInfo,
  charScale,
  countWords,
  defaultDocument,
  docLength,
  layoutTicks,
  numberLabels,
  sinceRange,
  splitDocuments,
  TICK_MIN_GAP,
  tickTargets,
  tickX,
  topConcepts,
  uniqueChanges,
  versionsRead,
  type TrailClause,
  type TrailVersion,
} from "./trail";

const clause = (versionNo: number, position: number, text = "x".repeat(40)) => ({
  id: `v${versionNo}-c${position}`,
  versionNo,
  iri: "",
  position,
  text,
});

const change = (
  changeType: "added" | "removed" | "modified",
  oldId: string | null,
  newId: string | null,
) => ({
  changeType,
  oldClause: oldId ? { ...clause(1, 1), id: oldId } : null,
  newClause: newId ? { ...clause(2, 1), id: newId } : null,
});

describe("alignment and changed ids", () => {
  it("orders clauses by position and keeps one mark per id", () => {
    const row = alignRow(
      [clause(7, 3, "ccc"), clause(7, 1, "a"), clause(7, 2, "bb"), clause(7, 2, "bb")],
      new Set(["v7-c2"]),
    );
    expect(row.map((c) => c.id)).toEqual(["v7-c1", "v7-c2", "v7-c3"]);
    expect(row.map((c) => c.length)).toEqual([1, 2, 3]);
    expect(row.map((c) => c.changed)).toEqual([false, true, false]);
  });

  it("marks added and modified clauses of the newer version, never removed ones", () => {
    const changes = [
      change("added", null, "v7-c41"),
      change("modified", "v5-c12", "v7-c12"),
      change("removed", "v5-c30", null),
    ];
    expect([...changedIds(changes)].sort()).toEqual(["v7-c12", "v7-c41"]);
  });

  it("counts each clause pair once even when categories repeat it", () => {
    const changes = [
      change("added", null, "v7-c41"),
      change("added", null, "v7-c41"),
      change("modified", "v5-c12", "v7-c12"),
      change("modified", "v5-c12", "v7-c12"),
      change("removed", "v5-c30", null),
    ];
    expect(uniqueChanges(changes)).toHaveLength(3);
    expect(changeCounts(changes)).toEqual({ added: 1, removed: 1, modified: 1 });
  });

  it("says the counts in words and drops zero counts", () => {
    expect(countWords({ added: 3, removed: 2, modified: 9 })).toBe("3 added, 2 removed, 9 changed");
    expect(countWords({ added: 0, removed: 0, modified: 4 })).toBe("4 changed");
    expect(countWords({ added: 0, removed: 0, modified: 0 })).toBe("");
  });
});

describe("character scale", () => {
  const row = (lengths: number[], changed: number[] = []): TrailClause[] =>
    lengths.map((length, i) => ({ id: `c${i}`, length, changed: changed.includes(i) }));

  it("places each tick at the start of its clause on one px-per-character scale", () => {
    const clauses = row([100, 300, 50, 50]);
    // The longest published version has 1000 characters and the strip is 500px: 0.5px per char.
    const scale = charScale(500, 1000);
    expect(scale).toBe(0.5);
    const { ticks, end } = layoutTicks(clauses, scale);
    expect(ticks.map((t) => t.x)).toEqual([0, 50, 200, 225]);
    expect(end).toBe(250);
  });

  it("ends shorter versions earlier: every row of a document shares the scale", () => {
    const longer = row([400, 400, 200]);
    const shorter = row([400, 400]);
    const scale = charScale(600, Math.max(docLength(longer), docLength(shorter)));
    expect(layoutTicks(longer, scale).end).toBeCloseTo(600);
    expect(layoutTicks(shorter, scale).end).toBeCloseTo(480);
    // Same clause, same place in both rows.
    expect(layoutTicks(shorter, scale).ticks[1].x).toBeCloseTo(layoutTicks(longer, scale).ticks[1].x);
  });

  it("never draws past the strip, whatever the lengths", () => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let run = 0; run < 300; run++) {
      const width = 20 + Math.floor(random() * 1200);
      const clauses = row(Array.from({ length: 1 + Math.floor(random() * 600) }, () => Math.floor(random() * 900)));
      const scale = charScale(width, docLength(clauses) + Math.floor(random() * 2000));
      const { ticks, end } = layoutTicks(clauses, scale);
      expect(end).toBeLessThanOrEqual(width + 1e-6);
      for (const tick of ticks) {
        expect(tickX(tick, width)).toBeGreaterThanOrEqual(0);
        expect(tickX(tick, width) + (tick.changed ? 3 : 2)).toBeLessThanOrEqual(width + 1e-6);
      }
      expect(ticks.reduce((sum, t) => sum + t.count, 0)).toBe(clauses.length);
    }
  });

  it("draws nothing for an empty row or an unmeasured strip", () => {
    expect(layoutTicks([], 1).ticks).toEqual([]);
    expect(layoutTicks(row([3]), charScale(0, 3)).ticks).toEqual([]);
    expect(charScale(500, 0)).toBe(0);
  });
});

describe("tick merging", () => {
  it("keeps ticks 3px or more apart and merges closer neighbours into one tick", () => {
    // 1px per char: starts at 0, 10, 11, 12, 20 -> 11 and 12 merge into the tick at 10.
    const clauses: TrailClause[] = [10, 1, 1, 8, 5].map((length, i) => ({ id: `c${i}`, length, changed: false }));
    const { ticks } = layoutTicks(clauses, 1);
    expect(ticks.map((t) => t.x)).toEqual([0, 10, 20]);
    expect(ticks[1].ids).toEqual(["c1", "c2", "c3"]);
    expect(ticks.map((t) => [t.first, t.count])).toEqual([
      [0, 1],
      [1, 3],
      [4, 1],
    ]);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i].x - ticks[i - 1].x).toBeGreaterThanOrEqual(TICK_MIN_GAP);
  });

  it("lets a changed clause win the merged tick", () => {
    const clauses: TrailClause[] = [
      { id: "a", length: 1, changed: false },
      { id: "b", length: 2, changed: true },
      { id: "c", length: 50, changed: false },
    ];
    const { ticks } = layoutTicks(clauses, 1);
    expect(ticks).toHaveLength(2);
    expect(ticks[0].changed).toBe(true);
    expect(ticks[0].changedIds).toEqual(["b"]);
    expect(ticks[1].changed).toBe(false);
  });

  it("gives changed ticks non-overlapping 24px targets inside the strip", () => {
    const clauses: TrailClause[] = [0, 10, 40, 30, 200].map((length, i) => ({
      id: `c${i}`,
      length: i === 0 ? 5 : length,
      changed: i !== 4,
    }));
    const width = 285;
    const { ticks } = layoutTicks(clauses, 1);
    const targets = tickTargets(ticks, width);
    expect(targets).toHaveLength(4);
    expect(targets[0].left).toBe(0);
    for (const t of targets) {
      expect(t.width).toBeLessThanOrEqual(24);
      expect(t.left + t.width).toBeLessThanOrEqual(width);
    }
    for (let i = 1; i < targets.length; i++)
      expect(targets[i].left).toBeGreaterThanOrEqual(targets[i - 1].left + targets[i - 1].width - 1e-9);
    // Far from its neighbours a target is the full 24px.
    expect(targets[3].width).toBeCloseTo(24);
  });

  it("merges quoted-tick numbers that would overlap into one label", () => {
    const clauses: TrailClause[] = [0, 0, 0].map((_, i) => ({ id: `c${i}`, length: [5, 100, 20][i], changed: true }));
    const { ticks } = layoutTicks(clauses, 1);
    const labels = numberLabels(
      ticks,
      new Map([
        ["c0", [2]],
        ["c1", [1]],
        ["c2", [3]],
      ]),
      200,
    );
    expect(labels.map((l) => l.numbers)).toEqual([[1, 2], [3]]);
  });
});

describe("tooltips and covers", () => {
  it("carries change type and concepts for the newer row's ticks", () => {
    const info = changeInfo([
      { ...change("added", null, "v7-c41"), concepts: [{ label: "Approximate location" }] },
      { ...change("added", null, "v7-c41"), concepts: [{ label: "Advertising partners" }] },
      { ...change("removed", "v5-c30", null), concepts: [{ label: "Contacts" }] },
    ]);
    expect(info.get("v7-c41")).toEqual({
      changeType: "added",
      concepts: ["Approximate location", "Advertising partners"],
    });
    expect(info.has("v5-c30")).toBe(false);
    const row = alignRow([clause(7, 41, "We share your approximate location with our advertising partners.")], info);
    expect(row[0]).toMatchObject({ changed: true, changeType: "added", excerpt: "We share your approximate location with our advertising…" });
  });

  it("names the four most frequent concepts of a version", () => {
    const c = (position: number, labels: string[]) => ({
      id: `c${position}`,
      position,
      text: "x",
      concepts: labels.map((label) => ({ label })),
    });
    expect(
      topConcepts([
        c(1, ["Account data", "Messages"]),
        c(2, ["Messages", "Payments"]),
        c(3, ["Contacts", "Messages", "Account data"]),
        c(4, ["Payments", "Location"]),
        c(5, ["Device data"]),
      ]),
    ).toEqual(["Messages", "Account data", "Payments", "Contacts"]);
  });
});

const version = (
  versionNo: number,
  capturedAt: string,
  sourceUrl: string,
  status: TrailVersion["status"] = "anchored",
): TrailVersion => ({
  versionNo,
  capturedAt,
  sourceUrl,
  status,
});

describe("documents", () => {
  const terms = "https://www.whatsapp.com/legal/terms-of-service";
  const privacy = "https://www.whatsapp.com/legal/privacy-policy";
  it("splits by source URL in policy-link order, newest first, with stable keys", () => {
    const docs = splitDocuments(
      [privacy, terms],
      [
        version(1, "2026-11-17T15:57:36Z", privacy, "invalid"),
        version(2, "2026-11-17T15:57:41Z", terms),
        version(4, "2026-12-01T00:00:00Z", terms),
      ],
    );
    expect(docs.map((d) => [d.key, d.name])).toEqual([
      ["privacy-policy", "Privacy policy"],
      ["terms-of-service", "Terms of service"],
    ]);
    expect(docs[1].versions.map((v) => v.versionNo)).toEqual([4, 2]);
  });

  it("opens the document with the newest published version first", () => {
    const docs = splitDocuments(
      [privacy, terms],
      [version(1, "2026-11-17T15:59:00Z", privacy, "captured"), version(2, "2026-11-17T15:58:00Z", terms)],
    );
    expect(defaultDocument(docs)?.key).toBe("terms-of-service");
    const none = splitDocuments([privacy, terms], []);
    expect(defaultDocument(none)?.key).toBe("privacy-policy");
  });
});

describe("since range", () => {
  const url = "https://chatterbox.example/privacy";
  const versions = [
    version(1, "2025-01-03T03:00:00Z", url),
    version(3, "2025-11-09T03:00:00Z", url),
    version(5, "2026-02-02T03:00:00Z", url),
    version(7, "2026-03-12T03:00:00Z", url),
  ];
  it("reads from the last version captured on or before the date up to the newest", () => {
    const range = sinceRange(versions, "2026-02-02");
    expect(range.baseline?.versionNo).toBe(5);
    expect([...range.inRange].sort()).toEqual([5, 7]);
    expect([...sinceRange(versions, "2025-12-24").inRange].sort()).toEqual([3, 5, 7]);
  });

  it("falls back to the oldest version when the date is before tracking began", () => {
    expect(sinceRange(versions, "2020-01-01").baseline?.versionNo).toBe(1);
  });

  it("counts the versions an ask compares across documents", () => {
    const other = "https://chatterbox.example/terms";
    const all = [
      ...versions,
      version(8, "2026-03-20T00:00:00Z", other),
      version(9, "2026-03-21T00:00:00Z", url, "in_review"),
    ];
    expect(versionsRead(all, null)).toBe(2);
    expect(versionsRead(all, "2026-02-02")).toBe(2);
    expect(versionsRead([version(8, "2026-03-20T00:00:00Z", other)], null)).toBe(0);
  });
});
