'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useId } from 'react';
import { removeImageAction, setImageAction } from '../../server/actions/catalog';
import { FormAlert, SubmitButton } from '../form-parts';

/** Oyun ya da dijital tür afişi: yüklenmezse site kendi çizimini gösterir (ADR-0106). */
export function ImageForm({
  market,
  kind,
  id,
  imageUrl,
}: {
  readonly market: string;
  readonly kind: 'options' | 'categories';
  readonly id: string;
  readonly imageUrl: string | null;
}) {
  const t = useTranslations('admin.catalog.image');
  const fileId = useId();
  const [state, action] = useActionState<FormState, FormData>(
    setImageAction.bind(null, market, kind, id),
    IDLE,
  );
  const [removed, remove] = useActionState<FormState>(
    removeImageAction.bind(null, market, kind, id),
    IDLE,
  );
  return (
    <form action={action} className="flex gap-4" data-testid="catalog-image">
      <div className="flex aspect-[3/4] w-24 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-center text-xs text-muted-foreground">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- depodan gelen hazır boyutlu görsel
          <img src={imageUrl} alt={t('current')} className="size-full object-cover" />
        ) : (
          t('none')
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <label htmlFor={fileId} className="text-sm font-medium">
          {t('title')}
        </label>
        <input
          id={fileId}
          type="file"
          name="file"
          accept="image/jpeg,image/png,image/webp"
          className="text-sm"
          aria-describedby={`${fileId}-hint`}
        />
        <p id={`${fileId}-hint`} className="text-xs text-muted-foreground">
          {t('hint')}
        </p>
        <div className="flex gap-2">
          <SubmitButton size="sm">{t('upload')}</SubmitButton>
          {imageUrl ? (
            <Button type="submit" size="sm" variant="ghost" formAction={remove}>
              {t('remove')}
            </Button>
          ) : null}
        </div>
        <FormAlert state={state} />
        <FormAlert state={removed} />
      </div>
    </form>
  );
}
