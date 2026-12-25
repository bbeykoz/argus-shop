import { CART_EVENT, type CartChange } from '../../lib/cart';

/** Uçuşun varış noktası: üst şeritteki sepet simgesi. */
export const CART_TARGET = '[data-cart-target]';
/** Uçuşun çıkış noktası: ilan sayfasının büyük fotoğrafı. */
const PHOTO_SOURCE = '[data-testid="listing-gallery"] img';
const FLIGHT_MS = 700;

export function announceCart(change: CartChange): void {
  window.dispatchEvent(new CustomEvent<CartChange>(CART_EVENT, { detail: change }));
}

export function onCartChange(listener: (change: CartChange) => void): () => void {
  const handle = (event: Event) => listener((event as CustomEvent<CartChange>).detail);
  window.addEventListener(CART_EVENT, handle);
  return () => window.removeEventListener(CART_EVENT, handle);
}

/**
 * Ürün fotoğrafı küçülerek sepet simgesine uçar. "Hareketi azalt"ta, simge veya görsel yoksa
 * uçuş yoktur. Süs: ekran okuyucuya kapalı, tıklamayı engellemez, bitince silinir.
 */
export async function flyToCart(photo: string | null, button: HTMLElement): Promise<void> {
  const target = document.querySelector<HTMLElement>(CART_TARGET);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm || !target || !photo || !('animate' in Element.prototype)) return;
  const visible = (rect: DOMRect) => rect.bottom > 0 && rect.top < window.innerHeight;
  const gallery = document.querySelector(PHOTO_SOURCE)?.getBoundingClientRect();
  const from = gallery && visible(gallery) ? gallery : button.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const size = Math.min(180, Math.max(64, Math.min(from.width, from.height)));
  const start = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
  // Üst şerit kaydırılıp çıktıysa fotoğraf ekranın üst kenarına uçar.
  const end = { x: to.left + to.width / 2, y: Math.max(8, to.top + to.height / 2) };

  const image = document.createElement('img');
  image.src = photo;
  image.alt = '';
  image.setAttribute('aria-hidden', 'true');
  Object.assign(image.style, {
    position: 'fixed',
    left: `${start.x - size / 2}px`,
    top: `${start.y - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
    objectFit: 'cover',
    borderRadius: '16px',
    boxShadow: '0 18px 40px rgb(0 0 0 / 0.45)',
    pointerEvents: 'none',
    zIndex: '60',
  });
  document.body.append(image);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  try {
    await image.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        {
          transform: `translate(${dx * 0.45}px, ${dy * 0.75 - 60}px) scale(0.6) rotate(8deg)`,
          opacity: 1,
          offset: 0.55,
        },
        { transform: `translate(${dx}px, ${dy}px) scale(0.12) rotate(18deg)`, opacity: 0.2 },
      ],
      { duration: FLIGHT_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
    ).finished;
  } catch {
    // Sekme kapandı veya canlandırma iptal edildi: süs, sonuç değişmez.
  } finally {
    image.remove();
  }
}

/** Sepet başlığı: son ürün çıkarılınca odak buraya gelir. */
export const CART_TITLE_ID = 'cart-title';
const REMOVE = '[data-cart-remove]';
const FOCUS_TRIES = 60;

/**
 * Satır çıkarılınca odak sayfanın başına düşmez (giydirme d5): sıradaki satırın "Çıkar" düğmesine,
 * satır kalmadıysa sepet başlığına gider. Çıkarmadan önce çağrılır; dönen işlev, satır ekrandan
 * kalkınca odaklar. Kullanıcı bu arada başka yere geçtiyse karışmaz.
 */
export function focusAfterRemove(listingId: string): () => void {
  const buttons = [...document.querySelectorAll<HTMLElement>(REMOVE)];
  const at = buttons.findIndex((button) => button.dataset.cartRemove === listingId);
  const next = (buttons[at + 1] ?? buttons[at - 1])?.dataset.cartRemove;
  const find = (id: string) => document.querySelector<HTMLElement>(`[data-cart-remove="${id}"]`);
  return () => {
    let tries = 0;
    const step = () => {
      tries += 1;
      if (find(listingId) && tries < FOCUS_TRIES) {
        requestAnimationFrame(step);
        return;
      }
      if (document.activeElement && document.activeElement !== document.body) return;
      ((next ? find(next) : null) ?? document.getElementById(CART_TITLE_ID))?.focus();
    };
    requestAnimationFrame(step);
  };
}
