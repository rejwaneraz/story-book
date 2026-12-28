import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, X } from 'lucide-react';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react';
import { here, kept } from '../../app/kept';
import { useApp } from '../../app/context';
import { cn } from '../../utils/cn';

type Variant = 'gold' | 'ghost' | 'soft' | 'danger';
const variants: Record<Variant, string> = {
  gold: 'bg-gold text-ongold hover:bg-gold-light font-semibold',
  soft: 'bg-elevated text-ink hover:brightness-110',
  ghost: 'text-accent hover:bg-elevated',
  danger: 'text-danger border border-danger/40 hover:bg-danger/10',
};

export function Button({ variant = 'soft', className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" {...props} className={cn('inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm transition', variants[variant], className)} />;
}

export function IconButton({ label, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...props} className={cn('inline-grid size-11 shrink-0 place-items-center rounded-full transition hover:bg-gold/10', className)} />;
}

export function Screen({ title, action, back, children, wide }: { title?: ReactNode; action?: ReactNode; back?: boolean; children: ReactNode; wide?: boolean }) {
  const app = useApp();
  const box = useRef<HTMLDivElement>(null);
  const [key] = useState(() => `${here()}y${app.route.name}`);
  useEffect(() => {
    const y = kept.get(key);
    if (!y) return;
    // Lists load asynchronously, so try a few times.
    const timers = [0, 100, 300].map((ms) => setTimeout(() => box.current && (box.current.scrollTop = y), ms));
    return () => timers.forEach(clearTimeout);
  }, [key]);
  return (
    <div ref={box} onScroll={(e) => kept.set(key, e.currentTarget.scrollTop)} className="h-full overflow-y-auto overflow-x-hidden">
      <div className={cn('mx-auto w-full px-5 pb-10 safe-top md:px-10', wide ? 'max-w-6xl' : 'max-w-2xl')}>
        {(title || back) && (
          <header className="flex min-h-16 items-center gap-2 pt-3">
            {back && (
              <IconButton label={app.t('Back', 'পেছনে')} onClick={app.back} className="-ml-2">
                <ArrowLeft size={20} />
              </IconButton>
            )}
            <h1 className="min-w-0 flex-1 font-display text-2xl">{title}</h1>
            {action}
          </header>
        )}
        {children}
      </div>
    </div>
  );
}

const sheets: (() => void)[] = [];
// The Android app calls this on hardware Back.
(globalThis as any).snBack = () => (sheets.length ? (sheets[sheets.length - 1](), true) : false);

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose(): void; title: string; children: ReactNode }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    if ((window as any).SN) {
      const shut = () => close.current();
      sheets.push(shut);
      return () => void sheets.splice(sheets.indexOf(shut), 1);
    }
    // Android Back closes the sheet (not the screen) where CloseWatcher exists; it covers Escape too.
    const Watcher = (window as any).CloseWatcher;
    if (Watcher) {
      const watcher = new Watcher();
      watcher.onclose = () => close.current();
      return () => watcher.destroy();
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 md:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="safe-bottom flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-3xl bg-surface text-ink shadow-2xl md:rounded-3xl"
            initial={{ y: 60 }}
            animate={{ y: 0 }}
            exit={{ y: 60 }}
            transition={{ type: 'spring', damping: 32, stiffness: 340 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between py-2 pl-6 pr-3">
              <h2 className="font-display text-lg">{title}</h2>
              <IconButton label="Close" onClick={onClose}>
                <X size={18} />
              </IconButton>
            </div>
            <div className="overflow-y-auto px-6 pb-6">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: [NoInfer<T>, string][]; onChange(v: T): void }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-2xl bg-elevated p-1">
      {options.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cn('min-h-9 flex-1 whitespace-nowrap rounded-xl px-3 text-sm transition', v === value ? 'bg-gold font-semibold text-ongold' : 'text-muted')}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-40">
        <div className="text-sm">{label}</div>
        {hint && <div className="mt-0.5 text-xs leading-relaxed text-muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange(v: boolean): void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cn('relative h-7 w-12 shrink-0 rounded-full transition', on ? 'bg-gold' : 'bg-elevated')}>
      <span className={cn('absolute left-1 top-1 size-5 rounded-full bg-white shadow transition-transform', on && 'translate-x-5')} />
    </button>
  );
}

export function Range({ label, value, min, max, step, onChange, suffix = '' }: { label: string; value: number; min: number; max: number; step: number; onChange(v: number): void; suffix?: string }) {
  return (
    <label className="block py-2">
      <span className="flex justify-between text-sm">
        {label}
        <span className="text-muted">
          {Math.round(value * 100) / 100}
          {suffix}
        </span>
      </span>
      <input type="range" className="mt-1 w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function Empty({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-16 text-center">
      <div className="mb-4 text-accent">{icon}</div>
      <h2 className="font-display text-xl">{title}</h2>
      {text && <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">{text}</p>}
      {children && <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}
