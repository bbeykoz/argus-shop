import { WORLDS, type WorldId } from '@argus/config';
import { LOCALES, type Locale } from '@argus/types';

/** Bağlantı paylaşılınca görünen görselin konusu (göze çarpanlar 6, ADR-0135). */
export type ShareTarget =
  | { readonly kind: 'home' | 'deals' | 'property-index' }
  | { readonly kind: 'world'; readonly id: WorldId }
  | { readonly kind: 'category'; readonly key: string };

/** Sosyal ağların beklediği ölçü. */
export const SHARE_SIZE = { width: 1200, height: 630 } as const;
/** Tasarım değişince artırılır: sosyal ağlar eski görseli saklar. */
const VERSION = 1;

const SIMPLE = ['home', 'deals', 'property-index'] as const;
const CATEGORY_KEY = /^[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+){0,7}$/;

/** Görselin adresi. Metin adreste değildir: görselde yalnızca sitenin kendi yazıları çıkar. */
export function shareImagePath(locale: Locale, target: ShareTarget): string {
  const name =
    target.kind === 'world'
      ? `world-${target.id}`
      : target.kind === 'category'
        ? `category-${target.key}`
        : target.kind;
  return `/share/${locale}/${name}.png?v=${VERSION}`;
}

/** Adresteki dil ve konu; tanınmayan adres `null`. */
export function parseShareImage(
  locale: string,
  image: string,
): { readonly locale: Locale; readonly target: ShareTarget } | null {
  if (!(LOCALES as readonly string[]).includes(locale) || !image.endsWith('.png')) return null;
  const name = image.slice(0, -'.png'.length);
  const target = targetOf(name);
  return target && { locale: locale as Locale, target };
}

function targetOf(name: string): ShareTarget | null {
  const simple = SIMPLE.find((kind) => kind === name);
  if (simple) return { kind: simple };
  if (name.startsWith('world-')) {
    const world = WORLDS.find(({ id }) => id === name.slice('world-'.length));
    return world ? { kind: 'world', id: world.id } : null;
  }
  const key = name.startsWith('category-') ? name.slice('category-'.length) : '';
  return key.length <= 120 && CATEGORY_KEY.test(key) ? { kind: 'category', key } : null;
}

/** Uzun ad küçülür: başlık en fazla üç satır. */
export const shareTitleSize = (title: string): number =>
  title.length <= 14 ? 104 : title.length <= 28 ? 84 : 64;
