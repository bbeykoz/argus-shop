'use client';

import { Alert, Button, Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { codesText, type RevealedCodes } from '../../lib/digital';
import { revealCodesAction } from '../../server/actions/digital';

/**
 * Alıcının kodları (anında teslim, ADR-0038). Kodlar düğmeyle alınır: her gösterim zaman, IP ve
 * cihazla kaydedilir (uyuşmazlıkta kanıt). Sayfa yenilenince yeniden gizlenir.
 */
export function CodeReveal({
  orderId,
  viewedAt,
}: {
  readonly orderId: string;
  readonly viewedAt: string | null;
}) {
  const t = useTranslations('web.digital.codes');
  const [codes, setCodes] = useState<RevealedCodes | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const reveal = () =>
    start(async () => {
      const result = await revealCodesAction(orderId);
      if (result.status === 'success' && result.data) {
        setCodes(result.data);
        setError(undefined);
      } else {
        setError(result.message);
      }
    });

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
    } catch {
      setCopied(null);
    }
  };

  return (
    <Card className="flex flex-col gap-3" data-testid="code-reveal">
      <h2 className="font-semibold">{t('title')}</h2>
      {codes ? (
        <>
          <ol className="flex flex-col gap-2" data-testid="digital-codes">
            {codes.codes.map((c, index) => (
              <li
                key={`${c.hint}-${index}`}
                className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
              >
                <code className="font-mono text-sm break-all select-all" data-testid="digital-code">
                  {c.code}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void copy(c.code, String(index))}
                >
                  {copied === String(index) ? t('copied') : t('copy')}
                </Button>
              </li>
            ))}
          </ol>
          {codes.codes.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => void copy(codesText(codes.codes), 'all')}
            >
              {copied === 'all' ? t('copied') : t('copyAll')}
            </Button>
          ) : null}
          <p className="text-xs text-muted-foreground">{t('logged')}</p>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {viewedAt ? t('hiddenAgain') : t('ready')}
          </p>
          <Button
            type="button"
            variant="trust"
            className="self-start"
            onClick={reveal}
            disabled={pending}
            aria-busy={pending}
            data-testid="reveal-codes"
          >
            {t('reveal')}
          </Button>
        </>
      )}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Card>
  );
}
