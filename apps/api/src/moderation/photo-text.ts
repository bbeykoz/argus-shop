import type { Locale } from '@argus/types';
import { findContacts } from './contact.js';
import { foldWords } from './normalize.js';
import { matchTerms, type RuleSet } from './scanner.js';

/** Fotoğrafta bulunursa fotoğrafı reddettiren iletişim bilgileri. Ambalajdaki marka adresi
 * (samsung.com) sık görüldüğünden bağlantı ve kullanıcı adı yalnızca işaretlenir. */
const BLOCKING_CONTACTS = new Set(['phone', 'iban', 'email']);

export const hasBlockingContact = (text: string): boolean =>
  findContacts(text).some((hit) => BLOCKING_CONTACTS.has(hit.kind));

/** Fotoğraftaki yazının moderatöre düşürdüğü nedenler (`moderation.reasons.*`). */
export function photoTextFlags(text: string, locale: Locale, rules: RuleSet): string[] {
  const reasons = matchTerms(foldWords(text, locale), rules).map((hit) => hit.reason as string);
  if (findContacts(text).length > 0) reasons.push('CONTACT_LINK');
  return [...new Set(reasons)];
}
