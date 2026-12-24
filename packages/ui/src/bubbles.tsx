import type { CSSProperties } from 'react';

export interface BubbleSpec {
  /** Yatay konum (%). */
  readonly left: number;
  /** Çap (px). */
  readonly size: number;
  /** Bir yükselişin süresi (sn). */
  readonly duration: number;
  /** Negatif gecikme (sn): sayfa açıldığında baloncuklar ekranın her yerinde olur. */
  readonly delay: number;
  /** Yükselirken yatay kayma (px). */
  readonly drift: number;
  /** Temanın baloncuk opaklığına çarpan. */
  readonly opacity: number;
}

/** Küçük, tohumlu PRNG (mulberry32): sunucu ve istemci aynı baloncukları üretir. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value: number) => Math.round(value * 10) / 10;

export function bubbleSpecs(count: number): readonly BubbleSpec[] {
  const random = mulberry32(7);
  return Array.from({ length: count }, () => {
    const duration = round(20 + random() * 25);
    return {
      left: round(random() * 100),
      size: Math.round(120 + random() * 300),
      duration,
      delay: round(-random() * duration),
      drift: Math.round((random() - 0.5) * 160),
      opacity: round(0.6 + random() * 0.4),
    };
  });
}

/**
 * Orta alanın arkasında yukarı süzülen saydam baloncuklar (giydirme a). Yalnızca CSS animasyonu
 * (`transform`); hareket azaltma tercihinde durur. Sayfanın içeriği bu katmanın üstünde durmalı
 * (`relative z-10`).
 */
export function Bubbles({ count = 12 }: { readonly count?: number }) {
  return (
    <div aria-hidden="true" className="argus-bubbles">
      {bubbleSpecs(count).map((b, i) => (
        <span
          key={i}
          style={
            {
              '--b-left': `${b.left}%`,
              '--b-size': `${b.size}px`,
              '--b-dur': `${b.duration}s`,
              '--b-delay': `${b.delay}s`,
              '--b-drift': `${b.drift}px`,
              '--b-op': b.opacity,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
