'use server';

import type { FormState } from '@argus/bff';
import type { Locale, Market } from '@argus/types';
import { revalidatePath } from 'next/cache';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '../../i18n/navigation';
import {
  attributeBody,
  categoryBody,
  formValues,
  hasOptions,
  isUuid,
  optionBody,
  type AttributeType,
} from '../../lib/catalog';
import { marketFromSegment, marketSegment } from '../../lib/staff';
import { api } from '../api';
import { catalogPath } from '../catalog';
import { failure, success } from '../form';
import { fileField, uploadFile } from '../upload';

/**
 * Katalog düzenleme eylemleri. Market ve kimlikler istemciden gelir: burada biçim denetlenir,
 * yetki API'de (StaffGuard: rol, 2FA, market) denetlenir.
 */

type Message =
  'saved' | 'imageSaved' | 'imageRemoved' | 'attributeCreated' | 'optionAdded' | 'optionArchived';

async function invalid<T = undefined>(): Promise<FormState<T>> {
  const t = await getTranslations('catalog.errors');
  return { status: 'error', message: t('categoryNotFound') };
}

function marketOf(segment: string): Market | undefined {
  return marketFromSegment(segment);
}

function refresh() {
  revalidatePath('/[locale]/[market]/catalog', 'layout');
}

async function locale(): Promise<Locale> {
  return (await getLocale()) as Locale;
}

async function message(key: Message): Promise<string> {
  const t = await getTranslations('admin');
  switch (key) {
    case 'attributeCreated':
      return t('attributes.created');
    case 'optionAdded':
      return t('options.added');
    case 'optionArchived':
      return t('options.archived');
    case 'imageSaved':
      return t('catalog.image.saved');
    case 'imageRemoved':
      return t('catalog.image.removed');
    default:
      return t('catalog.saved');
  }
}

// --- Kategoriler ------------------------------------------------------------------------------

export async function createCategoryAction(
  segment: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketOf(segment);
  if (!market) return invalid();
  const result = await api<{ id: string }>(catalogPath(market, '/categories'), {
    method: 'POST',
    body: categoryBody(form, 'create'),
  });
  if (!result.ok) return failure(result.error, formValues(form));
  refresh();
  return redirect({
    href: `/${marketSegment(market)}/catalog/${result.data.id}`,
    locale: await locale(),
  });
}

export async function updateCategoryAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketOf(segment);
  if (!market || !isUuid(id)) return invalid();
  const result = await api(catalogPath(market, `/categories/${id}`), {
    method: 'PATCH',
    body: categoryBody(form, 'update'),
  });
  if (!result.ok) return failure(result.error, formValues(form));
  refresh();
  return success(await message('saved'));
}

export async function archiveCategoryAction(segment: string, id: string): Promise<FormState> {
  const market = marketOf(segment);
  if (!market || !isUuid(id)) return invalid();
  const result = await api(catalogPath(market, `/categories/${id}`), { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refresh();
  return redirect({ href: `/${marketSegment(market)}/catalog`, locale: await locale() });
}

export async function syncCategoryAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketOf(segment);
  const target = marketOf(String(form.get('targetMarket') ?? ''));
  if (!market || !isUuid(id)) return invalid();
  const result = await api<{ categories: number; attributes: number; options: number }>(
    catalogPath(market, `/categories/${id}/sync`),
    { method: 'POST', body: { targetMarket: target ?? '' } },
  );
  if (!result.ok) return failure(result.error);
  const t = await getTranslations('admin.catalog.sync');
  return success(t('done', result.data));
}

// --- Alanlar ----------------------------------------------------------------------------------

export async function createAttributeAction(
  segment: string,
  categoryId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketOf(segment);
  if (!market || !isUuid(categoryId)) return invalid();
  const body = attributeBody(form, 'create');
  const result = await api<{ id: string }>(
    catalogPath(market, `/categories/${categoryId}/attributes`),
    { method: 'POST', body },
  );
  if (!result.ok) return failure(result.error, formValues(form));
  refresh();
  // Seçimli alanın sıradaki işi seçenekleri girmek: doğrudan alan sayfasına gidilir.
  if (hasOptions(body.type as AttributeType)) {
    return redirect({
      href: `/${marketSegment(market)}/catalog/${categoryId}/attributes/${result.data.id}`,
      locale: await locale(),
    });
  }
  return success(await message('attributeCreated'));
}

export async function updateAttributeAction(
  segment: string,
  attributeId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketOf(segment);
  if (!market || !isUuid(attributeId)) return invalid();
  const result = await api(catalogPath(market, `/attributes/${attributeId}`), {
    method: 'PATCH',
    body: attributeBody(form, 'update'),
  });
  if (!result.ok) return failure(result.error, formValues(form));
  refresh();
  return success(await message('saved'));
}

export async function archiveAttributeAction(
  segment: string,
  categoryId: string,
  attributeId: string,
): Promise<FormState> {
  const market = marketOf(segment);
  if (!market || !isUuid(categoryId) || !isUuid(attributeId)) return invalid();
  const result = await api(catalogPath(market, `/attributes/${attributeId}`), {
    method: 'DELETE',
  });
  if (!result.ok) return failure(result.error);
  refresh();
  return redirect({
    href: `/${marketSegment(market)}/catalog/${categoryId}`,
    locale: await locale(),
  });
}

// --- Seçenekler -------------------------------------------------------------------------------

export async function createOptionAction(
  segment: string,
  attributeId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketOf(segment);
  if (!market || !isUuid(attributeId)) return invalid();
  const result = await api(catalogPath(market, `/attributes/${attributeId}/options`), {
    method: 'POST',
    body: optionBody(form, 'create'),
  });
  if (!result.ok) return failure(result.error, formValues(form));
  refresh();
  return success(await message('optionAdded'));
}

export async function updateOptionAction(
  segment: string,
  optionId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketOf(segment);
  if (!market || !isUuid(optionId)) return invalid();
  const result = await api(catalogPath(market, `/options/${optionId}`), {
    method: 'PATCH',
    body: optionBody(form, 'update'),
  });
  if (!result.ok) return failure(result.error, formValues(form));
  refresh();
  return success(await message('saved'));
}

export async function archiveOptionAction(segment: string, optionId: string): Promise<FormState> {
  const market = marketOf(segment);
  if (!market || !isUuid(optionId)) return invalid();
  const result = await api(catalogPath(market, `/options/${optionId}`), {
    method: 'PATCH',
    body: { archived: true },
  });
  if (!result.ok) return failure(result.error);
  refresh();
  return success(await message('optionArchived'));
}

export async function importOptionsAction(
  segment: string,
  attributeId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketOf(segment);
  if (!market || !isUuid(attributeId)) return invalid();
  const csv = String(form.get('csv') ?? '');
  const result = await api<{ created: number; updated: number }>(
    catalogPath(market, `/attributes/${attributeId}/options/import`),
    { method: 'POST', body: { csv } },
  );
  if (!result.ok) return failure(result.error, { csv });
  refresh();
  const t = await getTranslations('admin.options.import');
  return success(t('done', result.data));
}

// --- Afişler ----------------------------------------------------------------------------------

type ImageKind = 'options' | 'categories';

/** Yol parçası istemciden gelir: yalnızca bilinen iki tür. */
function imagePath(segment: string, kind: ImageKind, id: string): string | undefined {
  const market = marketOf(segment);
  if (!market || !isUuid(id) || (kind !== 'options' && kind !== 'categories')) return undefined;
  return catalogPath(market, `/${kind}/${id}/image`);
}

export async function setImageAction(
  segment: string,
  kind: ImageKind,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const path = imagePath(segment, kind, id);
  if (!path) return invalid();
  const file = fileField(form, 'file');
  if (!file) {
    const t = await getTranslations('catalog.errors');
    return { status: 'error', message: t('image') };
  }
  const upload = await uploadFile(`${path}/upload-url`, file);
  if (!upload.ok) return failure(upload.error);
  const result = await api(path, { method: 'PUT', body: { key: upload.data.key } });
  if (!result.ok) return failure(result.error);
  refresh();
  return success(await message('imageSaved'));
}

export async function removeImageAction(
  segment: string,
  kind: ImageKind,
  id: string,
): Promise<FormState> {
  const path = imagePath(segment, kind, id);
  if (!path) return invalid();
  const result = await api(path, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refresh();
  return success(await message('imageRemoved'));
}
