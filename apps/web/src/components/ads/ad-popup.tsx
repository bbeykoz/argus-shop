'use client';

import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { POPUP_STORAGE_PREFIX, popupDue, type AdItem, type AdSlot } from '../../lib/ads';
import { adClickHref, AdPicture, WhyThisAd } from './ad-banner';
import { recordImpression } from './impressions';

const MOBILE = '(max-width: 767px)';

/**
 * Açılış pop-up'ı (ADR-0059): `hours` saatte bir. Masaüstünde hemen, mobilde küçük biçimde ve
 * gecikmeyle; mobil görseli yoksa mobilde gösterilmez. Yerel `<dialog>`: Esc ile kapanır, odak
 * pencerede kalır. Ödeme, giriş, mesaj ve hesap sayfalarına konmaz (yalnızca gezinme sayfaları).
 */
export function AdPopup({
  slot,
  item,
  hours,
  mobileDelaySeconds,
}: {
  readonly slot: AdSlot;
  readonly item: AdItem;
  readonly hours: number;
  readonly mobileDelaySeconds: number;
}) {
  const t = useTranslations('web.ads');
  const dialog = useRef<HTMLDialogElement>(null);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const key = `${POPUP_STORAGE_PREFIX}${slot}`;
    let stored: string | null;
    try {
      stored = localStorage.getItem(key);
    } catch {
      return; // Depo kapalıysa sıklık izlenemez: pop-up gösterilmez.
    }
    if (!popupDue(stored, Date.now(), hours)) return;
    const isMobile = window.matchMedia(MOBILE).matches;
    if (isMobile && !item.mobile) return;
    setMobile(isMobile);
    const timer = setTimeout(
      () => {
        const element = dialog.current;
        if (!element || element.open) return;
        element.showModal();
        try {
          localStorage.setItem(key, String(Date.now()));
        } catch {
          // Yazılamazsa bir sonraki sayfada yeniden denenir; kabul edilebilir.
        }
        recordImpression(item.token);
      },
      isMobile ? mobileDelaySeconds * 1000 : 300,
    );
    return () => clearTimeout(timer);
  }, [slot, item, hours, mobileDelaySeconds]);

  const close = () => dialog.current?.close();
  const image = mobile && item.mobile ? { ...item, desktop: item.mobile, mobile: null } : item;
  return (
    <dialog
      ref={dialog}
      aria-label={t('popupLabel')}
      className="m-auto max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-card p-3 text-foreground shadow-xl backdrop:bg-black/50"
      data-testid={`ad-popup-${slot}`}
      onClick={(event) => {
        // Arka plana tıklama kapatır (pencerenin kendisi hedefse).
        if (event.target === dialog.current) close();
      }}
    >
      <div className="flex items-center justify-between gap-4 pb-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {t('label')}
        </span>
        <Button variant="ghost" size="sm" onClick={close} data-testid="ad-popup-close">
          {t('close')}
        </Button>
      </div>
      <a
        href={adClickHref(item.token)}
        target="_blank"
        rel="sponsored noopener noreferrer"
        onClick={close}
        className="block"
      >
        <AdPicture item={image} eager />
      </a>
      <div className="pt-2">
        <WhyThisAd item={item} />
      </div>
    </dialog>
  );
}
