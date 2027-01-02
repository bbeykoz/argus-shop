'use client';

import { formatNumber } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Alert, Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { BULK_FILE_MAX_BYTES } from '../../lib/bulk-upload';
import {
  changeable,
  PRICE_SCOPES,
  type PriceScope,
  type PriceSheetResult,
} from '../../lib/price-sheet';
import { priceSheetAction, priceSheetRunAction } from '../../server/actions/bulk-upload';
import { FilePicker } from '../file-picker';
import { useHydrated } from '../form-parts';
import { downloadSheet, Step, useAttempt } from './parts';
import { PriceTable } from './price-table';

const TIPS = ['blank', 'price', 'stock'] as const;

/**
 * Excel ile toplu fiyat ve stok güncelleme (ADR-0151): ürünler dosya olarak iner, satıcı yeni
 * değerleri yazar, yükler ve neyin neye döneceğini görüp onaylar. Uygulama aynı dosyanın yeniden
 * gönderilmesidir; eski değerler geri alma dosyasıyla döner.
 */
export function PriceSheet({
  locale,
  lowAt,
  warnPercent,
}: {
  readonly locale: Locale;
  readonly lowAt: number;
  readonly warnPercent: number;
}) {
  const t = useTranslations('web.priceSheet');
  const tUpload = useTranslations('web.bulkUpload');
  const tErrors = useTranslations('listing.errors');
  const hydrated = useHydrated();
  const { error, setError, attempt } = useAttempt();
  const [scope, setScope] = useState<PriceScope>('all');
  const [next, setNext] = useState<number | null>(null);
  const [empty, setEmpty] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<PriceSheetResult | null>(null);
  const [done, setDone] = useState(false);
  const [large, setLarge] = useState(false);
  const [pending, start] = useTransition();

  const download = (after: number) =>
    start(async () => {
      const data = await attempt(priceSheetAction(scope, after));
      if (!data) return;
      setEmpty(data.listings === 0);
      setNext(data.next);
      if (data.listings > 0) downloadSheet(data);
    });
  const send = (source: File, commit: boolean) => {
    const form = new FormData();
    form.set('file', source);
    start(async () => {
      const data = await attempt(priceSheetRunAction({ commit, large }, form));
      if (!data && commit) return;
      setResult(data);
      setDone(commit);
    });
  };
  const pick = async (chosen: File | undefined) => {
    if (!chosen) return;
    setResult(null);
    setDone(false);
    setLarge(false);
    if (chosen.size > BULK_FILE_MAX_BYTES) {
      setFile(null);
      setError(tErrors('bulkTooLarge', { max: BULK_FILE_MAX_BYTES / (1024 * 1024) }));
      return;
    }
    // İçerik hemen okunur: satıcı Excel'de düzeltip aynı adla yeniden seçebilir.
    const copy = new File([await chosen.arrayBuffer()], chosen.name);
    setFile(copy);
    send(copy, false);
  };

  const products = result?.products ?? [];
  const ready = result ? changeable(result, large) : [];
  const big = products.filter((product) => product.large && product.issues.length === 0);
  const tiles = [
    {
      key: 'price',
      count: products.filter((p) => p.prices.length > 0 && p.issues.length === 0).length,
    },
    {
      key: 'stock',
      count: products.filter((p) => p.stocks.length > 0 && p.issues.length === 0).length,
    },
    { key: 'faulty', count: products.filter((p) => p.issues.length > 0).length },
  ] as const;

  return (
    <fieldset
      disabled={!hydrated}
      className="flex min-w-0 flex-col gap-6"
      data-testid="price-sheet"
    >
      <Step number={1} title={t('steps.download')}>
        <div className="flex flex-wrap gap-2">
          {PRICE_SCOPES.map((value) => (
            <label
              key={value}
              className="relative cursor-pointer rounded-full bg-muted px-4 py-2 text-sm font-medium has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input
                type="radio"
                name="price-scope"
                checked={scope === value}
                onChange={() => {
                  setScope(value);
                  setNext(null);
                  setEmpty(false);
                }}
                className="sr-only"
                data-testid={`price-scope-${value}`}
              />
              {t(`scope.${value}`, { count: lowAt })}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="info"
            disabled={pending}
            onClick={() => download(0)}
            data-testid="price-download"
          >
            {t('download')}
          </Button>
          {next === null ? null : (
            <Button variant="outline" disabled={pending} onClick={() => download(next)}>
              {t('downloadNext')}
            </Button>
          )}
        </div>
        {next === null ? null : <p className="text-sm text-muted-foreground">{t('more')}</p>}
        {empty ? <Alert tone="info">{t(`empty.${scope}`)}</Alert> : null}
      </Step>
      <Step number={2} title={t('steps.fill')}>
        <ul className="grid gap-3 sm:grid-cols-3">
          {TIPS.map((key) => (
            <li key={key} className="rounded-xl bg-muted/60 p-3">
              <p className="font-semibold">{t(`tips.${key}.title`)}</p>
              <p className="text-sm text-muted-foreground">{t(`tips.${key}.text`)}</p>
            </li>
          ))}
        </ul>
      </Step>
      <Step number={3} title={t('steps.upload')}>
        <p className="text-sm text-muted-foreground">{t('uploadHint')}</p>
        <FilePicker
          accept=".xlsx,.csv"
          aria-label={t('steps.upload')}
          disabled={pending}
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = '';
            void pick(chosen);
          }}
          data-testid="price-file"
        />
        {file ? (
          <p className="text-sm" aria-live="polite">
            {pending ? tUpload('checking', { name: file.name }) : file.name}
          </p>
        ) : null}
        {result && result.missing.length > 0 ? (
          <Alert tone="danger" data-testid="price-missing">
            {t('missing', { columns: result.missing.join(', ') })}
          </Alert>
        ) : null}
        {result && result.ignored.length > 0 ? (
          <Alert tone="warning">
            {tUpload('result.ignored', { columns: result.ignored.join(', ') })}
          </Alert>
        ) : null}
        {result && result.missing.length === 0 && products.length === 0 ? (
          <Alert tone="info" data-testid="price-nothing">
            {t('nothing')}
          </Alert>
        ) : null}
        {done && result && result.updated > 0 ? (
          <Alert tone="success" data-testid="price-done">
            <p>{t('done', { count: result.updated })}</p>
            {result.undo ? (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => downloadSheet(result.undo!)}
                  data-testid="price-undo"
                >
                  {t('undo')}
                </Button>
                <span className="text-sm">{t('undoHint')}</span>
              </div>
            ) : null}
          </Alert>
        ) : null}
        {products.length > 0 ? (
          <>
            {done ? null : (
              <dl className="grid grid-cols-3 gap-2" data-testid="price-summary">
                {tiles.map(({ key, count }) => (
                  <div key={key} className="flex flex-col-reverse rounded-xl bg-muted/60 p-3">
                    <dt className="text-xs text-muted-foreground sm:text-sm">
                      {t(`tiles.${key}`)}
                    </dt>
                    <dd className="text-2xl font-bold tabular-nums">
                      {formatNumber(count, locale)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <PriceTable products={products} locale={locale} done={done} />
            {!done && big.length > 0 ? (
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-accent/60 p-3 text-sm">
                <input
                  type="checkbox"
                  checked={large}
                  onChange={(event) => setLarge(event.target.checked)}
                  className="mt-0.5 size-5 shrink-0 accent-primary"
                  data-testid="price-large"
                />
                <span>{t('large', { count: big.length, percent: warnPercent })}</span>
              </label>
            ) : null}
            {!done && file ? (
              <div className="flex flex-col items-start gap-2">
                <Button
                  disabled={pending || ready.length === 0}
                  aria-busy={pending}
                  onClick={() => send(file, true)}
                  data-testid="price-apply"
                >
                  {t('apply', { count: ready.length })}
                </Button>
                {ready.length < products.length ? (
                  <p className="text-sm text-muted-foreground">
                    {t('skipped', { count: products.length - ready.length })}
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
        {error ? (
          <Alert tone="danger" role="alert" data-testid="price-error">
            {error}
          </Alert>
        ) : null}
      </Step>
    </fieldset>
  );
}
