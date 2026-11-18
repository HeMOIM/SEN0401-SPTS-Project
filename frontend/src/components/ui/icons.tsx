/**
 * The few glyphs the app draws itself (DESIGN.md: no icon library): chevron, check, close,
 * external arrow, plus the indeterminate bar. 1.5px strokes, square caps, currentColor.
 */
interface GlyphProps {
  className?: string;
  size?: number;
}

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "square" as const,
  strokeLinejoin: "miter" as const,
};

export function Chevron({
  direction = "down",
  className,
  size = 16,
}: GlyphProps & { direction?: "down" | "up" | "left" | "right" }) {
  const d = {
    down: "M4.5 6.5 8 10l3.5-3.5",
    up: "M4.5 9.5 8 6l3.5 3.5",
    left: "M9.5 4.5 6 8l3.5 3.5",
    right: "M6.5 4.5 10 8l-3.5 3.5",
  }[direction];
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} {...stroke} />
    </svg>
  );
}

/** The check mark; its one stroke has pathLength 1 so it can be drawn (see `draw` in motion.css). */
export function Check({ className, size = 16 }: GlyphProps) {
  return (
    <svg
      className={className ? `ui-check-glyph ${className}` : "ui-check-glyph"}
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" pathLength={1} {...stroke} />
    </svg>
  );
}

export function Close({ className, size = 16 }: GlyphProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" {...stroke} />
    </svg>
  );
}

export function ExternalArrow({ className, size = 14 }: GlyphProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5.5 3.5h7v7M12.5 3.5l-8.5 8.5" {...stroke} />
    </svg>
  );
}

export function Bar({ className, size = 16 }: GlyphProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 8h8" {...stroke} strokeWidth={2} />
    </svg>
  );
}
