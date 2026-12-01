// 2.2 H3 (idé 5): spørgsmål mens maskinen arbejder. Lavet af Gemini ud fra lektionerne i content.js (kilde pr. spørgsmål nederst), tjekket af lederen 16/11.
// Konvention: det rigtige svar står først (rigtig:0); spillet blander rækkefølgen.
const VENT_Q = [
  // SILO (5 spørgsmål)
  {
    id: 'v_silo_1',
    type: 'silo',
    kraever: 'l6',
    sp: 'Du tjekker kornsiloen. Hvorfor skal malten holdes tør på dit lager?',
    svar: [
      'Fugt kan få malten til at mugne',
      'Tør luft aktiverer kornets enzymer',
      'Fugt får kornet til at tabe sukker'
    ],
    rigtig: 0,
    hvorfor: 'Malt suger fugt fra luften, og fugt får kornet til at mugne. Mug ødelægger kornet og kan danne giftstoffer.',
    kilde: 'l6'
  },
  {
    id: 'v_silo_2',
    type: 'silo',
    kraever: 'l6',
    sp: 'Du lukker låget på kornsiloen tæt til. Hvad hjælper det imod?',
    svar: [
      'Det holder skadedyr og fugt ude',
      'Det standser uønsket gæring i korn',
      'Det bevarer kornets bitre stoffer'
    ],
    rigtig: 0,
    hvorfor: 'Malten skal holdes tør og lukkes inde, så fugt, mus og insekter holdes ude fra kornet.',
    kilde: 'l6'
  },
  {
    id: 'v_silo_3',
    type: 'silo',
    kraever: 'l2',
    sp: 'Du modtager bygmalt til siloen. Hvad er sket under spiringen?',
    svar: [
      'Der er dannet vigtige enzymer',
      'Stivelsen er omdannet til sprit',
      'Gærceller er vokset frem i korn'
    ],
    rigtig: 0,
    hvorfor: 'Spiringen danner de enzymer, som senere i mæsken skal klippe kornets stivelse om til sukker.',
    kilde: 'l2'
  },
  {
    id: 'v_silo_4',
    type: 'silo',
    kraever: 'l24',
    sp: 'Du kigger på en sæk røgmalt ved siloen. Hvad angiver ppm-tallet?',
    svar: [
      'Fenoler i den tørrede malt',
      'Styrken af sprit i din kedel',
      'Mængden af sukkerarter i korn'
    ],
    rigtig: 0,
    hvorfor: 'ppm angiver mængden af fenoler i malten ved ankomst. Røgen sætter sig i kornet under tørringen.',
    kilde: 'l24'
  },
  {
    id: 'v_silo_5',
    type: 'silo',
    kraever: 'l2',
    sp: 'Byggen på malteriet blev tørret på en kølle. Hvorfor gør man det?',
    svar: [
      'Det stopper spiringen i tide',
      'Det fjerner kornets hårde skaller',
      'Det danner sukker med det samme'
    ],
    rigtig: 0,
    hvorfor: 'Varm luft på køllen stopper spiringen og gør malten holdbar, så den kan gemmes til brygdagen.',
    kilde: 'l2'
  },

  // MOLLE (5 spørgsmål)
  {
    id: 'v_molle_1',
    type: 'molle',
    kraever: 'l2',
    sp: 'Møllen kører nu. Hvorfor skal malten knuses groft frem for fint?',
    svar: [
      'Hele skaller danner et filterlag',
      'Fint mel ødelægger kornets enzymer',
      'Groft korn giver hurtigere kogning'
    ],
    rigtig: 0,
    hvorfor: 'Skallerne skal forblive hele, så de kan lægge sig som et filter i bunden af karret og lade urten løbe klar.',
    kilde: 'l2'
  },
  {
    id: 'v_molle_2',
    type: 'molle',
    kraever: 'l6',
    sp: 'Du står ved møllen før bryggedagen. Hvornår bør du male malten?',
    svar: [
      'Kort tid før selve brygningen',
      'Flere uger før urten skal brygges',
      'Flere måneder før kornet mæskes'
    ],
    rigtig: 0,
    hvorfor: 'Knus først malten kort før brygdagen, da knust malt hurtigt mister sin friske smag, hvis den henstår.',
    kilde: 'l6'
  },
  {
    id: 'v_molle_3',
    type: 'molle',
    kraever: 'l10',
    sp: 'Møllerummet er fyldt med maltstøv. Hvilken fare advarer ATEX om?',
    svar: [
      'Støv kan antænde og eksplodere',
      'Støvet ødelægger kornets stivelse',
      'Støv i luften gør urten meget sur'
    ],
    rigtig: 0,
    hvorfor: 'Maltstøv ved møllen kan danne en eksplosiv blanding med luft, som kan antændes af en gnist.',
    kilde: 'l10'
  },
  {
    id: 'v_molle_4',
    type: 'molle',
    kraever: 'l22',
    sp: 'Du tjekker dit grist fra møllen. Hvad består det typisk mest af?',
    svar: [
      'Gryn udgør langt den største del',
      'Fint mel udgør næsten hele bunken',
      'Hele skaller udgør over halvdelen'
    ],
    rigtig: 0,
    hvorfor: 'Et typisk grist består af cirka 70 % gryn, 20 % skaller og kun 10 % mel.',
    kilde: 'l22'
  },
  {
    id: 'v_molle_5',
    type: 'molle',
    kraever: 'l22',
    sp: 'Du stiller møllens valser til en grovere formaling. Hvad sker der?',
    svar: [
      'Urten bliver mere uklar i karret',
      'Der dannes markant flere frugtesterer',
      'Udbyttet af sukker stiger voldsomt'
    ],
    rigtig: 0,
    hvorfor: 'Forsøg viser, at en grovere formaling giver en mere uklar urt og et lavere indhold af estere i new make.',
    kilde: 'l22'
  },

  // MAESKEKAR (5 spørgsmål)
  {
    id: 'v_mash_1',
    type: 'maeskekar',
    kraever: 'l2',
    sp: 'Mæskekarret står på 64 °C. Hvad sker der med stivelsen ved den varme?',
    svar: [
      'Enzymer laver den til gærbart sukker',
      'Stivelsen omdannes direkte til alkohol',
      'Varmen ødelægger enzymerne fuldstændigt'
    ],
    rigtig: 0,
    hvorfor: 'Ved 62-65 °C klipper enzymerne stivelsen til sukker, som gæren kan spise, hvilket giver en tørrere øl.',
    kilde: 'l2'
  },
  {
    id: 'v_mash_2',
    type: 'maeskekar',
    kraever: 'l2',
    sp: 'Du vil have mere fylde og restsødme i din øl. Hvilken temperatur vælger du?',
    svar: [
      'En temperatur på ca. 67 °C',
      'En lav temperatur på ca. 62 °C',
      'En høj temperatur på ca. 78 °C'
    ],
    rigtig: 0,
    hvorfor: 'Ved 66-68 °C dannes flere tunge sukkerarter (dextriner), som gæren ikke spiser. De bliver i øllen og giver fylde og sødme. I whisky bliver de i kedlen, så spritten bliver ikke sødere.',
    kilde: 'l2'
  },
  {
    id: 'v_mash_3',
    type: 'maeskekar',
    kraever: 'l22',
    sp: 'Du fylder strikevand på 69 °C i mæskekarret med malt. Hvorfor så varmt?',
    svar: [
      'Kold malt køler vandet ned til 64 °C',
      'Enzymerne kræver mindst 70 °C for start',
      'Det varme vand skal koge bakterier væk'
    ],
    rigtig: 0,
    hvorfor: 'Malten køler vandet ned, så strikevand på 68-70 °C rammer den ønskede mæsketemperatur på ca. 63-64 °C.',
    kilde: 'l22'
  },
  {
    id: 'v_mash_4',
    type: 'maeskekar',
    kraever: 'l22',
    sp: 'Urten tappes for hurtigt af mæskekarret, og afløbet stopper. Hvad er der sket?',
    svar: [
      'Filterlaget er suget fast på pladerne',
      'Kornets sukker er størknet helt i røret',
      'Masken har opløst sig selv til tynd urt'
    ],
    rigtig: 0,
    hvorfor: 'Ved for hurtigt aftræk trækkes kornets skaller ned på bundpladerne, så filterlaget pakker (stuck mash).',
    kilde: 'l22'
  },
  {
    id: 'v_mash_5',
    type: 'maeskekar',
    kraever: 'l2',
    sp: 'Mæskningen er færdig, og du tømmer karret for mask. Hvad bruges resterne til?',
    svar: [
      'Næringsrigt dyrefoder til kvæg',
      'Ny malt til din næste bryggedag',
      'Brændsel under kedlens flammer'
    ],
    rigtig: 0,
    hvorfor: 'Masken er fyldt med næring og fibre, men sukkeret er skyllet ud, så den bruges typisk som foder til dyr.',
    kilde: 'l2'
  },

  // URTKEDEL (5 spørgsmål)
  {
    id: 'v_urt_1',
    type: 'urtkedel',
    kraever: 'l3',
    sp: 'Urten koger kraftigt i urtkedlen. Hvilken hygiejnisk funktion har det lange kog?',
    svar: [
      'Det dræber bakterier og vildgær',
      'Det fjerner kornets tunge proteiner',
      'Det danner sprit i den varme kedel'
    ],
    rigtig: 0,
    hvorfor: 'Kogningen i kedlen steriliserer urten ved at dræbe skadelige bakterier og vildgær før gæringen.',
    kilde: 'l3'
  },
  {
    id: 'v_urt_2',
    type: 'urtkedel',
    kraever: 'l3',
    sp: 'Kogningen starter netop i kedlen (60 min tilbage). Hvilken humle tilsætter du nu?',
    svar: [
      'Bitterhumle, der koger hele timen',
      'Aromahumle, så duften bevares bedst',
      'Tørhumle, som trækker bitterhed ud'
    ],
    rigtig: 0,
    hvorfor: 'Bitterhumlen skal koge med i 60 minutter, fordi den lange kogetid omdanner humlens stoffer til bitterhed.',
    kilde: 'l3'
  },
  {
    id: 'v_urt_3',
    type: 'urtkedel',
    kraever: 'l4',
    sp: 'Hvorfor koger du alfasyrerne fra humlen i kedlen for at få bitterhed?',
    svar: [
      'De skal omdannes for at opløses',
      'De skal fordampe ud med urtdampen',
      'De skal spaltes til gærbart sukker'
    ],
    rigtig: 0,
    hvorfor: 'Alfasyrerne giver bitterhed, men de skal koges for at blive omdannet, så de kan opløses i den varme urt.',
    kilde: 'l4'
  },
  {
    id: 'v_urt_4',
    type: 'urtkedel',
    kraever: 'l4',
    sp: 'Kedlen slukkes nu. Hvorfor venter du med aromahumlen til allersidst?',
    svar: [
      'Flygtige aromaolier koger let væk',
      'Aromaolierne gør ellers urten uklar',
      'Humlen danner for mange sukkerarter'
    ],
    rigtig: 0,
    hvorfor: 'Aromaolierne giver duft, men er flygtige og forsvinder med dampen, hvis de koger med i længere tid.',
    kilde: 'l4'
  },
  {
    id: 'v_urt_5',
    type: 'urtkedel',
    kraever: 'l4',
    sp: 'Du måler bitterheden i den færdigkogte urt. Hvilken enhed bruger du?',
    svar: [
      'IBU som mål for bitterhed',
      'ppm som mål for fenolindhold',
      'Procent for alkohol i væsken'
    ],
    rigtig: 0,
    hvorfor: 'Bitterhed fra humlens alfasyrer måles i IBU (International Bitterness Units). Pilsner har 25-40, IPA 40-70.',
    kilde: 'l4'
  },

  // GAERKAR (5 spørgsmål)
  {
    id: 'v_gaer_1',
    type: 'gaerkar',
    kraever: 'l1',
    sp: 'Gæringen buldrer i dit gærkar. Hvad omdanner gærcellerne sukkeret til?',
    svar: [
      'Ethanol og kuldioxid (CO₂)',
      'Stivelse og frie enzymer i urt',
      'Mælkesyre og ren ilt i karret'
    ],
    rigtig: 0,
    hvorfor: 'Når gæren spiser sukkeret, danner den ethanol (den drikkelige alkohol) og CO₂ (kuldioxid).',
    kilde: 'l1'
  },
  {
    id: 'v_gaer_2',
    type: 'gaerkar',
    kraever: 'l3',
    sp: 'Du brygger en klassisk pilsner i gærkarret. Hvilken temperatur styrer du efter?',
    svar: [
      'Cirka 8 til 13 grader',
      'Cirka 15 til 22 grader',
      'Cirka 25 til 30 grader'
    ],
    rigtig: 0,
    hvorfor: 'Pilsner gæres med undergærende lager-gær, som trives bedst ved lave temperaturer på ca. 8-13 °C.',
    kilde: 'l3'
  },
  {
    id: 'v_gaer_3',
    type: 'gaerkar',
    kraever: 'l5',
    sp: 'Temperaturen stiger for meget i dit gærkar med ale. Hvilken fejlsmag risikerer du?',
    svar: [
      'Skarp smag af fuselalkohol',
      'Tør og bitter smag af egetræ',
      'Sur eddikesmag fra humlesyrer'
    ],
    rigtig: 0,
    hvorfor: 'Høj gæringstemperatur danner for mange fuselalkoholer og uønskede estere, som giver øllen en skarp bismag.',
    kilde: 'l5'
  },
  {
    id: 'v_gaer_4',
    type: 'gaerkar',
    kraever: 'l5',
    sp: 'Pilsnergæringen er færdig, og tanken køles til 0-4 °C. Hvad gør koldlagringen?',
    svar: [
      'Gæren bundfælder og rydder op',
      'Alkoholen koncentreres i kulden',
      'Humlebitterheden trækkes ud af øl'
    ],
    rigtig: 0,
    hvorfor: 'Ved 0-4 °C synker gær og proteiner til bunds, og gæren fjerner bismag, så pilsneren bliver ren og klar.',
    kilde: 'l5'
  },
  {
    id: 'v_gaer_5',
    type: 'gaerkar',
    kraever: 'l30',
    sp: 'Hvorfor har et stort gærkar brug for en kølekappe ifølge procesfysikken?',
    svar: [
      'Volumen vokser hurtigere end overfladen',
      'Gærceller arbejder hurtigere i store rum',
      'Væggenes tykkelse isolerer mod kulden ude'
    ],
    rigtig: 0,
    hvorfor: 'Varmen dannes i hele rumfanget, men karret kan kun afgive varme gennem overfladen, så store kar overopheder.',
    kilde: 'l30'
  },

  // AFTAPNING (5 spørgsmål)
  {
    id: 'v_tap_1',
    type: 'aftapning',
    kraever: 'l6',
    sp: 'Du tilsætter 5-8 g sukker pr. liter ved aftapning af øl. Hvorfor gør du det?',
    svar: [
      'Gæren laver kulsyre i flasken',
      'Det fjerner al bismag fra humle',
      'Det gør øllen sød som en sodavand'
    ],
    rigtig: 0,
    hvorfor: 'Gæren spiser sukkeret i den lukkede flaske og danner CO₂, så øllen får naturlig kulsyre på et par uger.',
    kilde: 'l6'
  },
  {
    id: 'v_tap_2',
    type: 'aftapning',
    kraever: 'l6',
    sp: 'Hvorfor må du ikke tappe øl på flaske, før den er gæret helt færdig?',
    svar: [
      'Trykket kan sprænge flaskerne',
      'Øllen mister al sin alkoholstyrke',
      'Gæren dør straks uden ilt i rummet'
    ],
    rigtig: 0,
    hvorfor: 'Restsukker danner ekstra CO₂ oven i tilsætningen, så trykket stiger faretruende (flaskebomber).',
    kilde: 'l6'
  },
  {
    id: 'v_tap_3',
    type: 'aftapning',
    kraever: 'l6',
    sp: 'Hver flaske forsynes med et unikt lot-nummer. Hvorfor er det et lovkrav?',
    svar: [
      'For at spore og tilbagekalde batchen',
      'For at kunden kan se øllens udløbsdato',
      'For at butikkens kasse kan scanne varen'
    ],
    rigtig: 0,
    hvorfor: 'Lot-nummeret giver sporbarhed, så en fejlramt batch hurtigt kan findes i produktionsloggen og kaldes tilbage.',
    kilde: 'l6'
  },
  {
    id: 'v_tap_4',
    type: 'aftapning',
    kraever: 'l17',
    sp: 'Du fortynder sprit før aftapning. Hvorfor skal vandet være blødt og kalkfrit?',
    svar: [
      'Kalk i vandet kan give uklar sprit',
      'Kalken fjerner alkoholprocenten i sprit',
      'Hårdt vand nedbryder træets gyldne farve'
    ],
    rigtig: 0,
    hvorfor: 'Kalk og mineraler i hårdt vand kan fælde ud og give fejlnoten uklar samt bismag i den færdige flaske.',
    kilde: 'l17'
  },
  {
    id: 'v_tap_5',
    type: 'aftapning',
    kraever: 'l17',
    sp: 'Du designer etiketten til aftapning. Hvad er strengt forbudt ifølge loven?',
    svar: [
      'Sundhedsanprisninger på flasken',
      'Angivelse af batch- og lotnummer',
      'Virksomhedens officielle adresse'
    ],
    rigtig: 0,
    hvorfor: 'Sundhedsanprisninger som "god for helbredet" er ulovlige på drikkevarer med over 1,2 % alkohol.',
    kilde: 'l17'
  }
];

/* KILDER:
v_silo_1: Malt er tørret korn, og den suger fugt fra luften. Fugtig malt kan mugne.
v_silo_2: Opbevar derfor malten tørt, køligt og i lukkede sække eller spande, så også mus og insekter holdes ude.
v_silo_3: Spiring: kornet spirer i nogle dage, og der dannes enzymer, som senere kan klippe stivelsen til sukker.
v_silo_4: ppm (parts per million) angiver mængden af fenoler i malten, når den kommer til destilleriet.
v_silo_5: Tørring på en kølle (kiln): varm luft stopper spiringen og gør malten holdbar.
v_molle_1: Først knuser møllen malten groft. Skallerne skal blive nogenlunde hele, for de skal bruges som filter senere.
v_molle_2: Knus først malten kort før brygdagen. Knust malt mister hurtigere sin friske smag.
v_molle_3: ATEX er EU-regler for udstyr og arbejdspladser, hvor brandbar damp, gas eller støv (fx maltstøv ved møllen)
v_molle_4: Et typisk skotsk grist er ca. 10 % mel, 70 % gryn og 20 % skaller.
v_molle_5: I et laboratorieforsøg gav grovere formaling mere uklar urt og færre estere i new make
v_mash_1: Ved ca. 62-68 °C laver enzymerne stivelsen om til sukker: • 62-65 °C: mere sukker, som gæren kan spise
v_mash_2: 66-68 °C: flere tunge sukkerarter (dextriner) → mere fylde i øllen og mindre alkohol. Dextrinerne destilleres ikke over i spritten
v_mash_3: Det opnår man ved at blande malt med varmt vand på 68-70 °C, for malten køler vandet ned.
v_mash_4: Løber urten for hurtigt af, kan filterlaget trækkes ned på pladerne, og afløbet sætter sig fast (stuck mash).
v_mash_5: Tilbage ligger de brugte kornrester, mask. De er næringsrige og bliver ofte til dyrefoder.
v_urt_1: Kogningen dræber også de bakterier og den vildgær, der kan ødelægge øllen.
v_urt_2: Bitterhumle kommer i ved kogestart (60 min tilbage) og koger hele timen. Det lange kog gør humlen bitter.
v_urt_3: Alfasyrer giver bitterhed. De skal koges for at blive omdannet, så de kan opløses i urten.
v_urt_4: Aromaolier giver duft, fx citrus, fyr og blomster. De er flygtige og koger væk, hvis humlen koger længe.
v_urt_5: Bitterhed måles i IBU (International Bitterness Units). En pilsner har typisk ca. 25-40 IBU
v_gaer_1: Når gæren spiser sukker, laver den to ting: • ethanol: den alkohol, vi drikker • CO₂ (kuldioxid)
v_gaer_2: Lager-gær (undergærende): ca. 8-13 °C, fx til pilsner
v_gaer_3: Fuselalkoholer giver en skarp, brændende smag. Jo varmere gæringen er, jo flere af begge dannes der.
v_gaer_4: Under koldlagringen synker gær og proteiner til bunden, og gæren når at rydde op i bismag.
v_gaer_5: gæringen udvikler varme i hele væsken, men karret kan kun køle gennem sin overflade.
v_tap_1: Gæren spiser det og laver CO₂ i den lukkede flaske. Ved stuetemperatur tager det ca. 2 uger.
v_tap_2: Er der sukker tilbage, eller er der kommet vildgær i, kan trykket blive så højt, at flaskerne springer
v_tap_3: Finder en kunde en fejl, slår du lot-nummeret op og ser straks, hvilke råvarer og flasker det drejer sig om.
v_tap_4: Kalk og mineraler i vandet kan give fejlnoten uklar og bismag.
v_tap_5: To vigtige forbud: • ingen sundhedsanprisninger på drikke over 1,2 %, fx "god for fordøjelsen"
*/
