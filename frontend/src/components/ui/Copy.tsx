import { Button } from "./Button";
import { useToast } from "./Toast";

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

/** Quiet "Copy" button; says what it copied in a toast. `what` completes "Copy the …". */
export function CopyButton({ text, what }: { text: string; what: string }) {
  const notify = useToast();
  return (
    <Button
      variant="quiet"
      className="ui-copy"
      onPress={async () => {
        const ok = await copyText(text);
        notify(ok ? `Copied the ${what}` : `The ${what} could not be copied. Select it and copy it by hand.`);
      }}
    >
      Copy<span className="sr-only"> the {what}</span>
    </Button>
  );
}
