'use client';

import type { FormState } from '@argus/bff';
import type { ParcelSize, ShippingPayer } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { Alert, Button, Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition, type ReactNode } from 'react';
import {
  BULK_FILE_MAX_BYTES,
  creatable,
  draftsOf,
  faulty,
  type BulkUploadResult,
} from '../../lib/bulk-upload';
import type { CategoryLeaf, CategoryTreeNode } from '../../lib/category-search';
import type { PlaceView } from '../../lib/listing-api';
import { bulkTemplateAction, bulkUploadAction } from '../../server/actions/bulk-upload';
import { FilePicker } from '../file-picker';
import { useHydrated } from '../form-parts';
import { CategoryPicker } from './category-picker';
import { PhotoDrop } from './photo-drop';
import { PlaceFields } from './place-fields';
import { ProductTable } from './product-table';

const PAYERS = ['BUYER', 'SELLER'] as const;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function Step({
  number,
  title,
  children,
}: {
  readonly number: number;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="flex items-center gap-3 text-lg font-semibold">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
        >
          {number}
        </span>
        {title}
      </h2>
      {children}
    </Card>
  );
}

function download({ name, file }: { readonly name: string; readonly file: string }) {
  const bytes = Uint8Array.from(atob(file), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // İndirme başlamadan adres silinmesin.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Excel ile toplu yükleme (ADR-0139): kategori ve şablon, gönderim bilgileri, dosyanın denetimi,
 * fotoğraflar ve yayın. Dosya seçilince içeriği hemen okunur: satıcı Excel'de düzeltip aynı adla
 * yeniden seçebilir. Taslaklar aynı dosyanın yeniden gönderilmesiyle oluşur.
 */
export function BulkUpload({
  market,
  locale,
  tree,
  regions,
  parcels,
  maxPhotos,
}: {
  readonly market: Market;
  readonly locale: Locale;
  readonly tree: readonly CategoryTreeNode[];
  readonly regions: readonly PlaceView[];
  readonly parcels: readonly { readonly size: ParcelSize; readonly price: string }[];
  readonly maxPhotos: number;
}) {
  const t = useTranslations('web.bulkUpload');
  const tDelivery = useTranslations('web.wizard.delivery');
  const tErrors = useTranslations('listing.errors');
  const tCommon = useTranslations('common.errors');
  const hydrated = useHydrated();
  const [category, setCategory] = useState<CategoryLeaf | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [parcelSize, setParcelSize] = useState<ParcelSize>('S');
  const [payer, setPayer] = useState<ShippingPayer>('BUYER');
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<BulkUploadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  /** Bağlantı hatası sayfayı düşürmesin; sonuç yoksa mesajı yazılır. */
  const attempt = async <T,>(task: Promise<FormState<T>>): Promise<T | null> => {
    setError(null);
    try {
      const state = await task;
      if (state.status !== 'error' && state.data !== undefined) return state.data;
      setError(state.message ?? tCommon('unavailable'));
    } catch {
      setError(tCommon('unavailable'));
    }
    return null;
  };
  const template = (id: string) =>
    start(async () => {
      const data = await attempt(bulkTemplateAction(id));
      if (data) download(data);
    });
  const send = (source: File, commit: boolean) => {
    if (!category || !placeId) return;
    const form = new FormData();
    form.set('file', source);
    const target = { categoryId: category.id, placeId, parcelSize, shippingPayer: payer };
    start(async () => {
      const data = await attempt(bulkUploadAction(target, commit, form));
      if (data) setResult(data);
      else if (!commit) setResult(null);
    });
  };
  const pick = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (chosen.size > BULK_FILE_MAX_BYTES) {
      setFile(null);
      setResult(null);
      setError(tErrors('bulkTooLarge', { max: BULK_FILE_MAX_BYTES / (1024 * 1024) }));
      return;
    }
    const copy = new File([await chosen.arrayBuffer()], chosen.name);
    setFile(copy);
    send(copy, false);
  };
  const fresh = result ? creatable(result) : [];
  const broken = result ? faulty(result) : [];
  const drafts = result ? draftsOf(result) : [];

  return (
    <fieldset
      disabled={!hydrated}
      className="flex min-w-0 flex-col gap-6"
      data-testid="bulk-upload"
    >
      <Step number={1} title={t('steps.template')}>
        <CategoryPicker
          tree={tree}
          value={category}
          onChange={(leaf) => {
            setCategory(leaf);
            setFile(null);
            setResult(null);
            setError(null);
          }}
        />
        {category ? (
          <div className="flex flex-col items-start gap-2">
            <Button
              variant="info"
              disabled={pending}
              onClick={() => template(category.id)}
              data-testid="bulk-template"
            >
              {t('template.download')}
            </Button>
            <p className="text-sm text-muted-foreground">{t('template.hint')}</p>
          </div>
        ) : null}
      </Step>
      {category ? (
        <Step number={2} title={t('steps.shipping')}>
          <p className="text-sm text-muted-foreground">{t('shippingHint')}</p>
          <PlaceFields market={market} regions={regions} onChange={setPlaceId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-semibold">{tDelivery('parcel.title')}</legend>
              {parcels.map(({ size, price }) => (
                <label key={size} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="bulk-parcel"
                    checked={parcelSize === size}
                    onChange={() => setParcelSize(size)}
                  />
                  <span>{tDelivery(`parcel.${size}`)}</span>
                  <span className="text-muted-foreground">{price}</span>
                </label>
              ))}
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-semibold">{tDelivery('payer.title')}</legend>
              {PAYERS.map((option) => (
                <label key={option} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="bulk-payer"
                    checked={payer === option}
                    onChange={() => setPayer(option)}
                  />
                  {tDelivery(`payer.${option}`)}
                </label>
              ))}
            </fieldset>
          </div>
        </Step>
      ) : null}
      {category ? (
        <Step number={3} title={t('steps.file')}>
          <p className="text-sm text-muted-foreground">{t(placeId ? 'fileHint' : 'placeFirst')}</p>
          <FilePicker
            accept=".xlsx,.csv"
            aria-label={t('steps.file')}
            disabled={!placeId || pending}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              // Aynı adlı dosya düzeltilip yeniden seçilebilsin.
              event.target.value = '';
              void pick(chosen);
            }}
            data-testid="bulk-file"
          />
          {file ? (
            <p className="text-sm" aria-live="polite">
              {pending ? t('checking', { name: file.name }) : file.name}
            </p>
          ) : null}
          {result && result.missing.length > 0 ? (
            <Alert tone="danger" data-testid="bulk-missing">
              {t('result.missing', { columns: result.missing.join(', ') })}
            </Alert>
          ) : null}
          {result && result.ignored.length > 0 ? (
            <Alert tone="warning">
              {t('result.ignored', { columns: result.ignored.join(', ') })}
            </Alert>
          ) : null}
          {result && result.missing.length === 0 && result.products.length === 0 ? (
            <Alert tone="info">{t('result.empty')}</Alert>
          ) : null}
          {result && result.products.length > 0 ? (
            <>
              <p className="font-semibold" data-testid="bulk-summary">
                {t('result.summary', {
                  ready: fresh.length,
                  faulty: broken.length,
                  added: result.products.length - fresh.length - broken.length,
                })}
              </p>
              <ProductTable products={result.products} locale={locale} />
              {fresh.length > 0 && file ? (
                <div className="flex flex-col items-start gap-2">
                  <Button
                    disabled={pending || !placeId}
                    aria-busy={pending}
                    onClick={() => send(file, true)}
                    data-testid="bulk-create"
                  >
                    {t('result.create', { count: fresh.length })}
                  </Button>
                  {broken.length > 0 ? (
                    <p className="text-sm text-muted-foreground">{t('result.skipFaulty')}</p>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </Step>
      ) : null}
      {error ? (
        <Alert tone="danger" role="alert" data-testid="bulk-error">
          {error}
        </Alert>
      ) : null}
      {drafts.length > 0 ? (
        <Step number={4} title={t('steps.photos')}>
          <PhotoDrop drafts={drafts} maxPhotos={maxPhotos} />
        </Step>
      ) : null}
    </fieldset>
  );
}
