import type { ListingType } from '@argus/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CategorySchema, ListingSuggestion, OwnListing, OwnPhoto } from './api/sell-types';
import type { ApiError } from './api/types';
import { findCategory, loadCategories } from './catalog';
import { requestSuggestion, uploadListingPhoto } from './photos';
import { usePreferences } from './preferences';
import {
  detailsIssues,
  detailsPayload,
  EMPTY_DRAFT,
  isMobileType,
  locationIssues,
  locationPayload,
  photoIssues,
  priceIssues,
  pricePayload,
  stepForField,
  stepsFor,
  type DraftCategory,
  type Issues,
  type LocalPhoto,
  type QuickDraft,
  type Step,
} from './quick-listing';
import { useSession } from './session';

/** Yayından önce fotoğrafların işlenmesi en çok bu kadar beklenir. */
export const PROCESSING_TIMEOUT_MS = 90_000;
export const PROCESSING_POLL_MS = 1_500;

export type UploadState =
  | { readonly status: 'pending' | 'uploading' }
  | { readonly status: 'uploaded'; readonly photoId: string }
  | { readonly status: 'failed'; readonly message: string };

export type SuggestionState =
  | { readonly status: 'idle' | 'loading' }
  | { readonly status: 'ready'; readonly suggestion: ListingSuggestion };

export interface Published {
  readonly id: string;
  readonly status: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Hızlı ilan akışı (ADR-0071). Taslak cihazda tutulur; ayrıntılar adımından sonra sunucuda
 * taslak açılır ve her adımda güncellenir. Fotoğraflar taslak açılınca arka planda sırayla
 * yüklenir. Yayında önce yüklemeler ve sıralama tamamlanır, sunucunun fotoğrafları işlemesi
 * beklenir, sonra yayınlanır; API'nin alan hataları ilgili adıma döner.
 */
export function useQuickListing() {
  const { t } = useTranslation();
  const { api } = useSession();
  const { market, suggestedMarket, locale } = usePreferences();
  const currentMarket = market ?? suggestedMarket;
  const [draft, setDraft] = useState<QuickDraft>(EMPTY_DRAFT);
  const [step, setStep] = useState<Step>('photos');
  const [schema, setSchema] = useState<CategorySchema | null>(null);
  const [issues, setIssues] = useState<Partial<Record<Step, Issues>>>({});
  const [uploads, setUploads] = useState<Readonly<Record<string, UploadState>>>({});
  const [suggestion, setSuggestion] = useState<SuggestionState>({ status: 'idle' });
  const [busy, setBusy] = useState<'saving' | 'publishing' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [published, setPublished] = useState<Published | null>(null);

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const uploadsRef = useRef(uploads);
  uploadsRef.current = uploads;
  const syncing = useRef<Promise<void> | null>(null);
  const resync = useRef(false);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const type: ListingType | null = draft.category?.listingType ?? null;
  const steps = stepsFor(type);
  const defs = schema?.attributes ?? [];

  const setUpload = useCallback((id: string, state: UploadState) => {
    setUploads((current) => ({ ...current, [id]: state }));
    uploadsRef.current = { ...uploadsRef.current, [id]: state };
  }, []);

  /** Sunucuya henüz gitmemiş fotoğrafları sırayla yükler; çalışırken çağrılırsa bir tur daha. */
  const syncPhotos = useCallback((): Promise<void> => {
    if (syncing.current) {
      resync.current = true;
      return syncing.current;
    }
    const run = async () => {
      do {
        resync.current = false;
        const { listingId, photos } = draftRef.current;
        if (!listingId) return;
        for (const photo of photos) {
          const state = uploadsRef.current[photo.id];
          if (state && state.status !== 'pending' && state.status !== 'failed') continue;
          if (!draftRef.current.photos.some((p) => p.id === photo.id)) continue;
          setUpload(photo.id, { status: 'uploading' });
          const result = await uploadListingPhoto(api, listingId, photo, t('sell.errors.upload'));
          if (!alive.current) return;
          setUpload(
            photo.id,
            result.ok
              ? { status: 'uploaded', photoId: result.data.photo.id }
              : { status: 'failed', message: result.error.message },
          );
        }
      } while (resync.current);
    };
    syncing.current = run().finally(() => {
      syncing.current = null;
    });
    return syncing.current;
  }, [api, setUpload, t]);

  /** Ref de hemen güncellenir: ardından gelen eşzamansız iş yeni taslağı görmeli. */
  const update = useCallback((patch: Partial<QuickDraft>) => {
    draftRef.current = { ...draftRef.current, ...patch };
    setDraft((current) => ({ ...current, ...patch }));
  }, []);

  const addPhotos = useCallback(
    (photos: readonly LocalPhoto[]) => {
      if (photos.length === 0) return;
      const first = draftRef.current.photos.length === 0;
      const next = { ...draftRef.current, photos: [...draftRef.current.photos, ...photos] };
      draftRef.current = next;
      setDraft(next);
      for (const photo of photos) setUpload(photo.id, { status: 'pending' });
      if (next.listingId) void syncPhotos();
      if (first) {
        setSuggestion({ status: 'loading' });
        void requestSuggestion(api, photos[0]!.uri).then((result) => {
          if (!alive.current) return;
          setSuggestion({ status: 'ready', suggestion: result });
          if (result.title && !draftRef.current.title) update({ title: result.title });
        });
      }
    },
    [api, setUpload, syncPhotos, update],
  );

  const removePhoto = useCallback(
    (id: string) => {
      const state = uploadsRef.current[id];
      const { listingId } = draftRef.current;
      if (state?.status === 'uploaded' && listingId) {
        void api.request(`/v1/me/listings/${listingId}/photos/${state.photoId}`, {
          method: 'DELETE',
        });
      }
      update({ photos: draftRef.current.photos.filter((p) => p.id !== id) });
    },
    [api, update],
  );

  const makeCover = useCallback(
    (id: string) => {
      const photos = draftRef.current.photos;
      const photo = photos.find((p) => p.id === id);
      if (photo) update({ photos: [photo, ...photos.filter((p) => p.id !== id)] });
    },
    [update],
  );

  /** Kategori seçilince alan şeması gelir; önceki kategorinin alan değerleri bırakılır. */
  const chooseCategory = useCallback(
    async (category: Omit<DraftCategory, 'keys'>) => {
      const tree = await loadCategories(api, currentMarket, locale);
      const keys = (tree && findCategory(tree, category.id)?.path.map((c) => c.key)) ?? [];
      update({ category: { ...category, keys }, attributes: {} });
      setSchema(null);
      const result = await api.request<CategorySchema>(`/v1/categories/${category.id}/attributes`, {
        auth: false,
      });
      if (alive.current && result.ok && draftRef.current.category?.id === category.id) {
        setSchema(result.data);
      }
    },
    [api, currentMarket, locale, update],
  );

  /** API hatası: alan hataları adımlarına, gerisi genel mesaj. Sorunlu ilk adım döner. */
  const applyError = useCallback(
    (error: ApiError, fallback: Step): Step => {
      const fields = error.fields ?? [];
      if (fields.length === 0) {
        setMessage(error.message);
        return fallback;
      }
      const next: Partial<Record<Step, Record<string, string>>> = {};
      for (const issue of fields) {
        const at = stepForField(issue.field.split('.')[0]!);
        next[at] = { ...next[at], [issue.field]: `api.${issue.code}` };
      }
      setIssues(next);
      setMessage(null);
      return steps.find((s) => next[s]) ?? fallback;
    },
    [steps],
  );

  const priceContext = () => ({
    market: currentMarket,
    locale,
    type: type ?? ('PHYSICAL' as const),
    categoryKeys: draft.category?.keys ?? [],
  });

  /** Adımın istemci denetimi. */
  const check = (at: Step): Issues => {
    switch (at) {
      case 'photos':
        return photoIssues(draft, currentMarket);
      case 'details':
        return detailsIssues(draft, defs, locale);
      case 'price':
        return priceIssues(draft, priceContext());
      case 'location':
        return locationIssues(draft, type ?? 'PHYSICAL');
      case 'preview':
        return {};
    }
  };

  /** Sunucudaki taslağı adımın alanlarıyla açar veya günceller. */
  const save = async (at: Step): Promise<boolean> => {
    const body =
      at === 'details'
        ? detailsPayload(draft, defs, locale)
        : at === 'price'
          ? pricePayload(draft, priceContext())
          : at === 'location'
            ? locationPayload(draft)
            : null;
    if (!body) return true;
    const created = !draft.listingId;
    if (created && at !== 'details') return true;
    const result = created
      ? await api.request<{ id: string }>('/v1/me/listings', { method: 'POST', body })
      : await api.request(`/v1/me/listings/${draft.listingId}`, { method: 'PATCH', body });
    if (!alive.current) return false;
    if (!result.ok) {
      setStep(applyError(result.error, at));
      return false;
    }
    if (created) {
      const listingId = (result.data as { id: string }).id;
      draftRef.current = { ...draftRef.current, listingId };
      update({ listingId });
      void syncPhotos();
    }
    return true;
  };

  const next = async () => {
    const found = check(step);
    setIssues((current) => ({ ...current, [step]: found }));
    setMessage(null);
    if (Object.keys(found).length > 0) return;
    setBusy('saving');
    const ok = await save(step);
    if (!alive.current) return;
    setBusy(null);
    if (ok) setStep(steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)]!);
  };

  const back = (): boolean => {
    const index = steps.indexOf(step);
    if (index <= 0) return false;
    setStep(steps[index - 1]!);
    return true;
  };

  /** Dijital ürün ve iş ilanı: taslak açılır, sitede tamamlanır. Taslağın kimliği döner. */
  const createForWeb = async (): Promise<string | null> => {
    if (draft.listingId) return draft.listingId;
    if (!draft.category || !draft.title.trim()) {
      setIssues((current) => ({ ...current, details: { title: 'title' } }));
      return null;
    }
    setBusy('saving');
    const result = await api.request<{ id: string }>('/v1/me/listings', {
      method: 'POST',
      body: { categoryId: draft.category.id, title: draft.title.trim() },
    });
    setBusy(null);
    if (!result.ok) {
      setMessage(result.error.message);
      return null;
    }
    update({ listingId: result.data.id });
    return result.data.id;
  };

  /** Fotoğraflar işlenene kadar bekler; işlenemeyen varsa onu bildirir. */
  const waitForPhotos = async (listingId: string, ids: readonly string[]) => {
    const deadline = Date.now() + PROCESSING_TIMEOUT_MS;
    for (;;) {
      const result = await api.request<OwnListing>(`/v1/me/listings/${listingId}`);
      if (result.ok) {
        const own = new Map<string, OwnPhoto>(result.data.photos.map((p) => [p.id, p]));
        const mine = ids.map((id) => own.get(id));
        if (mine.some((p) => p?.status === 'FAILED')) return 'failed' as const;
        if (mine.every((p) => p?.status === 'READY')) return 'ready' as const;
      }
      if (Date.now() >= deadline || !alive.current) return 'timeout' as const;
      await sleep(PROCESSING_POLL_MS);
    }
  };

  const publish = async () => {
    const listingId = draft.listingId;
    if (!listingId) return;
    // Bütün adımlar yeniden denetlenir (geri dönüp değiştirilen alan olabilir).
    const all = Object.fromEntries(steps.map((s) => [s, check(s)])) as Record<Step, Issues>;
    const broken = steps.find((s) => Object.keys(all[s]).length > 0);
    if (broken) {
      setIssues(all);
      setStep(broken);
      return;
    }
    setBusy('publishing');
    setMessage(null);
    await syncPhotos();
    const states = draftRef.current.photos.map((p) => uploadsRef.current[p.id]);
    if (states.some((s) => s?.status !== 'uploaded')) {
      setBusy(null);
      setIssues((current) => ({ ...current, photos: { photos: 'upload' } }));
      setStep('photos');
      return;
    }
    const ids = states.map((s) => (s as { photoId: string }).photoId);
    await api.request(`/v1/me/listings/${listingId}/photos/order`, {
      method: 'PUT',
      body: { ids },
    });
    const processed = await waitForPhotos(listingId, ids);
    if (!alive.current) return;
    if (processed !== 'ready') {
      setBusy(null);
      if (processed === 'failed') {
        setIssues((current) => ({ ...current, photos: { photos: 'processing' } }));
        setStep('photos');
      } else {
        setMessage(t('sell.errors.processingSlow'));
      }
      return;
    }
    const result = await api.request<{ status: string }>(`/v1/me/listings/${listingId}/publish`, {
      method: 'POST',
    });
    if (!alive.current) return;
    setBusy(null);
    if (!result.ok) {
      setStep(applyError(result.error, 'preview'));
      return;
    }
    setPublished({ id: listingId, status: result.data.status });
  };

  const reset = () => {
    draftRef.current = EMPTY_DRAFT;
    uploadsRef.current = {};
    setDraft(EMPTY_DRAFT);
    setStep('photos');
    setSchema(null);
    setIssues({});
    setUploads({});
    setSuggestion({ status: 'idle' });
    setMessage(null);
    setPublished(null);
  };

  return {
    draft,
    step,
    steps,
    schema,
    issues: issues[step] ?? {},
    uploads,
    suggestion,
    busy,
    message,
    published,
    market: currentMarket,
    locale,
    mobileType: type ? isMobileType(type) : true,
    update,
    addPhotos,
    removePhoto,
    makeCover,
    chooseCategory,
    setAttributes: (attributes: QuickDraft['attributes']) => update({ attributes }),
    next,
    back,
    goTo: setStep,
    publish,
    createForWeb,
    reset,
  };
}

export type QuickListing = ReturnType<typeof useQuickListing>;
