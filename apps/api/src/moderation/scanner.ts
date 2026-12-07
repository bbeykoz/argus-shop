import type { Locale } from '@argus/types';
import { findContacts, type ContactKind } from './contact.js';
import { foldTerm, foldWords } from './normalize.js';

export const MODERATION_ACTIONS = ['BLOCK', 'REVIEW'] as const;
export type ModerationAction = (typeof MODERATION_ACTIONS)[number];
/** Yasaklı/şüpheli içerik nedenleri (ADR-0014). Çeviri: `moderation.reasons.*`. */
export const MODERATION_REASONS = [
  'WEAPONS',
  'DRUGS',
  'PRESCRIPTION_DRUGS',
  'FAKE_DOCUMENTS',
  'COUNTERFEIT',
  'PROTECTED_ANIMALS',
  'ALCOHOL',
  'HUMAN_ORGANS',
  'GAMBLING',
  'OTHER',
] as const;
export type ModerationReason = (typeof MODERATION_REASONS)[number];

/** Kuralın ilk kelimesi en az bu kadar harf olmalı (dizin anahtarı ve yanlış pozitif). */
export const MIN_FIRST_WORD = 2;
/** Kayıttaki alıntının eşleşmenin iki yanındaki kelime sayısı. */
const CONTEXT_WORDS = 6;

export interface RuleRow {
  readonly id: string;
  readonly term: string;
  readonly locale: Locale | null;
  readonly wholeWord: boolean;
  readonly action: ModerationAction;
  readonly reason: ModerationReason;
}

interface CompiledRule extends RuleRow {
  readonly words: readonly string[];
}

/** Derlenmiş kural kümesi: ilk kelimenin ilk iki harfiyle dizinlenir. */
export interface RuleSet {
  readonly index: ReadonlyMap<string, readonly CompiledRule[]>;
  readonly size: number;
}

/** Kuralın katlanmış hali; kayıtta saklanır (tekillik ve geçerlilik denetimi). */
export function foldRule(term: string, locale: Locale | null): string {
  return foldTerm(term, locale).join(' ');
}

export function compileRules(rows: readonly RuleRow[]): RuleSet {
  const index = new Map<string, CompiledRule[]>();
  let size = 0;
  for (const row of rows) {
    const words = foldTerm(row.term, row.locale);
    if (words.length === 0 || words[0]!.length < MIN_FIRST_WORD) continue;
    const key = words[0]!.slice(0, MIN_FIRST_WORD);
    index.set(key, [...(index.get(key) ?? []), { ...row, words }]);
    size += 1;
  }
  return { index, size };
}

export interface TermHit {
  readonly ruleId: string;
  readonly action: ModerationAction;
  readonly reason: ModerationReason;
  /** Katlanmış metinden kısa alıntı (moderatör için). */
  readonly excerpt: string;
}

/**
 * Kural kelimeleri metindeki ardışık kelimelerin başıyla eşleşir: Türkçe ve Bulgarca ekler
 * yakalanır ("sahte kimlik" → "sahte kimlikler", "фалшив паспорт" → "фалшиви паспорти").
 * `wholeWord` kuralda kelimeler tam eşleşir ("esrar" ≠ "esrarengiz").
 */
export function matchTerms(words: readonly string[], rules: RuleSet): TermHit[] {
  const hits = new Map<string, TermHit>();
  for (let i = 0; i < words.length; i += 1) {
    const candidates = rules.index.get(words[i]!.slice(0, MIN_FIRST_WORD));
    if (!candidates) continue;
    for (const rule of candidates) {
      if (hits.has(rule.id)) continue;
      const matched = rule.words.every((part, k) => {
        const word = words[i + k];
        return word !== undefined && (rule.wholeWord ? word === part : word.startsWith(part));
      });
      if (!matched) continue;
      const excerpt = words
        .slice(Math.max(0, i - CONTEXT_WORDS), i + rule.words.length + CONTEXT_WORDS)
        .join(' ');
      hits.set(rule.id, {
        ruleId: rule.id,
        action: rule.action,
        reason: rule.reason,
        excerpt: excerpt.slice(0, 300),
      });
    }
  }
  return [...hits.values()];
}

export interface ScanField {
  readonly field: string;
  readonly text: string;
}

export interface ScanResult {
  readonly contacts: readonly { readonly field: string; readonly kind: ContactKind }[];
  readonly terms: readonly (TermHit & { readonly field: string })[];
}

/** Metin alanlarını iletişim bilgisi ve kurallara göre tarar. */
export function scanFields(
  fields: readonly ScanField[],
  locale: Locale,
  rules: RuleSet,
): ScanResult {
  const contacts: { field: string; kind: ContactKind }[] = [];
  const terms: (TermHit & { field: string })[] = [];
  for (const { field, text } of fields) {
    if (text.trim() === '') continue;
    const kinds = new Set(findContacts(text).map((hit) => hit.kind));
    for (const kind of kinds) contacts.push({ field, kind });
    for (const hit of matchTerms(foldWords(text, locale), rules)) terms.push({ ...hit, field });
  }
  return { contacts, terms };
}

/** Engelleyen ilk sonuç (kullanıcıya gösterilecek hata), yoksa null. */
export function blocking(result: ScanResult) {
  const contact = result.contacts[0];
  if (contact) return { type: 'contact' as const, field: contact.field, kind: contact.kind };
  const term = result.terms.find((t) => t.action === 'BLOCK');
  if (term) return { type: 'prohibited' as const, field: term.field, reason: term.reason };
  return null;
}
