import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import { Check } from "./icons";
import { useToast } from "./Toast";

/** How long a Copy button says "Copied" with its drawn check. */
export const COPIED_FOR = 1500;

/**
 * Put text on the clipboard. The Clipboard API needs a secure context; over plain http it falls
 * back to a hidden textarea and execCommand("copy").
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the textarea route */
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  area.style.pointerEvents = "none";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

/**
 * Quiet "Copy" button; says what it copied in a toast, and for 1.5s the button itself swaps to a
 * drawn check and "Copied" (both labels share one grid cell, so its width never changes).
 * `what` completes "Copy the …".
 */
export function CopyButton({ text, what }: { text: string; what: string }) {
  const notify = useToast();
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <Button
      variant="quiet"
      className="ui-copy"
      onPress={async () => {
        const ok = await copyText(text);
        notify(ok ? `Copied the ${what}` : `The ${what} could not be copied. Select it and copy it by hand.`);
        if (!ok) return;
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), COPIED_FOR);
      }}
    >
      <span className="ui-copy-stack">
        <span className="ui-copy-label" data-active={!copied}>
          Copy<span className="sr-only"> the {what}</span>
        </span>
        <span className="ui-copy-label ui-copy-done" data-active={copied} aria-hidden="true">
          <Check size={14} />
          Copied
        </span>
      </span>
    </Button>
  );
}
