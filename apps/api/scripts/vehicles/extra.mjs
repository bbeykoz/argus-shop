/**
 * Araç kaydında bulunmayan ya da eksik kalan modeller: Türkiye ve Bulgaristan'da satılan sürümler
 * ve adında kod taşımayan eski BMW'ler. Kayıttan gelen modellerle birleşir.
 */
const list = (text) => text.split(',').map((model) => model.trim());

const RAW = {
  bmw: {
    i5: 'eDrive40',
    i4: 'eDrive35, eDrive40',
    '02 Series': '1502, 1602, 1802, 2002, 2002 ti, 2002 tii, 2002 Turbo',
    '1 Series':
      '114d, 114i, 116d, 116i, 118d, 118i, 120d, 120d xDrive, 120i, 123d, 125d, 125i, 128ti, 130i, 135i, M135i, M140i',
    '2 Series':
      '214d, 214i, 216d, 216i, 218d, 218i, 220d, 220i, 225d, 225i, 228i, 230i, M235i, M240i, M240i xDrive',
    '3 Series':
      '315, 315i, 316, 316d, 316i, 316ti, 318, 318d, 318i, 318Ci, 318is, 318td, 318tds, 318ti, 320, 320d, 320d xDrive, 320Cd, 320Ci, 320i, 320i ED, 320i xDrive, 320td, 323i, 323Ci, 323ti, 324d, 324td, 325Ci, 325d, 325e, 325i, 325iX, 325td, 325tds, 325ti, 325xi, 328Ci, 328i, 328i xDrive, 330Cd, 330Ci, 330d, 330d xDrive, 330e, 330i, 330i xDrive, 330xd, 330xi, 335d, 335i, 335i xDrive, 340i, M340d xDrive, M340i xDrive',
    '4 Series':
      '418d, 418i, 420d, 420d xDrive, 420i, 420i xDrive, 425d, 428i, 428i xDrive, 430d, 430i, 430i xDrive, 435d xDrive, 435i, 440i, 440i xDrive, M440d xDrive, M440i xDrive',
    '5 Series':
      '518, 518d, 518i, 520, 520d, 520d xDrive, 520i, 523i, 524d, 524td, 525d, 525d xDrive, 525e, 525i, 525td, 525tds, 525xi, 528, 528e, 528i, 528i xDrive, 530d, 530d xDrive, 530e, 530i, 530i xDrive, 530xd, 530xi, 535d, 535d xDrive, 535i, 535i xDrive, 540d xDrive, 540i, 540i xDrive, 545i, 550i, M535i, M550d xDrive, M550i xDrive',
    '6 Series':
      '628CSi, 630CS, 630i, 630i Gran Turismo, 620d Gran Turismo, 633CSi, 635CSi, 635d, 640d, 640d xDrive, 640i, 640i xDrive, 645Ci, 650i, 650i xDrive',
    '7 Series':
      '725Ld, 725d, 725tds, 728, 728i, 730d, 730d xDrive, 730i, 730Ld, 730Li, 732i, 735i, 735Li, 740d, 740d xDrive, 740e, 740i, 740Ld xDrive, 740Li, 740Li xDrive, 745d, 745e, 745i, 745Le, 745Li, 750d xDrive, 750e xDrive, 750i, 750iL, 750i xDrive, 750Li, 750Li xDrive, 760i, 760Li, M760e xDrive, M760Li xDrive',
    '8 Series': '840Ci, 840d xDrive, 840i, 840i xDrive, 850Ci, 850CSi, 850i, M850i xDrive',
    X3: '1.8d, 2.0d, 2.0i, 2.5i, 2.5si, 3.0d, 3.0i, 3.0sd, 3.0si, sDrive18d, sDrive20i, xDrive20d, xDrive20i, xDrive28i, xDrive30d, xDrive30e, xDrive30i, xDrive35d, xDrive35i, M40d, M40i, M50',
    X5: '3.0d, 3.0i, 3.0sd, 3.0si, 4.4i, 4.6is, 4.8i, 4.8is, sDrive25d, xDrive25d, xDrive30d, xDrive30i, xDrive35d, xDrive35i, xDrive40d, xDrive40e, xDrive40i, xDrive45e, xDrive48i, xDrive50e, xDrive50i, M50d, M50i, M60i',
    X6: 'xDrive30d, xDrive30i, xDrive35d, xDrive35i, xDrive40d, xDrive40i, xDrive50i, M50d, M50i, M60i',
    Z3: '1.8, 1.9, 1.9i, 2.0i, 2.2i, 2.8i, 3.0i',
  },
  chery: {
    'Omoda 5': '1.6 T, Pro 1.6 T, EV',
    'Tiggo 2': '1.5',
    'Tiggo 3': '1.6',
    'Tiggo 4': '1.5 T, 1.5 Hybrid, Pro 1.5 T, Pro 1.5 Hybrid',
    'Tiggo 7': '1.5 T, 1.6 T, 1.5 Hybrid, Pro 1.5 T, Pro 1.6 T, Pro Max 1.6 T',
    'Tiggo 8': '1.6 T, 2.0 T, 1.5 Hybrid, Pro 1.6 T, Pro 2.0 T, Pro Max 1.6 T, Pro Max 2.0 T',
    'Tiggo 9': '1.5 Hybrid, 2.0 T',
    'Arrizo 8': '1.6 T',
    Alia: '1.5, 1.6',
    Chance: '1.6',
    Kimo: '1.3',
    Niche: '1.6, 2.0',
    Tiggo: '1.6, 1.8, 2.0, 2.4',
  },
  citroen: {
    'C-Elysée': '1.2 PureTech, 1.5 BlueHDi, 1.6, 1.6 BlueHDi, 1.6 HDi',
    'C4 X': '1.2 Hybrid, 1.2 PureTech, 1.5 BlueHDi',
    C3L: '1.2 T, 1.6',
    'Grand C4 Picasso':
      '1.2 PureTech, 1.5 BlueHDi, 1.6, 1.6 BlueHDi, 1.6 HDi, 1.6 THP, 1.8, 2.0, 2.0 BlueHDi, 2.0 HDi',
    'ë-C5 Aircross': 'EV',
    Oltcit: '0.6, 1.1',
  },
  dacia: {
    1300: '1.3',
    1310: '1.3, 1.4, 1.6',
    1307: '1.4, 1.6, 1.9 D',
    Nova: '1.4, 1.6',
    'Sandero Stepway': '0.9 TCe, 1.0 TCe, 1.0 ECO-G, 1.1, 1.2, 1.5 dCi, 1.6, 1.8 Hybrid',
    Sandero: '1.0 ECO-G',
    Solenza: '1.4, 1.9 D',
    Duster: '1.0 ECO-G, 1.5 dCi 4x4, 1.6 4x4, 1.2 TCe 4x4',
    'Logan MCV': '0.9 TCe, 1.0, 1.0 TCe, 1.2, 1.4, 1.5 dCi, 1.6',
  },
  fiat: {
    '500L': '0.9 T, 1.3 Multijet, 1.4, 1.4 T-Jet, 1.6 Multijet',
    Albea: '1.2, 1.3 Multijet, 1.4, 1.6',
    Egea: '1.0, 1.3 Multijet, 1.4, 1.4 T-Jet, 1.5 Hybrid, 1.6, 1.6 Multijet',
    Linea: '1.3 Multijet, 1.4, 1.4 T-Jet, 1.6, 1.6 Multijet',
    Marea: '1.4, 1.6, 1.8, 1.9 JTD, 1.9 TD, 2.0',
    Palio: '1.2, 1.3 Multijet, 1.4, 1.6, 1.9 JTD',
    'Punto Evo': '1.2, 1.3 Multijet, 1.4, 1.4 T-Jet, 1.6 Multijet',
    'Grande Punto': '1.2, 1.3 Multijet, 1.4, 1.4 T-Jet, 1.9 Multijet',
    Siena: '1.2, 1.4, 1.6',
    Tempra: '1.4, 1.6, 1.8, 1.9 TD, 2.0',
    Uno: '1.0, 1.1, 1.3, 1.4, 1.7 D',
  },
  ford: {
    Corsair: '1.3, 1.6, 2.0',
    Territory: '1.5 EcoBoost, 1.8 EcoBoost',
    Festiva: '1.1, 1.3',
    'Bronco Sport': '1.5 EcoBoost, 2.0 EcoBoost',
    Transit: '2.2 TDCi, 2.4 D, 2.5 D, 2.5 TD, 2.0 TDCi',
    'Tourneo Courier': '1.0 EcoBoost, 1.5 TDCi, 1.5 EcoBlue, 1.6 TDCi, EV',
    'Transit Courier': '1.0 EcoBoost, 1.5 TDCi, 1.5 EcoBlue, 1.6 TDCi, EV',
    'Tourneo Connect':
      '1.5 EcoBlue, 1.5 EcoBoost, 1.5 TDCi, 1.6 TDCi, 1.8 TDCi, 2.0 EcoBlue, 2.0 TDI',
    'Transit Connect': '1.5 EcoBlue, 1.5 TDCi, 1.6 TDCi, 1.8 TDCi, 1.8 TD, 2.0 TDI',
    'Tourneo Custom': '2.0 EcoBlue, 2.0 TDCi, 2.2 TDCi, 2.5 Hybrid, EV',
    'Transit Custom': '2.0 EcoBlue, 2.0 TDCi, 2.2 TDCi, 2.5 Hybrid, EV',
    Escort: '1.3, 1.4, 1.6, 1.8, 1.8 D, 1.8 TD, 2.0',
    Ranger: '2.0 EcoBlue, 2.2 TDCi, 2.5 TD, 3.0 TDCi, 3.0 V6 TDCi, 3.2 TDCi',
  },
  honda: { City: '1.3, 1.4, 1.5, 1.5 i-VTEC, 1.5 e:HEV', e: 'EV' },
  hyundai: {
    'Accent Blue': '1.4, 1.4 CVVT, 1.6 CRDi',
    'Accent Era': '1.4, 1.5 CRDi, 1.6',
    Accent: '1.3, 1.5, 1.5 CRDi, 1.6',
    H100: '2.5 D, 2.5 TD, 2.5 CRDi, 2.6 D',
    Elantra: '1.6, 1.6 CRDi, 1.6 Hybrid, 1.8, 2.0, 2.0 CRDi',
    Starex: '2.4, 2.5 CRDi, 2.5 TD',
    Staria: '1.6 Hybrid, 2.2 CRDi',
    'Ioniq 9': 'EV',
  },
  'iran-khodro': { Samand: '1.6, 1.8', Dena: '1.6, 1.7 T' },
  isuzu: { 'D-Max': '1.9 D, 2.2 D, 2.5 D, 3.0 D' },
  lada: {
    Samara: '1.3, 1.5, 1.5i, 1.6',
    Vega: '1.5, 1.6',
    Niva: '1.6, 1.7, 1.7i, 1.8, 1.9 D',
    Kalina: '1.4, 1.6',
    Priora: '1.6',
    Granta: '1.6',
    Vesta: '1.6, 1.8',
    Largus: '1.6',
    XRAY: '1.6, 1.8',
    Tavria: '1.1, 1.2',
  },
  mini: { Paceman: '1.6, 1.6 T, 1.6 D, 2.0 D' },
  moskvich: {
    3: '1.5 T',
    6: '1.5 T',
    408: '1.4',
    412: '1.5',
    2140: '1.5',
    '2141 Aleko': '1.5, 1.6, 1.7, 1.8 D',
  },
  opel: { Astra: '1.4 Classic, 1.6 Classic, 1.7 DTI, 1.7 TD', Vectra: '1.7 TD, 2.0 DTI' },
  peugeot: {
    Landtrek: '1.9 D, 2.4 T',
    4008: '1.6, 1.6 HDi, 1.8 HDi',
    301: '1.2 PureTech, 1.2 VTi, 1.5 BlueHDi, 1.6, 1.6 BlueHDi, 1.6 HDi',
    Pars: '1.6, 1.8, 2.0',
    '206+': '1.1, 1.4, 1.4 HDi',
  },
  renault: {
    9: '1.1, 1.4, 1.4 Broadway, 1.4 Fairway, 1.4 Spring, 1.6 D, 1.7',
    11: '1.1, 1.4, 1.4 Flash, 1.6 D, 1.7',
    12: '1.3, 1.4, Toros, Toros SW, SW, TL, TN, TS, TSW, STW, GTL',
    19: '1.4, 1.4 Europa, 1.6 Europa, 1.7, 1.8, 1.8 16V, 1.9 D, 1.9 TD',
    21: '1.7 Concorde, 2.0 Manager, 2.0 Nevada, 2.1 D, 2.1 TD, 2.0 T',
    Boreal: '1.3 TCe',
    Broadway: '1.4, 1.4i',
    Duster: '1.0 ECO-G, 1.2 Hybrid, 1.3 TCe, 1.6 E-Tech',
    Fluence: '1.5 dCi, 1.6, 1.6 dCi, 2.0, EV',
    'Grand Scenic':
      '1.2 TCe, 1.3 TCe, 1.4 TCe, 1.5 dCi, 1.6, 1.6 dCi, 1.7 dCi, 1.9 dCi, 2.0, 2.0 dCi',
    Latitude: '1.5 dCi, 2.0, 2.0 dCi, 3.0 dCi',
    Megane: '1.3 TCe Mild Hybrid',
    Symbol: '0.9 TCe, 1.0, 1.2, 1.4, 1.5 dCi, 1.6',
    Taliant: '0.9 TCe, 1.0, 1.0 TCe, 1.0 ECO-G',
    Thalia: '1.2, 1.4, 1.5 dCi, 1.6',
    Toros: '1.4',
  },
  suzuki: {
    APV: '1.5, 1.6',
    Ertiga: '1.4, 1.5, 1.5 Hybrid',
    'SX4 S-Cross': '1.0 Boosterjet, 1.4 Boosterjet, 1.6, 1.6 DDiS',
  },
  seat: { Toledo: '1.0 TSI, 1.2 TSI, 1.4 TDI, 1.6 TDI, 1.6, 1.9 TDI' },
  ssangyong: { 'Musso Grand': '2.2 e-XDi', 'Tivoli Grand': '1.5 T, 1.6 e-XDi' },
  tesla: {
    Cybertruck: 'AWD, Cyberbeast',
    'Model 3':
      'Standard Range, Standard Range Plus, Rear-Wheel Drive, Long Range RWD, Long Range AWD, Performance',
    'Model S':
      '60, 60D, 70, 70D, 75, 75D, 85, 85D, 90, 90D, P85, P85D, P90D, 100D, P100D, Long Range, Performance, Plaid',
    'Model X': '60D, 75D, 90D, 100D, P90D, P100D, Long Range, Performance, Plaid',
    'Model Y': 'Standard, Rear-Wheel Drive, Long Range RWD, Long Range AWD, Performance',
  },
  tofas: {
    Doğan: '1.6, L, S, SLX, SLX i.e.',
    'Doğan SLX': '1.6, 1.6 i.e.',
    Kartal: '1.6, 5 Vites, L, S, SLX, SLX i.e.',
    'Kartal SLX': '1.6, 1.6 i.e.',
    'Murat 124': '1.2',
    'Murat 131': '1.3, 1.6',
    Serçe: '1.3',
    Şahin: '1.4, 1.6, 5 Vites, S, S i.e.',
    'Şahin S': '1.6, 1.6 i.e.',
  },
  togg: {
    T10X: 'V1 RWD Standart Menzil, V1 RWD Uzun Menzil, V2 RWD Uzun Menzil, V2 4More AWD Uzun Menzil',
    T10F: 'V1 RWD Standart Menzil, V1 RWD Uzun Menzil, V2 RWD Uzun Menzil, V2 4More AWD Uzun Menzil',
  },
  toyota: {
    Aqua: '1.5 Hybrid',
    Century: '3.5 Hybrid, 5.0 Hybrid',
    Innova: '2.0, 2.4 D-4D, 2.5 D-4D, 2.7',
    Vios: '1.3, 1.5',
    Fortuner: '2.4 D-4D, 2.7, 2.8 D-4D, 3.0 D-4D, 4.0',
    Corolla: '1.3, 1.33, 1.4 D-4D, 1.4, 1.5, 1.6, 1.8 Hybrid, 2.0 D-4D, 2.0 D',
    'C-HR+': 'EV',
    'Corolla Cross': '1.8 Hybrid, 2.0 Hybrid',
    Hilux: '2.4 D-4D, 2.5 D-4D, 2.8 D-4D, 3.0 D-4D, 2.4 D',
    'Land Cruiser Prado': '2.8 D-4D, 3.0 D-4D, 4.0',
  },
  volkswagen: {
    'Passat Alltrack': '1.4 TSI, 2.0 TDI, 2.0 TSI',
    'Tiguan Allspace': '1.4 TSI, 1.5 TSI, 2.0 TDI, 2.0 TSI',
    Caravelle: '1.9 TDI, 2.0 TDI, 2.4 D, 2.5 TDI',
    'Grand California': '2.0 TDI',
    'ID.6': 'EV',
    Amarok: '2.0 TDI, 2.3 TSI, 3.0 TDI',
    Bora: '1.4, 1.6, 1.8 T, 1.9 TDI, 2.0, 2.3',
  },
  audi: {
    'A6 e-tron': 'EV, performance, quattro, S6',
  },
  'mercedes-benz': {
    'A-Class': 'A 45 S 4MATIC AMG',
  },
  byd: {
    'Seal U': 'EV, 1.5 DM-i, 1.5 DM-i AWD',
    'Sealion 6': '1.5 DM-i, 1.5 DM-i AWD',
    'Seal 06': '1.5 DM-i, EV',
  },
  skoda: {
    Kushaq: '1.0 TSI, 1.5 TSI',
    Slavia: '1.0 TSI, 1.5 TSI',
  },
  mazda: {
    'CX-8': '2.2 D, 2.5, 2.5 T',
  },
  karma: {
    'GS-6': '1.5 T Hybrid, EV',
    Revero: '2.0 T Hybrid',
    'Revero GT': '1.5 T Hybrid',
  },
  kia: {
    Borrego: '3.0 CRDi, 3.8, 4.6',
  },
};

export const EXTRA_MODELS = Object.fromEntries(
  Object.entries(RAW).map(([brand, series]) => [
    brand,
    Object.fromEntries(Object.entries(series).map(([label, text]) => [label, list(text)])),
  ]),
);
