'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import type { ReviewPhoto } from '../../lib/reviews';
import { uploadReviewPhotoAction } from '../../server/actions/reviews';
import { preparePhoto } from '../listing/prepare-photo';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

/** Yorumdaki fotoğraf: kayıtlı fotoğrafın kimliği ya da yeni yüklemenin anahtarı. */
interface Item {
  readonly ref: string;
  readonly preview: string;
}

/**
 * Yoruma fotoğraf (ADR-0137): seçilen fotoğraf tarayıcıda küçültülür ve hemen yüklenir; formla
 * yalnızca anahtarlar gider. Yükleme sürerken `onBusyChange(true)` gönderimi kapatır.
 */
export function ReviewPhotoField({
  orderId,
  initial,
  max,
  error,
  onBusyChange,
}: {
  readonly orderId: string;
  readonly initial: readonly ReviewPhoto[];
  readonly max: number;
  readonly error: string | undefined;
  readonly onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations('web.reviews.photos');
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<readonly Item[]>(() =>
    initial.map(({ id, thumb }) => ({ ref: id, preview: thumb })),
  );
  const [uploading, setUploading] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const room = max - items.length - uploading;

  const uploadOne = async (file: File): Promise<string | null> => {
    let prepared: File;
    try {
      prepared = await preparePhoto(file);
    } catch {
      return t('unreadable');
    }
    const form = new FormData();
    form.set('photo', prepared);
    const result = await uploadReviewPhotoAction(orderId, form);
    const key = result.data?.key;
    if (result.status !== 'success' || !key) return result.message ?? t('failed');
    setItems((list) => [...list, { ref: key, preview: URL.createObjectURL(prepared) }]);
    return null;
  };

  const add = async (list: FileList | null) => {
    const picked = [...(list ?? [])];
    if (input.current) input.current.value = '';
    const files = picked.slice(0, Math.max(0, room));
    setNotice(picked.length > files.length ? t('limit', { max }) : null);
    if (files.length === 0) return;
    setUploading(files.length);
    onBusyChange(true);
    for (const file of files) {
      const problem = await uploadOne(file).catch(() => t('failed'));
      if (problem) setNotice(problem);
      setUploading((count) => count - 1);
    }
    onBusyChange(false);
  };

  const remove = (item: Item) => {
    if (item.preview.startsWith('blob:')) URL.revokeObjectURL(item.preview);
    setItems((list) => list.filter((other) => other.ref !== item.ref));
    setNotice(null);
  };

  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-describedby={error ? 'review-photos-error' : undefined}
      data-testid="review-photo-field"
    >
      <legend className="mb-1 text-sm font-medium">{t('label')}</legend>
      <p className="text-xs text-muted-foreground">{t('hint', { max })}</p>
      {/* Alan formda var: hiç fotoğraf kalmasa da liste gönderilir. */}
      <input type="hidden" name="withPhotos" value="1" />
      <ul className="flex flex-wrap gap-2">
        {items.map((item, index) => (
          <li key={item.ref} className="relative size-20">
            <input type="hidden" name="photos" value={item.ref} />
            {/* eslint-disable-next-line @next/next/no-img-element -- yerel ya da 320 px önizleme */}
            <img
              src={item.preview}
              alt=""
              className="size-full rounded-lg border border-border object-cover"
              data-testid="review-photo-preview"
            />
            <button
              type="button"
              onClick={() => remove(item)}
              aria-label={t('remove', { position: index + 1 })}
              className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-black/80 text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <svg aria-hidden viewBox="0 0 12 12" width={10} height={10} stroke="currentColor">
                <path d="M2 2l8 8M10 2l-8 8" strokeWidth={2} />
              </svg>
            </button>
          </li>
        ))}
        {room > 0 ? (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="grid size-20 place-items-center rounded-lg border-2 border-dashed border-input text-muted-foreground transition hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={t('add')}
              title={t('add')}
            >
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                width={28}
                height={28}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinejoin="round"
              >
                <path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
            </button>
          </li>
        ) : null}
      </ul>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        tabIndex={-1}
        className="sr-only"
        aria-label={t('add')}
        data-testid="review-photo-input"
        onChange={(event) => void add(event.target.files)}
      />
      <p role="status" className="text-xs text-muted-foreground empty:hidden">
        {uploading > 0 ? t('uploading') : null}
      </p>
      {error || notice ? (
        <p id="review-photos-error" role="alert" className="text-xs font-medium text-danger">
          {error ?? notice}
        </p>
      ) : null}
    </fieldset>
  );
}
