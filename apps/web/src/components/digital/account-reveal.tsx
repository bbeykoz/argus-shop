'use client';

import { Alert, Button, Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { ACCOUNT_FIELDS, type AccountReveal } from '../../lib/digital';
import { checklistAction, revealAccountAction } from '../../server/actions/digital';

/**
 * Alıcının hesap bilgileri ve güvenlik kontrol listesi (ADR-0040). Bilgiler düğmeyle alınır
 * (her gösterim kaydedilir). Kontrol listesi tamamlanmadan sipariş onaylanamaz: alıcı şifreyi,
 * e-postayı ve kurtarma bilgilerini kendi bilgileriyle değiştirmiş olmalı.
 */
export function AccountRevealCard({
  orderId,
  checklistOpen,
  checklistConfirmedAt,
}: {
  readonly orderId: string;
  /** Kontrol listesi onaylanabilir (teslim edildi, henüz onaylanmadı). */
  readonly checklistOpen: boolean;
  readonly checklistConfirmedAt: string | null;
}) {
  const t = useTranslations('web.digital.account');
  const tList = useTranslations('digital.accountChecklist');
  const [reveal, setReveal] = useState<AccountReveal | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [confirmed, setConfirmed] = useState(checklistConfirmedAt !== null);
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();

  const show = () =>
    start(async () => {
      const result = await revealAccountAction(orderId);
      if (result.status === 'success' && result.data) {
        setReveal(result.data);
        setError(undefined);
      } else {
        setError(result.message);
      }
    });

  const confirm = () =>
    start(async () => {
      const result = await checklistAction(orderId);
      if (result.status === 'success') {
        setConfirmed(true);
        setError(undefined);
      } else {
        setError(result.message);
      }
    });

  const toggle = (item: string) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(item)) next.delete(item);
      else next.add(item);
      return next;
    });

  return (
    <Card className="flex flex-col gap-3" data-testid="account-reveal">
      <h2 className="font-semibold">{t('revealTitle')}</h2>
      {reveal ? (
        <>
          <dl
            className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"
            data-testid="account-details"
          >
            {ACCOUNT_FIELDS.map((field) => {
              const value = reveal.account[field];
              return value ? (
                <div key={field} className="contents">
                  <dt className="text-muted-foreground">{t(`fields.${field}`)}</dt>
                  <dd
                    className="font-mono break-all whitespace-pre-wrap select-all"
                    data-testid={`account-value-${field}`}
                  >
                    {value}
                  </dd>
                </div>
              ) : null;
            })}
          </dl>
          <p className="text-xs text-muted-foreground">{t('logged')}</p>
          {checklistOpen && !confirmed ? (
            <fieldset
              className="flex flex-col gap-2 border-t border-border pt-3"
              data-testid="account-checklist"
            >
              <legend className="text-sm font-semibold">{t('checklistTitle')}</legend>
              {reveal.checklist.map((item) => (
                <label key={item} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={checked.has(item)}
                    onChange={() => toggle(item)}
                    data-testid={`checklist-${item}`}
                  />
                  {tList(item)}
                </label>
              ))}
              <Button
                type="button"
                variant="trust"
                className="self-start"
                disabled={pending || reveal.checklist.some((item) => !checked.has(item))}
                onClick={confirm}
                data-testid="checklist-confirm"
              >
                {t('checklistConfirm')}
              </Button>
            </fieldset>
          ) : null}
        </>
      ) : (
        <Button
          type="button"
          variant="trust"
          className="self-start"
          onClick={show}
          disabled={pending}
          aria-busy={pending}
          data-testid="reveal-account"
        >
          {t('reveal')}
        </Button>
      )}
      {confirmed ? (
        <Alert tone="success" data-testid="checklist-done">
          {checklistOpen ? t('checklistDoneApprove') : t('checklistDone')}
        </Alert>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Card>
  );
}
