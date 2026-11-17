export type SealKind = "match" | "mismatch" | "unanchored" | "anchored" | "pending";

/**
 * The notary seal: a circular stamp. Filled for proof (anchored / match), redline for a mismatch,
 * a dashed outline when there is nothing on chain yet. Always paired with text by the caller.
 */
export function Seal({
  kind,
  size = 56,
  className = "",
}: {
  kind: SealKind;
  size?: number;
  className?: string;
}) {
  const filled = kind === "match" || kind === "anchored" || kind === "mismatch";
  return (
    <svg
      className={`seal seal-${kind} ${className}`}
      viewBox="0 0 56 56"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      {filled ? (
        <>
          <circle className="seal-disc" cx="28" cy="28" r="27" />
          <circle className="seal-ring" cx="28" cy="28" r="22.5" />
        </>
      ) : (
        <circle className="seal-outline" cx="28" cy="28" r="26" />
      )}
      {kind === "mismatch" ? (
        <path className="seal-glyph" d="M20.5 20.5l15 15M35.5 20.5l-15 15" />
      ) : kind === "match" || kind === "anchored" ? (
        <path className="seal-glyph" d="M18.5 28.5l6.5 6.5 12.5-14" />
      ) : (
        <path className="seal-glyph" d="M19 28h18" />
      )}
    </svg>
  );
}
