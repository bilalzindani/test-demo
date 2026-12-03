import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { LoaderCircle, X } from 'lucide-react';

export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/** Fired after a modal opens so floating layers (toasts) can re-enter the top layer above it. */
export const TOP_LAYER_RAISE = 'tableflow:top-layer-raise';

// ── Button ─────────────────────────────────────────────────────────────────────

const variants = {
  brand: 'bg-brand text-brand-ink hover:brightness-110 active:brightness-95 shadow-sm',
  dark: 'bg-stone-900 text-white hover:bg-stone-800 active:bg-stone-950 shadow-sm',
  outline: 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-50 active:bg-stone-100',
  soft: 'bg-stone-100 text-stone-800 hover:bg-stone-200 active:bg-stone-300',
  ghost: 'text-stone-700 hover:bg-stone-100 active:bg-stone-200',
  danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 shadow-sm',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 active:bg-emerald-800 shadow-sm',
} as const;

const sizes = {
  sm: 'h-8 px-3 text-sm gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-5 text-base gap-2 rounded-xl',
  xl: 'h-14 px-6 text-base gap-2.5 rounded-2xl',
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
  block?: boolean;
}

export function Button({
  variant = 'dark',
  size = 'md',
  loading,
  block,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition select-none disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-10 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-40',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

// ── Display ────────────────────────────────────────────────────────────────────

const tones = {
  neutral: 'bg-stone-100 text-stone-700 ring-stone-200',
  brand: 'bg-brand/10 text-brand ring-brand/20',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
  dark: 'bg-stone-900 text-white ring-stone-900',
} as const;
export type Tone = keyof typeof tones;

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-stone-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <span role="status" className={cn('inline-flex items-center gap-2 text-stone-500', className)}>
      <LoaderCircle className="size-5 animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function PageSpinner() {
  return (
    <div className="grid min-h-[50dvh] place-items-center">
      <Spinner />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-stone-200/70', className)} />;
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && (
        <div className="mb-1 grid size-12 place-items-center rounded-full bg-stone-100 text-stone-500">
          {icon}
        </div>
      )}
      <p className="font-medium text-stone-900">{title}</p>
      {children && <div className="max-w-sm text-sm text-stone-500">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ErrorNotice({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-red-700">{message}</p>
      {onRetry && (
        <Button size="sm" variant="outline" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

// ── Overlays ───────────────────────────────────────────────────────────────────

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg' | 'xl';
  /** Guest app: slides up from the bottom on phones. Staff screens: centred modal. */
  bottom?: boolean;
  dark?: boolean;
}

/**
 * Modal built on the native <dialog>: focus trapping, Escape and inertness of the page come from the browser.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  bottom = true,
  dark,
}: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Keep toasts above the dialog just opened (both live in the top layer; last shown wins).
      document.dispatchEvent(new Event(TOP_LAYER_RAISE));
    }
    if (!open && d.open) d.close();
  }, [open]);

  const width = { md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' }[size];
  return (
    <dialog
      ref={ref}
      aria-labelledby={title ? titleId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn(
        'max-h-[92dvh] w-full max-w-none overflow-hidden p-0 shadow-2xl backdrop:bg-stone-950/50 backdrop:backdrop-blur-[2px] open:animate-slide-up',
        dark ? 'bg-zinc-900 text-zinc-100' : 'bg-white text-stone-900',
        bottom
          ? 'mx-0 mt-auto mb-0 rounded-t-3xl sm:m-auto sm:rounded-3xl'
          : 'm-auto rounded-3xl max-sm:w-[calc(100%-1.5rem)]',
        width,
      )}
    >
      {open && (
        <div className="flex max-h-[92dvh] flex-col">
          {(title || description) && (
            <div
              className={cn(
                'flex items-start gap-3 border-b px-5 pt-5 pb-4',
                dark ? 'border-zinc-800' : 'border-stone-100',
              )}
            >
              <div className="min-w-0 flex-1">
                {title && (
                  <h2 id={titleId} className="text-lg leading-tight font-semibold">
                    {title}
                  </h2>
                )}
                {description && (
                  <div className={cn('mt-1 text-sm', dark ? 'text-zinc-400' : 'text-stone-500')}>
                    {description}
                  </div>
                )}
              </div>
              <IconButton
                label="Close"
                onClick={onClose}
                className={cn('-mt-1 -mr-2', dark && 'text-zinc-400 hover:bg-zinc-800 hover:text-white')}
              >
                <X className="size-5" />
              </IconButton>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
          {footer && (
            <div
              className={cn('safe-bottom border-t px-5 pt-3', dark ? 'border-zinc-800' : 'border-stone-100')}
            >
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

// ── Forms ──────────────────────────────────────────────────────────────────────

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-stone-700">
        {label}
      </label>
      {children(id)}
      {error ? (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-stone-500">{hint}</p>
      )}
    </div>
  );
}

/** Controls fill their container unless the caller sets a width (a later `w-*` would otherwise lose to `w-full`). */
const width = (className?: string) => (className && /(^|\s)w-/.test(className) ? '' : 'w-full');
const control =
  'rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 shadow-[inset_0_1px_1px_rgba(0,0,0,0.03)] transition placeholder:text-stone-400 focus:border-stone-900 focus:ring-2 focus:ring-stone-900/10 focus:outline-none disabled:bg-stone-50 disabled:text-stone-500 aria-[invalid=true]:border-red-400';

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, width(className), 'h-10', className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, width(className), 'min-h-20 py-2', className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(control, width(className), 'h-10 pr-8', className)} {...rest}>
      {children}
    </select>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50',
        checked ? 'bg-emerald-600' : 'bg-stone-300',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform',
          checked && 'translate-x-5',
        )}
      />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  dark,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
  dark?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      className={cn('inline-flex rounded-xl p-1', dark ? 'bg-zinc-800' : 'bg-stone-100', className)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-sm font-medium transition',
            value === o.value
              ? dark
                ? 'bg-zinc-100 text-zinc-900'
                : 'bg-white text-stone-900 shadow-sm'
              : dark
                ? 'text-zinc-400 hover:text-white'
                : 'text-stone-500 hover:text-stone-900',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 50,
  label,
  size = 'md',
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label: string;
  size?: 'sm' | 'md';
}) {
  const btn = cn(
    'grid place-items-center rounded-full border border-stone-300 bg-white font-medium text-stone-800 transition hover:bg-stone-50 disabled:opacity-40',
    size === 'sm' ? 'size-7 text-sm' : 'size-10 text-lg',
  );
  return (
    <div className="inline-flex items-center gap-2" role="group" aria-label={label}>
      <button
        type="button"
        className={btn}
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label={`Fewer ${label}`}
      >
        −
      </button>
      <span
        className={cn('tabular min-w-6 text-center font-semibold', size === 'sm' ? 'text-sm' : 'text-base')}
        aria-live="polite"
      >
        {value}
      </span>
      <button
        type="button"
        className={btn}
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label={`More ${label}`}
      >
        +
      </button>
    </div>
  );
}
