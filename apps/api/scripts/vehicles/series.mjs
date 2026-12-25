/**
 * Marka → seriler. Biçim: `Ad` ya da `Ad=düzenli ifade`. İfade, araç kaydındaki ticari ada
 * (büyük harf, marka adı atılmış) baştan uygulanır; ifade yoksa ad kullanılır. Birden çok seri
 * uyarsa en uzun eşleşme kazanır. `N Series` ve `X-Class` dile çevrilir (`build.mjs`).
 */
const RAW = {
  abarth: '124 Spider=124|500=500(?!E)|500e=500E|595|600e=600E?|695|Grande Punto|Punto Evo',
  aion: 'S=(AION )?S|UT=(AION )?UT|V=((AION|MODEL) )?V|Y=((AION|MODEL) )?Y|Hyptec HT|LX',
  aiways: 'U5|U6',
  'alfa-romeo':
    'Arna|6|145|146|147|155|156|159|164|166|33|75|90|1750=1750|2000=2000(GTV)?|4C|6C|8C|Alfasud=(ALFA)?SUD|Alfetta|Brera|Giulia=G(IU|UI|I|U)[IL]+I?A|Giulietta=GI?U?[IL]+I?E?TTA|GT|GTV|Junior|MiTo|Montreal|Spider=(SP[IY]DER|DUETTO|916)|Sprint|Stelvio|SZ|Tonale|Berlina|Crosswagon=CROSSWAGON|Junior Z=1300 JUNIOR Z',
  alpina: 'B3|B4|B5|B6|B7|B8|B9|B10|B11|B12|C1|C2|D3|D4|D5|D10|XB7|XD3|XD4|Roadster',
  alpine: 'A106|A108|A110|A290|A310=A ?310|A390|A610|GTA=V6 ?GTA?',
  anadol: 'A1|A2|Böcek|Kaptan|Pick-Up|STC-16|SV-1600',
  'aston-martin':
    'One-77|Vulcan|Cygnet|DB2=DB ?2|DB4=DB ?4|DB5=DB ?5|DB6=DB ?6|DB7=DB ?7|DB9=DB ?9|DB11=DB ?11|DB12=DB ?12|DBS|DBX=DBX\\d*|Lagonda|Rapide|Valhalla|Valkyrie|Vanquish|Vantage=(V ?8|V ?12|A-V12|VANTAGE)|Virage|Volante|DB2/4=DB ?2[-/]4',
  audi: 'A6 e-tron=S?A?6 (SPORTBACK |AVANT )?E-?TRON|50|60|80|90|100|200|A1|A2|A4 Allroad|A6 Allroad=(A6 )?ALLROAD|Q9|A3=(A3|AVANT A3)|A4=(8D AUDI )?A4|A5|A6|A7|A8=(4D AUDI )?A8L?|Cabriolet=(8G AUDI )?CABRIO(LET)?|Coupé=COUPE|e-tron=E-?TRON(?! ?GT)|e-tron GT=(RS )?E-?TRON ?GT|Q2|Q3|Q4 e-tron=Q4|Q5|Q6 e-tron=S?Q6|Q7|Q8=Q8(?! ?E-?TRON)|Q8 e-tron=S?Q8 ?(SPORTBACK )?E-?TRON|Quattro|R8|RS e-tron GT|RS2|RS3=RS ?3|RS4=RS ?4|RS5=RS ?5|RS6=RS ?6|RS7=RS ?7|RS Q3=RS ?Q3|RS Q8=RS ?Q8|S1|S2|S3|S4|S5|S6|S7|S8|SQ2|SQ5|SQ7|SQ8|TT=TT(?!S|R)|TT RS=TT ?RS|TTS|V8',
  austin:
    'A30=A ?30|A35=A ?35|A40=A ?40|A55=A ?55|A60=A ?60|1100|1300|1800|3000=3000|100=100(-6|/[46])?|Moke|Allegro|Ambassador|Healey=(AUSTIN-)?HEAL?E?Y|Maestro|Maxi|Metro|Mini|Montego|Princess|Seven|Sprite',
  baic: 'BJ30=BJ ?30|BJ40=BJ ?40|BJ60=BJ ?60|X3|X35|X55|X7|D20|EU5|BG40|N55|U5|X75',
  bentley:
    'Batur|Bacalar|Arnage|Azure|Bentayga|Brooklands|Continental=(CONTINENTAL|CONT\\.?)(?! ?(GT|FLYING))|Continental GT=(CONTINENTAL|CONT\\.?) ?GTC?|Eight|Flying Spur=(CONTINENTAL )?FLYING ?SPUR|Mark VI=(MK|MARK) ?(VI|6)|Mulsanne|S Series=S[123]?|T Series=T(-SERIES?|[12])?|Turbo R=TURBO|R Type=R([ -]TYPE)?',
  bmw: '1 Series=(1ER|1 SERIES?|1 REIHE|1|1[1-4]\\d ?[A-Z]*|M ?1\\d\\d[A-Z]*|1 ?M)|2 Series=(2ER|2 SERIES?|2 REIHE|2|2[1-4]\\d ?[A-Z]*|M ?2\\d\\d[A-Z]*|2 (ACTIVE|GRAN))|3 Series=(3ER|3 SERIES?|3 REIHE|3|3[1-4]\\d ?[A-Z]*|M ?3\\d\\d[A-Z]*|3 ?GT)|4 Series=(4ER|4 SERIES?|4 REIHE|4|4[1-4]\\d ?[A-Z]*|M ?4\\d\\d[A-Z]*)|5 Series=(5ER|5 SERIES?|5 REIHE|5|5[1-6]\\d ?[A-Z]*|M ?5\\d\\d[A-Z]*|5 GRAN)|6 Series=(6ER|6 SERIES?|6 REIHE|6|6[2-5]\\d ?[A-Z]*|M ?6\\d\\d[A-Z]*|6 GT|GRAN TURISMO)|7 Series=(7ER|7 SERIES?|7 REIHE|7|7[2-6]\\d ?[A-Z]*|M ?7\\d\\d[A-Z]*)|8 Series=(8ER|8 SERIES?|8 REIHE|8|8[3-5]\\d ?[A-Z]*|M ?8\\d\\d[A-Z]*)|02 Series=(TOURING 20\\d\\d|1502|1600|1602|1802|2002)|E3=(2500|2800|3\\.0 ?S)|New Class=(1500|1800|2000)|Isetta=I[SZ]ETTA|501|503|507|700|iX4|iX5|i3=I3S?|i4|i5|i7|i8|iX=IX(?!\\d)|iX1|iX2|iX3|M1=M1(?!\\d)|M2=M2(?!\\d)|M3=M3(?!\\d)|M4=M4(?!\\d)|M5=M5(?!\\d)|M6=M6(?!\\d)|M8=M8(?!\\d)|X Series=X[- ](RH?EIHE|SERIES?)|X1|X2|X3|X4|X5|X6|X7|XM|Z Series=Z (REIHE|SERIES?)|Z1|Z3|Z4|Z8',
  bugatti: 'Bolide|Divo|Mistral|Chiron|EB110|Tourbillon|Type 35=35|Type 57=57|Veyron',
  buick:
    'Envista|Lucerne|Somerset|Terraza|Century|Electra|Enclave|Encore|Envision|LaCrosse|LeSabre=LE ?SABRE|Park Avenue|Regal|Riviera|Roadmaster=ROAD ?MASTER|Skyhawk|Skylark=SKY ?LARK|Special|Super|Wildcat=WILD ?CAT|Invicta|Centurion|Estate|Limited|Rendezvous|Verano|Reatta',
  byd: 'Yangwang U8=(YANGWANG )?U8|Atto 1|Atto 2|Atto 3|Leopard 3|Seagull|Sealion 8|Dolphin|Dolphin Surf|Dolphin Mini|Denza Z9|E6|F3|Han|Qin|Seal|Seal 06|Seal U|Sealion 5=SEA ?LION 0?5|Sealion 6=SEA ?LION 0?6|Sealion 7|Song|Tang|Yuan',
  cadillac:
    'Celestiq|Catera|Cimarron|ELR|ATS|Allante|BLS|Brougham|CT4|CT5|CT6|CTS|DeVille=(COUPE |SEDAN )?DE ?VILLE|DTS|Eldorado|Escalade|Fleetwood=FLEE[TD]WOOD|Calais|Lyriq|Optiq|Series 62=(SERIE?S? ?62|62|SIXTY)|Seville=(.*)?SEVILLE|SRX=(6[ER]B26 )?SRX|STS|Vistiq|XLR=(6YV67 )?XLR|XT4|XT5|XT6|XTS',
  changan:
    'Alsvin|CS35|CS55|CS75|CX70T|Deepal L07=(DEEPAL )?L07|Deepal S05=(DEEPAL )?S05|Deepal S07=(DEEPAL )?S07|X5 Plus|Eado|Hunter|UNI-K|UNI-T|UNI-V',
  chery:
    'Taxim|Alia|Arrizo 5|Arrizo 8|Chance|Kimo|Niche|Omoda 5|QQ|Tiggo=TIGG?O(?! ?\\d)|Tiggo 2=TIGG?O ?2|Tiggo 3=TIGG?O ?3|Tiggo 4=TIGG?O ?4|Tiggo 7=TIGG?O ?7|Tiggo 8=TIGG?O ?8|Tiggo 9=TIGG?O ?9',
  chevrolet:
    'Chevette|LUV|Optra|Uplander|SS|Citation|Alero|Astra|Astro|Avalanche|Aveo|Bel Air|Beretta|Blazer|Bolt|C10|Camaro|Caprice|Captiva|Cavalier|Celebrity|Chevelle|Cobalt|Corsica|Corvair|Corvette=(CORVETTE|STING ?RAY|Z06|1YY07|1YY67|C[1-8]\\b)|Cruze|Colorado|El Camino|Epica|Equinox|Evanda|Express|HHR|Impala|Kalos|Lacetti|Lumina|Malibu|Matiz|Monte Carlo|Nova|Nubira|Orlando|Rezzo|S10|Silverado|Spark|Suburban|Tacuma|Tahoe|Trailblazer=(T15506-)?TRAIL ?BLAZER|Traverse|Trax|Venture|Volt|Van=(VAN|CHEVY VAN|SPORTVAN|G20)|Niva|SSR|Tracker|Trans Sport|Starcraft|Biscayne|Menlo|Onix|Sonic',
  chrysler:
    'Prowler|Caravan|Grand Caravan|200|300 C=300 ?C|300 M=300 ?M|300=300(?! ?[A-Z])|Aspen|Concorde|Cordoba|Crossfire|Grand Voyager=(GRAND |GR\\.? ?)VOYAGER|Imperial|LeBaron=LE ?BARON|LHS|Neon|New Yorker|Newport|Pacifica|PT Cruiser=PT|Saratoga|Sebring|Stratus|Town & Country=TOWN ?.*COUNTRY|Vision|Voyager|Windsor|Valiant|Daytona|ES|GS|GTS|Intrepid=INT(RE|ER)PID',
  citroen:
    '2 CV=(2 ?C ?V ?[46]?|AZ)|Ami=(MY )?AMI|Burton|DS7|e-Mehari|LN|Oltcit|AX|Axel|Berlingo|C-Triomphe|C3-XR|C3L|C4L|BX|C-Crosser|C-Elysée=C-?ELYSEE|C-Zero|C1|C15|C2|C3|C3 Aircross|C3 Picasso|C3 Pluriel|C4|C4 Aircross|C4 Cactus|C4 Picasso|C4 SpaceTourer=(GRAND )?C4 SPACE ?TOURER|C4 X|C5|C5 Aircross|C5 X|C6|C8|CX|DS=(DS|ID|DE?|DS4BC|D16BC)(?! ?[3-57])|DS3=DS ?3|DS4=DS ?4|DS5=DS ?5|Dyane=(DYANE|AY[AB]\\S*)|Acadiane|e-Berlingo|ë-C3=E-C3|ë-C4=E-C4|ë-C4 X=E-C4 ?X|ë-C5 Aircross=E-C5|Evasion|GSA|GS|Grand C4 Picasso|Holidays|HY=(HY|H|TYPE H)|Jumper|Jumpy|LNA|Mehari|Nemo|Saxo|SM|SpaceTourer=(E-)?SPACE ?TOURER|Traction Avant=(11[A-Z]*|TRACTION|15)|Visa|Xantia|XM|Xsara|Xsara Picasso|ZX',
  cupra: 'Ateca|Born|Formentor|Leon|Raval|Tavascan|Terramar',
  dacia:
    '1320|500 Lastun|1100|1300|1304|1307|1310|1350|Liberta|Nova|Pick-up=PICK ?-?UP|Bigster|Dokker|Duster|Jogger|Lodgy|Logan=LOGAN(?! ?MCV)|Logan MCV|Sandero=SANDERO(?! ?STEPWAY)|Sandero Stepway|Solenza|Spring|Striker',
  daewoo:
    'Damas|Ace|Chairman|Cielo|Espero|Korando|Magnus|Prince|Evanda|Kalos|Lacetti|Lanos|Leganza|Matiz|Musso|Nexia|Nubira|Racer|Rezzo|Super Salon|Tacuma|Tico',
  daihatsu:
    'Applause|Charade|Charmant|Copen|Cuore|Feroza|Gran Move|Hijet|Materia|Mira|Move|Rocky|Sirion|Taft|Terios|Trevis|Valera|YRV|Wildcat',
  daimler:
    '250|DS420|Double Six|Eight|Majestic|Six|Sovereign|Super V8=SUPER (EIGHT|V8)|V8=(V8|2[.,]5)|XJ=(XJ|[34]\\.\\d)',
  datsun:
    '100 A=100 ?A|120=120|1200|160|180|200|240=240(?! ?Z)|240 Z=240 ?Z|260 Z=260 ?Z|280=280(?! ?Z)|280 ZX=280 ?ZX?|Bluebird|Cherry|Laurel|on-DO|mi-DO|Stanza|Sunny|Violet|Fairlady|Patrol|1000|1600',
  dfsk: '500|580|C31|C35|E5|EC35|Fengon 5|Fengon 7|Glory 560|Glory 580|K01|Seres 3=SERES|V21',
  dodge:
    'Colt|Diplomat|Lancer|Avenger|Caliber|Caravan|Challenger|Charger|Coronet|Dakota|Dart|Durango|Grand Caravan|Hornet|Intrepid=INT(RE|ER)PID|Journey|Magnum|Monaco|Neon|Nitro|Polara|Ram|Ramcharger|Shadow|Spirit|Stealth|Stratus|Viper|WC=WC ?\\d*|Aspen|Daytona|600|Royal|B Van=B ?\\d{3}|W Series=W ?\\d{3}',
  dongfeng: '580|600|E3|E5|Box|Glory 500|iX5|Vigo|Huge|Mage|Nammi 01|Rich 6|Shine',
  ds: 'N°4=N ?[°º]? ?4|DS 3=(DS ?)?3(?! ?CROSS)|DS 3 Crossback=(DS ?)?3 ?CROSSBACK|DS 4=(DS ?|NO? ?[^A-Z0-9]? ?)?4|DS 5=(DS ?)?5|DS 7=(DS ?|NO? ?[^A-Z0-9]? ?)?7|DS 8=(DS ?|NO? ?[^A-Z0-9]? ?)?8|DS 9=(DS ?)?9',
  ferrari:
    'Daytona SP3|Dino 206|SP1|SP2|FXX|12Cilindri=12 ?CILINDRI|208|246 Dino=DINO|250|275=275[A-Z]*|288 GTO|296=(F ?)?296 ?[A-Z]*|308=(F ?)?308 ?[A-Z]*|328=(F ?)?328 ?[A-Z]*|330|348=(F ?)?348 ?[A-Z]*|360=(F ?)?360 ?[A-Z]*|365|400=400|412|456=(F ?)?456 ?[A-Z]*|458=458|488=(F ?)?488 ?[A-Z]*|512=(F ?)?512 ?[A-Z]*|550=550|575=(F ?)?575 ?[A-Z]*|599=599|612=(F ?)?612 ?[A-Z]*|812=812|849 Testarossa|Amalfi|California=CALIFORNIAT?|Enzo|F12=F ?12[A-Z]*|F355=(F ?)?355|F40|F50|F8|F80|FF|GTC4Lusso=GTC4LUSSOT?|LaFerrari|Mondial|Portofino|Purosangue|Roma|SF90|Testarossa|Challenge|365 GTB|F430=(F ?)?430',
  fiat: 'Pratico|Mirafiori=(131 )?MIRAFIORI|1200|Dino|Viaggio|1100|1400|1800|650|750|900E=900 ?[ET]?|Duna|124|124 Spider=(124 )?SPIDER|125|126|127|128|130|131|132|1300|1500|2300|500=(500(?! ?[ELX]\\b)|NUOVA 500|500 ?[CDFRL](?! ?\\d))|500 Abarth=(500 ABARTH|ABARTH)|500e=500 ?E|500L=500 ?L|500X=500 ?X|600=600[DL]?|600e=600 ?E|850=(SPORT )?850|Albea|Argenta|Barchetta=(BARCHETTA|183)|Brava|Bravo|Campagnola|Cinquecento|Coupé=COUPE|Croma|Doblo|Ducato=(DUCATO|230|244|250|280|290)|Egea|Fiorino|Freemont|Fullback|Grande Panda|Grande Punto|Idea|Linea|Marea|Multipla|Palio|Panda|Punto|Punto Evo|Qubo|Regata|Ritmo|Scudo|Sedici|Seicento|Siena|Stilo|Strada|Talento|Tempra|Tipo|Topolino|Ulysse|Uno|X1/9=X ?1/9',
  fisker: 'Karma|Ocean',
  ford: 'Bronco Sport|Corsair|Econovan|Festiva|Figo|Pinto|Territory|Zodiac|12M=12 ?M|15M=15 ?M|17M=17 ?M|20M=20 ?M|Aerostar|Contour=CO[NU]+TOUR|Country Squire|Econoline=E(CONO|CO)LINE|Everest|Excursion|Flex|Five Hundred|GT|LTD|Popular|Prefect|Sportka|Zephyr|GPW=(GPW|JEEP)|Anglia|B-Max=B-?MAX|Bronco|C-Max=C-?MAX|Capri|Tourneo Connect|Transit Connect|Consul|Cortina|Cougar|Tourneo Courier|Transit Courier|Crown Victoria|Tourneo Custom=(E-)?TOURNEO CUSTOM|Transit Custom=(E-)?TRANSIT CUSTOM|EcoSport|Edge|Escape|Escort|Expedition|Explorer|F-150=F ?-?150|F-Series=F ?-?[1-7]\\d0|Fairlane|Fiesta|Focus|Fusion|Galaxie|Galaxy|Granada|Grand C-Max|Ka=KA|Ka+=KA\\+|Kuga|Maverick|Model A=(MODEL )?A|Model T=(MODEL )?T|Mondeo|Mustang=(MACH 1 )?MUSTANG(?! ?MACH)|Mustang Mach-E=MUSTANG ?MACH|Orion|Probe|Puma|Ranchero|Ranger|S-Max=S-?MAX|Scorpio|Sierra|StreetKa=STREET ?KA|Taunus|Taurus|Thunderbird|Tourneo=(TRANSIT/)?TOURNEO|Transit=(E-)?(TRANSIT|NUGGET)|Windstar',
  gaz: '69=69[A-Z]*|469|67|Gazelle|Sobol|Tigr',
  geely:
    'Atlas|Azkarra|Boyue|Cityray|Coolray|E2|E5|Galaxy|Panda|Preface|Emgrand|EX2|EX5|Familia|FC|Geometry C|Monjaro|MK|Okavango|Starray|Tugella',
  genesis: 'Electrified G80|Electrified GV70|G70|G80|G90|GV60|GV70|GV80',
  gmc: 'Acadia|Canyon|Envoy|Hummer EV=HUMMER|Jimmy|Rally|Safari|Savana=SAVANN?A|Sierra|Suburban|Terrain|Typhoon|Vandura=VAN ?DURA|Yukon|Sonoma|Tracker|CCKW=(CCKW|353)|Express=(EXPRESS|1500|VAN|CHEVY)',
  'great-wall':
    'Cowry|Deer|Florid|Hover|Ora 03=ORA ?0?3|Ora 5=ORA ?0?5|Ora 07=ORA ?0?7|Peri|Poer|Safe|Steed=STEED|Tank 300|Tank 500|Voleex=VOLEEX|Wey 03|Wey 05|Wey Coffee=(WEY )?COFFEE',
  haval: 'Dargo|F7|H1|H2|H3|H5|H6|H9|Jolion|M6',
  honda:
    'SM-X|Mobilio|Prologue|S500|S600|Airwave|1300=1300|Accord|Beat|City|Civic|Concerto|CR-V=CR-?V|CR-Z=CR-?Z|CRX=CR-?X|e|e:Ny1=E:?NY1|Element|Elysion|FIT|Crosstour|M-NV|N360=N ?360|N600=N ?600|Passport|S660=S ?660|FR-V=FR-?V|HR-V=HR-?V|Insight|Integra|Jazz|Legend|Logo|NSX|Odyssey|Pilot|Prelude|Quintet|Ridgeline|S2000=S ?2000|S800=S ?800|Shuttle|Stream|ZR-V=ZR-?V',
  hongqi: 'E-HS9|EH7|EHS4|EHS5|EHS7|HS3|H5|H9|HS5',
  hummer: 'H1|H2|H3',
  hyundai:
    'Tiburon|Mistra|Accent|Accent Blue|Accent Era|Atos=ATO[SZ]|Bayon|Coupé=COUPE|Creta|Elantra|Excel|Elexio|Equus|Galloper|Grace|Santamo|Stellar=STELL?AR|Venue|Veracruz|Porter|Genesis|Getz|Grandeur|H-1=H-?1|H100=H-?100|H200=H ?200|H350|i10=I ?10|i20=I ?20|i20 N=I ?20 ?N|i30=I ?30(CW)?|i30 N=I ?30 ?N|i40=I ?40|Inster|Ioniq=IONIQ(?! ?\\d)|Ioniq 3|Ioniq 5|Ioniq 6|Ioniq 9|ix20=IX ?20|ix35=(TUCSON, ?)?IX ?35|ix55=IX ?55|Kona=(KONA|KAUAI)|Lantra|Matrix|Nexo|Palisade|Pony|S-Coupé=S-?COUPE|Santa Cruz|Santa Fe=(GRAND )?SANT[AE] ?FE|Sonata=(NF )?SONATA|Starex|Staria|Terracan|Trajet|Tucson=TUS?CS?S?ON|Veloster|XG',
  infiniti:
    'EX=EX ?\\d*|FX=FX ?\\d*|G=G ?\\d*[A-Z]*|I=I ?\\d*|J=JX?|QX=QX(?! ?\\d)|QX4|Q=Q(?! ?\\d)|Q40|M=M ?\\d*[A-Z]*|Q30|Q45|Q50|Q60|Q70|QX30|QX50|QX55|QX56|QX60|QX70|QX80',
  'iran-khodro': 'Dena|Runna|Samand|Soren|Tara',
  isuzu:
    'Ascender|Axiom|Impulse|Amigo|Gemini|Pick-up=(PICK ?-?UP|TFS)|VehiCross=VEHI ?CROSS|D-Max|MU-X|Piazza|Rodeo|Trooper',
  iveco: 'Daily=(E-?DAILY|DAILY|\\d\\d[- .A-Z0-9]*)|Massif=MASSIVE?F?',
  jaecoo: 'J5=(JAECOO|J)? ?5|J7=(JAECOO|J)? ?7|J8=(JAECOO|J)? ?8|J9=(JAECOO|J)? ?9',
  jaguar:
    '240|340|420|E-Pace=E-?PACE|E-Type=(SERIES THREE )?E[ -]?(TYPE)?|F-Pace=F-?PACE|F-Type=F-?TYPE|I-Pace=I-?PACE|Mark II=(MK|MARK|3[.,][48]) ?(II|2)?|S-Type=S[ -]?TYPE|Sovereign|X-Type=X-?TYPE|XE|XF|XFR|XJ=(XJ(?! ?-?S\\b|S|R|\\d)|EXECUTIVE)|XJ6=XJ ?6|XJ8=XJ ?8|XJ12=XJ ?12|XJR|XJS=XJ ?-?SC?|XK=XK-?(?!R|\\d)|XK8=XK ?8|XKR=XKRS?|XK 120=XK ?120|XK 140=XK ?140|XK 150=XK ?150',
  jeep: 'Avenger|Cherokee=(CHEROKEE|XJ)|CJ=CJ ?-?\\d?A?|Commander|Compass|Gladiator|Grand Cherokee=(GRAND|GR\\.?) ?CHEROKEE|Grand Wagoneer|Liberty|Patriot|Recon|Renegade|Wagoneer|Willys=(WILLY\\W?S?|MB|M38A?1?|NEKAF)|Wrangler=(WRANGLER|YJ|TJ)',
  kgm: 'Musso EV|Torres EVX|Korando EV|Actyon|Korando|Musso|Rexton|Tivoli|Torres',
  kia: "Borrego|Rondo|Avella|Besta|Bongo|Cadenza|Forte|K3|K7|K8|K9|Mentor|Pregio|Quoris|Ray|Retona|Sedona|Tasman|Visto|X-Trek|Capital|Carens|Carnival|Ceed=CEE ?'?D|Cerato|Clarus|EV2|EV3|EV4|EV5|EV6|EV9|Joice=JO[IY]CE|K2500|K4|K5|Magentis|Mohave|Morning|Niro=(E-?)?NIRO|Opirus|Optima|Picanto|Pride|ProCeed=(PRO ?-?_?CEE ?'?D|PROCEED)|PV5|Rio|Seltos|Sephia|Shuma|Sorento|Soul=(E-?)?SOUL|Spectra|Sportage|Stinger|Stonic|Telluride|Venga|XCeed=X ?CEED",
  lada: '1200=1200S?|2108=2108\\d?|2109=2109\\d?|2115|2114|Nova|Travel|1300=1300|1500=1500|1600=1600|2101=2101\\d?|2102|2103|2104=2104\\d*|2105=2105\\d?|2106=2106\\d?|2107=2107\\d?|110=(110|2110)|111=(111|2111)|112=(112|2112)|Granta|Kalina=(KALINA|2194|111[789])|Largus|Niva=(NIVA|2121|2121\\d|4 ?X ?4|URBAN)|Oka|Priora=(PRIORA|217\\d)|Samara|Tavria|Vega|Vesta|XRAY',
  lamborghini:
    'Centenario|Sián|350 GT=350|400 GT=400|Aventador|Countach|Diablo|Espada|Gallardo=(GALLARDO|140)|Huracán=HURACAN|Islero|Jalpa|Jarama|LM002=LM|Miura|Murciélago=(MURCIELAGO|147)|Reventón=REVENTON|Revuelto|Veneno|Temerario|Urraco|Urus',
  lancia:
    '2000=2000|A112|Ardea|Coupé=COUPE|HPE=HP ?EXECUTIVE|Appia|Aprilia|Aurelia|Beta|Dedra|Delta|Flaminia|Flavia|Fulvia|Gamma|Kappa=K(APPA)?|Lybra|Musa|Phedra|Prisma|Stratos|Thema=THE?R?MA|Thesis|Trevi|Voyager|Y10=Y ?10|Ypsilon=(YPSILON|Y)(?! ?10)|Zeta',
  'land-rover':
    'Defender=(DEFENDER|LD|(STATIONWAG[EO]N |LR )?(90|110|130))|Discovery=(DISCOVERY|LR ?[34])(?! ?SPORT)|Discovery Sport|Freelander=(FREELANDER|LR ?2)|Range Rover=(RANGE ?-?ROVER|RR)(?! ?(EVOQUE|SPORT|VELAR))|Range Rover Evoque=(RANGE ?-?ROVER )?EVOQUE|Range Rover Sport=RANGE ?-?ROVER SPORT|Range Rover Velar=(RANGE ?-?ROVER )?VELAR|Series=(88|109|80|86|101|SERIE)',
  ldv: 'Convoy|Maxus|Pilot|V80',
  leapmotor: 'C11|B03X|B05|B10|C01|C10|C16|T03',
  lexus:
    'HS=HS ?\\d*|CT=CT ?\\d*[A-Z]*|ES=ES ?\\d*[A-Z]*|GS=GS ?\\d*[A-Z]*|GX=GX ?\\d*[A-Z]*|IS=IS ?-?\\d*[A-Z]*|LBX|LFA|LC=LC ?\\d*[A-Z]*|LM=LM ?\\d*[A-Z]*|LS=LS ?\\d*[A-Z]*|LX=LX ?\\d*[A-Z]*|NX=NX ?\\d*[A-Z]*|RC=RC ?\\d*[A-Z]*|RX=RX ?\\d*[A-Z]*|RZ=RZ ?\\d*[A-Z]*|SC=SC ?\\d*[A-Z]*|TX|UX=UX ?\\d*[A-Z]*',
  lincoln:
    'Aviator|Continental|Corsair|LS|LT|Mark=(MK|MARK)|MKC|MKS|MKT|MKX|MKZ|Nautilus|Navigator|Town Car=TOWN ?-?CAR|Zephyr|Capri|Premiere|Versailles',
  lotus:
    '340R|Eleven|Eclat|Elan|Eletre|Elise|Elite|Emeya|Emira|Esprit|Europa=EUROP[AE]|Evija|Evora|Exige|Seven',
  lucid: 'Air|Gravity',
  'lynk-co': '06|09|01=.*01|02=.*02|03|05|08=.*08|10=.*10',
  mahindra:
    'Bolero|CJ|Goa|Quanto|Scorpio|Thar|XUV500|XUV700|Armada|Commander|KUV100=KUV ?100|Marshal',
  man: 'TGE',
  maserati:
    'MC12=MC ?12|222=222|3200 GT=3200|3500 GT=3500|4200=4200|430|Biturbo=BI ?-?TURBO|Bora|Coupé=(COUPE|CAMBIOCORSA)|Ghibli|GranCabrio=GRAN ?CABRIO|GranSport=GRAN ?SPORT|GranTurismo=GRAN ?TURISMO|Grecale|Indy|Karif|Khamsin|Kyalami|Levante|MC20|Merak|Mexico|Mistral|Quattroporte=QUATT?ROPORTE|Sebring|Shamal|Spyder=SP[YI]DER|424=(2\\.24|4\\.24|42[02456])',
  maxus:
    'Deliver 7|Deliver 9|eDeliver 3|eDeliver 9|D90|eTerron 9|Euniq 5|Euniq 6|EV80|Mifa 7|Mifa 9|T60|T90',
  maybach: '57|62|S-Class=(S ?\\d{3}|650)|GLS 600',
  mazda:
    'RX-3|CX-8|Verisa|2=(MAZDA)? ?2|2 Hybrid|3=(MAZDA)? ?3|5=(MAZDA)? ?5|6=(MAZDA)? ?6|6e=6 ?E|121=121|323=323[A-Z]*\\.?|616|626=626[A-Z]*\\.?|818|929=929|1000|1300|B Series=B ?\\d{4}|BT-50|CX-3=CX-? ?3(?!0)|CX-30=CX-? ?30|CX-5=CX-? ?5(?!0)|CX-50=CX-? ?50|CX-90=CX-? ?90|CX-60=CX-? ?60|CX-6e=CX-? ?6E|CX-7=CX-? ?7|CX-80=CX-? ?80|CX-9=CX-? ?9(?!0)|Demio|E Series=E ?\\d{4}|Lantis|MPV|MX-3=MX-? ?3(?!0)|MX-30=MX-? ?30|MX-5=(MX-? ?5|MIATA|N[AB])|MX-6=MX-? ?6|Premacy|RX-7=RX-? ?7|RX-8=RX-? ?8|Tribute|Xedos|1500|Legato',
  mclaren:
    '625C|540C|570=570[SG]?T?|F1|600LT|620R|650S|675LT|720S|750S|765LT|Artura|Elva|GT=GTS?|MP4-12C|P1|Senna|W1',
  'mercedes-benz':
    '170=170[A-Z]*|190=190[A-Z]*|200=200[A-Z]*|220=220[A-Z]*|230=230[A-Z]*|240=240[A-Z]*|250=250[A-Z]*|260=260[A-Z]*|280=280[A-Z]*|300=300[A-Z]*|320=320[A-Z]*|350=350[A-Z]*|380=380[A-Z]*|400=400[A-Z]*|420=420[A-Z]*|450=450[A-Z]*|500=500[A-Z]*|560=560[A-Z]*|600=600[A-Z]*|Maybach=MAYBACH|A-Class=(AMG )?(A ?\\d*|A-KLASSE|A-CLASS)(?=[ \\d]|$)|AMG GT=(AMG )?GT|B-Class=(B|B-KLASSE)(?=[ \\d]|$)|C-Class=(AMG )?(C ?\\d*|C-KLASSE)(?=[ \\d]|$)|Citan=E?-?CITAN|CL=(AMG )?CL ?\\d*(?=[ \\d]|$)|CLA=(AMG )?CLA|CLC=CLC|CLE=(AMG )?CLE|CLK=(AMG )?CLK|CLS=(AMG )?CLS|E-Class=(AMG )?(E ?\\d*|E-KLASSE)(?=[ \\d]|$)|EQA|EQB|EQC|EQE=(AMG )?EQE(?! ?.*SUV)|EQE SUV=(AMG )?EQE.*SUV|EQS=(AMG )?EQS(?! ?.*SUV)|EQS SUV=EQS.*SUV|EQT|EQV|G-Class=(AMG )?G(-KLASSE)?(?=[ \\d]|$)|GL=GL(?=[ \\d]|$)|GLA=(AMG )?GLA|GLB=(AMG )?GLB\\d*|GLC=(AMG )?GLC|GLE=(AMG )?GLE|GLK|GLS=(AMG )?GLS\\d*|M-Class=(AMG )?(ML ?\\d*|M)(?=[ \\d]|$)|R-Class=(R|R-KLASSE)(?=[ \\d]|$)|S-Class=(AMG |MAYBACH )?(S ?\\d*|S-KLASSE)(?=[ \\d]|$)|SL=(AMG )?SL ?\\d*(?=[ \\d]|$)|SLC=(AMG )?SLC|SLK=(AMG )?SLK|SLR|SLS=(AMG )?SLS|Sprinter=(E-?SPRINTER|SPRINTER|90[3-7]|[2-5]\\d\\d CDI)|T-Class=T(-KLASSE)?(?=[ \\d]|$)|Transporter (T1)=(L )?(20[79]|210|30[789]|31[02]|40[789]|410|508)|180=180[A-Z]*|V-Class=(V|V-KLASSE|MARCO POLO)(?=[ \\d]|$)|Vaneo|Viano|Vito=(E-?VITO|VITO|639)|X-Class=X(-KLASSE)?(?=[ \\d]|$)',
  mercury:
    'Lynx|Mystique|Topaz|Marquis|Monarch|Montclair|Colony Park|Park Lane=PARK ?LANE|Capri|Comet|Cougar|Grand Marquis|Marauder|Mariner|Milan|Montego|Monterey=MONTER[EA]?Y|Mountaineer|Sable|Tracer|Villager|Zephyr',
  mg: '3=(MG)? ?3|4=(MG)? ?4|5=(MG)? ?5|7=(MG)? ?7|B=(MG)?-? ?B([ .-]?G\\.?T\\.?)?|A=(MG)?-? ?(1600 ?)?A|C=(MG)?-? ?C(-GT)?|Cyberster|EHS|HS|IM5=IM ?5|IM6=IM ?6|Magnette|Marvel R|Metro|MGF=(MG ?)?F|GS|RX5|RX6|RX8|Y Type=Y[AB]?|Midget|RV8|S5=(MG ?)?S5|S6=(MG ?)?S6|S9=(MG ?)?S9|T Series=T ?\\.? ?[ABCDF]|TF=TF ?\\d*|ZR=ZR|ZS=ZS|ZT=ZT',
  mini: 'Clubvan|1000=(MINI )?1000E?|Special=SPECIAL|1275 GT=1275|1300=(1300|MINI 1300)|850|Aceman=(COOPER |JCW |JOHN COOPER WORKS )?[SE]* ?ACEMAN|Clubman=.*CLUBMAN|Cooper=COOPER(?! ?(S|SE|SD|C|E|D)\\b)|Cooper C|Cooper D|Cooper E|Cooper S|Cooper SD|Cooper SE|Countryman=.*COUNT(RY|Y)MAN|Coupé=.*COUPE|John Cooper Works=(JOHN ?COOPER ?WORKS|JCW)|One=ONE(?! ?D\\b)|One D=(ONE D|D ONE)|Paceman=.*PACEMAN|Roadster=.*ROADSTER',
  mitsubishi:
    'Diamante|Endeavor|ASX|Attrage|RVR|Carisma|Celeste|Colt=COLT(1200)?|Cordia|Eclipse=ECLIPSE?(?! ?CROSS)|Eclipse Cross|FTO|3000 GT=(3000 ?(GT)?|GTO)|Galant|Grandis|i-MiEV=I-? ?MIEV|L200=L ?200|L300=L ?300|L400=L ?400|Lancer=(LANCER|CT9A)(?! ?EVO)|Lancer Evolution=(LANCER )?EVO(LUTION)?|Mirage|Outlander|Pajero=(PAJERO|CJ[0O]|MONTERO|SHOGUN)(?! ?(PININ|SPORT))|Pajero Pinin|Pajero Sport|Sapporo|Sigma|Space Gear|Space Runner|Space Star|Space Wagon|Starion|Tredia',
  morgan:
    '3 Wheeler|Super 3|4/4|Aero=(AERO|AEROMAX)|Plus Four=(PLUS|\\+) ?(4|FOUR)|Plus Six=PLUS ?(6|SIX)|Plus 8=PLUS ?(8|EIGHT)|Roadster|Supersport',
  moskvich:
    '3|6|1360|1361|1500|2136|2138|2140=(2140|1[.]5)|2141 Aleko=(2141\\d?|MOSKWISCH 2141\\d?|ALEKO)|2142|2715|401|402|403|407|408|412|426|427|434|503|Scaldia',
  nio: 'ET9|EC6|EC7|EL6|EL7|EL8|EP9|ES6|ES8|ET5=ET5(?! ?T)|ET5 Touring|ET7|Firefly',
  nissan:
    'Country|Skystar|Grand Livina|Sakura|Murano CrossCabriolet|100 NX=100 ?NX|200 SX=200 ?SX|300 ZX=300 ?ZX[A-Z]*|240 Z=240 ?(Z|SX)|280 Z=280 ?ZX?|350 Z=350 ?Z|Armada|Cedric|Cima|Elgrand|Frontier|Kicks|NP300|Teana|Titan|Versa|Xterra|370 Z=370 ?Z|Almera|Almera Tino|Altima|Ariya|Bluebird|Cherry|Cube|Evalia|Figaro|GT-R=GT-?R|Interstar|Juke|King Cab|Kubistar|Laurel=LAUREL(\\d+)?|Leaf|Maxima|Micra|Murano|Navara|Note|NV200=(E-)?NV ?200|NV250|NV300|NV400|Pao|Pathfinder|Patrol|Pick Up|Pixo|Prairie|Primastar|Primera|Pulsar|Qashqai=(QASHQAI|DUALIS)(?! ?\\+)|Qashqai+2=QASHQAI ?\\+ ?2|Quest|Rogue|Sentra|Serena|Silvia|Skyline|Stagea|Stanza|Sunny|Terrano|Tiida|Townstar|Vanette|X-Trail=X-?TRAIL|Z=(Z|FAIRLADY)',
  oldsmobile:
    '442|88=((DELTA|SUPER|DYNAMIC|DELMONT|ROCKET) ?)?(88|EIGHTY)|98=(98|NINE?TY)|Alero|Aurora|Cutlass|Omega|Silhouette|Starfire|Toronado=TORO?NADO|Vista Cruiser|Custom Cruiser|F85=F ?-?85|Achieva|Bravada|Intrigue|Firenza|Regency',
  omoda: '3|4|5=(OMODA)? ?5|7|9=(OMODA)? ?9|E5',
  opel: 'Adam|Admiral|Agila|Ampera=AMPERA(?! ?-?E)|Ampera-e=AMPERA ?-?E|Antara|Arena|Ascona|Astra=ASTRA|Calibra|Campo|Cascada|City|Combo=(E-)?COMBO|Commodore|Viva|Corsa=CORSA(?! ?-?E\\b)|Corsa-e=CORSA ?-?E|Crossland|Diplomat|Frontera|Grandland|GT|Insignia|Kadett|Kapitän=KAPITAN|Karl|Manta|Meriva|Mokka=MOKKA|Monterey|Monza|Movano|Olympia|Omega|Rekord|Rocks-e|Senator|Signum|Sintra|Speedster|Tigra|Vectra|Vivaro|Zafira=ZAFIRA(?! ?-?LIFE)|Zafira Life=(ZAFIRA ?-?(E )?LIFE)',
  peugeot:
    'Landtrek|Hoggar|1007|104|201|202|402|106|107|108=(PEUGOT )?108|2008=(E-?)?2008|203|204|205|206=206(?! ?\\+)|206+=206 ?\\+|207|208=(E-?)?208|3008=(E-?)?3008|301|304|305|306|307|308=(E-?)?308|309|4007|4008|403|405|406|407|408=(E-?)?408|5008=(E-?)?5008|504|505|508|604|605|607|806|807|Bipper|Boxer|Expert|iOn|J5|J9|Pars|Partner=(E-)?PARTNER|RCZ|Rifter=(E-?)?RIFTER|Traveller=(E-?)?TRAVELL?ER|404=(P-)?404(-L)?',
  plymouth:
    'Caravelle|Turismo|Barracuda=(BARRA)?CUDA|Belvedere|Breeze|Duster|Fury=(SPORT )?FURY|Grand Voyager|Horizon|Laser|Neon|Prowler|Road Runner|Satellite=SATT?ELL?ITE|Valiant|Volare|Voyager|Acclaim|Colt|Gran Fury|Reliant|Sundance|Special Deluxe=SPECIAL DE ?LUXE|GTX|Savoy|Scamp',
  polestar: '1=(POLESTAR )?1|2=(POLESTAR )?2|3=(POLESTAR )?3|4=(POLESTAR )?4|5=(POLESTAR )?5',
  pontiac:
    'Firefly|G3|6000|Aztek=AZTE[KC]|Torrent|Ventura|Grand Ville=GRAND(E )?VILLE|Laurentian|Silver Streak=SILVER ?STREAK|Bonneville|Catalina|Chieftain=CHIEFT?[AI]*N?|Fiero=FIERR?O|Firebird=FIRE ?BIRD|G5|G6|G8|Grand Am|Grand Prix|GTO|LeMans=(GRAND )?LE ?MANS|Montana|Parisienne|Phoenix|Solstice|Star Chief|Sunbird|Sunfire|Tempest|Trans Am=TRANS ?-?AM|Trans Sport=TRANS ?-?S?PORT|Vibe',
  porsche:
    '718 Spyder|356=(356[ABC]?|1600)|718 Boxster=718 ?(BOXSTER|SPYDER)|718 Cayman=718 ?CAYMAN|911=(911[A-Z]*|CARRERA|TURBO|TARGA|99[1-7]|964|930|SPEEDSTER)|912=912E?|914=914|918 Spyder=918|924|928=928[A-Z]*|944|959|968|Boxster=(BOXS?TER|98[1267])|Carrera GT|Cayenne|Cayman|Macan|Panamera|Taycan',
  proton:
    'Perdana|Iriz|300 Series|400 Series|Arena|Gen-2|Persona=PERSON[AE]|S70|Saga|Satria|Savvy|Waja|Wira|X50|X70',
  ram: '1500|2500|3500|ProMaster',
  renault:
    'Kiger|Triber|Sport Spider|Pulse|4=(RENAULT |R ?)?4(G?TL|L|F\\d)?(?! ?(E-TECH|CV))|4 CV=4 ?CV|4 E-Tech=(RENAULT )?4 E-TECH|5=(RENAULT |R ?)?5(G?T[LSX])?(?! ?(E-TECH))|5 E-Tech=(RENAULT )?5 E-TECH|6=R? ?6|8=R? ?8|9=R? ?9|10=R? ?10|11=R? ?11|12=R? ?12|14=R? ?14|15|16=R? ?16(T[XSL])?|17|18=R? ?18|19=R? ?19|20|21=R? ?21|25=R? ?25|30|Alaskan|Arkana|Austral|Avantime|Boreal|Broadway|Captur|Caravelle|Clio|Dauphine=(R ?\\d+ ?)?DAUPHINE|Duster|Espace=(GRAND )?ESPACE|Estafette|Express|Floride|Fluence|Fuego|Grand Scenic|Kadjar|Kangoo|Koleos|K-ZE=(CITY )?K-?ZE|Laguna|Kardian|Kwid|Latitude|Logan|Master|Megane=MEGANE(?! ?(SCENIC|E-TECH ELECTRIC))|Megane E-Tech=MEGANE E-TECH ELECTRIC|Modus|Rafale|Safrane|Sandero|Scenic=(MEGANE )?SCENIC(?! ?E-TECH)|Scenic E-Tech=SCENIC ?E-TECH|Symbioz|Symbol|Taliant|Talisman|Thalia|Toros|Trafic|Twingo|Twizy|Vel Satis|Wind|ZOE|29|Rapid|Bulgar=BULGAR|SM3|SM5|SM6|QM5|QM6|XM3',
  'rolls-royce':
    '20/25=20/?25|25/30=25[-/]30|Silver Ghost|Flying Spur|Camargue=CAMAR[GQ]UE|Corniche|Cullinan=(BLACK BADGE )?CULLINAN|Dawn|Ghost=(GHOST|BLACK BADGE GHOST)|Park Ward|Phantom|Silver Cloud=(SILVER ?)?CLOUDE?|Silver Dawn|Silver Seraph|Silver Shadow=SILVER ?SHADOW|Silver Spirit|Silver Spur|Silver Wraith|Spectre=(BLACK BADGE )?SPECTRE|Wraith',
  rover:
    '100=1\\d\\d|200=2\\d\\d|25|400=4\\d\\d|45|600=6[0-2]\\d|800=(8\\d\\d|STERLING)|2000=2000|2200|3500=(3500S?|3\\.5)|3 Litre=3 LIT[A-Z]*|75=(75|RD|RJ)|90|Range Rover|Maestro|Montego|MGF|CityRover|Metro|Mini|SD1=(2[36]00S?|VITESSE|VANDEN)|Streetwise',
  saab: '9-3=(9[-. ]?3X?|SAAB 9-3|YS3[A-Z0-9]*)|9-4X=9-?4 ?X|9-5=9[-. ]?5|9-7X=9-?7 ?X|90=90(?!0)|900=900(?!0)[A-Z]*|9000=9000|95|96=96[A-Z]?(V4)?|99=99[A-Z]*|Sonett=SONN?ETT?',
  seat: '127|133|600|Alhambra|Altea|Arona|Arosa|Ateca=(CUPRA )?ATECA|Cordoba|Exeo|Fura|Ibiza|Inca=IN[CK]A|Leon=(CUPRA )?LEON|Malaga|Marbella|Mii|Ronda|Tarraco|Terra|Toledo',
  seres: '3=(SERES)? ?3|5=(SERES)? ?5|7=(SERES)? ?7',
  skoda:
    'Kushaq|Slavia|100|105|110|120|125|130|135|136|1000 MB=1000|Citigo|Elroq|Enyaq|Epiq|Fabia|Favorit|Felicia|Forman|Kamiq|Karoq|Kodiaq|Octavia|Peaq|Pick-up|Praktik|Rapid|Roomster|Scala|Superb|Yeti',
  skywell: 'BE11|ET5',
  smart:
    '#1=(SMART )?#1|#2=(SMART )?#2|#3=(SMART )?#3|#5=(SMART )?#5|Crossblade|EQ forfour=EQ ?FORFOUR|EQ fortwo=(EQ|ELECTRIC DRIVE)(?! ?FORFOUR)|ForFour=(SMART ?)?FOR ?FOUR|ForTwo=(SMART ?(FOR ?TWO|CITY|PURE|PULSE|PASSION|&)|FOR ?TWO|CITY|MC ?01|SMART|450|451|452)|Roadster',
  ssangyong:
    'Actyon|Actyon Sports|Korando|Kyron|Musso|Musso Grand|Rexton|Rodius|Tivoli|Tivoli Grand|Torres|XLV|Chairman',
  subaru:
    'Justy|Liberty|R1|R2|Stella|1600=1[.]?6(00)?|1800=1[.]?8(00|XT)?|360|Ascent|B9 Tribeca=(B9|TRIBECA)|Baja|BRZ|Crosstrek|E Series=E ?1\\d|Forester|G3X Justy=(G3X|JUSTY)|Impreza|Legacy|Leone|Levorg|Libero|Mini Jumbo=(MINI|JUMBO)|Outback=(E-)?OUTBACK|Solterra|SVX|Trezia|Uncharted|Vivio|WRX|XT|XV|B10 Tribeca|1000|1300|Sambar',
  suzuki:
    'APV|Ertiga|Across|Alto|Baleno|Cappuccino|Carry|Celerio|e Vitara=E ?-?VITARA|Fronx|Grand Vitara|Ignis|Jimny=JIMN?M?Y|Kizashi|Liana|LJ80=LJ ?\\d*V?|Maruti|S-Cross=S-?CROSS|Samurai|SJ=SJ ?\\d*|Splash|Swace|Swift|SX4=SX4(?! ?S-?CROSS)|SX4 S-Cross=SX4 ?S-?CROSS|Vitara|Wagon R=WAGON|X-90|Forenza|Reno|Santana|Sidekick|XL7=XL-?7|SC100=SC ?100[A-Z]*|TA=(TA|ET)|Every',
  swm: 'X30L|G01|G03|G05|X7',
  tata: 'Indica|Indigo|Manza|Marina|Safari|Sierra|Telcoline|Vista|Xenon|Aria|Nano|Sumo|Harrier|Nexon',
  tesla: 'Cybertruck|Model 3|Model S|Model X|Model Y=(MODEL )?Y|Roadster',
  tofas: 'Doğan|Doğan SLX|Kartal|Kartal SLX|Murat 124|Murat 131|Serçe|Şahin|Şahin S',
  togg: 'T8X|T10X|T10F',
  toyota:
    'Fortuner|Vios|Etios|Innova|Century|Aqua|Aurion|Solara|4Runner=4[ -]?RUNNER|86=86|Alphard|Auris|Avalon|Avensis|Avensis Verso|Aygo=AYGO(?! ?X)|Aygo X|bZ4X=BZ ?4 ?X|C-HR=C-?HR|C-HR+=C-?HR ?\\+|Camry|Carina|Celica|Corolla|Corolla Cross|Corolla Verso|Corona|Cressida|Crown|FJ Cruiser=FJ|GR86=GR ?86|GR Yaris|GT86=GT ?86|Hiace|Grand Highlander|Harrier|Matrix|Soarer|Altezza|Aristo|Chaser|bB|1000=1000|Highlander|Hilux|iQ|Land Cruiser=(LAND ?-?CRUISER|LANDCR\\.?)(?! ?PRADO)|Land Cruiser Prado|Mirai|MR2=MR(?! ?[13-9]) ?-?2?|Paseo|Picnic|Previa|Prius=PRIUS(?! ?(\\+|PLUS))|Prius+=PRIUS ?(\\+|PLUS)|Proace|Proace City|Proace Max|RAV4=RAV ?-?4|Sequoia|Sienna|Starlet|Supra=(GR )?SUPRA|Tacoma|Tercel|Tundra|Urban Cruiser|Venza|Verso|Verso-S|Yaris=YARIS(?! ?(CROSS|VERSO))|Yaris Cross|Yaris Verso',
  trabant:
    '1.1=(T )?1[.]1[A-Z]?|500=(500|P ?50)|600=P? ?600?(?!1)[A-Z]*|601=(P ?-?|KOMBI P )?601[A-Z]*|Kübel=KUBEL',
  triumph:
    'Acclaim|Dolomite|GT6=GT ?6\\+?|Herald|Spitfire|Stag|Toledo|TR2=TR ?2(?!5)|TR3=(20 |SPORT )?TR ?(3|III) ?[AB]?|TR4=TR ?-?4 ?A?|TR5=TR ?5|TR6=TR ?-?6(P1)?|TR7=TR ?7|TR8=TR ?8|TR250=TR ?250|1300|1500|Spartan|Vitesse|2000=(2000|2500|2\\.5)',
  uaz: '452 Buhanka=(BU[KH]H?ANKA|452|3909|2206|3741)|469 Hunter=(469|HUNTER)|Patriot|Pickup=(PICK ?-?UP|23602)|Profi|3303|69',
  vinfast: 'VF 3|VF 5|VF 6|VF 7|VF 8|VF 9',
  volkswagen:
    'Nivus|Ameo|1200=1200L?|1500|1600|181|411|Amarok|Arteon|Beetle=(BEETLE|NEW BEETLE|THE BEETLE)|Bora|Buggy|Caddy|California|Caravelle|CC|Corrado|Crafter=E?-?CRAFTER|Eos|Fox|Golf=(\\d{6} )?GOLF(?! ?(SPORTSVAN|PLUS))|Golf Plus|Golf Sportsvan=(GOLF )?SPORTSVAN|Grand California|ID.3=ID\\.? ?3|ID.4=ID\\.? ?4|ID.5=ID\\.? ?5|ID.7=ID\\.? ?7|ID. Buzz=ID\\.? ?BUZZ|ID. Polo|Iltis|ID.6=ID\\.? ?6|ID. Cross|ID. Every1|Derby|Atlas|Rabbit|Taos|Teramont|Lavida|Gol=GOL|Jetta|K70|Karmann Ghia=(VW )?KARMANN|Käfer=(KAFER|KEVER|1[1-5]\\d{4}|11|113|15|1/11|1300|1302|1303)|LT|Lupo|Multivan|Passat=PASSAT(?! ?(CC|ALLTRACK))|Passat Alltrack=(PASSAT )?ALLTRACK|Passat CC|Phaeton|Pointer|Polo|Routan|Santana|Scirocco|Sharan|T-Cross|T-Roc|T1|T2=(KOMBI|VENTJE|KAMPEERAUTO|2[1-6]\\d?|TYPE ?2|T2)|T3|Taigo|Taro|Tayron|Tiguan=TIGUAN(?! ?ALLSPACE)|Tiguan Allspace|Touareg|Touran|Transporter|up!=(E-)?UP!?|Vento|XL1',
  volvo:
    '142|144|145|244|245|264|265|343|345|EM90|121 Amazon=(12\\d|13\\d+|P ?-?1[23]\\d*[A-Z]*|P ?-?22\\d|AMAZONE?)|140=14\\d|164|240=(24[0-5][A-Z]*|64\\d{4})|260=26\\d|340=34\\d|360=36\\d|440|460|480|66|740=74\\d|760=76\\d|770|780|850|940=94\\d|960=96\\d|C30|C40|C70|EC40|ES90|EX30|EX40|EX60|EX90|P1800=(P ?)?1800[ES]*|PV=((P|PV) ?(444|544|210)?|444|544)|S40|S60|S70|S80|S90|V40|V40 Cross Country|V50|V60|V60 Cross Country|V70|V90|V90 Cross Country|XC40|XC60=XC ?60|XC70=XC ?70|XC90=XC ?90',
  voyah: 'Courage|Dream|Free|Passion',
  wartburg: '1.3|311=(311|312|1000)|353',
  xpeng: 'G3|G6|G9=G9L?|L03|L05|M03|P5|P7=P7I?,?(?! ?\\+)|P7+=P7 ?\\+|X9',
  zastava:
    '101|128|1100|1300|Miami|750=(750|600)|850|Florida|Koral=(KORAL|YUGO|GTL|GT 55|45A?|55A?)|Skala',
  zeekr: 'MIX|001|007=0?0?7(?! ?X|GT)|7GT=7 ?GT|7X=7 ?X|9X|X|009',
  acura: 'ADX|CL|Vigor|ILX|Integra|Legend|MDX|NSX|RDX|RL|RLX|RSX|SLX|TL|TLX|TSX|ZDX',
  aito: 'M5=M ?5|M7=M?7|M8=M?8|M9=M?9',
  aixam: '400|500|505|600|City|Coupé=COUPE|Crossline|Crossover|Mega|Scouty',
  aro: '10|24|240|241|242|243|244|246|32|320|324|328|33',
  avatr: '06|07|11|12',
  barkas: 'B1000=B ?1000',
  baw: '212|Pony',
  brilliance: 'BC3|BS2|BS4|BS6|FRV|H230|H320|H530|V3|V5|V7',
  dr: '1|2|3|4|5|6|7|Citi Cross|EVO 3|EVO 4|EVO 5|EVO 6|EVO 7|EVO Cross 4|ICH-X K2|Sportequipe 5|Sportequipe 6|Sportequipe 7|Sportequipe 8|Zero',
  eagle: 'Premier|Summit|Talon|Vision',
  ebro: 'S400|S700|S800|S900',
  foton: 'G7|Midi|Tunland|V7|V9',
  gac: 'Gonow Way=(GONOW )?WAY|Aion|Emkoo|Empow|GN6|GN8|GS3|GS4|GS5|GS8',
  ineos: 'Grenadier=(INEOS )?GRENADIER|Quartermaster',
  jac: 'e-JS1|e-JS4|JS7|e-S2|J2|J3|J4|J5|J6|J7|JS2|JS3|JS4|JS6|S2|S3|S4|S5|T6|T8|T9',
  jetour: 'Dashing|T1|T2|X50|X70|X90',
  'li-auto': 'i6|i8|L6|L7|L8|L9|Mega|One',
  lifan: '320|520|530|620|720|Breez|Smily|Solano|X50|X60|X70',
  ligier: 'Ambra|JS50|JS60|JS66|Myli|Nova|X-Too',
  microcar: 'Dué=DUE|MC1|MC2|M.Go|Virgo',
  neta: 'Aya|S|U|V|X',
  nsu: '1000|1200|Prinz|Ro 80',
  perodua: 'Alza|Axia|Bezza|Kancil|Kelisa|Kenari|Myvi|Nautica|Rusa|Viva',
  piaggio: 'Ape|NP6|Porter',
  rivian: 'R1S|R1T|R2|R3',
  santana: 'PS-10|Samurai|Vitara|2500|3500',
  saturn: 'Astra|Aura|Ion|L-Series|Outlook|Relay|S-Series|Sky|Vue',
  scion: 'FR-S|iA|iM|iQ|tC|xA|xB|xD',
  simca:
    '900|1000|1100|1200 S|1300|1301|1307|1308|1309|1500|1501|Aronde|Ariane|Matra Bagheera|Matra Rancho',
  talbot: '1100|Alpine|Horizon|Matra Murena|Rancho|Samba|Solara|Sunbeam|Tagora',
  warszawa: 'M20=M ?20|202|203|204|223|224',
  xiaomi: 'SU7|YU7',
  xev: 'Yoyo',
  zaz: '965|966|968|1102 Tavria=(1102|TAVRIA)|1103 Slavuta=(1103|SLAVUTA)|1105 Dana=(1105|DANA)|Chance|Forza|Lanos|Sens|Vida',
  'asia-motors': 'Hi-Topic|Rocsta|Towner',
  borgward: '2300|Arabella|BX5|BX7|Hansa|Isabella=(.*)?ISABELL[AE]|P100=P ?100',
  denza: 'B5|B8|D9|N7|N8|N9|Z9=Z9[A-Z]*',
  ego: 'Life=(E\\.GO )?LIFE|Wave X',
  elaris: 'Beo|Caro|Dyo|Finn|Leo|Pio',
  eos: 'Q1|Q2|Q3',
  exlantix: 'ES|ET',
  fangchengbao: 'Bao 5|Bao 8|Tai 3|Tai 7',
  forthing: '4|5|Friday|M4|S7|T5|T5 EVO|U-Tour|V9|Yacht',
  jmev: 'E-Easy=(EV)?E-?EASY|EV3|Elight',
  landwind: 'CV9|X2|X5|X6|X7|X8|X9',
  mhero: '1|2',
  volga:
    '21=(M ?|GAZ[ -]?M?)?2[12][A-Z]*|24=(M ?|GAZ[ -]?)?24|3102|3110|3111|31105|M20 Pobeda=M ?20|Siber',
  yogomo: 'MA3|MA4',
  yunlong: 'Pony|X2|X9|Y1',
  arora: 'S1|AR-EV Pickup',
  askam: 'Fargo Fora',
  bmc: 'Megastar',
  geo: 'Metro|Prizm|Spectrum|Sprint|Storm|Tracker',
  'i-go': '',
  joyce: '',
  karma: 'GS-6|Gyesera|Kaveya|Revero|Revero GT',
  karsan: 'Atak|e-Ata|e-Atak|e-Jest|Jest',
  koenigsegg: 'Agera|CC850|CCX|Gemera|Jesko|One:1|Regera',
  kuba: '',
  'london-taxi': '',
  luqi: '',
  micro: '',
  motolux: '',
  nieve: 'Evzoom|Q-EN',
  nigmer: '',
  ortimobil: 'Alexa|Omobil',
  pagani: 'Huayra|Utopia|Zonda',
  poyraz: '2.4',
  rainwoll: 'RW10',
  'rebat-motor': '',
  reeder: 'Reev Fancy',
  'regal-raptor': 'K5 Long',
  relive: 'N1',
  rks: 'A1|M5',
  tenax: 'V35',
  vanderhall: 'Carmel',
  volta: 'EV1|EV2',
  yuki: 'Amy|Hector',
  'zlin-motors': 'Spark-H',
};

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const plain = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .toUpperCase();

/** `|` yalnızca parantez dışında ayırır (ifadelerin içindeki seçenekler bölünmez). */
function split(text) {
  const parts = [''];
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '\\') {
      parts[parts.length - 1] += char + text[(i += 1)];
      continue;
    }
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === '|' && depth === 0) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts;
}

export const SERIES = Object.fromEntries(
  Object.entries(RAW).map(([brand, text]) => [
    brand,
    // Modeli bilinmeyen marka: ilanda yalnızca "Diğer" seçilir.
    (text ? split(text) : []).map((entry) => {
      const at = entry.indexOf('=');
      const label = at < 0 ? entry : entry.slice(0, at);
      const source = at < 0 ? escape(plain(label)).replace(/[ -]/g, '[ -]?') : entry.slice(at + 1);
      return { label, pattern: new RegExp(`^(?:${source})(?![A-Z0-9])`) };
    }),
  ]),
);
