import { slugify } from '@argus/i18n';
import type { BenchCategory } from '../bench/bench-corpus.js';

/**
 * Örnek araç ilanları gerçek fotoğraflardaki araçlardır (ADR-0128): marka, model, renk ve kasa
 * fotoğrafla aynıdır. Fotoğraf klasörü kütüphanede yoksa ilan kategorinin ortak fotoğrafıyla
 * ya da çizimle kalır.
 *
 * Sütunlar: fotoğraf klasörü | marka | seri | model | kasa | renk | yıllar | fiyat (bin TL;
 * boşsa kategorinin aralığı) | yakıt | vites | hp | cc | çekiş ya da hasar türü.
 */
const MODELS: Readonly<Record<string, string>> = {
  'vehicles.cars': `
vw-golf-grey|volkswagen|golf|1.5 TSI|hatchback|gray|2024-2025|2150-2450|petrol|automatic|150|1498
renault-clio-blue|renault|clio|1.6 E-Tech|hatchback|blue|2024-2025|1450-1690|hybrid|automatic|145|1598
opel-corsa-blue|opel|corsa|1.2 Turbo|hatchback|blue|2020-2022|980-1190|petrol|automatic|130|1199
fiat-500-black|fiat|500|1.2|hatchback|black|2016-2017|690-790|petrol|automatic|69|1242
bmw-5-grey|bmw|5-series|520i|sedan|gray|1991-1994|520-640|petrol|manual|150|1991
vw-golf-gti-red|volkswagen|golf|2.0 TSI|hatchback|red|2021-2022|2450-2750|petrol|automatic|245|1984
mercedes-c-grey|mercedes-benz|c-class|C 200 d|sedan|gray|2015-2017|1750-1990|diesel|automatic|136|1598
ford-focus-red|ford|focus|1.6 TDCi|station-wagon|red|2008-2010|560-660|diesel|manual|109|1560
audi-a3-blue|audi|a3|2.0 TFSI|sedan|blue|2019-2020|1850-2050|petrol|automatic|190|1984
hyundai-i20-blue|hyundai|i20|1.0 T-GDI|hatchback|blue|2021-2023|1050-1250|petrol|automatic|100|998
vw-passat-blue|volkswagen|passat|1.6 TDI|sedan|blue|2015-2017|1350-1550|diesel|automatic|120|1598
renault-megane-silver|renault|megane|1.5 dCi|sedan|silver|2006-2009|520-620|diesel|manual|105|1461
opel-astra-grey|opel|astra|1.6|sedan|gray|2008-2010|540-630|petrol|manual|115|1598
vw-golf-r-white|volkswagen|golf|2.0 TSI|hatchback|white|2023-2024|2850-3100|petrol|automatic|320|1984
peugeot-206-blue|peugeot|206|1.4|hatchback|blue|2003-2006|330-410|petrol|manual|75|1360
skoda-octavia-blue|skoda|octavia|1.5 TSI|station-wagon|blue|2023-2024|1790-1980|petrol|automatic|150|1498
honda-civic-yellow|honda|civic|1.6 VTEC|hatchback|yellow|1997-2000|480-590|petrol|manual|160|1595
audi-a4-blue|audi|a4|2.0 TFSI|station-wagon|blue|2016-2018|1690-1920|petrol|automatic|190|1984
ford-fiesta-white|ford|fiesta|1.4|hatchback|white|2013-2016|580-690|petrol|manual|80|1388
citroen-elysee-black|citroen|c-elysee|1.6 HDi|sedan|black|2013-2016|560-680|diesel|manual|92|1560
vw-golf-gti-silver|volkswagen|golf|2.0 TSI|hatchback|silver|2024-2025|2700-2950|petrol|automatic|265|1984
mercedes-c-dark|mercedes-benz|c-class|C 200|sedan|gray|2022-2023|3150-3400|hybrid|automatic|204|1496
opel-corsa-orange|opel|corsa|1.2 Turbo|hatchback|other|2021-2023|1020-1220|petrol|automatic|100|1199
renault-clio-silver|renault|clio|1.4|hatchback|silver|1999-2001|290-360|petrol|manual|75|1390
bmw-3-red|bmw|3-series|318i|sedan|red|1994-1998|480-620|petrol|manual|118|1895
vw-polo-blue|volkswagen|polo|1.2 TSI|hatchback|blue|2014-2016|790-920|petrol|automatic|90|1197
ford-mustang-red|ford|mustang|5.0|coupe|red|2015-2017|3200-3600|petrol|automatic|421|4951
vw-golf-wagon-dark|volkswagen|golf|2.0 TSI|station-wagon|blue|2017-2018|1890-2100|petrol|automatic|310|1984
audi-a3-white|audi|a3|1.5 TFSI|sedan|white|2017-2018|1480-1650|petrol|automatic|150|1498
hyundai-i20-white|hyundai|i20|1.4 MPI|hatchback|white|2021-2023|960-1120|petrol|automatic|100|1368
fiat-500-mint|fiat|500|1.2|hatchback|green|2017-2019|740-850|petrol|manual|69|1242
opel-astra-wagon|opel|astra|2.0 Turbo|station-wagon|silver|2002-2004|420-520|petrol|manual|200|1998
vw-golf-gti-dark|volkswagen|golf|2.0 TSI|hatchback|blue|2017-2018|1690-1880|petrol|automatic|230|1984
renault-megane-orange|renault|megane|1.8 TCe|hatchback|other|2019-2021|1750-1990|petrol|automatic|280|1798
chevrolet-camaro-grey|chevrolet|camaro|6.2 T|coupe|gray|2017-2019|3900-4400|petrol|automatic|650|6162
vw-passat-grey|volkswagen|passat|1.8 TSI|sedan|gray|2017-2018|1420-1590|petrol|automatic|180|1798
audi-a3-black|audi|a3|1.6 TDI|hatchback|black|2009-2012|790-920|diesel|manual|105|1598
ford-fiesta-black|ford|fiesta|1.25|hatchback|black|2009-2012|470-560|petrol|manual|82|1242
opel-corsa-yellow|opel|corsa|1.4|hatchback|yellow|2015-2018|690-810|petrol|manual|90|1398
vw-golf-gti-grey|volkswagen|golf|2.0 TSI|hatchback|gray|2021-2022|2380-2650|petrol|automatic|245|1984
bmw-5-dark|bmw|5-series|525i|sedan|black|1990-1995|560-690|petrol|automatic|192|2494
mercedes-e-white|mercedes-benz|e-class|E 200|sedan|white|2024-2025|5200-5700|hybrid|automatic|204|1999
honda-civic-dark|honda|civic|1.4|hatchback|black|1996-2000|310-390|petrol|manual|90|1396
fiat-500-beige|fiat|500|1.2|hatchback|beige|2010-2014|590-700|petrol|manual|69|1242
peugeot-206-silver|peugeot|206|1.6|hatchback|silver|2003-2006|350-430|petrol|manual|109|1587
audi-tt-pink|audi|tt|1.8 T|cabrio|other|2001-2005|850-990|petrol|manual|180|1781
vw-golf-wagon-blue|volkswagen|golf|1.5 TSI|station-wagon|blue|2023-2024|1950-2150|petrol|automatic|150|1498
opel-astra-blue|opel|astra|2.0 Turbo|hatchback|blue|2006-2009|690-820|petrol|manual|240|1998
citroen-elysee-blue|citroen|c-elysee|1.6 VTi|sedan|blue|2014-2017|580-690|petrol|manual|115|1587
ford-focus-green|ford|focus|2.3 EcoBoost|station-wagon|green|2022-2023|1850-2050|petrol|manual|280|2261
vw-golf-alltrack-white|volkswagen|golf|1.8 T|station-wagon|white|2018-2019|1690-1850|petrol|automatic|170|1798
audi-a4-green|audi|a4|1.9 TDI|station-wagon|green|1996-2000|430-520|diesel|manual|110|1896
porsche-911-blue|porsche|911|Carrera 4|coupe|blue|1989-1993|4900-5900|petrol|manual|250|3600
renault-megane-black|renault|megane|1.5 dCi|station-wagon|black|2010-2013|640-760|diesel|manual|110|1461
bmw-5-wagon|bmw|5-series|525d|station-wagon|black|2000-2003|590-720|diesel|automatic|163|2497
vw-polo-red|volkswagen|polo|1.4|sedan|red|2003-2006|390-470|petrol|manual|75|1390
opel-astra-cabrio|opel|astra|1.6|cabrio|red|1995-1999|390-480|petrol|manual|101|1598
vw-golf-gtd-silver|volkswagen|golf|2.0 TDI|hatchback|silver|2010-2012|890-1040|diesel|automatic|170|1968
hyundai-i20-old|hyundai|i20|1.4 CRDi|hatchback|blue|2009-2011|430-520|diesel|manual|90|1396
mercedes-c-wagon|mercedes-benz|c-class|C 220 CDI|station-wagon|white|2011-2013|1090-1260|diesel|automatic|170|2143
`,
  'vehicles.suv': `
nissan-qashqai-blue|nissan|qashqai|1.5 dCi|suv|blue|2017-2019|1290-1480|diesel|automatic|110|1461|front
vw-tiguan-grey|volkswagen|tiguan|2.0 TDI|suv|gray|2024-2025|3050-3350|diesel|automatic|150|1968|front
bmw-x5-black|bmw|x5|xDrive35i|suv|black|2017-2018|3900-4300|petrol|automatic|306|2979|all
peugeot-3008-orange|peugeot|3008|1.5 BlueHDi|suv|other|2018-2020|1490-1690|diesel|automatic|130|1499|front
kia-sportage-black|kia|sportage|1.6 T-GDI|suv|black|2022-2023|1890-2100|petrol|automatic|180|1598|all
range-rover-black|land-rover|range-rover|3.0 D|suv|black|2013-2016|3600-4200|diesel|automatic|258|2993|all
nissan-qashqai-red|nissan|qashqai|1.3 DIG-T|suv|red|2021-2023|1750-1950|petrol|automatic|158|1332|front
vw-tiguan-white|volkswagen|tiguan|1.5 TSI|suv|white|2024-2025|2850-3100|petrol|automatic|150|1498|front
volvo-xc90-black|volvo|xc90|2.4 D|suv|black|2007-2010|990-1180|diesel|automatic|185|2400|all
bmw-x5-blue|bmw|x5|xDrive40e|suv|blue|2023-2024|7200-7900|hybrid|automatic|313|1997|all
land-rover-defender-white|land-rover|defender|2.2 D|off-road|white|2012-2015|1950-2350|diesel|manual|122|2198|all
kia-sportage-silver|kia|sportage|1.6 T-GDI|suv|silver|2024-2025|2150-2380|petrol|automatic|160|1598|all
peugeot-3008-black|peugeot|3008|1.6 HDi|suv|black|2010-2013|790-920|diesel|automatic|112|1560|front
vw-tiguan-blue|volkswagen|tiguan|1.5 TSI|suv|blue|2024-2025|2800-3050|petrol|automatic|150|1498|front
citroen-crosser-blue|citroen|c-crosser|2.2 HDi|suv|blue|2007-2010|690-820|diesel|manual|156|2179|all
bmw-x5-white|bmw|x5|M50d|suv|white|2014-2017|3500-3900|diesel|automatic|381|2993|all
nissan-qashqai-silver|nissan|qashqai|1.6|suv|silver|2008-2012|720-850|petrol|manual|115|1598|front
kia-sportage-grey|kia|sportage|2.0 CRDi|suv|gray|2006-2009|590-700|diesel|manual|140|1991|all
vw-tiguan-r-blue|volkswagen|tiguan|2.0 TSI|suv|blue|2021-2023|2950-3250|petrol|automatic|320|1984|all
peugeot-3008-grey|peugeot|3008|1.2 Hybrid|suv|gray|2024-2025|2350-2550|hybrid|automatic|136|1199|front
bmw-x5-green|bmw|x5|M50d|suv|green|2019-2020|5200-5700|diesel|automatic|400|2993|all
jeep-willys|jeep|willys||off-road|green|1951-1960|690-890|petrol|manual|60|2199|all
kia-sportage-old|kia|sportage|2.0|off-road|green|1996-2001|330-420|petrol|manual|128|1998|all
vw-tiguan-black|volkswagen|tiguan|1.5 TSI|suv|black|2024-2025|2900-3150|petrol|automatic|150|1498|front
`,
  'vehicles.electric': `
tesla-3-white|tesla|model-3|Performance||white|2021-2022|1690-1890|electric|automatic|513
hyundai-ioniq-5-white|hyundai|ioniq-5|EV||white|2022-2024|1890-2150|electric|automatic|217
tesla-y-black|tesla|model-y|Long Range AWD||black|2025-2026|2450-2700|electric|automatic|514
hyundai-ioniq-6-red|hyundai|ioniq-6|EV||red|2023-2024|2050-2280|electric|automatic|228
hyundai-ioniq-5-blue|hyundai|ioniq-5|EV||blue|2023-2025|2350-2600|electric|automatic|609
tesla-y-white|tesla|model-y|Rear-Wheel Drive||white|2025-2026|2250-2450|electric|automatic|299
`,
  'vehicles.vans': `
mercedes-sprinter-silver|mercedes-benz|sprinter|3.0 D|minibus|silver|2021-2024|2900-3400|diesel|automatic|190|2987
vw-t2-orange|volkswagen|t2|1.6|combi|other|1972-1978|890-1090|petrol|manual|50|1584
mercedes-sprinter-grey|mercedes-benz|sprinter|2.0 D|panel-van|gray|2019-2022|1890-2200|diesel|automatic|170|1950
mitsubishi-l300-grey|mitsubishi|l300|2.5 TD|minivan|gray|1990-1996|390-480|diesel|manual|87|2477
vw-t3-white|volkswagen|t3||minivan|white|1984-1990|490-620|petrol|manual|78|1913
mercedes-sprinter-black|mercedes-benz|sprinter|2.0 D|panel-van|black|2019-2021|1790-2050|diesel|automatic|163|1950
`,
  'vehicles.classic': `
vw-beetle-blue|volkswagen|kafer|1.3||blue|1968-1973|590-780|petrol|manual|44|1285
lada-2101-yellow|lada|2101|||yellow|1971-1978|290-390|petrol|manual|64|1198
citroen-2cv-white|citroen|2-cv|0.6||white|1975-1985|690-850|petrol|manual|29|602
peugeot-404-grey|peugeot|404|1.6||gray|1964-1970|490-620|petrol|manual|72|1618
cadillac-62-pink|cadillac|series-62|||other|1959|3900-4800|petrol|automatic|325|6390
skoda-octavia-red|skoda|octavia|||red|1961-1964|690-850|petrol|manual|47|1221
`,
  'vehicles.damaged': `
bmw-3-damaged|bmw|3-series|320d||silver|2002-2004|210-260|diesel|manual|150|1995|crash
audi-a4-damaged|audi|a4|1.9 TDI||gray|2001-2004|290-350|diesel|manual|130|1896|crash
chevrolet-corvair-damaged|chevrolet|corvair|||beige|1965-1967|190-260|petrol|manual|95|2680|total-loss
vw-golf-mechanical|volkswagen|golf|1.6||gray|2004-2007|290-340|petrol|manual|102|1595|mechanical
audi-a3-mechanical|audi|a3|1.6||blue|1998-2002|190-240|petrol|manual|101|1595|mechanical
opel-astra-mechanical|opel|astra|1.6||green|1994-1997|140-180|petrol|manual|75|1598|mechanical
`,
  'vehicles.rental': `
vw-passat-white|volkswagen|passat|2.0 TSI||white|2020-2022||petrol|automatic
opel-corsa-red|opel|corsa|1.4||red|2011-2014||petrol|manual
bmw-x5-dark|bmw|x5|M60i||black|2024-2025||petrol|automatic
kia-sportage-rental|kia|sportage|1.6 T-GDI||silver|2022-2023||petrol|automatic
vw-golf-black|volkswagen|golf|2.0 TSI||black|2023-2024||petrol|automatic
fiat-500-blue|fiat|500|1.2||blue|2012-2014||petrol|manual
`,
  'vehicles.motorcycles': `
vespa-red|vespa||GTS 300|scooter|red|2016-2021|290-360|petrol||24|278
honda-cb-black|honda||CB 500 Four|naked|black|1973-1976|390-490|petrol||48|498
yamaha-mt-09-black|yamaha||MT-09|naked|black|2014-2017|420-510|petrol||115|847
bmw-ninet-black|bmw||R nineT|naked|black|2017-2020|690-820|petrol||110|1170
vespa-yellow|vespa||Primavera 150|scooter|yellow|2017-2022|220-280|petrol||13|155
yamaha-mt-01-black|yamaha||MT-01|naked|black|2005-2009|380-470|petrol||90|1670
harley-black|harley-davidson||Street Glide|touring|black|2014-2019|990-1250|petrol||90|1690
honda-cb-road|honda||CB 500 Four|naked|black|1971-1974|360-450|petrol||48|498
vespa-vintage|vespa||PX 150|scooter|red|1980-1988|140-190|petrol||8|150
moped-yellow|other||Moped|cub|yellow|1975-1985|65-90|petrol||3|49
yamaha-xsr|yamaha||XSR 700|naked|black|2016-2021|350-430|petrol||75|689
`,
};

export interface DemoModel {
  /** Fotoğraf kütüphanesindeki klasör. */
  readonly photo: string;
  readonly years: readonly [number, number];
  /** TRY; kiralık araçta yoktur. */
  readonly price: readonly [number, number] | null;
  readonly attributes: Readonly<Record<string, string | number>>;
}

const range = (text: string): readonly [number, number] => {
  const [low = 0, high = low] = text.split('-').map(Number);
  return [low, high];
};

/**
 * Kategorinin örnek araçları. Kategoride olmayan alan yazılmaz; markası veya serisi katalogda
 * bulunmayan araç atlanır.
 */
export function demoModels(category: Pick<BenchCategory, 'key' | 'attributes'>): DemoModel[] {
  const rows = (MODELS[category.key] ?? '').trim().split('\n').filter(Boolean);
  return rows.flatMap((row) => {
    const [photo = '', brand, name, model, body, color, years = '', price, ...rest] =
      row.split('|');
    const [fuel, gear, powerHp, engineCc, extra] = rest;
    const series = name && `${brand}-${name}`;
    const wanted = {
      brand,
      series,
      model: model && series ? `${series}-${slugify(model)}` : model,
      body,
      color,
      fuel,
      gear,
      powerHp: Number(powerHp),
      engineCc: Number(engineCc),
      drive: extra,
      damageType: extra,
    };
    const attributes: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(wanted)) {
      const attribute = category.attributes.find((a) => a.key === key);
      if (!attribute || !value) continue;
      const known = attribute.type !== 'SELECT' || attribute.options.some((o) => o.value === value);
      if (known) attributes[key] = value;
      else if (key === 'brand' || key === 'series') return [];
    }
    const [low, high] = range(price ?? '');
    return [
      {
        photo,
        years: range(years),
        price: low > 0 ? ([low * 1_000, high * 1_000] as const) : null,
        attributes,
      },
    ];
  });
}
