'use client';

import { FileInput, type FileInputProps } from '@argus/ui/file-input';
import { useTranslations } from 'next-intl';

/** Sitenin dilinde dosya alanı; `multiple` ise çoğul yazı. */
export function FilePicker(props: Omit<FileInputProps, 'chooseLabel' | 'emptyLabel'>) {
  const t = useTranslations('common.file');
  return (
    <FileInput
      chooseLabel={props.multiple ? t('chooseMany') : t('choose')}
      emptyLabel={t('empty')}
      {...props}
    />
  );
}
