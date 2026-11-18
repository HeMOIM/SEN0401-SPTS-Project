import { describe, expect, it } from "vitest";
import type { CrawlRun } from "./api";
import {
  checkedWhen,
  documentResults,
  FOLLOW_MS,
  GIVE_UP_MS,
  lastCheckLine,
  nextPoll,
  phaseWords,
  rawLog,
  readLine,
  runResult,
  skipWords,
  triggerWords,
  versionStateWords,
  waitingWords,
} from "./crawl";

const PRIVACY = "https://chatterbox.example/privacy";
const TERMS = "https://chatterbox.example/terms";
const URLS = [PRIVACY, TERMS];
const NOW = new Date("2026-11-17T12:00:00Z");
const words = (text: string) => text.replace(/\u00a0/g, " ");

function run(over: Partial<CrawlRun> = {}): CrawlRun {
  return {
    id: 12,
    service: "chatterbox",
    serviceName: "ChatterBox",
    trigger: "manual",
    outcome: "ok",
    startedAt: "2026-11-17T02:59:40Z",
    endedAt: "2026-11-17T03:00:05Z",
    lines: ["queued by Club operator"],
    newVersions: [],
    ...over,
  };
}

const unreachable = (url: string) =>
  `skip ${url}: ${url}: gave up after 3 retries (ConnectError: [Errno -2] Name or service not known)`;

describe("crawl run lines", () => {
  it("reads every kind of line the crawler writes", () => {
    expect(readLine("queued by Club operator")).toEqual({ kind: "queued", by: "Club operator" });
    expect(readLine(`${PRIVACY}: unchanged (5210 words, fetched over http)`)).toEqual({
      kind: "unchanged",
      url: PRIVACY,
      words: 5210,
      via: "http",
    });
    expect(readLine(`${TERMS}: new version v3 (abc123def456, 4800 words, fetched over browser)`)).toEqual({
      kind: "new",
      url: TERMS,
      versionNo: 3,
      words: 4800,
      via: "browser",
    });
    expect(readLine(unreachable(PRIVACY))).toMatchObject({ kind: "skip", url: PRIVACY });
    expect(readLine(`snapshot for ${PRIVACY}: new version v8`)).toEqual({ kind: "snapshot", url: PRIVACY, versionNo: 8 });
    expect(readLine(`snapshot for ${PRIVACY}: unchanged`)).toEqual({ kind: "snapshot", url: PRIVACY, versionNo: null });
    expect(readLine("the crawl stopped with an error: disk full")).toEqual({ kind: "error", detail: "disk full" });
    expect(readLine("something new")).toEqual({ kind: "other", text: "something new" });
  });

  it("says why a page was not fetched, in plain words", () => {
    expect(skipWords(`${PRIVACY}: gave up after 3 retries (ConnectError: [Errno -2] Name or service not known)`)).toEqual({
      short: "could not be fetched",
      why: "The site could not be reached; tried 4 times.",
    });
    expect(skipWords(`${PRIVACY}: gave up after 3 retries (HTTP 404)`).why).toBe("The site answered 404 (not found); tried 4 times.");
    expect(skipWords(`${PRIVACY}: gave up after 3 retries (HTTP 503)`).why).toBe("The site answered 503 (server error); tried 4 times.");
    expect(skipWords(`${PRIVACY}: gave up after 3 retries (ReadTimeout: timed out)`).why).toBe(
      "The site did not answer in time; tried 4 times.",
    );
    expect(skipWords(`robots.txt disallows ${PRIVACY}`)).toEqual({
      short: "was not fetched",
      why: "The site's robots.txt asks crawlers not to fetch it.",
    });
    expect(skipWords("not on the agreed list").short).toBe("was not fetched");
    expect(skipWords("redirected off the service's own domain to https://www.elsewhere.example/x").why).toBe(
      "It redirected to another site (elsewhere.example).",
    );
    expect(skipWords("only 12 words after normalisation (rendered with httpx)").why).toBe(
      "The page came back almost empty (12 words).",
    );
    expect(skipWords("odd").short).toBe("could not be fetched");
  });
});

describe("a run, document by document", () => {
  it("shows every policy link as queued until the run starts", () => {
    const docs = documentResults(run({ outcome: "queued", endedAt: null }), URLS);
    expect(docs.map((d) => [d.name, d.state])).toEqual([
      ["Privacy policy", "queued"],
      ["Terms of service", "queued"],
    ]);
  });

  it("marks the first document without a result as the one being fetched", () => {
    const running = run({ outcome: "running", endedAt: null, lines: ["queued by Club operator", `${PRIVACY}: unchanged (5210 words, fetched over http)`] });
    expect(documentResults(running, [...URLS, "https://chatterbox.example/cookies"]).map((d) => d.state)).toEqual([
      "unchanged",
      "fetching",
      "waiting",
    ]);
  });

  it("joins a new version to where it stands now", () => {
    const done = run({
      lines: ["queued by Club operator", `${PRIVACY}: unchanged (5210 words, fetched over http)`, `${TERMS}: new version v3 (abc123def456, 4800 words, fetched over browser)`],
      newVersions: [{ versionId: 40, versionNo: 3, sourceUrl: TERMS, docHash: "abc123def456", status: "captured", waitingReason: "" }],
    });
    const [privacy, terms] = documentResults(done, URLS);
    expect(privacy).toMatchObject({ state: "unchanged", words: 5210 });
    expect(terms).toMatchObject({ state: "new", versionNo: 3, words: 4800, version: { status: "captured" } });
  });

  it("covers only the stored page for a snapshot, even without log lines", () => {
    const snapshot = run({
      trigger: "snapshot",
      lines: [],
      newVersions: [{ versionId: 4, versionNo: 7, sourceUrl: PRIVACY, docHash: "be5a", status: "anchored", waitingReason: "" }],
    });
    expect(documentResults(snapshot, URLS).map((d) => [d.name, d.state, d.versionNo])).toEqual([["Privacy policy", "new", 7]]);
    expect(runResult(snapshot, URLS)).toBe("new privacy policy version 7");
  });
});

describe("the quiet last-check line", () => {
  it("reads both documents unchanged", () => {
    const same = run({
      lines: [`${PRIVACY}: unchanged (5210 words, fetched over http)`, `${TERMS}: unchanged (4100 words, fetched over http)`],
    });
    expect(words(lastCheckLine(same, URLS, NOW))).toBe("Checked 17 Nov, 03:00 UTC: both documents unchanged");
  });

  it("names a new version by its document", () => {
    const changed = run({
      lines: [`${PRIVACY}: unchanged (5210 words, fetched over http)`, `${TERMS}: new version v3 (abc123def456, 4800 words, fetched over http)`],
    });
    expect(words(lastCheckLine(changed, URLS, NOW))).toBe("Checked 17 Nov, 03:00 UTC: new terms version 3, privacy policy unchanged");
  });

  it("says which document could not be fetched", () => {
    const partial = run({ outcome: "partial", lines: [unreachable(PRIVACY), `${TERMS}: unchanged (4100 words, fetched over http)`] });
    expect(words(lastCheckLine(partial, URLS, NOW))).toBe("Checked 17 Nov, 03:00 UTC: privacy policy could not be fetched, terms unchanged");
    const failed = run({ outcome: "failed", lines: [unreachable(PRIVACY), unreachable(TERMS)] });
    expect(runResult(failed, URLS)).toBe("neither document could be fetched");
    expect(runResult(run({ outcome: "failed", lines: [unreachable(PRIVACY)] }), [PRIVACY])).toBe("privacy policy could not be fetched");
  });

  it("keeps the year only when it is not this year, and covers runs not finished or missing", () => {
    expect(words(checkedWhen("2025-10-05T03:00:00Z", NOW))).toBe("5 Oct 2025, 03:00 UTC");
    expect(words(lastCheckLine(run({ outcome: "queued", endedAt: null }), URLS, NOW))).toBe("Re-crawl queued at 02:59 UTC");
    expect(words(lastCheckLine(run({ outcome: "running", endedAt: null }), URLS, NOW))).toBe("Checking now (started 02:59 UTC)");
    expect(lastCheckLine(null, URLS, NOW)).toBe("Not checked yet");
    expect(runResult(run({ outcome: "failed", lines: ["the crawl stopped with an error: boom"] }), [])).toBe("the check stopped with an error");
  });

  it("says what started a run and how it went", () => {
    expect(triggerWords(run())).toBe("Re-crawl by Club operator");
    expect(triggerWords(run({ trigger: "scheduled", lines: [] }))).toBe("Daily check");
    expect(triggerWords(run({ trigger: "snapshot", lines: [] }))).toBe("Snapshot upload");
    expect(phaseWords(run({ outcome: "queued" }))).toBe("Queued");
    expect(phaseWords(run({ outcome: "running" }))).toBe("Fetching");
    expect(words(phaseWords(run()))).toBe("Finished at 03:00 UTC");
  });
});

describe("a captured version, in words", () => {
  it("names each state the way the queue does", () => {
    expect(versionStateWords("captured")).toBe("Waiting for the AI step");
    expect(versionStateWords("in_review")).toBe("In review");
    expect(versionStateWords("published")).toBe("Published");
    expect(versionStateWords("anchored")).toBe("Anchored");
  });

  it("turns the waiting reason into a sentence", () => {
    expect(waitingWords("")).toBe("");
    expect(waitingWords("openai/gpt-oss-120b: rate limited, provider asks to retry after 3600s")).toBe(
      "The AI service's daily limit is used up; it retries automatically.",
    );
    expect(waitingWords("openai/gpt-oss-120b: rate limited")).toBe("The AI service is busy; it retries automatically.");
    expect(waitingWords("attempt 1 failed the SHACL check; it is tried once more")).toBe(
      "The AI's reading did not pass the checks; it is tried once more.",
    );
    expect(waitingWords("model: timed out after 120s")).toBe("The AI service did not answer in time; it retries automatically.");
    expect(waitingWords("model: HTTP 401: bad key")).toBe("The AI service refused the request (check its key); it retries automatically.");
    expect(waitingWords("weird")).toBe("The AI step stopped with an error; it retries automatically.");
  });

  it("keeps the raw reason in the log", () => {
    const waiting = run({ newVersions: [{ versionId: 40, versionNo: 3, sourceUrl: TERMS, docHash: "abc", status: "captured", waitingReason: "rate limited" }] });
    expect(rawLog(waiting)).toBe("queued by Club operator\nv3 captured: rate limited");
  });
});

describe("following a run", () => {
  const waiting = { versionId: 40, versionNo: 3, sourceUrl: TERMS, docHash: "abc", status: "captured" as const, waitingReason: "" };

  it("polls every 1.5s until the run finishes, then every 5s for 2 minutes while a version waits", () => {
    expect(nextPoll(run({ outcome: "queued" }), 0, null, 1000)).toBe(1500);
    expect(nextPoll(run({ outcome: "running" }), 0, null, GIVE_UP_MS)).toBeNull();
    expect(nextPoll(run(), 0, 5000, 6000)).toBeNull();
    expect(nextPoll(run({ newVersions: [waiting] }), 0, 5000, 6000)).toBe(5000);
    expect(nextPoll(run({ newVersions: [waiting] }), 0, 5000, 5000 + FOLLOW_MS)).toBeNull();
    expect(nextPoll(run({ newVersions: [{ ...waiting, status: "in_review" }] }), 0, 5000, 6000)).toBeNull();
  });
});
