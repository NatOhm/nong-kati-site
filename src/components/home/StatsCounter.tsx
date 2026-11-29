'use client';

import { useEffect, useRef, useState } from 'react';
import { Users, Package, Zap, BarChart3 } from 'lucide-react';

/**
 * Homepage stats — plain numbers per client ask ("เอาไอ้กลมๆออกแล้วเปลี่ยนเป็น
 * ตัวเลขแทน"): no round bubbles, no tube, just a counting number.
 *
 * PI-R03: the two `clay-card` slabs were the largest mass on the page above the
 * footer and read as dashboard widgets, not as a closing line. They are now a
 * compact centred row — number, then icon + label — separated by a hairline
 * only from `sm` up, so the strip is one sentence wide on a phone. The count-up,
 * the ~90% starting value and the IntersectionObserver fallback are untouched:
 * only the box changed.
 */
function StatNumber({
  value,
  label,
  icon,
}: {
  value: number;
  label: string;
  icon: React.ReactNode;
}) {
  // Start from ~90% of the real value, never 0 (audit #12): a failed/lazy
  // animation frame previously froze the card at a fabricated zero that
  // contradicted the visible catalogue.
  const [count, setCount] = useState(() => (value > 0 ? Math.max(1, Math.floor(value * 0.9)) : 0));
  const ref = useRef<HTMLDivElement>(null);
  const hasAnimated = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const start = () => {
      if (hasAnimated.current) return;
      hasAnimated.current = true;
      const duration = 1400;
      const steps = 42;
      const from = value > 0 ? Math.max(1, Math.floor(value * 0.9)) : 0;
      const increment = Math.max((value - from) / steps, 1 / steps);
      let current = from;
      setCount(from);
      const timer = setInterval(() => {
        current += increment;
        if (current >= value) {
          setCount(value);
          clearInterval(timer);
        } else {
          setCount(Math.floor(current));
        }
      }, duration / steps);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          start();
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(el);

    // Fallback for webviews whose IntersectionObserver never fires.
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      start();
    }
    return () => observer.disconnect();
  }, [value]);

  return (
    <div ref={ref} className="flex flex-col items-center gap-1.5">
      <p className="text-2xl font-bold leading-none text-fg md:text-3xl">{count.toLocaleString()}</p>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-fg-secondary [&_svg]:h-4 [&_svg]:w-4">
        {icon}
        {label}
      </p>
    </div>
  );
}

export function StatsCounter({
  stats: initial,
}: {
  stats?: { value: number; label: string }[] | undefined;
}) {
  const stats = initial ?? [
    { value: 0, label: 'ลูกค้า' },
    { value: 0, label: 'สินค้า' },
    { value: 0, label: 'ขายแล้ว' },
    { value: 0, label: 'สต๊อก' },
  ];

  return (
    <section className="px-4 py-5 md:px-8">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-y-5">
        {stats.map((s, index) => (
          <div
            key={s.label}
            className={`flex items-center justify-center px-8 sm:px-12${index > 0 ? ' sm:border-l sm:border-line-subtle' : ''}`}
          >
            <StatNumber
              value={s.value}
              label={s.label}
              icon={
                s.label === 'ลูกค้า' ? (
                  <Users size={22} className="text-fg-brand" />
                ) : s.label === 'สินค้า' ? (
                  <Package size={22} className="text-coral-500" />
                ) : s.label === 'ขายแล้ว' ? (
                  <Zap size={22} className="text-fg-brand" />
                ) : (
                  <BarChart3 size={22} className="text-coral-500" />
                )
              }
            />
          </div>
        ))}
      </div>
    </section>
  );
}
