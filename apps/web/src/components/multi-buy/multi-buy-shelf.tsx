import { formatMoney } from '@argus/i18n';
import { Avatar } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import { bundleOf, gainText, multiBuyAnchor } from '../../lib/multi-buy';
import { pageContext } from '../../server/context';
import { loadMultiBuyShelf } from '../../server/multi-buy';
import { ScrollRail } from '../scroll-rail';
import { MultiBuyStub } from './multi-buy-stub';

/** Mağazalar sayfasında "Çok Al Az Öde" rafı; kampanya yoksa çizilmez. */
export async function MultiBuyShelf() {
  const items = await loadMultiBuyShelf();
  if (items.length === 0) return null;
  const t = await getTranslations('web.multiBuy');
  const { locale } = await pageContext();
  const hrefOf = ({ id, store }: (typeof items)[number]) =>
    `${getPathname({
      href: { pathname: '/store/[slug]', params: { slug: store.slug } },
      locale,
    })}#${multiBuyAnchor(id)}`;
  return (
    <section aria-labelledby="multi-buy-shelf" className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h2 id="multi-buy-shelf" className="text-2xl font-bold">
          {t('shelf.title')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('shelf.subtitle')}</p>
      </div>
      <ScrollRail className="scroll-px-1 gap-4 px-1 pb-3 pt-1" testId="multi-buy-shelf">
        {items.map((item) => {
          // Gösterilen ürünler bir pakete yetiyorsa gerçek fiyatlarıyla örnek.
          const shown = item.products.slice(0, item.minQuantity);
          const { before, saved, after } = bundleOf(
            item,
            shown.map((product) => product.price.amountMinor),
          );
          const currency = shown[0]!.price.currency;
          return (
            <li key={item.id} className="w-80 max-w-[85vw] shrink-0 snap-start">
              <a
                href={hrefOf(item)}
                className="group flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-4 transition duration-200 hover:border-primary hover:shadow-xl hover:shadow-black/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:-translate-y-1 motion-reduce:transition-none"
                data-testid="multi-buy-card"
              >
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Avatar name={item.store.name} src={item.store.logoUrl} size={28} decorative />
                  <span className="truncate">{item.store.name}</span>
                </span>
                <span className="grid grid-cols-3 gap-2" aria-hidden>
                  {item.products.map((product) => (
                    <span
                      key={product.id}
                      className="aspect-square overflow-hidden rounded-lg bg-muted"
                    >
                      {product.cover ? (
                        // Depodaki 320 px küçük görsel; adı kartta yazmaz, süs sayılır.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={product.cover}
                          alt=""
                          width={96}
                          height={96}
                          loading="lazy"
                          className="size-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-105"
                        />
                      ) : null}
                    </span>
                  ))}
                </span>
                <MultiBuyStub rule={item} size="lg" />
                <span className="text-sm text-muted-foreground">{gainText(t, item)}</span>
                <span className="mt-auto flex items-baseline justify-between gap-2">
                  {saved > 0 ? (
                    <span className="tabular-nums">
                      <s className="text-xs text-muted-foreground">
                        {formatMoney({ amountMinor: before, currency }, locale)}
                      </s>{' '}
                      <strong className="text-price">
                        {formatMoney({ amountMinor: after, currency }, locale)}
                      </strong>
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className="text-sm font-semibold text-primary group-hover:underline">
                    {t('shelf.cta')} ›
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ScrollRail>
    </section>
  );
}
