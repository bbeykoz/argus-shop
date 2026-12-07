'use client';

import { Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { THEMES, themeCookie, type Theme } from '../lib/theme';

export function ThemeSelect({ initial }: { readonly initial: Theme }) {
  const t = useTranslations('web.nav.theme');
  const [theme, setTheme] = useState(initial);
  return (
    <Select
      aria-label={t('label')}
      value={theme}
      className="h-9 w-auto py-0"
      onChange={(event) => {
        const next = event.target.value as Theme;
        setTheme(next);
        document.documentElement.dataset.theme = next;
        document.cookie = themeCookie(next);
      }}
    >
      {THEMES.map((value) => (
        <option key={value} value={value}>
          {t(value)}
        </option>
      ))}
    </Select>
  );
}
