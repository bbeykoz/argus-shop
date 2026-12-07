'use client';

import { LOCALES, type Locale } from '@argus/types';
import { Select } from '@argus/ui';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { usePathname, useRouter } from '../i18n/navigation';

/** Dil değiştirici: aynı sayfanın o dildeki (çevrilmiş) yoluna gider. */
export function LocaleSelect() {
  const t = useTranslations('common.language');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const [pending, startTransition] = useTransition();
  return (
    <Select
      aria-label={t('label')}
      value={locale}
      disabled={pending}
      className="h-9 w-auto py-0"
      onChange={(event) => {
        const next = event.target.value as Locale;
        startTransition(() => {
          router.replace(
            // Dinamik yollarda (/user/[id]) parametreler korunur.
            { pathname, params } as unknown as Parameters<typeof router.replace>[0],
            { locale: next },
          );
        });
      }}
    >
      {LOCALES.map((value) => (
        <option key={value} value={value}>
          {t(value)}
        </option>
      ))}
    </Select>
  );
}
