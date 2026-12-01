import React, { useEffect, useState } from 'react';

export interface BurstEvent {
  id: number;
  x: number;
  y: number;
  label?: string;
  tone: 'emerald' | 'gold' | 'sky';
  count: number;
}

type Listener = (ev: BurstEvent) => void;

let seq = 1;
const listeners = new Set<Listener>();

export function emitFxBurst(
  x: number,
  y: number,
  options?: { label?: string; tone?: 'emerald' | 'gold' | 'sky'; count?: number },
): void {
  const ev: BurstEvent = {
    id: seq++,
    x,
    y,
    label: options?.label,
    tone: options?.tone ?? 'gold',
    count: options?.count ?? 10,
  };
  listeners.forEach((fn) => fn(ev));
}

export function emitFxFromElement(
  el: HTMLElement | null | undefined,
  options?: { label?: string; tone?: 'emerald' | 'gold' | 'sky'; count?: number },
): void {
  if (!el) return;
  const r = el.getBoundingClientRect();
  emitFxBurst(r.left + r.width / 2, r.top + r.height / 2, options);
}

export const FxLayer: React.FC = () => {
  const [bursts, setBursts] = useState<BurstEvent[]>([]);

  useEffect(() => {
    const onBurst: Listener = (ev) => {
      setBursts((prev) => [...prev.slice(-14), ev]);
      window.setTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== ev.id));
      }, 950);
    };
    listeners.add(onBurst);
    return () => {
      listeners.delete(onBurst);
    };
  }, []);

  if (bursts.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 pointer-events-none overflow-hidden">
      {bursts.map((b) => {
        const colors =
          b.tone === 'emerald'
            ? ['#34d399', '#10b981', '#a7f3d0', '#facc15']
            : b.tone === 'sky'
              ? ['#38bdf8', '#7dd3fc', '#34d399', '#facc15']
              : ['#facc15', '#fbbf24', '#34d399', '#fef08a'];
        const labelColor =
          b.tone === 'emerald'
            ? 'text-emerald-300 border-emerald-400/45 bg-[#061812]/90'
            : b.tone === 'sky'
              ? 'text-sky-200 border-sky-400/45 bg-[#071525]/90'
              : 'text-amber-200 border-amber-400/50 bg-[#1a1304]/90';

        return (
          <div key={b.id} className="fixed" style={{ left: b.x, top: b.y }}>
            {Array.from({ length: b.count }).map((_, i) => {
              const angle = (Math.PI * 2 * i) / b.count + ((b.id * 17 + i * 29) % 10) * 0.06;
              const dist = 34 + ((b.id * 13 + i * 19) % 36);
              const tx = `${(Math.cos(angle) * dist).toFixed(1)}px`;
              const ty = `${(Math.sin(angle) * dist - 14).toFixed(1)}px`;
              const rot = `${((i % 2 === 0 ? 1 : -1) * (120 + i * 25))}deg`;
              const isCoin = i % 3 === 0;
              return (
                <span
                  key={i}
                  className="anim-coin-spark absolute block"
                  style={
                    {
                      width: isCoin ? '9px' : '6px',
                      height: isCoin ? '9px' : '6px',
                      borderRadius: isCoin ? '9999px' : '2px',
                      background: colors[i % colors.length],
                      boxShadow: `0 0 8px ${colors[i % colors.length]}`,
                      marginLeft: '-4px',
                      marginTop: '-4px',
                      '--tx': tx,
                      '--ty': ty,
                      '--rot': rot,
                    } as React.CSSProperties
                  }
                />
              );
            })}
            {b.label && (
              <div
                className={`anim-float-cash absolute whitespace-nowrap px-2 py-0.5 rounded-full border font-mono-num text-xs font-extrabold shadow-lg ${labelColor}`}
              >
                {b.label}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
