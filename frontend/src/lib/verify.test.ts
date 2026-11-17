import { describe, expect, it } from "vitest";
import { blockTimeWords, chainName, hashGroups, sameGroups, shortHex } from "./verify";

const A = "fae2449a88bd8bee495047dc9590d47474f7c565e8dd11fa930cf87859de133a";

describe("verify helpers", () => {
  it("splits a fingerprint into 8 groups of 8, with or without 0x", () => {
    expect(hashGroups(A)).toHaveLength(8);
    expect(hashGroups(`0x${A.toUpperCase()}`)[0]).toBe("fae2449a");
    expect(hashGroups(A).join("")).toBe(A);
  });

  it("compares group by group", () => {
    const changed = `${A.slice(0, 20)}0${A.slice(21)}`;
    expect(sameGroups(A, A)).toEqual(Array(8).fill(true));
    expect(sameGroups(A, changed)).toEqual([true, true, false, true, true, true, true, true]);
    expect(sameGroups(A, "")).toEqual(Array(8).fill(false));
  });

  it("names the chain and shortens addresses", () => {
    expect(chainName(11155111)).toBe("Ethereum (Sepolia)");
    expect(chainName(31337)).toBe("Ethereum (local test chain)");
    expect(chainName(5)).toBe("Ethereum (chain 5)");
    expect(shortHex("0xDF3D0f6b3e4F1C3D9C4a0D1E2b3F4a5B6c7DD930")).toBe("0xDF3D…D930");
    expect(shortHex("0x1234")).toBe("0x1234");
  });

  it("writes block time in UTC words", () => {
    expect(blockTimeWords(1794933888n)).toBe("17 Nov 2026, 16:44 UTC");
    expect(blockTimeWords(1794933888n, true)).toBe("17 Nov 2026, 16:44:48 UTC");
  });
});
