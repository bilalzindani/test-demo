import { cn } from './ui';

export function Logo({ className, dark }: { className?: string; dark?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold tracking-tight', className)}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <rect width="32" height="32" rx="8" fill={dark ? '#fafaf9' : '#1c1917'} />
        <path d="M9 9h5v5H9zM18 9h5v5h-5zM9 18h5v5H9z" fill={dark ? '#1c1917' : '#fafaf9'} />
        <circle cx="20.5" cy="20.5" r="2.5" fill="#ea580c" />
      </svg>
      <span className={cn('text-lg', dark ? 'text-white' : 'text-stone-900')}>TableFlow</span>
    </span>
  );
}
