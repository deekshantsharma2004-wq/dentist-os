import React, { useEffect, useState } from 'react';
import clsx from 'clsx';

export function cn(...args) {
  return clsx(...args);
}

export function Button({ className, variant = 'primary', size = 'default', ...props }) {
  const variants = {
    primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
    outline: 'border border-input bg-card text-foreground hover:bg-muted',
    ghost: 'text-foreground hover:bg-muted',
    destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
  };
  const sizes = { sm: 'min-h-[44px] px-3 text-xs', default: 'min-h-[44px] px-4 text-sm', lg: 'min-h-[48px] px-6 text-base' };
  return (
    <button
      // Default type=button: a bare <button> inside a <form> submits it.
      // Explicit type="submit" via props still wins (spread comes last).
      type="button"
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export function Card({ className, ...props }) {
  return <div className={cn('rounded-lg border bg-card text-card-foreground shadow-sm', className)} {...props} />;
}

export function CardHeader({ className, ...props }) {
  return <div className={cn('flex flex-col space-y-1.5 p-6', className)} {...props} />;
}

export function CardTitle({ className, ...props }) {
  return <h3 className={cn('font-semibold leading-none tracking-tight', className)} {...props} />;
}

export function CardContent({ className, ...props }) {
  return <div className={cn('p-6 pt-0', className)} {...props} />;
}

const badgeVariants = {
  default: 'bg-muted text-foreground',
  success: 'bg-emerald-100 text-emerald-800',
  warning: 'bg-amber-100 text-amber-800',
  destructive: 'bg-red-100 text-red-800',
  info: 'bg-sky-100 text-sky-800',
  primary: 'bg-primary/10 text-primary'
};

export function statusVariant(s) {
  const m = {
    Confirmed: 'success', Scheduled: 'info', 'In Progress': 'warning', Completed: 'success',
    Cancelled: 'destructive', 'No-Show': 'destructive', Paid: 'success', Pending: 'warning',
    Overdue: 'destructive', Active: 'success', Inactive: 'default', Proposed: 'info',
    Due: 'warning', Sent: 'success', New: 'info', Contacted: 'warning', Converted: 'success',
    Lost: 'destructive', published: 'success', pending: 'warning', responded: 'info',
    Trial: 'warning', Draft: 'default', Low: 'destructive', InStock: 'success',
    'In Production': 'warning', 'Trial Fit': 'info', Delivered: 'success', Remake: 'destructive',
    Approved: 'success', Accepted: 'success', Declined: 'destructive'
  };
  return m[s] || 'default';
}

export function Badge({ className, variant = 'default', ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        badgeVariants[variant] || badgeVariants.default,
        className
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }) {
  return (
    <input
      className={cn(
        'flex min-h-[48px] w-full rounded-md border border-input bg-card px-3 py-2 text-base md:text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
      {...props}
    />
  );
}

export function Textarea({ className, rows = 4, ...props }) {
  return (
    <textarea
      rows={rows}
      className={cn(
        'flex w-full rounded-md border border-input bg-card px-3 py-2 text-base md:text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }) {
  return (
    <select
      className={cn(
        'flex min-h-[48px] w-full rounded-md border border-input bg-card px-3 py-2 text-base md:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Modal({ open, onClose, title, children, footer }) {
  const panelRef = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') { onClose(); return; }
      // Focus trap: Tab cycles inside the dialog, never into the page behind.
      if (e.key !== 'Tab' || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    // Move focus into the dialog for keyboard/screen-reader users.
    const t = setTimeout(() => {
      const first = panelRef.current && panelRef.current.querySelector('input, select, textarea, button');
      if (first) first.focus();
    }, 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
      // Return focus to whatever opened the dialog.
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') previouslyFocused.focus();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 print:static print:bg-transparent print:p-0 print:overflow-visible"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-lg bg-card p-4 sm:p-6 shadow-xl print:max-h-none print:overflow-visible print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button type="button" onClick={onClose} className="flex min-h-[44px] min-w-[44px] items-center justify-center text-muted-foreground hover:text-foreground print:hidden" aria-label="Close">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {children}
        {footer && <div className="mt-6 flex justify-end gap-2 print:hidden">{footer}</div>}
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, sub, icon: Icon }) {
  return (
    <Card className="p-6">
      <div className="flex items-center justify-between">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-semibold">{value}</p>
          {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
        </div>
        {Icon && (
          <div className="rounded-full bg-primary/10 p-3">
            <Icon className="h-6 w-6 text-primary" />
          </div>
        )}
      </div>
    </Card>
  );
}

export function Avatar({ name, className }) {
  const initials = (name || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <div
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary',
        className
      )}
    >
      {initials}
    </div>
  );
}

export function StarRating({ value = 0, onChange, className }) {
  return (
    <div className={cn('flex gap-1', className)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          disabled={!onChange}
          onClick={() => onChange && onChange(i)}
          className={onChange ? 'cursor-pointer transition-transform hover:scale-110' : 'cursor-default'}
          aria-label={`${i} star${i > 1 ? 's' : ''}`}
        >
          <svg
            viewBox="0 0 24 24"
            className={cn('h-5 w-5', i <= value ? 'fill-amber-400 text-amber-400' : 'fill-muted text-muted')}
          >
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ title = 'Nothing here yet', subtitle, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-10 text-center">
      <p className="font-medium">{title}</p>
      {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Skeleton placeholder shaped like the content that is loading. */
export function LoadingSkeleton({ rows = 3, className = '' }) {
  return (
    <div className={cn('animate-pulse space-y-3 py-4', className)} role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-16 rounded-lg bg-muted" />
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

/** Plain-language error with a specific retry action. Input/data stays safe. */
export function ErrorState({ title = 'Something went wrong', message, onRetry, retryLabel = 'Try again' }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-red-50 p-10 text-center" role="alert">
      <p className="font-medium text-red-700">{title}</p>
      <p className="mt-1 text-sm text-red-600">{message || 'We could not load this. Your saved data is safe.'}</p>
      {onRetry && (
        <Button variant="outline" className="mt-4 min-h-[44px]" onClick={onRetry}>{retryLabel}</Button>
      )}
    </div>
  );
}

/** Calm offline banner — cached content keeps working, never a full-screen error. */
export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-sm text-amber-800" role="status">
      You are offline. Showing saved content — changes will sync when you are back.
    </div>
  );
}

/** Toast state helper: const { toast, showToast, toastEl } = useToast(); render toastEl once. */
export function useToast() {
  const [toast, setToast] = useState('');
  const showToast = (msg) => { setToast(''); requestAnimationFrame(() => setToast(msg)); };
  const toastEl = <SuccessToast message={toast} onClose={() => setToast('')} />;
  return { toast, showToast, toastEl };
}

/** Confirm dialog (replaces window.confirm). onConfirm runs the action. */
export function ConfirmModal({ open, onClose, title = 'Are you sure?', message, confirmLabel = 'Delete', onConfirm, busy }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={(
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="destructive" onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</Button>
        </>
      )}
    >
      <p className="text-sm text-muted-foreground">{message}</p>
    </Modal>
  );
}

/**
 * Client-side pagination for long lists (big-rounds 2026-11-30).
 * const pg = usePagination(rows, 10); render pg.pageItems + <Pagination {...pg} />
 * Page auto-clamps when the list shrinks (filter/search/delete).
 */
export function usePagination(items, pageSize = 10) {
  const [page, setPage] = useState(1);
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  useEffect(() => { if (page !== safePage) setPage(safePage); }, [page, safePage]);
  const start = (safePage - 1) * pageSize;
  return {
    page: safePage, setPage, pageCount, total, pageSize,
    pageItems: items.slice(start, start + pageSize),
    rangeStart: total === 0 ? 0 : start + 1,
    rangeEnd: Math.min(total, start + pageSize)
  };
}

export function Pagination({ page, setPage, pageCount, total, rangeStart, rangeEnd }) {
  if (total === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
      <p className="text-xs text-muted-foreground">Showing {rangeStart}–{rangeEnd} of {total}</p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <span className="text-xs font-medium text-muted-foreground">Page {page} of {pageCount}</span>
        <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}

/** Small success confirmation toast. Auto-dismisses. */
export function SuccessToast({ message, onClose }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => onClose && onClose(), 4000);
    return () => clearTimeout(t);
  }, [message, onClose]);
  if (!message) return null;
  return (
    <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-emerald-600 px-5 py-3 text-sm font-medium text-white shadow-lg" role="status">
      {message}
    </div>
  );
}
