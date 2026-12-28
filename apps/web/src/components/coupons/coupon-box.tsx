'use client';

import { normalizeCouponCode } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Button, Field, fieldAria, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { CouponOutcome, CouponView } from '../../lib/coupons';
import { useHydrated } from '../form-parts';
import { Glyph } from '../world/glyph';
import { useCouponValue } from './coupon-ticket';

/**
 * Kupon kodu alanı: yazılan veya önerilen kod uygulanır, sonuç (indirim ya da neden) hemen
 * görünür. Sipariş formunun içinde durabilir: Enter siparişi göndermez, kuponu uygular.
 */
export function CouponBox({
  outcome,
  suggestions,
  locale,
  pending,
  onApply,
}: {
  readonly outcome: CouponOutcome | null;
  readonly suggestions: readonly CouponView[];
  readonly locale: Locale;
  readonly pending: boolean;
  /** `null`: kuponu kaldır. */
  readonly onApply: (code: string | null) => void;
}) {
  const t = useTranslations('web.coupons');
  const messages = useTranslations();
  const valueOf = useCouponValue(locale);
  const hydrated = useHydrated();
  const [input, setInput] = useState('');
  const [malformed, setMalformed] = useState(false);
  const applied = outcome && outcome.error === null ? outcome : null;
  const failed = outcome && outcome.error !== null ? outcome : null;

  if (applied) {
    return (
      <div
        className="flex items-center gap-3 rounded-lg border-2 border-dashed border-trust/60 bg-trust/10 p-3"
        role="status"
        data-testid="coupon-applied"
      >
        <span className="text-trust [&>svg]:size-6" aria-hidden>
          <Glyph name="ticket" strokeWidth={2} />
        </span>
        <p className="min-w-0 flex-1 text-sm">
          <span className="block font-bold tracking-wide">{applied.code}</span>
          <span className="text-trust">
            {t('saved', { amount: formatMoney(applied.discount, locale) })}
          </span>
        </p>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setInput('');
            onApply(null);
          }}
          data-testid="coupon-remove"
        >
          {t('remove')}
        </Button>
      </div>
    );
  }

  const apply = (raw: string) => {
    const code = normalizeCouponCode(raw);
    setMalformed(!code);
    if (code) onApply(code);
  };
  const reason = failed
    ? messages(
        (messages.has(failed.error as never)
          ? failed.error
          : 'payment.errors.couponNotFound') as never,
      )
    : null;
  const error = malformed
    ? t('malformed')
    : failed
      ? [
          `${failed.code}: ${reason}`,
          failed.missing ? t('missing', { amount: formatMoney(failed.missing, locale) }) : null,
        ]
          .filter(Boolean)
          .join(' ')
      : undefined;

  return (
    <div className="flex flex-col gap-2" aria-busy={pending} data-testid="coupon-box">
      <Field id="coupon-code" label={t('label')} error={error}>
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              apply(input);
            }}
            maxLength={40}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="uppercase"
            {...fieldAria('coupon-code', error)}
            data-testid="coupon-input"
          />
          <Button
            type="button"
            variant="outline"
            disabled={pending || !hydrated || input.trim() === ''}
            onClick={() => apply(input)}
            data-testid="coupon-apply"
          >
            {t('apply')}
          </Button>
        </div>
      </Field>
      {suggestions.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={t('suggestions')}>
          {suggestions.map((coupon) => (
            <li key={coupon.code}>
              <button
                type="button"
                disabled={pending || !hydrated}
                onClick={() => apply(coupon.code)}
                className="rounded-full border border-dashed border-trust/70 px-3 py-1 text-xs font-semibold text-trust transition-colors hover:bg-trust/10 disabled:opacity-60"
                data-testid={`coupon-suggestion-${coupon.code}`}
              >
                {t('suggestion', { code: coupon.code, value: valueOf(coupon) })}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
