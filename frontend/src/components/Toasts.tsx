import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

interface Toast {
  id: number;
  message: string;
}
type Notify = (message: string) => void;
const ToastContext = createContext<Notify>(() => undefined);

export const useToast = () => useContext(ToastContext);

const LIFETIME = 6000;

/** Confirmation toasts for operator actions, announced politely and dismissible. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const timers = useRef(new Map<number, number>());
  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);
  const notify = useCallback<Notify>(
    (message) => {
      const id = next.current++;
      setToasts((list) => [...list.slice(-2), { id, message }]);
      timers.current.set(id, window.setTimeout(() => dismiss(id), LIFETIME));
    },
    [dismiss],
  );
  useEffect(() => {
    const map = timers.current;
    return () => map.forEach((timer) => window.clearTimeout(timer));
  }, []);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <section className="toasts" aria-label="Notifications">
        <ol aria-live="polite" aria-relevant="additions text">
          {toasts.map((toast) => (
            <li key={toast.id} className="toast">
              <span>{toast.message}</span>
              <button
                type="button"
                className="toast-dismiss"
                aria-label={`Dismiss: ${toast.message}`}
                onClick={() => dismiss(toast.id)}
              >
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </ToastContext.Provider>
  );
}
