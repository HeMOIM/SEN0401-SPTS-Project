import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sha256Bytes } from "./sha256";
import {
  documentName,
  firstDifference,
  formatDate,
  versionDate,
  hashesEqual,
  sha256,
  shortUrl,
  splitCitations,
} from "./helpers";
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

describe("sha256 without crypto.subtle (plain http, insecure context)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
  const node = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
  // 1000 characters mixing ASCII, accents, CJK, emoji (surrogate pairs) and newlines.
  const alphabet = [..."aé中🙂\n Ωß"];
  const unicode = Array.from({ length: 1000 }, (_, i) => alphabet[i % alphabet.length]).join("");

  it("hashes '' and 'abc' to the standard digests", () => {
    const encode = (text: string) => new TextEncoder().encode(text);
    expect(hex(sha256Bytes(encode("")))).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(hex(sha256Bytes(encode("abc")))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("matches node:crypto on a 1000-character Unicode string and around block boundaries", () => {
    expect([...unicode]).toHaveLength(1000);
    expect(hex(sha256Bytes(new TextEncoder().encode(unicode)))).toBe(node(unicode));
    for (const length of [55, 56, 63, 64, 65, 119, 120, 128])
      expect(hex(sha256Bytes(new TextEncoder().encode("x".repeat(length))))).toBe(node("x".repeat(length)));
  });

  it("is what the helper uses when crypto.subtle is missing", async () => {
    vi.stubGlobal("crypto", {});
    expect(globalThis.crypto.subtle).toBeUndefined();
    expect(await sha256(unicode)).toBe(node(unicode));
    expect(await sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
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
  it("splits a comma-separated citation group into one part per id", () => {
    expect(splitCitations("90 to 180 days [v6-c41, v7-c42].")).toEqual([
      { type: "text", text: "90 to 180 days " },
      { type: "citation", id: "v6-c41" },
      { type: "citation", id: "v7-c42" },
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
describe("first differing character", () => {
  it("returns -1 for equal hashes and the index otherwise", () => {
    expect(firstDifference("0x" + "ab".repeat(32), "AB".repeat(32))).toBe(-1);
    expect(firstDifference("ab".repeat(32), "ab" + "cd".repeat(31))).toBe(2);
    expect(firstDifference("abc", "abcd")).toBe(3);
  });
});
describe("document names", () => {
  it("names policy documents without meta strings", () => {
    expect(documentName("https://chatterbox.example/privacy")).toBe("Privacy policy");
    expect(documentName("https://chatterbox.example/terms")).toBe("Terms of service");
    expect(documentName("https://telegram.org/tos")).toBe("Terms of service");
    expect(documentName("https://www.spotify.com/us/legal/end-user-agreement/")).toBe("Terms of service");
    expect(documentName("https://www.youtube.com/static?template=terms&hl=en")).toBe("Terms of service");
    expect(documentName("https://x.example/legal/cookies")).toBe("cookies");
    expect(documentName("https://privacycenter.instagram.com/policy")).toBe("Privacy policy");
    expect(documentName("https://help.instagram.com/581066165581870")).toBe("help.instagram.com");
    expect(shortUrl("https://www.chatterbox.example/privacy/")).toBe(
      "chatterbox.example/privacy",
    );
  });
});
describe("UTC dates", () => {
  it("formats a capture date", () => {
    expect(formatDate("2026-10-05T03:00:00Z")).toBe("5\u00a0Oct\u00a02026");
    expect(versionDate("2026-10-05T03:00:00Z", 7)).toBe("5\u00a0Oct\u00a02026\u00a0(v7)");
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
