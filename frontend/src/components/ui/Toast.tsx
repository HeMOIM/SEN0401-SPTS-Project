import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Close } from "./icons";

interface ToastItem {
  id: number;
  message: string;
}
type Notify = (message: string) => void;
const ToastContext = createContext<Notify>(() => undefined);

/** `const notify = useToast(); notify("Published Telegram version 2")` */
export const useToast = () => useContext(ToastContext);

export const TOAST_LIFETIME = 4000;

/**
 * Toast region, bottom-left: ink background, white text, 4s, announced politely. A toast pauses
 * while it is hovered or holds focus, and has its own dismiss button.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const timers = useRef(new Map<number, number>());
  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);
  const arm = useCallback(
    (id: number) => {
      window.clearTimeout(timers.current.get(id));
      timers.current.set(
        id,
        window.setTimeout(() => dismiss(id), TOAST_LIFETIME),
      );
    },
    [dismiss],
  );
  const hold = useCallback((id: number) => window.clearTimeout(timers.current.get(id)), []);
  const notify = useCallback<Notify>(
    (message) => {
      const id = next.current++;
      setToasts((list) => [...list.slice(-2), { id, message }]);
      arm(id);
    },
    [arm],
  );
  useEffect(() => {
    const map = timers.current;
    return () => map.forEach((timer) => window.clearTimeout(timer));
  }, []);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <ToastRegion toasts={toasts} onDismiss={dismiss} onHold={hold} onRelease={arm} />
    </ToastContext.Provider>
  );
}

export function ToastRegion({
  toasts,
  onDismiss,
  onHold,
  onRelease,
  preview = false,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
  onHold?: (id: number) => void;
  onRelease?: (id: number) => void;
  /** Gallery only: draw the toast in place instead of fixed bottom-left. */
  preview?: boolean;
}) {
  return (
    <section className={preview ? "ui-toasts ui-toasts--preview" : "ui-toasts"} aria-label="Notifications">
      <ol aria-live="polite" aria-relevant="additions text">
        {toasts.map((toast) => (
          <li
            key={toast.id}
            className="ui-toast"
            onMouseEnter={() => onHold?.(toast.id)}
            onMouseLeave={() => onRelease?.(toast.id)}
            onFocus={() => onHold?.(toast.id)}
            onBlur={() => onRelease?.(toast.id)}
          >
            <span className="ui-toast-text">{toast.message}</span>
            <button
              type="button"
              className="ui-toast-dismiss"
              aria-label={`Dismiss: ${toast.message}`}
              onClick={() => onDismiss(toast.id)}
            >
              <Close />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
