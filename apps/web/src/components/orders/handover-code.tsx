import { Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import QRCode from 'qrcode';
import type { HandoverCode } from '../../lib/orders';
import { RotateHandoverButton } from './rotate-handover-button';

/**
 * Satıcının elden teslim kodu (ADR-0033): buluşmada alıcıya gösterilir. QR sunucuda SVG olarak
 * üretilir (dış hizmete gitmez). Kod herkese açık sayfada görünmez; yalnızca satıcının
 * sipariş sayfasında.
 */
export async function HandoverCodeCard({
  orderId,
  code,
}: {
  readonly orderId: string;
  readonly code: HandoverCode;
}) {
  const t = await getTranslations('web.orders');
  const svg = await QRCode.toString(code.qr, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return (
    <Card className="flex flex-col items-center gap-3 text-center" data-testid="handover-code">
      <h2 className="font-semibold">{t('handover.sellerTitle')}</h2>
      <p className="text-sm text-muted-foreground">{t('handover.sellerHint')}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
        alt={t('handover.qrLabel')}
        className="w-56 rounded-md bg-white p-2"
        data-testid="handover-qr"
      />
      <p className="font-mono text-3xl font-bold tracking-[0.3em]" data-testid="handover-pin">
        {code.pin}
      </p>
      <p className="text-xs text-muted-foreground">
        {t('handover.attemptsLeft', { count: code.attemptsLeft })}
      </p>
      <RotateHandoverButton orderId={orderId} />
    </Card>
  );
}
