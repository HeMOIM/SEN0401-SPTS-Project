/** Verify page helpers: hash groups, group-by-group comparison, chain and address wording. Pure. */
import { formatDate, normaliseHash } from "./helpers";

/** A 64-hex fingerprint as 8 groups of 8 characters (shorter or malformed input gives fewer). */
export function hashGroups(hash: string): string[] {
  const hex = normaliseHash(hash);
  return Array.from({ length: Math.ceil(hex.length / 8) }, (_, i) => hex.slice(i * 8, i * 8 + 8));
}

/** For each group of `computed`, whether the same group of `recorded` is identical. */
export function sameGroups(computed: string, recorded: string): boolean[] {
  const right = hashGroups(recorded);
  return hashGroups(computed).map((group, i) => group === right[i]);
}

/** "Ethereum (Sepolia)" for the chain the contract lives on. */
export function chainName(chainId: number | undefined): string {
  switch (chainId) {
    case 1:
      return "Ethereum";
    case 11155111:
      return "Ethereum (Sepolia)";
    case 31337:
    case 1337:
      return "Ethereum (local test chain)";
    default:
      return chainId ? `Ethereum (chain ${chainId})` : "Ethereum";
  }
}

/** "0xDF3D…D930": the first 4 and last 4 hex digits of an address or transaction hash. */
export function shortHex(value: string): string {
  const body = value.replace(/^0x/i, "");
  return body.length > 10 ? `0x${body.slice(0, 4)}…${body.slice(-4)}` : value;
}

/** Chain ids of local development chains (Hardhat, Ganache): no block explorer can show them. */
const LOCAL_CHAINS = new Set([31337, 1337]);

export const isLocalChain = (chainId: number | undefined) => chainId !== undefined && LOCAL_CHAINS.has(chainId);

/**
 * The block-explorer page for a contract address or transaction, or null when there is none to
 * link: a local test chain (Etherscan cannot know it) or no explorer configured.
 */
export function explorerUrl(
  config: { chainId: number; etherscanBaseUrl: string },
  kind: "address" | "tx",
  value: string,
): string | null {
  if (isLocalChain(config.chainId) || !config.etherscanBaseUrl || !value) return null;
  return `${config.etherscanBaseUrl.replace(/\/$/, "")}/${kind}/${value}`;
}

/** Anchored: the fingerprint is on chain (the same rule as the trail's proof mark). */
const isAnchored = (version: { status: string; anchorTx?: string | null }) =>
  Boolean(version.anchorTx) && version.status !== "anchor_pending" && version.status !== "anchoring";

/** A published version as the Verify page lists it; unanchored ones say so before anyone submits. */
export function versionOptionLabel(
  version: { versionNo: number; capturedAt: string; status: string; anchorTx?: string | null },
  documentName?: string,
): string {
  const date = formatDate(version.capturedAt);
  return `${date} (v${version.versionNo})${documentName ? `, ${documentName}` : ""}${isAnchored(version) ? "" : " (not anchored yet)"}`;
}

/** Why a published version cannot be verified yet (null when it is anchored). */
export function anchorNote(version: { status: string; anchorTx?: string | null }): string | null {
  if (isAnchored(version)) return null;
  if (version.status === "anchor_pending") return "Anchor pending: the last attempt failed and will be retried.";
  return "This version is published but its fingerprint is not on Ethereum yet, so it cannot be verified. Anchoring usually takes a few minutes.";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Block time (seconds) as "17 Nov 2026, 16:28 UTC" (with seconds when `seconds` is set). */
export function blockTimeWords(blockTime: bigint, seconds = false): string {
  const d = new Date(Number(blockTime) * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${seconds ? `:${pad(d.getUTCSeconds())}` : ""}`;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${time} UTC`;
}
