import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { useTranslations } from 'next-intl';
import { getPathname } from '../../i18n/navigation';
import { multiBuyAnchor, nudgeText, ruleText, type MultiBuyProgress } from '../../lib/multi-buy';

/**
 * Sepette mağazanın kampanyaları: uygulanan indirim ve bir sonrakine kalan ürün. Dolu noktalar
 * kampanyaya giren ürünleri gösterir. Sepette kapsamda ürün yoksa o kampanya yazılmaz.
 */
export function CartMultiBuys({
  multiBuys,
  storeSlug,
  locale,
}: {
  readonly multiBuys: readonly MultiBuyProgress[];
  /** Ürün eklemeye götüren bağlantı; ödeme sayfasında yoktur. */
  readonly storeSlug?: string;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.multiBuy');
  const shown = multiBuys.filter((rule) => rule.units > 0);
  if (shown.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" data-testid="cart-multi-buys">
      {shown.map((rule) => {
        const applied = rule.discount.amountMinor > 0;
        const nudge = nudgeText(t, rule);
        return (
          <li
            key={rule.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-dashed border-trust/60 bg-trust/10 px-3 py-2 text-sm"
            data-testid="cart-multi-buy"
            data-applied={applied}
          >
            <span aria-hidden className="flex gap-1">
              {Array.from({ length: rule.minQuantity }, (_, i) => (
                <span
                  key={i}
                  className={`size-2.5 rounded-full border border-trust ${
                    rule.missing === 0 || i < rule.minQuantity - rule.missing ? 'bg-trust' : ''
                  }`}
                />
              ))}
            </span>
            <span className="min-w-0 flex-1 basis-48">
              {applied ? (
                <strong className="block text-trust">
                  {t('cart.applied', {
                    rule: ruleText(t, rule),
                    amount: formatMoney(rule.discount, locale),
                  })}
                </strong>
              ) : (
                <strong className="block">{ruleText(t, rule)}</strong>
              )}
              {nudge ? <span className="text-xs text-muted-foreground">{nudge}</span> : null}
            </span>
            {nudge && storeSlug ? (
              <a
                href={`${getPathname({
                  href: { pathname: '/store/[slug]', params: { slug: storeSlug } },
                  locale,
                })}#${multiBuyAnchor(rule.id)}`}
                className="font-semibold text-primary hover:underline"
              >
                {t('cart.cta')}
              </a>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
