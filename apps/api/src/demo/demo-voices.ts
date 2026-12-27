import type { DemoLocale, Tone } from './demo-content.js';

/** Örnek yorumlar, satıcı yanıtları ve ilan soruları; her pazarda kendi dilinde. */
export type Mood = 'good' | 'mixed' | 'bad';
export type Goods = 'digital' | 'shipped';

export const REVIEW_TEXTS: Readonly<
  Record<DemoLocale, Readonly<Record<Goods, Readonly<Record<Mood, readonly string[]>>>>>
> = {
  tr: {
    digital: {
      good: [
        'Kod birkaç saniyede geldi, sorunsuz yüklendi.',
        'Hızlı teslimat, teşekkürler.',
        'İkinci alışverişim, yine sorunsuz.',
        'Söylediği dakikada oyun içinde teslim etti.',
        'Fiyatı uygun, teslimat hızlı. Tavsiye ederim.',
      ],
      mixed: ['Teslim edildi ama biraz bekledim.', 'Ürün doğru, yanıtlar biraz geç geldi.'],
      bad: ['Söylenenden geç teslim edildi.', 'Sorularıma çok geç yanıt aldım.'],
    },
    shipped: {
      good: [
        'Ürün fotoğraflardaki gibi, özenli paketlenmişti.',
        'Ertesi gün kargoya verildi, çok memnun kaldım.',
        'Anlatıldığı gibi geldi, teşekkürler.',
        'Hem hızlı hem ilgili bir satıcı.',
        'Kalitesi beklediğimden iyi çıktı.',
      ],
      mixed: ['Ürün güzel, kargo biraz gecikti.', 'Rengi fotoğraftakinden biraz farklı.'],
      bad: ['Paket ezilmiş geldi.', 'Kargo çok geç çıktı.'],
    },
  },
  bg: {
    digital: {
      good: [
        'Кодът дойде за секунди и работи без проблем.',
        'Бърза доставка, благодаря.',
        'Купувам за втори път, отново без забележки.',
        'Достави в играта точно когато обеща.',
        'Добра цена и бърза доставка. Препоръчвам.',
      ],
      mixed: ['Получих го, но почаках малко.', 'Всичко е вярно, но отговорите идваха бавно.'],
      bad: ['Доставката беше по-късно от обещаното.', 'Отговориха ми много късно.'],
    },
    shipped: {
      good: [
        'Продуктът е като на снимките, добре опакован.',
        'Изпратен на следващия ден, страхотно обслужване.',
        'Точно както е описано, благодаря.',
        'Бърз и любезен продавач.',
        'Качеството е по-добро, отколкото очаквах.',
      ],
      mixed: ['Продуктът е хубав, но доставката закъсня.', 'Цветът е малко по-различен.'],
      bad: ['Пакетът пристигна смачкан.', 'Изпратиха го много късно.'],
    },
  },
};

export const REPLY_TEXTS: Readonly<
  Record<DemoLocale, Readonly<Record<'good' | 'bad', readonly string[]>>>
> = {
  tr: {
    good: ['Teşekkür ederiz, yine bekleriz.', 'Güzel yorumunuz için teşekkürler.'],
    bad: ['Yaşadığınız gecikme için özür dileriz, bir daha olmaması için önlem aldık.'],
  },
  bg: {
    good: ['Благодарим ви, очакваме ви отново.', 'Благодарим за хубавия отзив.'],
    bad: ['Извиняваме се за забавянето, взехме мерки да не се повтаря.'],
  },
};

type Exchange = readonly [question: string, answer: string];

export const QUESTION_TEXTS: Readonly<
  Record<DemoLocale, Readonly<Record<Tone, readonly Exchange[]>>>
> = {
  tr: {
    vehicle: [
      ['Ekspertize götürebilir miyim?', 'Elbette, istediğiniz yere birlikte gidebiliriz.'],
      ['Son bakımı ne zaman yapıldı?', 'İki ay önce yapıldı, faturası duruyor.'],
      ['Hafta sonu görebilir miyim?', 'Cumartesi öğleden sonra uygunuz, mesaj atabilirsiniz.'],
    ],
    property: [
      ['Hafta sonu yerinde görebilir miyim?', 'Evet, saat için mesaj atmanız yeterli.'],
      ['Toplu taşımaya ne kadar uzak?', 'Yürüyerek yaklaşık on dakika.'],
      ['Ne zaman teslim edilebilir?', 'Şu an boş, hemen teslim edebiliriz.'],
    ],
    digital: [
      ['Şu an stokta var mı?', 'Var, satın alabilirsiniz.'],
      ['Gece de teslim ediyor musunuz?', 'Evet, günün her saati teslim ediyoruz.'],
      ['Birden fazla alabilir miyim?', 'Stok yettiği sürece alabilirsiniz.'],
    ],
    item: [
      ['Kusuru veya çiziği var mı?', 'Yok, fotoğraflardaki gibidir.'],
      ['Bugün kargoya verilir mi?', 'Öğlene kadar verilen siparişler bugün çıkar.'],
      [
        'Ölçülerini yazar mısınız?',
        'Ölçüler ilandaki alanlarda yazıyor, ek soru olursa buradayım.',
      ],
    ],
    unused: [
      ['Ürün orijinal mi?', 'Evet, açılmamış orijinal ambalajında gönderiyoruz.'],
      ['Son kullanma tarihi ne kadar?', 'En az bir yıl var.'],
      ['Bugün kargoya verilir mi?', 'Öğlene kadar verilen siparişler bugün çıkar.'],
    ],
    service: [
      ['En erken hangi gün uygun?', 'Bu hafta içinde başlayabiliriz.'],
      ['Ücret görüşülebilir mi?', 'Ayrıntıları konuşup netleştirebiliriz.'],
    ],
  },
  bg: {
    vehicle: [
      ['Може ли проверка в сервиз?', 'Разбира се, можем да отидем заедно където изберете.'],
      ['Кога е последното обслужване?', 'Преди два месеца, фактурата е налична.'],
      ['Възможен ли е оглед през уикенда?', 'В събота следобед сме свободни, пишете ни.'],
    ],
    property: [
      ['Възможен ли е оглед през уикенда?', 'Да, пишете ни, за да уточним час.'],
      ['Колко далеч е градският транспорт?', 'Около десет минути пеша.'],
      ['Кога е свободен имотът?', 'Свободен е веднага.'],
    ],
    digital: [
      ['Налично ли е в момента?', 'Да, можете да поръчате.'],
      ['Доставяте ли и през нощта?', 'Да, доставяме по всяко време.'],
      ['Мога ли да купя повече от един?', 'Да, докато има наличност.'],
    ],
    item: [
      ['Има ли забележки или драскотини?', 'Няма, както е на снимките.'],
      ['Ще бъде ли изпратено днес?', 'Поръчките до обяд тръгват същия ден.'],
      ['Какви са размерите?', 'Размерите са в обявата, за други въпроси съм насреща.'],
    ],
    unused: [
      ['Оригинален ли е продуктът?', 'Да, изпращаме го неотворен в оригинална опаковка.'],
      ['Какъв е срокът на годност?', 'Най-малко една година.'],
      ['Ще бъде ли изпратено днес?', 'Поръчките до обяд тръгват същия ден.'],
    ],
    service: [
      ['Кога е най-ранната свободна дата?', 'Можем да започнем тази седмица.'],
      ['Може ли да уточним цената?', 'Да, ще я уточним след разговор за подробностите.'],
    ],
  },
};

/** Deneme hesabının örnek sohbetleri: ilk ileti alıcının, sonrakiler sırayla. */
export const DIALOGUES: Readonly<Record<DemoLocale, readonly (readonly string[])[]>> = {
  tr: [
    [
      'Merhaba, ilan hâlâ geçerli mi?',
      'Merhaba, evet geçerli.',
      'Son fiyat ne olur?',
      'Güvenli Öde ile alırsanız küçük bir indirim yapabilirim.',
    ],
    ['Merhaba, daha ayrıntılı fotoğraf gönderebilir misiniz?', 'Tabii, akşam ekleyeceğim.'],
    [
      'İyi günler, açıklamadaki bilgiler güncel mi?',
      'Güncel, bugün tekrar kontrol ettim.',
      'Teşekkürler, bu akşam karar vereceğim.',
    ],
    [
      'Merhaba, ne kadar sürede teslim edersiniz?',
      'Ödeme onaylanınca aynı gün hazırlıyorum.',
      'Harika, birazdan satın alıyorum.',
      'Teşekkürler, bekliyorum.',
    ],
    ['Merhaba, pazarlık payı var mı?'],
  ],
  bg: [
    [
      'Здравейте, актуална ли е обявата?',
      'Здравейте, да, актуална е.',
      'Каква е последната цена?',
      'При Сигурно плащане мога да направя малка отстъпка.',
    ],
    ['Здравейте, може ли още снимки?', 'Разбира се, ще добавя довечера.'],
    [
      'Добър ден, актуална ли е информацията в описанието?',
      'Да, днес я проверих отново.',
      'Благодаря, ще реша тази вечер.',
    ],
    [
      'Здравейте, за колко време доставяте?',
      'Подготвям го в деня, в който плащането е потвърдено.',
      'Чудесно, купувам след малко.',
      'Благодаря, очаквам.',
    ],
    ['Здравейте, има ли място за пазарлък?'],
  ],
};
