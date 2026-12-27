export type MorphKind = 'listing' | 'game';

/** Tıklamanın karar için gereken alanları (fare olayıyla uyumlu). */
export interface MorphClick {
  readonly button: number;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly defaultPrevented: boolean;
}

export interface MorphStore {
  /** Bağlantıya tıklandı: bu sekmede açılacaksa kaynak adlanır, önceki adını bırakır. */
  readonly click: (event: MorphClick, source: object) => void;
  readonly isActive: (source: object) => boolean;
  readonly subscribe: (listener: () => void) => () => void;
}

/** Kaynak ve hedefin ortak görsel geçiş adı. */
export const morphName = (kind: MorphKind, id: string) => `morph-${kind}-${id}`;

/**
 * Aynı ilan sayfada birkaç yerde görünebilir (öne çıkanlar, liste, son gezilenler); geçiş adı ise
 * sayfada tek olmalıdır. Bu yüzden kapaklar adsız durur, adı yalnızca tıklanan alır (ADR-0110).
 */
export function createMorphStore(reducedMotion: () => boolean): MorphStore {
  let active: object | null = null;
  const listeners = new Set<() => void>();
  return {
    click(event, source) {
      const elsewhere =
        event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
      if (elsewhere || event.defaultPrevented || reducedMotion()) return;
      active = source;
      for (const listener of listeners) listener();
    },
    isActive: (source) => active === source,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
