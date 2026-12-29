'use client';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Fades and lifts its content in when it scrolls into view (once). Respects reduced-motion.
 * `delay` (ms) staggers siblings.
 */
export function Reveal({ children, className, delay = 0, as: Tag = 'div' }: { children: React.ReactNode; className?: string; delay?: number; as?: 'div' | 'li' | 'section' | 'article' }) {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { rootMargin: '0px 0px -10% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag
      ref={ref as never}
      style={{ transitionDelay: `${delay}ms` }}
      className={cn('transition-[opacity,transform] duration-[900ms] ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none', shown ? 'translate-y-0 opacity-100' : 'translate-y-8 opacity-0', className)}
    >
      {children}
    </Tag>
  );
}

/** Counts up to `to` when visible. */
export function CountUp({ to, suffix = '' }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setN(to); return; }
      const t0 = performance.now();
      const tick = (t: number) => { const p = Math.min(1, (t - t0) / 1400); setN(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [to]);
  return <span ref={ref} className="tabular">{n}{suffix}</span>;
}

/**
 * A photo slot: shows the clinic's photo once it has loaded, or a calm tone block until the real photo is added.
 * `children` may be a function of whether a photo is showing (to switch overlay and text colors).
 */
export function Photo({ src, alt, className, imgClassName, empty = 'bg-[var(--site-soft)]', children }: { src?: string; alt: string; className?: string; imgClassName?: string; empty?: string; children?: React.ReactNode | ((hasPhoto: boolean) => React.ReactNode) }) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => setOk(true);
    img.src = src;
  }, [src]);
  return (
    <div className={cn('relative overflow-hidden', ok ? 'bg-black' : empty, className)}>
      {src && ok && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className={cn('absolute inset-0 size-full object-cover transition-transform duration-[1200ms] ease-out group-hover:scale-105', imgClassName)} />
      )}
      {typeof children === 'function' ? children(ok) : children}
    </div>
  );
}
