import { Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { gainText, multiBuyAnchor, scopeText, type MultiBuyView } from '../../lib/multi-buy';
import { pageContext } from '../../server/context';
import { loadMultiBuyProducts, loadPickedProduct } from '../../server/multi-buy';
import { Glyph } from '../world/glyph';
import { MultiBuyBuilder } from './multi-buy-builder';
import { MultiBuyStub } from './multi-buy-stub';

/**
 * Mağaza sayfasındaki çoklu alım kampanyaları (ADR-0144): her biri kendi paket kurucusuyla. İlki
 * açık gelir, diğerleri dokununca açılır. Kapsamda yeterli ürün yoksa kampanya çizilmez.
 */
export async function StoreMultiBuys({
  sellerId,
  multiBuys,
  picked,
}: {
  readonly sellerId: string;
  readonly multiBuys: readonly MultiBuyView[];
  /** Ürün sayfasından gelindiyse o ürün (`?pick=`). */
  readonly picked: string | undefined;
}) {
  if (multiBuys.length === 0) return null;
  const t = await getTranslations('web.multiBuy');
  const { locale, date } = await pageContext();
  const wanted = picked ? await loadPickedProduct(picked, sellerId) : null;
  const loaded = await Promise.all(
    multiBuys.map(async (rule) => {
      const products = await loadMultiBuyProducts(sellerId, rule);
      const initial =
        wanted && (!rule.category || wanted.categoryKeys.includes(rule.category.key))
          ? wanted.product
          : undefined;
      // Ürün sayfasından gelinen ürün, çok sevilenler arasında olmasa da rafın başındadır.
      const rest = products.filter((product) => product.id !== initial?.id);
      return { rule, initial, products: initial ? [initial, ...rest] : products };
    }),
  );
  const shown = loaded.filter(({ rule, products }) => products.length >= rule.minQuantity);
  if (shown.length === 0) return null;
  return (
    <section aria-label={t('name')} className="flex flex-col gap-3" data-testid="store-multi-buys">
      {shown.map(({ rule, products, initial }, i) => (
        <Card key={rule.id} id={multiBuyAnchor(rule.id)} className="scroll-mt-24 p-0">
          <details open={i === 0 || initial !== undefined} className="group">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <MultiBuyStub rule={rule} size="lg" />
              <span className="flex min-w-0 flex-1 basis-60 flex-col">
                <span className="font-bold">{gainText(t, rule)}</span>
                <span className="text-sm text-muted-foreground">
                  {scopeText(t, rule)} · {t('ends', { date: date(rule.endsAt) })}
                </span>
              </span>
              <span
                aria-hidden
                className="text-muted-foreground transition-transform [&>svg]:size-5 group-open:rotate-180 motion-reduce:transition-none"
              >
                <Glyph name="down" />
              </span>
            </summary>
            <div className="flex flex-col gap-3 border-t border-border p-4">
              <div>
                <h2 className="text-lg font-bold">{t('builder.title')}</h2>
                <p className="text-sm text-muted-foreground">
                  {t('builder.hint', { count: rule.minQuantity })}
                </p>
              </div>
              <MultiBuyBuilder rule={rule} products={products} locale={locale} initial={initial} />
            </div>
          </details>
        </Card>
      ))}
    </section>
  );
}
