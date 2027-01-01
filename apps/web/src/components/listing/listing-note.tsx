'use client';

import { Button, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';
import { useRouter } from '../../i18n/navigation';
import { saveNoteAction } from '../../server/actions/engagement';
import { Glyph } from '../world/glyph';

/** API ile aynı sınır (ADR-0146). */
const NOTE_MAX = 500;

/**
 * İlan notu (ADR-0146): kişinin kendine yazdığı, yalnızca kendisinin gördüğü not. Favorilerde
 * olmayan ilana yazılınca ilan favorilere de eklenir.
 */
export function ListingNote({
  listingId,
  favorite,
  initial,
  className,
}: {
  readonly listingId: string;
  readonly favorite: boolean;
  readonly initial: string | null;
  readonly className?: string;
}) {
  const t = useTranslations('web.listingNote');
  const router = useRouter();
  const fieldId = useId();
  const [note, setNote] = useState(initial);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const save = (text: string) =>
    startTransition(async () => {
      const result = await saveNoteAction(listingId, text, favorite);
      if (result.status === 'error') {
        setError(result.message ?? null);
        return;
      }
      setError(null);
      setNote(text.trim() || null);
      setDraft(null);
      // Yeni favori: sayfadaki kalp de dolsun.
      if (!favorite) router.refresh();
    });

  if (draft === null) {
    return note ? (
      <div
        className={cn(
          'flex items-start gap-2 rounded-lg border-l-4 border-accent bg-accent-muted/50 px-3 py-2 text-sm',
          className,
        )}
        data-testid="listing-note"
      >
        <p className="min-w-0 flex-1 whitespace-pre-line [overflow-wrap:anywhere]">
          <span className="sr-only">{t('label')}: </span>
          {note}
        </p>
        <button
          type="button"
          onClick={() => setDraft(note)}
          className="shrink-0 rounded font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
          data-testid="listing-note-edit"
        >
          {t('edit')}
        </button>
      </div>
    ) : (
      <button
        type="button"
        onClick={() => setDraft('')}
        className={cn(
          'inline-flex items-center gap-1.5 self-start rounded py-1 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
          className,
        )}
        data-testid="listing-note-add"
      >
        <Glyph name="pen" className="size-4" />
        {t('add')}
      </button>
    );
  }
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={fieldId} className="text-sm font-semibold">
        {t('label')}
      </label>
      <textarea
        id={fieldId}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={NOTE_MAX}
        rows={3}
        placeholder={t('placeholder')}
        aria-describedby={`${fieldId}-hint`}
        className="rounded-md border border-border bg-card-solid px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
        data-testid="listing-note-text"
      />
      <p id={`${fieldId}-hint`} className="text-xs text-muted-foreground">
        {t(favorite ? 'private' : 'privateSaves')}
      </p>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pending || (!note && !draft.trim())}
          onClick={() => save(draft)}
          data-testid="listing-note-save"
        >
          {t('save')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setDraft(null);
            setError(null);
          }}
        >
          {t('cancel')}
        </Button>
      </div>
    </div>
  );
}
