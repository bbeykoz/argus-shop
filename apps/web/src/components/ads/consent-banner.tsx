'use client';

import { LEGAL_SLUGS } from '@argus/types';
import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import type { Consent } from '../../lib/ads';
import { saveConsentAction } from '../../server/actions/consent';

/** Alt bilgideki "Çerez tercihleri" bağlantısı bandı bu olayla açar. */
export const CONSENT_OPEN_EVENT = 'argus:consent-open';

/**
 * Çerez onay bandı (ePrivacy, GDPR, KVKK): zorunlu çerezler her zaman açık, reklam çerezleri
 * varsayılan kapalı. Kabul ve ret eşit ağırlıkta; ayrıntılı seçim "Ayarlar"da. Tercih verilene
 * kadar reklam ağı yüklenmez ve açılış pop-up'ı gösterilmez.
 */
export function ConsentBanner({ consent }: { readonly consent: Consent | null }) {
  const t = useTranslations('web.consent');
  const [open, setOpen] = useState(consent === null);
  const [settings, setSettings] = useState(false);
  const [ads, setAds] = useState(consent?.ads ?? false);
  const [pending, start] = useTransition();
  const titleId = useId();
  const adsId = useId();

  useEffect(() => {
    const show = () => {
      setAds(consent?.ads ?? false);
      setSettings(true);
      setOpen(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, show);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, show);
  }, [consent]);

  if (!open) return null;
  const save = (value: boolean) =>
    start(async () => {
      await saveConsentAction(value);
      setOpen(false);
      setSettings(false);
    });

  return (
    <section
      role="region"
      aria-labelledby={titleId}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card-solid shadow-lg"
      data-testid="consent-banner"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 text-sm">
        <h2 id={titleId} className="text-base font-semibold">
          {t('title')}
        </h2>
        <p className="text-muted-foreground">
          {t('body')}{' '}
          <Link
            href={{ pathname: '/legal/[slug]', params: { slug: LEGAL_SLUGS.COOKIE_POLICY } }}
            className="text-primary underline underline-offset-2"
            data-testid="consent-policy"
          >
            {t('policy')}
          </Link>
        </p>
        {settings ? (
          <div className="flex flex-col gap-2" data-testid="consent-settings">
            <label className="flex items-start gap-2">
              <input type="checkbox" checked disabled className="mt-0.5 size-4 accent-primary" />
              <span>
                <span className="font-medium">{t('necessary')}</span>
                <span className="block text-muted-foreground">{t('necessaryBody')}</span>
              </span>
            </label>
            <label htmlFor={adsId} className="flex items-start gap-2">
              <input
                id={adsId}
                type="checkbox"
                checked={ads}
                onChange={(event) => setAds(event.target.checked)}
                className="mt-0.5 size-4 accent-primary"
                data-testid="consent-ads"
              />
              <span>
                <span className="font-medium">{t('ads')}</span>
                <span className="block text-muted-foreground">{t('adsBody')}</span>
              </span>
            </label>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => save(true)} disabled={pending} data-testid="consent-accept">
            {t('accept')}
          </Button>
          <Button onClick={() => save(false)} disabled={pending} data-testid="consent-reject">
            {t('reject')}
          </Button>
          {settings ? (
            <Button
              variant="outline"
              onClick={() => save(ads)}
              disabled={pending}
              data-testid="consent-save"
            >
              {t('save')}
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => setSettings(true)}
              disabled={pending}
              data-testid="consent-customize"
            >
              {t('customize')}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

/** Tercihleri yeniden açan bağlantı (alt bilgi). */
export function ConsentSettingsLink({ className }: { readonly className?: string }) {
  const t = useTranslations('web.consent');
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}
      className={className}
      data-testid="footer-consent"
    >
      {t('settingsLink')}
    </button>
  );
}
