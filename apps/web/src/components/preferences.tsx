'use client';

import { LOCALES } from '@argus/types';
import { cn } from '@argus/ui';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ComponentProps } from 'react';
import { Link, usePathname } from '../i18n/navigation';
import { THEMES, themeCookie, type Theme } from '../lib/theme';

const HEADING = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground';
const CHOICE =
  'rounded-lg border px-2 py-2 text-center text-sm transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none';
const choice = (selected: boolean) =>
  cn(CHOICE, selected ? 'border-primary bg-primary/15 font-semibold' : 'border-border');

/**
 * Dil bağlantıları ve tema düğmeleri: telefon menüsü ve başlıktaki tercih penceresi ortak
 * kullanır. Dil düz bağlantıdır, betik olmadan da çalışır. Her tema kendi renklerinin küçük bir
 * örneğini gösterir.
 */
export function Preferences({
  theme: initial,
  testPrefix,
}: {
  readonly theme: Theme;
  /** Aynı seçenekler sayfada iki yerdedir; test kimlikleri karışmasın. */
  readonly testPrefix: string;
}) {
  const t = useTranslations('web.nav.theme');
  const tLanguage = useTranslations('common.language');
  const locale = useLocale();
  const pathname = usePathname();
  const params = useParams();
  const [theme, setTheme] = useState(initial);
  return (
    <>
      <section aria-label={tLanguage('label')} className="flex flex-col gap-2">
        <p className={HEADING}>{tLanguage('label')}</p>
        <div className="grid grid-cols-3 gap-2">
          {LOCALES.map((value) => (
            <Link
              key={value}
              // Dinamik yollarda (/user/[id]) parametreler korunur.
              href={{ pathname, params } as unknown as ComponentProps<typeof Link>['href']}
              locale={value}
              lang={value}
              aria-current={value === locale ? 'true' : undefined}
              className={choice(value === locale)}
              data-testid={`${testPrefix}-locale-${value}`}
            >
              {tLanguage(value)}
            </Link>
          ))}
        </div>
      </section>

      <section aria-label={t('label')} className="flex flex-col gap-2">
        <p className={HEADING}>{t('label')}</p>
        <div className="grid grid-cols-2 gap-2">
          {THEMES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === theme}
              onClick={() => {
                setTheme(value);
                document.documentElement.dataset.theme = value;
                document.cookie = themeCookie(value);
              }}
              className={cn(choice(value === theme), 'flex flex-col gap-1.5')}
              data-testid={`${testPrefix}-theme-${value}`}
            >
              <span aria-hidden className="theme-sample" data-sample={value}>
                <i />
                <i />
                <i />
              </span>
              {t(value)}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
