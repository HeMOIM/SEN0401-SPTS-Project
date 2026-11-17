import { describe, expect, it } from "vitest";
import type { ServiceSummary, Status, Version } from "./api";
import { homeApp, matchApps, sortApps } from "./home";

const NOW = Date.parse("2026-11-17T12:00:00Z");
const PRIVACY = "https://quickbite.example/privacy";
const TERMS = "https://quickbite.example/legal/terms-of-service";

const summary = (slug: string, versionCount = 0, latest: Version | null = null): ServiceSummary => ({
  slug,
  name: slug[0].toUpperCase() + slug.slice(1),
  category: "Food delivery",
  versionCount,
  latestVersion: latest,
});
const v = (versionNo: number, capturedAt: string, status: Status, sourceUrl = PRIVACY): Version => ({
  versionNo,
  capturedAt,
  status,
  sourceUrl,
  docHash: "00",
});

describe("homeApp", () => {
  it("names a recent change, the strip version and the version before it in the same document", () => {
    const app = homeApp(
      summary("quickbite", 3),
      [
        v(1, "2026-01-01T03:00:00Z", "anchored"),
        v(2, "2026-02-01T03:00:00Z", "anchored"),
        v(3, "2026-11-10T03:00:00Z", "published"),
        v(4, "2026-11-10T03:00:00Z", "in_review"),
        v(5, "2026-11-11T03:00:00Z", "in_review"),
      ],
      NOW,
    );
    expect(app.kind).toBe("published");
    expect(app.verb).toBe("Changed");
    expect(app.recent).toBe(true);
    expect(app.strip).toEqual({ versionNo: 3, previousVersionNo: 2, docName: "Privacy policy" });
    expect(app.docs).toEqual(["Privacy policy: 3 versions published, 2 in review"]);
  });

  it("a first published version is published, not changed, and never recent", () => {
    const app = homeApp(summary("whatsapp", 1), [v(2, "2026-11-17T03:00:00Z", "anchored", TERMS)], NOW);
    expect(app.verb).toBe("Published");
    expect(app.recent).toBe(false);
    expect(app.strip?.previousVersionNo).toBeNull();
    expect(app.docs).toEqual(["Terms: 1 version published"]);
  });

  it("a change older than 30 days is not recent", () => {
    const app = homeApp(
      summary("chatterbox", 2),
      [v(4, "2026-05-02T03:00:00Z", "anchored"), v(7, "2026-10-05T03:00:00Z", "anchored")],
      NOW,
    );
    expect(app.verb).toBe("Changed");
    expect(app.recent).toBe(false);
  });

  it("does not take the previous version from another document", () => {
    const app = homeApp(
      summary("whatsapp", 2),
      [v(1, "2026-03-01T03:00:00Z", "anchored", PRIVACY), v(2, "2026-04-01T03:00:00Z", "anchored", TERMS)],
      NOW,
    );
    expect(app.strip).toEqual({ versionNo: 2, previousVersionNo: null, docName: "Terms of service" });
    expect(app.docs).toEqual(["Terms: 1 version published", "Privacy policy: 1 version published"]);
  });

  it("says the waiting state in words when nothing is published", () => {
    expect(homeApp(summary("telegram"), [v(1, "2026-11-17T03:00:00Z", "in_review", TERMS)], NOW)).toMatchObject({
      kind: "waiting",
      statusWords: "In review",
      verb: "Captured",
      docs: ["Terms"],
    });
    expect(homeApp(summary("netflix"), [v(1, "2026-11-17T03:00:00Z", "captured")], NOW).statusWords).toBe(
      "Captured, waiting for processing",
    );
    expect(homeApp(summary("discord"), [], NOW)).toMatchObject({ kind: "none", statusWords: "No version yet" });
  });

  it("never says 0 versions or Not available", () => {
    const rows = [
      homeApp(summary("discord"), [], NOW),
      homeApp(summary("netflix"), null, NOW),
      homeApp(summary("telegram"), [v(1, "2026-11-17T03:00:00Z", "captured", TERMS), v(2, "2026-11-17T04:00:00Z", "in_review", PRIVACY)], NOW),
    ];
    for (const row of rows) expect(JSON.stringify(row)).not.toMatch(/\b0 versions?\b|Not available/);
    expect(rows[2].docs).toEqual(["Privacy policy: in review", "Terms: waiting for processing"]);
    expect(
      homeApp(summary("netflix"), [v(1, "2026-11-17T03:00:00Z", "captured", TERMS), v(2, "2026-11-17T03:00:00Z", "captured")], NOW).docs,
    ).toEqual(["Privacy policy, Terms"]);
  });

  it("falls back to the published summary when the version list cannot load", () => {
    const latest = v(3, "2026-11-10T03:00:00Z", "published");
    expect(homeApp(summary("quickbite", 3, latest), null, NOW)).toMatchObject({
      kind: "published",
      verb: "Published",
      docs: ["3 versions published"],
      strip: { versionNo: 3, previousVersionNo: null },
    });
    expect(homeApp(summary("quickbite"), null, NOW).statusWords).toBe("Status could not load");
  });
});

describe("sortApps and matchApps", () => {
  const apps = [
    homeApp(summary("discord"), [], NOW),
    homeApp(summary("telegram"), [v(1, "2026-11-17T03:00:00Z", "in_review")], NOW),
    homeApp(summary("chatterbox"), [v(4, "2026-05-02T03:00:00Z", "anchored"), v(7, "2026-10-05T03:00:00Z", "anchored")], NOW),
    homeApp(summary("quickbite"), [v(1, "2026-01-01T03:00:00Z", "anchored"), v(3, "2026-11-10T03:00:00Z", "published")], NOW),
    homeApp(summary("bandcamp"), [], NOW),
  ];

  it("sorts by latest change, published apps first, then waiting, then the rest by name", () => {
    expect(sortApps(apps).map((a) => a.slug)).toEqual(["quickbite", "chatterbox", "telegram", "bandcamp", "discord"]);
  });

  it("filters on name, slug and category, every word, ignoring case and accents", () => {
    expect(matchApps(apps, "QUICK").map((a) => a.slug)).toEqual(["quickbite"]);
    expect(matchApps(apps, "food   delivéry").length).toBe(5);
    expect(matchApps(apps, "food chat").map((a) => a.slug)).toEqual(["chatterbox"]);
    expect(matchApps(apps, "  ").length).toBe(5);
    expect(matchApps(apps, "video")).toEqual([]);
  });
});
