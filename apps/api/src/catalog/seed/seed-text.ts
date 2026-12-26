import type { SeedOption, Text } from './catalog.data.js';

export const t = (tr: string, bg: string, en: string): Text => ({ tr, bg, en });

/** Her dilde aynı yazılan etiket (marka adı, ölçü). */
export const same = (label: string): Text => ({ tr: label, bg: label, en: label });

export const option = (value: string, label: Text, parent?: string): SeedOption =>
  parent ? { value, label, parent } : { value, label };
