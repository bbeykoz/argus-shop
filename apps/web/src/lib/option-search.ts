import { OPTION_ALIASES } from '@argus/config';
import { foldForComparison } from '@argus/i18n/client';

/**
 * Seçenek yazılan metne uyuyor mu: her kelimenin başından, büyük harf, aksan ve alfabe farkı
 * olmadan. Kısaltma ve alt markalar da eşleşir (VW, Range Rover).
 */
export function matchesOption(
  option: { readonly value: string; readonly label: string },
  query: string,
): boolean {
  const wanted = foldForComparison(query);
  if (!wanted) return true;
  return [option.label, ...(OPTION_ALIASES[option.value] ?? [])].some((name) =>
    ` ${foldForComparison(name)}`.includes(` ${wanted}`),
  );
}
