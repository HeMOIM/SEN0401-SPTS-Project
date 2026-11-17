/** Pure keyboard helpers shared by search results and the review queue. */
export interface KeyLike {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

/** Move an index by delta, clamped to [min, length - 1]. min = -1 means "back to the input". */
export function moveIndex(
  current: number,
  delta: number,
  length: number,
  min = 0,
): number {
  if (length <= 0) return min;
  return Math.min(length - 1, Math.max(min, current + delta));
}

export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown; type?: unknown };
  if (el.isContentEditable === true) return true;
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  // Buttons and choices do not take typed characters.
  return !["button", "submit", "reset", "checkbox", "radio", "file"].includes(
    String(el.type || "text").toLowerCase(),
  );
}

export type QueueCommand = "next" | "previous" | "approve" | "reject" | "correct";

/** Review queue shortcuts: J/K or arrows move, A approve, R reject, C correct. */
export function queueCommand(event: KeyLike): QueueCommand | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  switch (event.key) {
    case "j":
    case "J":
    case "ArrowDown":
      return "next";
    case "k":
    case "K":
    case "ArrowUp":
      return "previous";
    case "a":
    case "A":
      return "approve";
    case "r":
    case "R":
      return "reject";
    case "c":
    case "C":
      return "correct";
    default:
      return null;
  }
}

/** "/" focuses the page's search or question field unless the person is already typing. */
export function isSlashShortcut(event: KeyLike & { target?: unknown }): boolean {
  return (
    event.key === "/" &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !isEditableTarget(event.target)
  );
}
