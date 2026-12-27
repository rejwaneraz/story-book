import { useRef, useState } from 'react';
import { cn } from '../../utils/cn';

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden>
      <path d="M24 14C19 9.500 12 9 6 10.500v27c6-1.500 13-1 18 3.500 5-4.500 12-5 18-3.500v-27C36 9 29 9.500 24 14Z" stroke="var(--gold)" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M24 14v26.500" stroke="var(--gold)" strokeWidth="2.2" />
      <path d="M30 10.800v13l3.500-3 3.500 3V10.200" fill="var(--gold)" />
    </svg>
  );
}

/** Fires after holding ~3s (or several quick taps), with no visible affordance. */
export function useSecretGesture(mode: 'hold' | 'taps' | 'off', onTrigger: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const origin = useRef({ x: 0, y: 0 });
  const taps = useRef<number[]>([]);
  const [pressing, setPressing] = useState(false);
  const cancel = () => {
    clearTimeout(timer.current);
    setPressing(false);
  };
  return {
    pressing,
    bind: {
      onPointerDown: (e: React.PointerEvent) => {
        if (mode !== 'hold') return;
        origin.current = { x: e.clientX, y: e.clientY };
        setPressing(true);
        timer.current = setTimeout(() => {
          setPressing(false);
          navigator.vibrate?.(30);
          onTrigger();
        }, 3000);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 16) cancel();
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      onClick: () => {
        if (mode !== 'taps') return;
        const now = Date.now();
        taps.current = [...taps.current.filter((t) => now - t < 3000), now];
        if (taps.current.length >= 7) {
          taps.current = [];
          onTrigger();
        }
      },
    },
  };
}

export function Logo({ mode = 'off', onTrigger = () => {} }: { mode?: 'hold' | 'taps' | 'off'; onTrigger?: () => void }) {
  const { bind, pressing } = useSecretGesture(mode, onTrigger);
  return (
    <div {...bind} data-testid="logo" className={cn('flex touch-none select-none items-center gap-2 transition-transform duration-[2500ms] [-webkit-touch-callout:none]', pressing && 'scale-95')}>
      <LogoMark />
      <span className="font-display text-xl tracking-wide">StoryNest</span>
    </div>
  );
}
