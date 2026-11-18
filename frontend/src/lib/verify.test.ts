import { describe, expect, it } from "vitest";
import {
  anchorNote,
  blockTimeWords,
  chainName,
  explorerUrl,
  hashGroups,
  isLocalChain,
  sameGroups,
  shortHex,
  versionOptionLabel,
} from "./verify";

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

  it("links Etherscan on Sepolia, never on a local test chain", () => {
    const tx = "0xecff00000000000000000000000000000000000000000000000000000000001c5b";
    const address = "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9";
    const sepolia = { chainId: 11155111, etherscanBaseUrl: "https://sepolia.etherscan.io" };
    expect(explorerUrl(sepolia, "tx", tx)).toBe(`https://sepolia.etherscan.io/tx/${tx}`);
    expect(explorerUrl({ ...sepolia, etherscanBaseUrl: "https://sepolia.etherscan.io/" }, "address", address)).toBe(
      `https://sepolia.etherscan.io/address/${address}`,
    );
    // Hardhat: the demo config still carries a Sepolia explorer URL, which cannot know the chain
    expect(explorerUrl({ ...sepolia, chainId: 31337 }, "tx", tx)).toBeNull();
    expect(explorerUrl({ ...sepolia, chainId: 31337 }, "address", address)).toBeNull();
    expect(explorerUrl({ chainId: 11155111, etherscanBaseUrl: "" }, "tx", tx)).toBeNull();
    expect(isLocalChain(31337)).toBe(true);
    expect(isLocalChain(11155111)).toBe(false);
  });

  it("labels versions that are not anchored yet before anyone submits", () => {
    const at = "2026-11-10T03:00:00Z";
    expect(versionOptionLabel({ versionNo: 2, capturedAt: "2026-02-01T03:00:00Z", status: "anchored", anchorTx: "0xab" })).toBe(
      "1\u00a0Feb\u00a02026 (v2)",
    );
    expect(versionOptionLabel({ versionNo: 3, capturedAt: at, status: "published", anchorTx: null })).toBe(
      "10\u00a0Nov\u00a02026 (v3) (not anchored yet)",
    );
    expect(versionOptionLabel({ versionNo: 3, capturedAt: at, status: "anchor_pending" }, "Terms of service")).toBe(
      "10\u00a0Nov\u00a02026 (v3), Terms of service (not anchored yet)",
    );
    expect(anchorNote({ status: "anchored", anchorTx: "0xab" })).toBeNull();
    expect(anchorNote({ status: "published" })).toBe(
      "This version is published but its fingerprint is not on Ethereum yet, so it cannot be verified. Anchoring usually takes a few minutes.",
    );
    expect(anchorNote({ status: "anchoring" })).toMatch(/^This version is published/);
    expect(anchorNote({ status: "anchor_pending", anchorTx: null })).toBe(
      "Anchor pending: the last attempt failed and will be retried.",
    );
  });
});
