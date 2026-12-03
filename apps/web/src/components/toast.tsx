import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { cn, TOP_LAYER_RAISE } from './ui';

type Kind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: Kind;
  message: string;
}
interface ToastApi {
  success: (m: string) => void;
  error: (m: string) => void;
  info: (m: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((kind: Kind, message: string) => {
    const id = ++seq;
    setItems((xs) => [...xs.slice(-1), { id, kind, message }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);
  const api = useMemo<ToastApi>(
    () => ({
      success: (m) => push('success', m),
      error: (m) => push('error', m),
      info: (m) => push('info', m),
    }),
    [push],
  );

  // Toasts live in the browser's top layer (popover) so they show above open modal dialogs too.
  // Re-showing on every change moves them above any dialog opened since.
  const layer = useRef<HTMLDivElement>(null);
  const hasItems = items.length > 0;
  const raise = useCallback((show: boolean) => {
    const el = layer.current;
    if (!el || typeof el.showPopover !== 'function') return;
    try {
      if (el.matches(':popover-open')) el.hidePopover();
      if (show) el.showPopover();
    } catch {
      /* popover unsupported: falls back to a fixed element */
    }
  }, []);
  useLayoutEffect(() => raise(hasItems), [items, hasItems, raise]);
  useEffect(() => {
    if (!hasItems) return;
    const onRaise = () => raise(true);
    document.addEventListener(TOP_LAYER_RAISE, onRaise);
    return () => document.removeEventListener(TOP_LAYER_RAISE, onRaise);
  }, [hasItems, raise]);

  return (
    <ToastContext value={api}>
      {children}
      <div
        ref={layer}
        popover="manual"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-3 bottom-auto z-[100] m-0 flex h-auto w-full flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-0 px-3"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex max-w-md animate-fade-in items-start gap-2 rounded-2xl px-4 py-3 text-sm shadow-lg ring-1',
              t.kind === 'error'
                ? 'bg-red-600 text-white ring-red-700'
                : 'bg-stone-900 text-white ring-stone-800',
            )}
          >
            {t.kind === 'success' ? (
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-400" />
            ) : t.kind === 'error' ? (
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
            ) : (
              <Info className="mt-0.5 size-4 shrink-0 text-sky-300" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
