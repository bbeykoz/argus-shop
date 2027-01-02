'use client';

import { Alert, Button, buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { useHydrated } from '../form-parts';

interface Card {
  readonly file: File;
  readonly url: string;
}

/**
 * Hikâye kartı (ADR-0150): ilanın Instagram ve WhatsApp hikâyesine hazır dikey görseli. Görsel
 * yalnızca pencere açılınca istenir; paylaşım menüsü olmayan cihazda indirilir.
 */
export function StoryButton({
  image,
  fileName,
  url,
  title,
}: {
  readonly image: string;
  readonly fileName: string;
  readonly url: string;
  readonly title: string;
}) {
  const t = useTranslations('web.story');
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const hydrated = useHydrated();
  const [card, setCard] = useState<Card | null>(null);
  const [failed, setFailed] = useState(false);
  const cardUrl = card?.url;
  useEffect(
    () => () => {
      if (cardUrl) URL.revokeObjectURL(cardUrl);
    },
    [cardUrl],
  );

  const open = async () => {
    dialog.current?.showModal();
    if (card) return;
    setFailed(false);
    try {
      const response = await fetch(image);
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      setCard({
        file: new File([blob], fileName, { type: 'image/png' }),
        url: URL.createObjectURL(blob),
      });
    } catch {
      setFailed(true);
    }
  };
  const sharable =
    card !== null &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [card.file] });

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!hydrated}
        onClick={() => void open()}
        data-testid="story-open"
      >
        <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-none stroke-current stroke-2">
          <circle cx="12" cy="12" r="9" strokeDasharray="4 2.5" />
          <path d="M12 8v8M8 12h8" strokeLinecap="round" />
        </svg>
        {t('open')}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(44rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card-solid p-0 text-foreground backdrop:bg-black/70"
        data-testid="story-dialog"
      >
        <div className="grid gap-6 p-5 sm:grid-cols-[minmax(0,17rem)_1fr] sm:p-6">
          <div className="mx-auto w-full max-w-60 rounded-[2rem] border-4 border-foreground/80 bg-black p-1.5 shadow-2xl sm:max-w-none">
            <div className="relative aspect-[9/16] overflow-hidden rounded-[1.5rem] bg-muted">
              {card ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={card.url}
                  alt={t('alt', { title })}
                  className="size-full object-cover"
                  data-testid="story-image"
                />
              ) : (
                <p
                  role="status"
                  className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-muted-foreground"
                >
                  {failed ? null : t('drawing')}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-col justify-center gap-4">
            <div className="flex flex-col gap-1">
              <h2 id={`${id}-title`} className="text-xl font-bold">
                {t('title')}
              </h2>
              <p className="text-sm text-muted-foreground">{t('hint')}</p>
            </div>
            {failed ? <Alert tone="danger">{t('failed')}</Alert> : null}
            <div className="flex flex-col gap-2">
              {sharable ? (
                <Button
                  type="button"
                  onClick={() =>
                    void navigator.share({ files: [card.file], title }).catch(() => undefined)
                  }
                  data-testid="story-share"
                >
                  {t('share')}
                </Button>
              ) : null}
              {card ? (
                <a
                  href={card.url}
                  download={fileName}
                  className={buttonVariants({ variant: sharable ? 'outline' : 'default' })}
                  data-testid="story-download"
                >
                  {t('download')}
                </a>
              ) : null}
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`}
                target="_blank"
                rel="noreferrer noopener"
                className={buttonVariants({ variant: 'trust' })}
                data-testid="story-whatsapp"
              >
                {t('whatsapp')}
              </a>
              <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>
                {t('close')}
              </Button>
            </div>
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-xs text-muted-foreground">
              <li>{t('steps.save')}</li>
              <li>{t('steps.story')}</li>
              <li>{t('steps.link')}</li>
            </ol>
          </div>
        </div>
      </dialog>
    </>
  );
}
