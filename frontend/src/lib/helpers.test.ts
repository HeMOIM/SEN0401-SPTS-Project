import { describe, expect, it } from "vitest";
import { sha256, hashesEqual, splitCitations, formatDate } from "./helpers";
describe("sha256", () => {
  it("hashes UTF-8 text using WebCrypto", async () => {
    expect(await sha256("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
  it("hashes empty text", async () => {
    expect(await sha256("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });
  it("preserves Unicode and whitespace", async () => {
    expect(await sha256("é")).not.toBe(await sha256("e"));
    expect(await sha256("abc\n")).not.toBe(await sha256("abc"));
  });
});
describe("citations", () => {
  it("splits multiple and adjacent references", () => {
    expect(splitCitations("See [v7-c41][v6-c2].")).toEqual([
      { type: "text", text: "See " },
      { type: "citation", id: "v7-c41" },
      { type: "citation", id: "v6-c2" },
      { type: "text", text: "." },
    ]);
  });
  it("leaves other brackets intact", () => {
    expect(splitCitations("[note]")).toEqual([
      { type: "text", text: "[note]" },
    ]);
    expect(splitCitations("")).toEqual([]);
  });
});
describe("hash comparison", () => {
  it("ignores prefixes and case", () => {
    expect(hashesEqual("0X" + "AB".repeat(32), "ab".repeat(32))).toBe(true);
  });
  it("rejects different and malformed hashes", () => {
    expect(hashesEqual("ab".repeat(32), "cd".repeat(32))).toBe(false);
    expect(hashesEqual("", "")).toBe(false);
    expect(hashesEqual("xyz", "XYZ")).toBe(false);
  });
});
describe("UTC dates", () => {
  it("formats a capture date", () => {
    expect(formatDate("2026-10-05T03:00:00Z")).toBe("5 Oct 2026");
  });
  it("formats the UTC block time", () => {
    expect(formatDate("2026-10-05T03:00:00Z", true)).toBe(
      "2026-10-05 03:00:00 UTC",
    );
  });
  it("handles unavailable dates", () => {
    expect(formatDate(null)).toBe("Not available");
    expect(formatDate("bad")).toBe("Not available");
  });
});
