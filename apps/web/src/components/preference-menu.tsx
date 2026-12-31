'use client';

import { buttonVariants } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { usePathname } from '../i18n/navigation';
import type { Theme } from '../lib/theme';
import { closePanel, hasPopover } from './popover';
import { Preferences } from './preferences';

const PANEL_ID = 'preference-menu';

/**
 * Başlıkta dil ve tema (göze çarpanlar 6): iki seçim kutusunun yerine tek düğme. Telefon menüsü
 * gibi `popover` ile açılır: betik yüklenmeden çalışır, Esc ve dışarı tıklama kapatır.
 */
export function PreferenceMenu({ theme }: { readonly theme: Theme }) {
  const t = useTranslations('web.nav');
  const locale = useLocale();
  const pathname = usePathname();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const shown = useRef(`${locale}${pathname}`);

  useEffect(() => {
    const page = `${locale}${pathname}`;
    if (shown.current === page) return;
    shown.current = page;
    closePanel(panel.current);
  }, [locale, pathname]);

  return (
    <div className="max-md:hidden">
      <button
        ref={button}
        type="button"
        popoverTarget={PANEL_ID}
        aria-haspopup="dialog"
        aria-label={t('preferences')}
        title={t('preferences')}
        onClick={() => {
          // Pencere üst katmandadır: yerini düğmeden alır.
          const at = button.current?.getBoundingClientRect();
          if (at && panel.current) {
            panel.current.style.top = `${Math.round(at.bottom + 8)}px`;
            panel.current.style.right = `${Math.round(document.documentElement.clientWidth - at.right)}px`;
          }
          if (!hasPopover()) panel.current?.toggleAttribute('data-open');
        }}
        className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'gap-1.5 px-2.5' })}
        data-testid="preferences-open"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          width={20}
          height={20}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
        >
          <path d="M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0M3.5 9h17M3.5 15h17M12 3c-5 5.5-5 12.5 0 18M12 3c5 5.5 5 12.5 0 18" />
        </svg>
        <span aria-hidden className="text-xs font-bold uppercase">
          {locale}
        </span>
      </button>
      <div
        ref={panel}
        id={PANEL_ID}
        popover="auto"
        role="dialog"
        aria-label={t('preferences')}
        className="preference-menu"
        data-testid="preferences-panel"
      >
        <Preferences theme={theme} testPrefix="preferences" />
      </div>
    </div>
  );
}
