'use client';

import { LOCALES, type Locale } from '@argus/types';
import { Select } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { usePathname, useRouter } from '../i18n/navigation';

/** Arayüz dili; aynı sayfada kalınır (market ve kayıt aynı). */
export function LocaleSelect() {
  const t = useTranslations('common.language');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  return (
    <Select
      aria-label={t('label')}
      value={locale}
      disabled={pending}
      className="h-9 w-auto py-0"
      onChange={(event) => {
        const next = event.target.value as Locale;
        startTransition(() => router.replace(pathname, { locale: next }));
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
