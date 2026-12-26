import { OPTION_ALIASES } from '@argus/config';
import { matchesName } from '@argus/i18n/client';

/** Seçenek yazılan metne uyuyor mu; kısaltma ve alt markalar da eşleşir (VW, Range Rover). */
export function matchesOption(
  option: { readonly value: string; readonly label: string },
  query: string,
): boolean {
  return matchesName([option.label, ...(OPTION_ALIASES[option.value] ?? [])], query);
}
