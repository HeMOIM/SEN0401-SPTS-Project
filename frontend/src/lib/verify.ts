/** Verify page helpers: hash groups, group-by-group comparison, chain and address wording. Pure. */
import { normaliseHash } from "./helpers";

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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Block time (seconds) as "17 Nov 2026, 16:28 UTC" (with seconds when `seconds` is set). */
export function blockTimeWords(blockTime: bigint, seconds = false): string {
  const d = new Date(Number(blockTime) * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${seconds ? `:${pad(d.getUTCSeconds())}` : ""}`;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${time} UTC`;
}
