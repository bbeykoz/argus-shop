import type { MultiBuyRule } from '@argus/config';
import { useTranslations } from 'next-intl';
import { ruleText } from '../../lib/multi-buy';

/** Kampanyanın renkli başlığı: "3 al 2 öde". Koyu zeminde beyaz yazı (en az 4,5:1). */
export function MultiBuyStub({
  rule,
  size = 'md',
}: {
  readonly rule: MultiBuyRule;
  readonly size?: 'md' | 'lg';
}) {
  const t = useTranslations('web.multiBuy');
  return (
    <span
      className={`multi-buy-stub inline-block rounded-lg font-black text-white ${
        size === 'lg' ? 'px-4 py-2 text-xl sm:text-2xl' : 'px-2.5 py-1 text-sm'
      }`}
      data-testid="multi-buy-rule"
    >
      {ruleText(t, rule)}
    </span>
  );
}
