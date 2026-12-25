import { cookies } from 'next/headers';
import { MERGE_NOTICE_COOKIE, parseMergeNotice } from '../../lib/guest-cart';
import { loadCart } from '../../server/cart';
import { currentUser } from '../../server/session';
import { CartWelcome } from './cart-welcome';

const PHOTOS = 4;

/** Bilgi çerezi varsa karşılama bandı; yoksa hiçbir istek yapılmaz. */
export async function CartWelcomeBanner() {
  const notice = parseMergeNotice((await cookies()).get(MERGE_NOTICE_COOKIE)?.value);
  if (!notice || !(await currentUser())) return null;
  const cart = await loadCart();
  // En son eklenenler: birleştirilen ürünler sepetin sonundadır.
  const covers = (cart?.stores ?? [])
    .flatMap((store) => store.items)
    .flatMap((line) => (line.cover ? [line.cover] : []));
  return (
    <CartWelcome
      merged={notice.merged}
      skipped={notice.skipped}
      full={notice.full}
      photos={covers.slice(-Math.min(PHOTOS, Math.max(notice.merged, 1)))}
    />
  );
}
