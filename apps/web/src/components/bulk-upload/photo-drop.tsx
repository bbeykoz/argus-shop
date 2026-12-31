'use client';

import { Alert, Button, buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '../../i18n/navigation';
import { BULK_MAX } from '../../lib/bulk-listings';
import { chunks, matchPhotos, type BulkUploadProduct } from '../../lib/bulk-upload';
import { bulkTransitionAction, type BulkResult } from '../../server/actions/bulk-listings';
import { listingPhotosAction, uploadListingPhotoAction } from '../../server/actions/listings';
import { FilePicker } from '../file-picker';
import { preparePhoto } from '../listing/prepare-photo';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
const PARALLEL = 2;
/** Fotoğraf başına en az süre: API'nin dakikalık istek sınırının altında kalınır. */
const PHOTO_PACE_MS = 1_100;
/** Yayınlamada parça başına en az süre; az üründe beklenmez. */
const PUBLISH_PACE_MS = 11_000;
const PACED_FROM = 100;
const READY_TRIES = 40;
const READY_POLL_MS = 3_000;
const READY_BATCH = 5;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** İşlenen fotoğrafı kalmayana kadar bekler; süre dolarsa yayın yine denenir (kural API'de). */
async function untilReady(ids: readonly string[]): Promise<void> {
  let waiting = [...ids];
  for (let tries = 0; waiting.length > 0 && tries < READY_TRIES; tries++) {
    const batch = waiting.slice(0, READY_BATCH);
    const photos = await Promise.all(batch.map((id) => listingPhotosAction(id)));
    const busy = batch.filter((_, i) => photos[i]?.some((p) => p.status === 'PROCESSING') ?? false);
    waiting = [...busy, ...waiting.slice(READY_BATCH)];
    if (busy.length > 0) await sleep(READY_POLL_MS);
  }
}

interface Progress {
  readonly done: number;
  readonly total: number;
}

/**
 * Taslakların fotoğrafları: dosya adı ürün koduyla eşleşir. Fotoğrafı yüklenen ürünler tek
 * düğmeyle yayınlanır; kalanlar İlanlarım'da taslak durur.
 */
export function PhotoDrop({
  drafts,
  maxPhotos,
}: {
  readonly drafts: readonly BulkUploadProduct[];
  readonly maxPhotos: number;
}) {
  const t = useTranslations('web.bulkUpload.photos');
  const [loaded, setLoaded] = useState<ReadonlyMap<string, number>>(new Map());
  const [progress, setProgress] = useState<Progress | null>(null);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [publishing, setPublishing] = useState<Progress | null>(null);
  const [published, setPublished] = useState<ReadonlySet<string>>(new Set());
  const [outcome, setOutcome] = useState<BulkResult | null>(null);
  const busy = progress !== null || publishing !== null;
  const open = drafts.filter((product) => !published.has(product.listingId!));
  const ready = open.filter((product) => (loaded.get(product.code) ?? 0) > 0);
  const titles = new Map(drafts.map((product) => [product.listingId!, product.title]));

  const add = async (files: readonly File[]) => {
    if (files.length === 0) return;
    const ids = new Map(open.map((product) => [product.code, product.listingId!]));
    const { matched, unmatched, extra } = matchPhotos(files, [...ids.keys()], loaded, maxPhotos);
    const failed: string[] = [
      ...unmatched.map((name) => t('unmatched', { name })),
      ...extra.map((name) => t('extra', { name, max: maxPhotos })),
    ];
    setProblems(failed);
    if (matched.length === 0) return;
    setProgress({ done: 0, total: matched.reduce((sum, { files: own }) => sum + own.length, 0) });
    // Aynı ürünün fotoğrafları sırayla, farklı ürünler ikişer yüklenir: ilki vitrin fotoğrafı kalır.
    const queue = [...matched];
    const uploadOne = async (code: string, file: File) => {
      try {
        const form = new FormData();
        form.set('photo', await preparePhoto(file));
        const result = await uploadListingPhotoAction(ids.get(code)!, form);
        if (result.status === 'error') throw new Error(result.message);
        setLoaded((now) => new Map(now).set(code, (now.get(code) ?? 0) + 1));
      } catch (error) {
        const reason = error instanceof Error && error.message ? error.message : '';
        failed.push(t('failed', { name: file.name, reason }));
        setProblems([...failed]);
      }
      setProgress((now) => (now ? { ...now, done: now.done + 1 } : now));
    };
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          for (const file of next.files) {
            await Promise.all([uploadOne(next.code, file), sleep(PHOTO_PACE_MS)]);
          }
        }
      }),
    );
    setProgress(null);
  };

  const publish = async () => {
    const ids = ready.map((product) => product.listingId!);
    setOutcome(null);
    setPublishing({ done: 0, total: ids.length });
    let done = 0;
    const failed: { id: string; message: string }[] = [];
    try {
      for (const chunk of chunks(ids, BULK_MAX)) {
        await untilReady(chunk);
        const [result] = await Promise.all([
          bulkTransitionAction(chunk, 'publish'),
          ids.length > PACED_FROM ? sleep(PUBLISH_PACE_MS) : null,
        ]);
        const bad = new Set(result.failed.map((row) => row.id));
        done += result.done;
        failed.push(...result.failed);
        setPublished((now) => new Set([...now, ...chunk.filter((id) => !bad.has(id))]));
        setPublishing({ done: done + failed.length, total: ids.length });
        setOutcome({ done, failed: [...failed] });
      }
    } catch {
      // Bağlantı koptu: yayınlananlar listeden düştü, düğme kalanlar için yeniden denenir.
      setProblems([t('interrupted')]);
    }
    setPublishing(null);
  };

  const now = publishing ?? progress;
  return (
    <div className="flex flex-col gap-4" data-testid="bulk-photos">
      <p className="text-sm text-muted-foreground">
        {t('hint', { example: open[0]?.code ?? drafts[0]!.code, max: maxPhotos })}
      </p>
      {open.length > 0 ? (
        <FilePicker
          multiple
          accept={ACCEPT}
          aria-label={t('choose')}
          disabled={busy}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = '';
            void add(files);
          }}
          data-testid="bulk-photo-input"
        />
      ) : null}
      {now ? (
        <div className="flex flex-col gap-1">
          <progress
            max={now.total}
            value={now.done}
            aria-label={t(publishing ? 'publishing' : 'uploading', { ...now })}
            className="h-2 w-full overflow-hidden rounded-full accent-primary"
          />
          <p className="text-sm" aria-live="polite">
            {t(publishing ? 'publishing' : 'uploading', { ...now })}
          </p>
        </div>
      ) : null}
      {problems.length > 0 ? (
        <Alert tone="warning" data-testid="bulk-photo-problems">
          <ul className="max-h-40 list-inside list-disc overflow-auto">
            {problems.map((problem, i) => (
              <li key={i}>{problem}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {open.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={t('list')}>
          {open.map((product) => {
            const count = loaded.get(product.code) ?? 0;
            return (
              <li
                key={product.code}
                className={
                  count > 0
                    ? 'rounded-full bg-trust/15 px-3 py-1 text-sm font-medium'
                    : 'rounded-full bg-muted px-3 py-1 text-sm text-muted-foreground'
                }
                data-testid="bulk-photo-product"
                data-photos={count}
              >
                {t('product', { code: product.code, count })}
              </li>
            );
          })}
        </ul>
      ) : null}
      {outcome && outcome.done > 0 ? (
        <Alert tone="success" data-testid="bulk-published">
          {t('published', { count: outcome.done })}
        </Alert>
      ) : null}
      {outcome && outcome.failed.length > 0 ? (
        <Alert tone="danger" data-testid="bulk-publish-failed">
          <ul className="list-inside list-disc">
            {outcome.failed.map((row) => (
              <li key={row.id}>
                <strong>{titles.get(row.id)}</strong> {row.message}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {open.length > 0 ? (
          <Button
            variant="trust"
            disabled={busy || ready.length === 0}
            aria-busy={publishing !== null}
            onClick={() => void publish()}
            data-testid="bulk-publish-all"
          >
            {t('publish', { count: ready.length })}
          </Button>
        ) : null}
        <Link
          href={{
            pathname: '/account/listings',
            query: open.length > 0 ? { status: 'DRAFT' } : {},
          }}
          className={buttonVariants({ variant: 'outline' })}
        >
          {t(open.length > 0 ? 'later' : 'listings')}
        </Link>
      </div>
    </div>
  );
}
