import { getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import { gainText, multiBuyAnchor, type MultiBuyView } from '../../lib/multi-buy';
import { pageContext } from '../../server/context';
import { MultiBuyStub } from './multi-buy-stub';

/** Ürün sayfası: ürünün girdiği kampanyalar; "Paketi kur" mağazaya bu ürün seçili götürür. */
export async function ProductMultiBuys({
  multiBuys,
  categoryKeys,
  listingId,
  storeSlug,
}: {
  readonly multiBuys: readonly MultiBuyView[];
  readonly categoryKeys: readonly string[];
  readonly listingId: string;
  readonly storeSlug: string;
}) {
  const matching = multiBuys.filter(
    ({ category }) => !category || categoryKeys.includes(category.key),
  );
  if (matching.length === 0) return null;
  const t = await getTranslations('web.multiBuy');
  const { locale } = await pageContext();
  const store = getPathname({
    href: {
      pathname: '/store/[slug]',
      params: { slug: storeSlug },
      query: { pick: listingId },
    },
    locale,
  });
  return (
    <ul
      aria-label={t('product.label')}
      className="flex flex-col gap-2"
      data-testid="product-multi-buy"
    >
      {matching.map((rule) => (
        <li key={rule.id}>
          <a
            href={`${store}#${multiBuyAnchor(rule.id)}`}
            className="group flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-border bg-muted/50 p-2.5 transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MultiBuyStub rule={rule} />
            <span className="min-w-0 flex-1 basis-32 text-xs text-muted-foreground">
              {gainText(t, rule)}
            </span>
            <span className="text-sm font-semibold text-primary group-hover:underline">
              {t('product.cta')} ›
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
