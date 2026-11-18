import { describe, expect, it } from "vitest";
import {
  apiPrefix,
  DEMO_API_ROOT,
  DEMO_NOTICE,
  demoSitePath,
  isDemoPath,
  nextLine,
  pageTitle,
  publishedLine,
  resetLine,
  routerBasename,
  stepLine,
  tokenKey,
  type DemoPage,
} from "./demo";

const quickbite: DemoPage = {
  slug: "quickbite",
  appName: "QuickBite",
  doc: "privacy",
  docName: "Privacy policy",
  url: "https://quickbite.example/privacy",
  sitePath: "/demo-site/quickbite.example/privacy",
  blockedByRobots: false,
  step: 2,
  steps: 3,
  label: "July 2026 notice",
  description: "A hashed email address now goes to Pixelora.",
  next: { step: 3, label: "November 2026 notice", description: "Adds GPS location during delivery." },
};

describe("demo mode: /demo base and API prefix", () => {
  it("is the demo only under /demo", () => {
    expect(isDemoPath("/demo")).toBe(true);
    expect(isDemoPath("/demo/")).toBe(true);
    expect(isDemoPath("/demo/service/quickbite")).toBe(true);
    expect(isDemoPath("/")).toBe(false);
    expect(isDemoPath("/demonstration")).toBe(false);
    expect(isDemoPath("/service/demo")).toBe(false);
    expect(isDemoPath("/demo-api/services")).toBe(false);
  });

  it("routes under /demo in the demo and from the root on the live tracker", () => {
    expect(routerBasename(true)).toBe("/demo");
    expect(routerBasename(false)).toBeUndefined();
  });

  it("calls the demo API under /demo-api and the live API under /api", () => {
    expect(apiPrefix(true, "")).toBe("/demo-api");
    expect(apiPrefix(true, "http://localhost:8000")).toBe(DEMO_API_ROOT);
    expect(apiPrefix(true, "", "https://demo.example.org/demo-api/")).toBe("https://demo.example.org/demo-api");
    expect(apiPrefix(false, "")).toBe("/api");
    expect(apiPrefix(false, "http://localhost:8000/")).toBe("http://localhost:8000/api");
  });

  it("keeps the demo's operator token apart from the live one", () => {
    expect(tokenKey(true)).not.toBe(tokenKey(false));
    expect(tokenKey(false)).toBe("clausetrail-token");
  });

  it("opens a fictional app's policy on the demo website, never a real address", () => {
    expect(demoSitePath("https://fittrack.example/terms")).toBe("/demo-site/fittrack.example/terms");
    expect(demoSitePath("https://www.whatsapp.com/legal/privacy-policy")).toBeNull();
    expect(demoSitePath("not a url")).toBeNull();
  });

  it("labels itself as fictional", () => {
    expect(DEMO_NOTICE).toBe("Demo with fictional apps. Not real companies’ terms.");
  });
});

describe("demo panel words", () => {
  it("names the page and says which version the website shows", () => {
    expect(pageTitle(quickbite)).toBe("QuickBite privacy policy");
    expect(stepLine(quickbite)).toBe("Version 2 of 3 on the website: July 2026 notice");
    expect(stepLine({ ...quickbite, blockedByRobots: true, step: 1, steps: 1, label: "April 2026 terms" })).toBe(
      "Version 1 of 1 on the website: April 2026 terms. Its robots.txt asks crawlers not to fetch it.",
    );
  });

  it("says what the next version changes, or that none is prepared", () => {
    expect(nextLine(quickbite)).toBe("Next: Adds GPS location during delivery.");
    expect(nextLine({ ...quickbite, next: null })).toBe("No further version is prepared for this page.");
  });

  it("tells the presenter to re-crawl after the website changed", () => {
    expect(publishedLine({ ...quickbite, step: 3, label: "November 2026 notice" })).toBe(
      "The demo website now shows version 3 of the QuickBite privacy policy: November 2026 notice. Press Re-crawl on QuickBite under Tracked apps.",
    );
  });

  it("puts the reset in words", () => {
    const idle = { running: false, startedAt: null, endedAt: null, error: "", versions: 0 };
    expect(resetLine(idle)).toBe("");
    expect(resetLine({ ...idle, running: true, startedAt: "2026-11-18T09:00:00Z" })).toBe(
      "Resetting the demo. Rebuilding every app takes about a minute.",
    );
    expect(resetLine({ ...idle, endedAt: "2026-11-18T09:01:05Z", versions: 16 })).toBe(
      "The demo was reset at 2026-11-18 09:01:05 UTC (16 versions rebuilt).",
    );
    expect(resetLine({ ...idle, endedAt: "2026-11-18T09:01:05Z", error: "RPC down" })).toBe("The reset stopped: RPC down");
  });
});
