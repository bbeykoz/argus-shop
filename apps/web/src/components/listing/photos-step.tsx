'use client';

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Alert, Badge, Button, Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { OwnPhoto } from '../../lib/listing-api';
import { nextStep } from '../../lib/listing-wizard';
import type { PhotoIssue } from '../../lib/photo-quality';
import {
  listingPhotosAction,
  removeListingPhotoAction,
  reorderListingPhotosAction,
  uploadListingPhotoAction,
} from '../../server/actions/listings';
import { preparePhoto } from './prepare-photo';
import { StepFooter, useStepSave, type StepContext } from './step-nav';

interface Upload {
  readonly key: string;
  readonly name: string;
  readonly phase: 'preparing' | 'uploading' | 'error';
  readonly message?: string;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
const POLL_MS = 1500;
const POLL_LIMIT = 60;
const PARALLEL = 2;

/**
 * Fotoğraflar (ADR-0013): istemcide sıkıştırılır, sırayla yüklenir, sunucuda işlenir (durum
 * yoklanır). Sürükle-bırak veya klavyeyle sıralanır; ilk fotoğraf vitrin fotoğrafıdır.
 */
export function PhotosStep({
  context,
  initial,
  max,
  min,
  children,
}: {
  readonly context: StepContext;
  readonly initial: readonly OwnPhoto[];
  readonly max: number;
  readonly min: number;
  /** Fotoğrafların altındaki ek alan (ilan videosu). */
  readonly children?: ReactNode;
}) {
  const t = useTranslations('web.wizard.photos');
  const tFail = useTranslations('listing.photoFailReasons');
  const step = useStepSave(context);
  const [photos, setPhotos] = useState<readonly OwnPhoto[]>(initial);
  const [uploads, setUploads] = useState<readonly Upload[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  // Bu oturumda eklenen fotoğrafların kusurları; yayınlamayı engellemez.
  const [issues, setIssues] = useState<Readonly<Record<string, readonly PhotoIssue[]>>>({});
  const input = useRef<HTMLInputElement>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // İşlenen fotoğraf varken durum yoklanır.
  const processing = photos.some((p) => p.status === 'PROCESSING');
  useEffect(() => {
    if (!processing) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries > POLL_LIMIT) clearInterval(timer);
      void listingPhotosAction(context.listingId).then((fresh) => {
        if (fresh) setPhotos(fresh);
      });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [processing, context.listingId]);

  const patch = (key: string, change: Partial<Upload> | null) =>
    setUploads((list) =>
      change === null
        ? list.filter((u) => u.key !== key)
        : list.map((u) => (u.key === key ? { ...u, ...change } : u)),
    );

  const uploadOne = async (upload: Upload, file: File) => {
    let prepared: File;
    let found: readonly PhotoIssue[] = [];
    try {
      prepared = await preparePhoto(file, (list) => {
        found = list;
      });
    } catch {
      patch(upload.key, { phase: 'error', message: t('unreadable') });
      return;
    }
    patch(upload.key, { phase: 'uploading' });
    const form = new FormData();
    form.set('photo', prepared);
    const result = await uploadListingPhotoAction(context.listingId, form);
    const photo = result.data?.photo;
    if (result.status === 'error' || !photo) {
      patch(upload.key, { phase: 'error', message: result.message ?? t('failed') });
      return;
    }
    patch(upload.key, null);
    setPhotos((list) => [...list, photo]);
    if (found.length > 0) setIssues((all) => ({ ...all, [photo.id]: found }));
  };

  const addFiles = async (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (input.current) input.current.value = '';
    const room = max - photos.length - uploads.filter((u) => u.phase !== 'error').length;
    setNotice(files.length > room ? t('limit', { max }) : null);
    const accepted = files.slice(0, Math.max(0, room)).map((file, i) => ({
      file,
      upload: {
        key: `${Date.now()}-${i}-${file.name}`,
        name: file.name,
        phase: 'preparing' as const,
      },
    }));
    setUploads((current) => [...current, ...accepted.map((a) => a.upload)]);
    // Aynı anda en fazla iki fotoğraf hazırlanıp yüklenir (bellek ve bağlantı).
    const queue = [...accepted];
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          await uploadOne(next.upload, next.file);
        }
      }),
    );
  };

  const remove = async (photoId: string) => {
    const before = photos;
    setPhotos((list) => list.filter((p) => p.id !== photoId));
    const result = await removeListingPhotoAction(context.listingId, photoId);
    if (result.status === 'error') {
      setPhotos(before);
      setNotice(result.message ?? t('failed'));
    }
  };

  const reorder = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const before = photos;
    const from = photos.findIndex((p) => p.id === active.id);
    const to = photos.findIndex((p) => p.id === over.id);
    const next = arrayMove([...photos], from, to);
    setPhotos(next);
    const result = await reorderListingPhotosAction(
      context.listingId,
      next.map((p) => p.id),
    );
    if (result.status === 'error') {
      setPhotos(before);
      setNotice(result.message ?? t('failed'));
    }
  };

  const weak = [...new Set(photos.flatMap((photo) => issues[photo.id] ?? []))];
  const usable = photos.filter((p) => p.status !== 'FAILED').length;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (uploads.some((u) => u.phase !== 'error')) {
      setNotice(t('wait'));
      return;
    }
    if (usable < min) {
      setNotice(t('minimum', { min }));
      return;
    }
    step.go(nextStep(context.step, context.steps));
  };

  const position = (id: string | number) => photos.findIndex((p) => p.id === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('dnd.picked', { position: position(active.id) }),
    onDragOver: ({ over }) => (over ? t('dnd.over', { position: position(over.id) }) : undefined),
    onDragEnd: ({ over }) => (over ? t('dnd.dropped', { position: position(over.id) }) : undefined),
    onDragCancel: () => t('dnd.cancelled'),
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{t('title')}</h2>
            <p className="text-sm text-muted-foreground">
              {t('hint', { max })} {min > 0 ? t('minimum', { min }) : null}
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => input.current?.click()}
            disabled={photos.length + uploads.length >= max}
          >
            {t('add')}
          </Button>
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            multiple
            className="sr-only"
            aria-label={t('add')}
            data-testid="photo-input"
            onChange={(event) => void addFiles(event.target.files)}
          />
        </div>
        {notice ? <Alert tone="warning">{notice}</Alert> : null}
        {weak.length > 0 ? (
          <Alert tone="info" role="status" data-testid="photo-tips">
            <p className="font-semibold">{t('quality.title')}</p>
            <ul className="list-disc pl-5">
              {weak.map((issue) => (
                <li key={issue}>{t(`quality.tips.${issue}`)}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(event) => void reorder(event)}
          accessibility={{
            announcements,
            screenReaderInstructions: { draggable: t('dnd.instructions') },
          }}
        >
          <SortableContext items={photos.map((p) => p.id)} strategy={rectSortingStrategy}>
            <ul
              className="grid grid-cols-2 gap-3 sm:grid-cols-4"
              aria-label={t('listLabel')}
              data-testid="photo-list"
            >
              {photos.map((photo, index) => (
                <SortablePhoto
                  key={photo.id}
                  photo={photo}
                  index={index}
                  onRemove={() => void remove(photo.id)}
                  issue={issues[photo.id]?.[0]}
                  failText={photo.failReason ? tFail(photo.failReason) : t('failed')}
                />
              ))}
              {uploads.map((upload) => (
                <li
                  key={upload.key}
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-input p-2 text-center text-xs"
                >
                  <span className="line-clamp-1 font-medium">{upload.name}</span>
                  <span
                    className={upload.phase === 'error' ? 'text-danger' : 'text-muted-foreground'}
                  >
                    {upload.phase === 'error' ? upload.message : t(upload.phase)}
                  </span>
                  {upload.phase === 'error' ? (
                    <Button size="sm" variant="ghost" onClick={() => patch(upload.key, null)}>
                      {t('dismiss')}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        {photos.length === 0 && uploads.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('empty')}</p>
        ) : null}
      </Card>
      {children}
      <StepFooter context={context} pending={step.pending} state={step.state} />
    </form>
  );
}

function SortablePhoto({
  photo,
  index,
  onRemove,
  issue,
  failText,
}: {
  readonly photo: OwnPhoto;
  readonly index: number;
  readonly onRemove: () => void;
  readonly issue: PhotoIssue | undefined;
  readonly failText: string;
}) {
  const t = useTranslations('web.wizard.photos');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: photo.id,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative aspect-square overflow-hidden rounded-lg border border-border bg-muted ${isDragging ? 'z-10 shadow-lg' : ''}`}
      data-testid="photo-item"
      data-status={photo.status}
    >
      <div
        {...attributes}
        {...listeners}
        aria-label={t('handle', { position: index + 1 })}
        className="h-full w-full cursor-grab touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {photo.status === 'READY' ? (
          // Depodaki işlenmiş küçük görsel (320 px WebP); next/image optimizasyonu gerekmez.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo.thumb}
            alt=""
            width={320}
            height={320}
            decoding="async"
            className="h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <span
            className={`flex h-full items-center justify-center p-2 text-center text-xs ${photo.status === 'FAILED' ? 'text-danger' : 'text-muted-foreground'}`}
          >
            {photo.status === 'FAILED' ? failText : t('processing')}
          </span>
        )}
      </div>
      {index === 0 ? (
        <Badge tone="primary" className="absolute left-2 top-2">
          {t('cover')}
        </Badge>
      ) : null}
      {issue ? (
        <Badge
          tone="warning"
          className="pointer-events-none absolute bottom-2 left-2"
          data-testid="photo-issue"
        >
          {t(`quality.${issue}`)}
        </Badge>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        className="absolute right-2 top-2 h-7 px-2"
        onClick={onRemove}
        aria-label={t('remove', { position: index + 1 })}
      >
        {t('removeShort')}
      </Button>
    </li>
  );
}
