'use client';

import { Alert, Badge, Button, Card } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { OwnListingVideo } from '../../lib/listing-api';
import { canUploadVideo, VIDEO_ACCEPT, videoLength, videoType } from '../../lib/listing-video';
import { listingVideoAction, removeListingVideoAction } from '../../server/actions/listings';
import { PlayIcon } from './video-badge';

const POLL_MS = 3000;
const POLL_LIMIT = 200;
/** Kayıt programları süreyi birkaç kare fazla yazar (API ile aynı pay). */
const TOLERANCE_SECONDS = 0.5;

/** Tarayıcının okuyabildiği süre (saniye); okuyamadığı biçimde null, son denetim sunucuda. */
function readSeconds(file: File, type: string): Promise<number | null> {
  return new Promise((resolve) => {
    // Adres, dosyanın söylediği türle değil denetlenmiş video türüyle açılır.
    const url = URL.createObjectURL(new Blob([file], { type }));
    const video = document.createElement('video');
    const done = (value: number | null) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => done(null), 5000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}

/**
 * İlan videosu (rakip 3b, ADR-0123): boyut ve süre yüklemeden önce denetlenir, ilerleme çubuğu
 * gerçek aktarımı gösterir. Video işlenir ve onay bekler; ilan bu sırada videosuz yayında kalır.
 */
export function VideoField({
  listingId,
  initial,
  maxSeconds,
  maxMegabytes,
}: {
  readonly listingId: string;
  readonly initial: OwnListingVideo | null;
  readonly maxSeconds: number;
  readonly maxMegabytes: number;
}) {
  const t = useTranslations('web.wizard.video');
  const tFail = useTranslations('listing.videoFailReasons');
  const tReject = useTranslations('listing.rejectReasons');
  const locale = useLocale();
  const [video, setVideo] = useState<OwnListingVideo | null>(initial);
  /** Yükleme yüzdesi; yükleme yokken null. */
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<XMLHttpRequest | null>(null);

  // Adımdan çıkılınca yarım yükleme durur.
  useEffect(() => () => upload.current?.abort(), []);

  const processing = video?.status === 'PROCESSING';
  useEffect(() => {
    if (!processing) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries > POLL_LIMIT) clearInterval(timer);
      void listingVideoAction(listingId).then((fresh) => {
        if (fresh) setVideo(fresh.video);
      });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [processing, listingId]);

  const send = (file: File, type: string) => {
    const request = new XMLHttpRequest();
    upload.current = request;
    setProgress(0);
    const finish = (message: string | null) => {
      upload.current = null;
      setProgress(null);
      setError(message);
    };
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      const body = request.response as { video?: OwnListingVideo; message?: string } | null;
      if (request.status === 200 && body?.video) {
        setVideo(body.video);
        finish(null);
      } else {
        finish(body?.message || t('failed'));
      }
    };
    request.onerror = () => finish(t('failed'));
    request.onabort = () => finish(null);
    request.open('PUT', `/api/listings/${listingId}/video?locale=${locale}`);
    request.responseType = 'json';
    request.setRequestHeader('Content-Type', type);
    request.send(file);
  };

  const choose = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    setError(null);
    const type = videoType(file);
    if (!type) return setError(t('type'));
    if (file.size > maxMegabytes * 1024 * 1024) {
      return setError(
        t('tooLarge', { max: maxMegabytes, size: Math.ceil(file.size / (1024 * 1024)) }),
      );
    }
    const seconds = await readSeconds(file, type);
    if (seconds !== null && seconds > maxSeconds + TOLERANCE_SECONDS) {
      return setError(t('tooLong', { max: maxSeconds }));
    }
    send(file, type);
  };

  const remove = async () => {
    setRemoving(true);
    const result = await removeListingVideoAction(listingId);
    setRemoving(false);
    if (result.status === 'error') setError(result.message ?? t('failed'));
    else {
      setError(null);
      setVideo(null);
    }
  };

  const uploading = progress !== null;
  return (
    <Card
      className="flex flex-col gap-4"
      data-testid="video-field"
      data-status={uploading ? 'UPLOADING' : (video?.status ?? 'NONE')}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            {t('title')}
            <Badge tone="neutral">{t('optional')}</Badge>
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('hint', { seconds: maxSeconds, max: maxMegabytes })}
          </p>
        </div>
        {canUploadVideo(video) && !uploading ? (
          <Button variant="outline" onClick={() => input.current?.click()}>
            <span className="mr-2 inline-flex">
              <PlayIcon />
            </span>
            {video ? t('replace') : t('add')}
          </Button>
        ) : null}
        <input
          ref={input}
          type="file"
          accept={VIDEO_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label={t('add')}
          data-testid="video-input"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {uploading ? (
        <div className="flex flex-col gap-2">
          <div
            role="progressbar"
            aria-label={t('progressLabel')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-3 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="tabular-nums">
              {progress < 100 ? t('uploading', { percent: progress }) : t('saving')}
            </span>
            <Button size="sm" variant="ghost" onClick={() => upload.current?.abort()}>
              {t('cancel')}
            </Button>
          </div>
        </div>
      ) : null}
      {video && !uploading ? (
        <div className="flex flex-col gap-3 sm:flex-row">
          {video.media ? (
            <video
              src={video.media.url}
              poster={video.media.poster}
              width={video.media.width}
              height={video.media.height}
              controls
              muted
              playsInline
              preload="none"
              aria-label={t('title')}
              className="aspect-video w-full rounded-lg bg-black object-contain sm:w-72"
            />
          ) : null}
          <div className="flex flex-1 flex-col items-start gap-2">
            <p className="text-sm font-medium" role="status" data-testid="video-status">
              {t(`status.${video.status}`)}
              {video.media ? ` · ${videoLength(video.media.durationMs)}` : ''}
            </p>
            <p className="text-sm text-muted-foreground">
              {video.status === 'FAILED'
                ? tFail(video.failReason ?? 'processing_error')
                : video.status === 'REJECTED' && video.rejectCode
                  ? [tReject(video.rejectCode), video.rejectNote].filter(Boolean).join(': ')
                  : t(`explain.${video.status}`)}
            </p>
            <Button size="sm" variant="outline" disabled={removing} onClick={() => void remove()}>
              {t('remove')}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
