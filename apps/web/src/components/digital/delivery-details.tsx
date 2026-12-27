import { Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { DeliveryDetails } from '../../lib/digital';

/**
 * Elle teslimin ayrıntısı (ADR-0039): alıcının teslim bilgisi (karakter adı, sunucu), satıcının
 * notu ve kanıt ekran görüntüleri. Görsel adresleri kısa sürelidir (sayfa yenilenince yenilenir).
 */
export async function DeliveryDetailsCard({ details }: { readonly details: DeliveryDetails }) {
  const t = await getTranslations('web.digital.delivery');
  const waiting = !details.note && !details.deliveredAt;
  // Notsuz ve kanıtsız teslimde gösterilecek bilgi yoktur.
  if (!waiting && !details.note && !details.buyerNote && details.proofs.length === 0) return null;
  return (
    <Card className="flex flex-col gap-3 text-sm" data-testid="delivery-details">
      <h2 className="font-semibold">{t('title')}</h2>
      {details.buyerNote ? (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">{t(`buyerNote.${details.role}`)}</span>
          <p className="whitespace-pre-wrap" data-testid="delivery-buyer-note">
            {details.buyerNote}
          </p>
        </div>
      ) : null}
      {details.note ? (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">{t('sellerNote')}</span>
          <p className="whitespace-pre-wrap" data-testid="delivery-note-view">
            {details.note}
          </p>
        </div>
      ) : waiting ? (
        <p className="text-muted-foreground">{t(`waiting.${details.role}`)}</p>
      ) : null}
      {details.proofs.length > 0 ? (
        <ul className="flex flex-wrap gap-2" data-testid="delivery-proofs">
          {details.proofs.map((proof, index) => (
            <li key={proof.url}>
              <a href={proof.url} target="_blank" rel="noopener noreferrer">
                {/* Süreli imzalı adres: next/image önbelleğine alınmaz. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={proof.url}
                  alt={t('proofAlt', { index: index + 1 })}
                  width={96}
                  height={96}
                  loading="lazy"
                  decoding="async"
                  className="h-24 w-24 rounded-md border border-border object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
