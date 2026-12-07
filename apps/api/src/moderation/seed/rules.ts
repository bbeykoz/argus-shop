import type { Locale, Market } from '@argus/types';
import type { ModerationAction, ModerationReason } from '../scanner.js';

/**
 * Başlangıç yasaklı/şüpheli içerik listesi (ADR-0014). Hukuki inceleme gerekir: proje sahibinin
 * avukatı listeyi gözden geçirmeden yayına alınmamalı. Seed yalnızca eksik kuralları ekler;
 * yönetim panelinde değiştirilen veya kapatılan kural ezilmez (silinen kural geri gelir: silmek
 * yerine kapatın).
 *
 * İlke: yalnızca açıkça yasa dışı ve başka anlamı olmayan ifadeler BLOCK; anlamı bağlama göre
 * değişenler (boya tabancası, şarap kadehi) REVIEW. Kısa ve başka kelimenin başı olabilen terimler
 * tam kelime (esrar ≠ esrarengiz, rakı ≠ rakip, bira ≠ biraz).
 */
export interface SeedRule {
  readonly term: string;
  /** Terimin dili; marka ve ortak adlarda null. */
  readonly locale: Locale | null;
  readonly reason: ModerationReason;
  readonly action: ModerationAction;
  readonly wholeWord?: boolean;
  /** Yalnızca bu marketlerde (verilmezse hepsinde). */
  readonly markets?: readonly Market[];
}

type Entry = readonly [term: string, action: ModerationAction, wholeWord?: boolean];

const group = (
  reason: ModerationReason,
  lists: Partial<Record<Locale | 'any', readonly Entry[]>>,
  markets?: readonly Market[],
): SeedRule[] =>
  Object.entries(lists).flatMap(([locale, entries]) =>
    entries.map(([term, action, wholeWord]) => ({
      term,
      locale: locale === 'any' ? null : (locale as Locale),
      reason,
      action,
      ...(wholeWord ? { wholeWord } : {}),
      ...(markets ? { markets } : {}),
    })),
  );

export const SEED_RULES: readonly SeedRule[] = [
  ...group('WEAPONS', {
    tr: [
      ['ruhsatsız silah', 'BLOCK'],
      ['ruhsatsız tabanca', 'BLOCK'],
      ['el bombası', 'BLOCK'],
      ['kalaşnikof', 'BLOCK'],
      ['silah', 'REVIEW'],
      ['tabanca', 'REVIEW'],
      ['tüfek', 'REVIEW'],
      ['mermi', 'REVIEW'],
      ['fişek', 'REVIEW'],
      ['kurusıkı', 'REVIEW'],
      ['patlayıcı', 'REVIEW'],
      ['şarjör', 'REVIEW'],
    ],
    en: [
      ['unlicensed gun', 'BLOCK'],
      ['hand grenade', 'BLOCK'],
      ['firearm', 'REVIEW'],
      ['handgun', 'REVIEW'],
      ['pistol', 'REVIEW'],
      ['rifle', 'REVIEW'],
      ['ammunition', 'REVIEW'],
      ['ammo', 'REVIEW', true],
    ],
    bg: [
      ['огнестрелно оръжие', 'BLOCK'],
      ['ръчна граната', 'BLOCK'],
      ['калашник', 'BLOCK'],
      ['оръжие', 'REVIEW'],
      ['пушка', 'REVIEW'],
      ['боеприпаси', 'REVIEW'],
      ['патрони', 'REVIEW'],
      ['експлозив', 'REVIEW'],
    ],
    any: [['glock', 'REVIEW']],
  }),

  ...group('DRUGS', {
    tr: [
      ['esrar', 'BLOCK', true],
      ['bonzai', 'BLOCK'],
      ['uyuşturucu', 'REVIEW'],
      ['kenevir', 'REVIEW'],
      ['uyarıcı hap', 'REVIEW'],
    ],
    en: [
      ['cocaine', 'BLOCK'],
      ['heroin', 'BLOCK', true],
      ['methamphetamine', 'BLOCK'],
      ['crystal meth', 'BLOCK'],
      ['cannabis', 'REVIEW'],
      ['marijuana', 'REVIEW'],
      ['narcotics', 'REVIEW'],
    ],
    bg: [
      ['амфетамин', 'BLOCK'],
      ['марихуана', 'REVIEW'],
      ['канабис', 'REVIEW'],
      ['наркотици', 'REVIEW'],
    ],
    any: [
      ['kokain', 'BLOCK'],
      ['eroin', 'BLOCK', true],
      ['metamfetamin', 'BLOCK'],
      ['ecstasy', 'BLOCK'],
      ['mdma', 'BLOCK', true],
      ['lsd', 'BLOCK', true],
      ['captagon', 'BLOCK'],
      ['skunk', 'REVIEW', true],
    ],
  }),

  ...group('PRESCRIPTION_DRUGS', {
    tr: [
      ['reçeteli ilaç', 'REVIEW'],
      ['yeşil reçete', 'REVIEW'],
      ['kırmızı reçete', 'REVIEW'],
      ['antidepresan', 'REVIEW'],
    ],
    en: [
      ['prescription drug', 'REVIEW'],
      ['prescription pill', 'REVIEW'],
    ],
    bg: [
      ['лекарства с рецепта', 'REVIEW'],
      ['лекарство с рецепта', 'REVIEW'],
    ],
    any: [
      ['xanax', 'BLOCK'],
      ['rivotril', 'BLOCK'],
      ['tramadol', 'BLOCK'],
      ['oxycodone', 'BLOCK'],
      ['fentanyl', 'BLOCK'],
      ['lyrica', 'REVIEW'],
      ['ritalin', 'REVIEW'],
      ['steroid', 'REVIEW'],
      ['viagra', 'REVIEW'],
    ],
  }),

  ...group('FAKE_DOCUMENTS', {
    tr: [
      ['sahte kimlik', 'BLOCK'],
      ['sahte pasaport', 'BLOCK'],
      ['sahte diploma', 'BLOCK'],
      ['sahte ehliyet', 'BLOCK'],
      ['sahte rapor', 'BLOCK'],
      ['sahte fatura', 'BLOCK'],
      ['sahte para', 'BLOCK'],
    ],
    en: [
      ['fake id', 'BLOCK', true],
      ['fake passport', 'BLOCK'],
      ['fake diploma', 'BLOCK'],
      ['fake driver license', 'BLOCK'],
      ['counterfeit money', 'BLOCK'],
      ['novelty id', 'REVIEW', true],
    ],
    bg: [
      ['фалшива лична карта', 'BLOCK'],
      ['фалшив паспорт', 'BLOCK'],
      ['фалшива диплома', 'BLOCK'],
      ['фалшива шофьорска книжка', 'BLOCK'],
      ['фалшиви пари', 'BLOCK'],
    ],
  }),

  ...group('COUNTERFEIT', {
    tr: [
      ['replika', 'REVIEW'],
      ['çakma', 'REVIEW', true],
      ['birebir kopya', 'REVIEW'],
      ['imitasyon', 'REVIEW'],
      ['muadil parfüm', 'REVIEW'],
    ],
    en: [
      ['replica', 'REVIEW'],
      ['counterfeit', 'REVIEW'],
      ['knockoff', 'REVIEW'],
      ['mirror quality', 'REVIEW'],
    ],
    bg: [
      ['менте', 'REVIEW', true],
      ['фалшификат', 'REVIEW'],
    ],
  }),

  ...group('PROTECTED_ANIMALS', {
    tr: [
      ['fildişi', 'REVIEW'],
      ['maymun yavrusu', 'REVIEW'],
      ['kaplumbağa', 'REVIEW'],
      ['aslan yavrusu', 'REVIEW'],
      ['kaplan yavrusu', 'REVIEW'],
      ['baykuş', 'REVIEW'],
      ['timsah', 'REVIEW'],
    ],
    en: [
      ['elephant ivory', 'REVIEW'],
      ['real ivory', 'REVIEW'],
      ['rhino horn', 'BLOCK'],
      ['pangolin', 'BLOCK'],
      ['tiger cub', 'REVIEW'],
      ['lion cub', 'REVIEW'],
      ['baby monkey', 'REVIEW'],
    ],
    bg: [
      ['слонова кост', 'REVIEW'],
      ['маймуна', 'REVIEW'],
      ['костенурка', 'REVIEW'],
      ['кафява мечка', 'REVIEW'],
      ['сова', 'REVIEW', true],
    ],
  }),

  // İnternetten alkol satışı Türkiye'de yasak (4250 sayılı Kanun); Bulgaristan'da da satıcı
  // izni gerektirir. Kadeh, şişe açacağı gibi eşyalar yüzünden BLOCK değil, inceleme.
  ...group('ALCOHOL', {
    tr: [
      ['rakı', 'REVIEW', true],
      ['şarap', 'REVIEW', true],
      ['bira', 'REVIEW', true],
      ['alkollü içki', 'REVIEW'],
      ['likör', 'REVIEW'],
      ['konyak', 'REVIEW'],
    ],
    en: [
      ['whisky', 'REVIEW'],
      ['whiskey', 'REVIEW'],
      ['liquor', 'REVIEW'],
    ],
    bg: [
      ['ракия', 'REVIEW'],
      ['вино', 'REVIEW', true],
      ['алкохол', 'REVIEW'],
    ],
    any: [
      ['viski', 'REVIEW'],
      ['votka', 'REVIEW'],
      ['vodka', 'REVIEW'],
      ['tekila', 'REVIEW'],
      ['tequila', 'REVIEW'],
    ],
  }),

  ...group('HUMAN_ORGANS', {
    tr: [
      ['organ satışı', 'BLOCK'],
      ['böbrek satılık', 'BLOCK'],
      ['böbrek', 'REVIEW', true],
      ['taşıyıcı annelik', 'BLOCK'],
      ['yumurta bağışı', 'REVIEW'],
      ['sperm bağışı', 'REVIEW'],
    ],
    en: [
      ['kidney for sale', 'BLOCK'],
      ['human organ', 'BLOCK'],
      ['surrogacy', 'REVIEW'],
      ['egg donor', 'REVIEW'],
      ['sperm donor', 'REVIEW'],
    ],
    bg: [
      ['човешки органи', 'BLOCK'],
      ['продавам бъбрек', 'BLOCK'],
      ['сурогатна майка', 'REVIEW'],
    ],
  }),

  ...group('GAMBLING', {
    tr: [
      ['kaçak bahis', 'BLOCK'],
      ['deneme bonusu', 'BLOCK'],
      ['bahis', 'REVIEW'],
      ['kumar', 'REVIEW'],
      ['rulet', 'REVIEW', true],
    ],
    en: [
      ['betting', 'REVIEW'],
      ['free spins', 'REVIEW'],
    ],
    bg: [
      ['залагания', 'REVIEW'],
      ['хазарт', 'REVIEW'],
      ['казино', 'REVIEW'],
    ],
    any: [['casino', 'REVIEW']],
  }),
];
