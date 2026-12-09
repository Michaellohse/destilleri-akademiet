// Udstyr, bygninger og tegninger til destilleriet.
// Hver tegning er et SVG-udsnit forankret i bund-midte (0,0).
(function () {
  const potStill = (neckH, bodyW, lyneTo) => {
    const w = bodyW, top = -135;
    return `
      <rect x="${-w - 8}" y="-22" width="${2 * w + 16}" height="22" rx="3" fill="#8a4b36"/>
      <path d="M${-w + 6} -18 C${-w - 22} -70 ${-w + 6} ${top} 0 ${top - 6} C${w - 6} ${top} ${w + 22} -70 ${w - 6} -18 Z" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
      <circle cx="${-w / 3}" cy="-70" r="9" fill="#bfe9ff" stroke="#6d3712" stroke-width="3"/>
      <path d="M-13 ${top - 2} L-9 ${top - neckH} L9 ${top - neckH} L13 ${top - 2} Z" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
      <circle cx="0" cy="${top - neckH - 6}" r="12" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
      <path d="M8 ${top - neckH - 10} Q ${lyneTo / 2} ${top - neckH - 22} ${lyneTo} ${top - neckH + 4}" stroke="#b8672d" stroke-width="7" fill="none" stroke-linecap="round"/>`;
  };

  // Bygninger (zoner på kortet). lv = størrelse pr. udbygningstrin (felter på kortet),
  // grow = pris (og evt. lektion) for næste trin. Trinene vokser væk fra stierne, så de aldrig overlapper.
  window.SECTIONS = [
    { id: 'bryghus', name: 'Bryghus', icon: '🍺', cost: 20, req: 'l1', floor: '#e9dcc6', wall: '#c9b08a', roof: '#8b3a2a',
      lv: [{ c: 6, r: 4, w: 7, h: 7 }, { c: 4, r: 3, w: 9, h: 8 }, { c: 2, r: 2, w: 11, h: 9 }, { c: 1, r: 1, w: 12, h: 10 }],   // 2.2 (ejeren): større fra start og ét trin mere
      grow: [{ cost: 200 }, { cost: 500, req: 'l11' }, { cost: 1000 }],   // ØK: balanceres i fase 8 (sidste trin)
      desc: 'Her starter det hele: mæskning, kogning, gæring og aftapning. Afløb i gulvet og let rengøring.' },
    { id: 'destil', name: 'Destillationshal', icon: '⚗️', cost: 100, req: 'l7', floor: '#d9d2c8', wall: '#b88a5c', roof: '#9a5a2a',
      lv: [{ c: 16, r: 5, w: 5, h: 6 }, { c: 16, r: 4, w: 6, h: 7 }, { c: 16, r: 3, w: 6, h: 8 }, { c: 16, r: 2, w: 6, h: 9 }],
      grow: [{ cost: 400 }, { cost: 800, req: 'g2' }, { cost: 1500 }],   // ØK: balanceres i fase 8 (sidste trin)
      desc: 'Brand- og ATEX-sikret hal til pot stills og spirit safe. Destillationsudstyr må kun stå her.' },
    { id: 'romhal', name: 'Romhal', icon: '🌴', cost: 150, req: 'l14', floor: '#cfe3e6', wall: '#6fa7b0', roof: '#1f7a8c',
      lv: [{ c: 23, r: 6, w: 4, h: 5 }, { c: 23, r: 5, w: 5, h: 6 }, { c: 23, r: 4, w: 5, h: 7 }, { c: 23, r: 3, w: 5, h: 8 }],
      grow: [{ cost: 300 }, { cost: 700, req: 'l16' }, { cost: 1300 }],   // ØK: balanceres i fase 8 (sidste trin)
      desc: 'Hallen til kolonneapparatet og rom-produktionen.' },
    { id: 'fadlager', name: 'Fadlager', icon: '🛢️', cost: 120, req: 'l13', floor: '#b69b7c', wall: '#6b4a2e', roof: '#4a2a12',
      lv: [{ c: 8, r: 13, w: 5, h: 5 }, { c: 6, r: 13, w: 7, h: 6 }, { c: 4, r: 13, w: 9, h: 7 }, { c: 2, r: 13, w: 11, h: 8 }],
      grow: [{ cost: 300 }, { cost: 700, req: 'l13b' }, { cost: 1300 }],   // ØK: balanceres i fase 8 (sidste trin)
      desc: 'Køligt og fugtigt. Temperaturen svinger langsomt med årstiderne, men ikke fra time til time. Her ligger fadene i årevis.' },
    // 2.2 (ejeren): besøgscenteret er fjernet. Butikken ligger ved porten og er gæsternes ankomst (webshop, kendskab, parkering);
    // smagehuset er en stor, næsten kvadratisk bygning bagved mod øst. Gæsterne går port → smagehus → butik → ud.
    { id: 'smagehus', name: 'Smagehus', icon: '🥂', cost: 200, req: 'm3', floor: '#f3e6d6', wall: '#9a6a4a', roof: '#3a2a22',
      lv: [{ c: 29, r: 7, w: 7, h: 7 }, { c: 29, r: 6, w: 8, h: 9 }, { c: 29, r: 5, w: 9, h: 11 }, { c: 29, r: 4, w: 10, h: 12 }],   // 2.2: næsten kvadratisk (var 7×4 … 11×4)
      grow: [{ cost: 450 }, { cost: 900 }, { cost: 1800 }],   // ØK: balanceres i fase 8 (sidste trin)
      desc: 'Her smager gæsterne dine produkter med en vært. Smagedisken følger med huset. Køb borde for at få plads til flere gæster, og indret rummet: stemningen gør en stor forskel på, hvor mange der køber.' },
    { id: 'butikhus', name: 'Butik', icon: '🛍️', cost: 160, req: 'm3', floor: '#f6efe4', wall: '#7a8a6a', roof: '#2a3a2a',
      lv: [{ c: 16, r: 15, w: 6, h: 5 }, { c: 16, r: 14, w: 7, h: 6 }, { c: 16, r: 13, w: 8, h: 7 }, { c: 16, r: 13, w: 9, h: 8 }],   // 2.2: ved porten, på besøgscenterets gamle plads (var 6×3 … 10×3)
      grow: [{ cost: 350 }, { cost: 800 }, { cost: 1500 }],   // ØK: balanceres i fase 8 (sidste trin)
      desc: 'Ved porten: her ankommer gæsterne, og herfra kører webshoppen. Kendskab får gæsterne ind og webshoppen til at sælge. Gæsterne går først til smagehuset og slutter i butikken. Kassedisken følger med huset. Byg selv hylder til dine flasker og gondoler til merch, og vælg, hvad der skal stå fremme.' },
    // 2.2 BAR (ejeren 24/11): en lille bar ved siden af butikken. Ligger på et tomt stykke af gården mod øst (ingen bygning flyttes),
    // døren mod nord møder stien fra smagehuset. Kræver alkoholbevilling (kommunen), fordi der serveres glas mod betaling.
    { id: 'bar', name: 'Baren', icon: '🍸', cost: 250, req: 'm3', floor: '#e8d9c4', wall: '#5a3a5a', roof: '#2a1a2a',   // ØK: balanceres i fase 8
      lv: [{ c: 26, r: 17, w: 5, h: 4 }, { c: 25, r: 17, w: 6, h: 5 }],
      grow: [{ cost: 500 }],   // ØK: balanceres i fase 8
      desc: 'En lille bar ved butikken. Her serveres dine produkter i glas til barpris. Skænkedisken og 2 barstole følger med huset. Opgradér baren til 4 og 6 barstole. Når baren er bygget, ønsker gæsterne noget bestemt, og du sender dem i baren. Ansæt en bartender, så går gæsterne også selv hen i baren og køber et glas.' }
  ];
  // Bagudkompatibelt: c/r/w/h er grundstørrelsen
  window.SECTIONS.forEach(s => Object.assign(s, s.lv[0]));

  window.EQUIPMENT = [
    {
      id: 'silo', name: 'Kornsilo', icon: '🌾', cost: 30, req: 'l2', section: 'bryghus', x: 55, y: 580, h: 335,
      desc: 'Opbevarer malt og tørvet malt. Tryk for at købe råvarer.',
      fact: 'Mange små destillerier køber færdig malt fra et malteri i stedet for selv at malte.',
      quiz: [
        { q: 'Hvad opbevares i kornsiloen?', options: ['Malt (maltet byg)', 'Melasse fra sukkerrør', 'New make fra destillationen', 'Gær til gæringen'], a: 0, why: 'Siloen holder malten tør og fri for skadedyr.' },
        { q: 'Hvorfor skal malt opbevares tørt?', options: ['Fugt kan give mug og ødelægge malten', 'Tør malt giver en mere bitter øl', 'Tør malt gærer hurtigere senere', 'Fugtig malt kan ikke koges'], a: 0, why: 'Fugtig malt kan mugne og blive ødelagt.' }
      ],
      draw: () => `
        <line x1="-32" y1="-90" x2="-32" y2="0" stroke="#6b7680" stroke-width="6"/>
        <line x1="32" y1="-90" x2="32" y2="0" stroke="#6b7680" stroke-width="6"/>
        <polygon points="-38,-95 38,-95 8,-55 -8,-55" fill="url(#gSteel)" stroke="#5c666f" stroke-width="2"/>
        <rect x="-38" y="-300" width="76" height="208" rx="6" fill="url(#gSteel)" stroke="#5c666f" stroke-width="2"/>
        <polygon points="-42,-298 0,-332 42,-298" fill="#7b8791" stroke="#5c666f" stroke-width="2"/>
        <line x1="-38" y1="-230" x2="38" y2="-230" stroke="#9aa6b1" stroke-width="2"/>
        <line x1="-38" y1="-160" x2="38" y2="-160" stroke="#9aa6b1" stroke-width="2"/>
        <text x="0" y="-190" text-anchor="middle" font-size="18" font-weight="800" fill="#3d4750">MALT</text>`
    },
    {
      id: 'molle', name: 'Maltmølle', icon: '⚙️', cost: 30, req: 'l2', section: 'bryghus', x: 190, y: 360, h: 150,
      desc: 'Knuser malten til grist, når du starter en mæskning.',
      fact: 'Et klassisk mix er ca. 70 % grits, 20 % skaller og 10 % mel.',
      quiz: [
        { q: 'Hvad gør maltmøllen?', options: ['Knuser malten til grist', 'Malter byggen', 'Tørrer malten', 'Blander malt og vand'], a: 0, why: 'Knust malt lader vandet komme ind til stivelsen.' },
        { q: 'Hvorfor må malten ikke males til fint mel?', options: ['Urten kan ikke løbe fra mæsken', 'Melet brænder på i kedlen', 'Enzymerne forsvinder i melet', 'Der bliver for meget alkohol'], a: 0, why: 'Skallerne fungerer som et filter, når urten skal løbe fra.' }
      ],
      draw: () => `
        <rect x="-42" y="-86" width="84" height="86" rx="8" fill="#4f6d7a" stroke="#33474f" stroke-width="2"/>
        <polygon points="-48,-150 48,-150 22,-90 -22,-90" fill="url(#gSteel)" stroke="#5c666f" stroke-width="2"/>
        <circle cx="-14" cy="-140" r="4" fill="#d9b25c"/><circle cx="4" cy="-143" r="4" fill="#d9b25c"/><circle cx="18" cy="-138" r="4" fill="#d9b25c"/>
        <g class="spin"><circle cx="44" cy="-44" r="22" fill="none" stroke="#2f3e45" stroke-width="6"/>
        <line x1="44" y1="-66" x2="44" y2="-22" stroke="#2f3e45" stroke-width="4"/><line x1="22" y1="-44" x2="66" y2="-44" stroke="#2f3e45" stroke-width="4"/></g>`
    },
    {
      id: 'maeskekar', name: 'Mæskekar', icon: '🥣', cost: 40, req: 'l2', section: 'bryghus', x: 320, y: 360, h: 172,
      desc: 'Malt og varmt vand blandes. Enzymerne laver stivelse om til sukker. Du vælger temperaturen.',
      fact: 'Mange mæskekar har en roterende rive, der rører mæsken og hjælper urten med at løbe fri.',
      quiz: [
        { q: 'Hvad sker der i mæskekarret?', options: ['Enzymer laver stivelse om til sukker', 'Gær laver sukker om til alkohol', 'Urten koges med humle', 'Alkoholen fordamper'], a: 0, why: 'Mæskning er der, hvor sukkeret dannes.' },
        { q: 'Ved hvilken temperatur arbejder enzymerne bedst?', options: ['Ca. 62-68 °C', 'Ca. 78-80 °C', 'Ca. 100 °C', 'Ca. 20-25 °C'], a: 0, why: 'Over ca. 75-78 °C ødelægges enzymerne.' }
      ],
      draw: () => `
        <rect x="-62" y="-112" width="124" height="104" rx="12" fill="url(#gSteel)" stroke="#5c666f" stroke-width="2"/>
        <path d="M-62 -110 Q0 -170 62 -110 Z" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
        <rect x="-10" y="-168" width="20" height="18" rx="3" fill="#3d4750"/>
        <rect x="-48" y="-8" width="10" height="8" fill="#5c666f"/><rect x="38" y="-8" width="10" height="8" fill="#5c666f"/>
        <circle cx="-30" cy="-60" r="11" fill="#bfe9ff" stroke="#5c666f" stroke-width="3"/>
        <text x="20" y="-52" text-anchor="middle" font-size="15" font-weight="800" fill="#3d4750">65°</text>`
    },
    {
      id: 'urtkedel', name: 'Urtkedel', icon: '🌿', cost: 40, req: 'l3', section: 'bryghus', x: 460, y: 360, h: 192,
      desc: 'Øl-urten koges i 60 minutter med humle. Humle ved kogestart giver bitterhed, humle de sidste minutter giver aroma.',
      fact: 'Kogningen dræber de mikrober, der kan ødelægge øllen, og trækker bitterhed ud af humlen.',
      quiz: [
        { q: 'Hvad sker der i urtkedlen?', options: ['Urten koges med humle', 'Malten knuses', 'Wash destilleres', 'Øllen lagres'], a: 0, why: 'Kogningen giver bitterhed og dræber bakterier.' },
        { req: 'l11', q: 'Hvorfor bruges urtkedlen ikke til whisky?', options: ['Whisky-urt skal ikke have humle', 'Whisky må ikke koges i kobber', 'Den er for lille til whisky', 'Whisky-urt skal gæres varmere'], a: 0, why: 'Whisky-urt koges ikke og får ingen humle. Den går direkte til gærkarret.' }
      ],
      draw: () => `
        <rect x="-56" y="-12" width="112" height="12" rx="3" fill="#5c666f"/>
        <rect x="-50" y="-112" width="100" height="100" rx="22" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
        <path d="M-50 -100 Q0 -150 50 -100" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
        <rect x="-8" y="-172" width="16" height="44" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
        <text x="0" y="-52" text-anchor="middle" font-size="22">🌿</text>`
    },
    {
      id: 'roegeri', name: 'Røgeri', icon: '🌳', cost: 40, req: 'l24', section: 'bryghus', x: 590, y: 360, h: 192,   // F3: l24 er for lektionen om røg
      desc: 'Her koldrøges malten med bøg, før den mæskes. Du vælger røgtid (12-48 timer), om malten er fugtig eller tør, og temperaturen.',
      fact: 'Tørvet malt røges, mens den tørres. Koldrøg med bøg giver en mildere røg end tørv: bål og mild røg i stedet for tjære og medicin.',
      quiz: [
        { q: 'Hvad bruges røgeriet til?', options: ['At røge malten med bøg, før den mæskes', 'At koge urten med humle', 'At lagre whiskyen på fad', 'At filtrere rommen over kul'], a: 0, why: 'Malten røges med bøg, og røgen følger med til new make.' }
      ],
      draw: () => `
        <rect x="-56" y="-12" width="112" height="12" rx="3" fill="#5c666f"/>
        <rect x="-50" y="-110" width="100" height="98" rx="6" fill="url(#gWood)" stroke="#4a2a12" stroke-width="2"/>
        <path d="M-58 -108 L0 -160 L58 -108 Z" fill="#8b3a2a" stroke="#4a2a12" stroke-width="2"/>
        <rect x="-8" y="-182" width="16" height="36" fill="#6b4a2e" stroke="#4a2a12" stroke-width="2"/>
        <text x="0" y="-52" text-anchor="middle" font-size="26">🌳</text>`
    },
    {
      id: 'gaerkar', name: 'Gærkar', icon: '🫧', cost: 50, req: 'l3', section: 'bryghus', x: 220, y: 580, h: 200,
      desc: 'Gæren laver sukker om til alkohol og CO₂. Du vælger gær, temperatur og tid. Kan opgraderes med flere kar.',
      fact: 'Mange skotske destillerier bruger gærkar af Oregon pine, andre bruger rustfrit stål.',
      quiz: [
        { q: 'Hvad sker der i gærkarret?', options: ['Gær laver sukker om til alkohol og CO₂', 'Enzymer laver stivelse om til sukker', 'Alkoholen koncentreres ved kogning', 'Spritten lagres og trækker smag fra træ'], a: 0, why: 'Det er gæringen, der laver alkoholen.' },
        { req: 'l11', q: 'Hvor stærk er wash typisk efter gæringen?', options: ['Ca. 8 %', 'Ca. 20 %', 'Ca. 40 %', 'Ca. 63,5 %'], a: 0, why: 'Wash svarer til en øl uden humle, ca. 7-9 %.' }
      ],
      draw: (n = 1) => {
        const tw = Math.min(64, Math.floor(236 / n) - 6), gap = tw + 6, start = -((n - 1) * gap) / 2;
        let s = '';
        for (let i = 0; i < n; i++) {
          const dx = start + i * gap;
          s += `<g class="tank" data-slot="${i}" transform="translate(${dx},0)">
            <rect x="${-tw / 2}" y="-190" width="${tw}" height="190" rx="5" fill="url(#gWood)" stroke="#4a2a12" stroke-width="2"/>
            <rect x="${-tw / 2 - 2}" y="-172" width="${tw + 4}" height="6" fill="#3b3b3b"/><rect x="${-tw / 2 - 2}" y="-100" width="${tw + 4}" height="6" fill="#3b3b3b"/><rect x="${-tw / 2 - 2}" y="-28" width="${tw + 4}" height="6" fill="#3b3b3b"/>
            <ellipse cx="0" cy="-190" rx="${tw / 2}" ry="6" fill="#d9c49a"/>
            <g class="bubbles"><circle class="bubble" cx="-6" cy="-196" r="4" fill="#fff"/><circle class="bubble b2" cx="6" cy="-196" r="3" fill="#fff"/></g>
          </g>`;
        }
        return s;
      }
    },
    {
      id: 'aftapning', name: 'Aftapningsanlæg', icon: '🍾', cost: 60, req: 'l3b', section: 'bryghus', x: 420, y: 580, h: 120,
      desc: 'Fylder, lukker og etiketterer flaskerne. Flaskerne kommer på lager og kan sælges.',
      fact: 'Mange små destillerier starter med et halvautomatisk anlæg og håndnummererer flaskerne.',
      quiz: [
        { q: 'Hvorfor kommer der lidt sukker i ølflasken ved aftapning?', options: ['Gæren laver det til kulsyre i flasken', 'Det gør øllen stærkere end 10 %', 'Det holder bakterier væk fra øllen', 'Det giver øllen en mørkere farve'], a: 0, why: 'Gæren spiser sukkeret og laver CO₂, som ikke kan slippe ud af den lukkede flaske.' },
        { q: 'Hvad skal stå på hver flaske, så batchen kan spores?', options: ['Et lot-nummer', 'Bryggerens navn', 'Datoen for maltkøbet', 'Humlesorten'], a: 0, why: 'Lot-nummeret står på flasken og i produktionsloggen. Sporbarhed er et lovkrav for fødevarer.' }
      ],
      draw: () => `
        <rect x="-44" y="-44" width="88" height="10" rx="3" fill="url(#gSteel)"/>
        <rect x="-38" y="-34" width="6" height="34" fill="#5c666f"/><rect x="32" y="-34" width="6" height="34" fill="#5c666f"/>
        <rect x="-22" y="-116" width="44" height="46" rx="5" fill="url(#gSteel)" stroke="#5c666f" stroke-width="2"/>
        <rect x="-12" y="-72" width="4" height="10" fill="#5c666f"/><rect x="8" y="-72" width="4" height="10" fill="#5c666f"/>
        <g class="conveyor">${[-34, -12, 10, 32].map(x => `<g transform="translate(${x},-44)"><rect x="-6" y="-26" width="12" height="26" rx="3" fill="#1b2233"/><rect x="-3" y="-34" width="6" height="9" fill="#1b2233"/><rect x="-4" y="-38" width="8" height="5" fill="#b8965a"/><rect x="-6" y="-18" width="12" height="7" fill="#ece7dd"/></g>`).join('')}</g>`
    },
    {
      id: 'lab', name: 'Laboratorium', icon: '🔬', cost: 30, req: 'l21', section: 'bryghus', x: 520, y: 580, h: 150,
      desc: 'Lav små forsøg: ændr én ting, se hvad det gør ved smagen, og gem det bedste. Med hydrometer og alkoholmåler fanger laboratoriet også fejl, så alle flasker får +5 % kvalitet.',   // LABFX B9
      fact: 'Alkoholmålingen bruges også til at beregne afgiften til Skattestyrelsen.',
      quiz: [
        { q: 'Hvad måler et hydrometer?', options: ['Væskens massefylde (sukker og alkohol)', 'Temperaturen inde i gærkarret', 'Farven på den færdige sprit', 'Trykket i kolben under destillationen'], a: 0, why: 'Man måler før gæringen (start-massefylde, OG) og efter (slut-massefylde, FG). Forskellen viser, hvor meget sukker gæren har lavet om til alkohol.' },
        { q: 'Hvad bruges alkoholmålingen også til?', options: ['At beregne afgiften til Skattestyrelsen', 'At vælge den rigtige fadtype til lagring', 'At beregne momsen på hver solgt flaske', 'At vælge humlesort og mængde'], a: 0, why: 'Afgiften regnes af liter ren alkohol.' }
      ],
      draw: () => `
        <rect x="-38" y="-72" width="76" height="8" rx="2" fill="url(#gWood)"/>
        <rect x="-32" y="-64" width="6" height="64" fill="#6a3f1e"/><rect x="26" y="-64" width="6" height="64" fill="#6a3f1e"/>
        <rect x="-26" y="-130" width="16" height="58" rx="3" fill="#dff4ff" stroke="#7aa7bf" stroke-width="2"/>
        <rect x="-21" y="-148" width="6" height="60" rx="3" fill="#fff" stroke="#7aa7bf" stroke-width="1.5"/>
        <path d="M10 -72 L16 -108 L24 -108 L30 -72 Z" fill="#f1c27d" opacity=".85" stroke="#b08850" stroke-width="1.5"/>`
    },
    {
      id: 'washstill', name: 'Råbrændingskedel', icon: '🏺', cost: 100, req: 'l8', section: 'destil', x: 660, y: 580, h: 205,
      desc: 'Første destillation: wash (ca. 8 %) bliver til low wines på ca. 20-30 %. Kan også destillere rom-wash.',
      fact: 'Formen på kolben og halsen har stor betydning for spritens stil.',
      quiz: [
        { q: 'Hvad kommer der ud af råbrændingskedlen?', options: ['Low wines på ca. 20-30 %', 'New make på ca. 70 %', 'Wash på ca. 8 %', 'Færdig whisky'], a: 0, why: 'Low wines destilleres en gang til i finbrændingskedlen.' },
        { q: 'Hvorfor er pot stills lavet af kobber?', options: ['Kobber binder svovlstoffer', 'Kobber giver spritten farve', 'Kobber er det billigste metal', 'Kobber giver vaniljesmag'], a: 0, why: 'Uden kobber lugter spritten af svovl.' }
      ],
      draw: () => potStill(38, 58, 60)
    },
    {
      id: 'spiritstill', name: 'Finbrændingskedel', icon: '⚗️', cost: 100, req: 'l9', section: 'destil', x: 775, y: 580, h: 205,
      desc: 'Anden destillation. Her laver du snittet, enten selv eller med et fast snit.',
      fact: 'Finbrændingskedlen er ofte mindre end råbrændingskedlen, fordi der kun er ca. en tredjedel så meget væske.',
      quiz: [
        { q: 'Hvad sker der i finbrændingskedlen?', options: ['Anden destillation, hvor snittet laves', 'Første destillation af den gærede wash', 'Gæringen bliver færdig ved varme', 'Whiskyen fortyndes til flaskestyrke'], a: 0, why: 'Hearts herfra er new make.' },
        { q: 'Hvad er hearts?', options: ['Den rene sprit, man beholder', 'Det første, der løber ud', 'Det olierede til sidst', 'Vandet, der er tilbage i kolben'], a: 0, why: 'Heads og tails destilleres igen.' }
      ],
      draw: () => potStill(44, 44, 52)
    },
    {   // F4-B10
      id: 'hybrid', name: 'Hybridanlæg', icon: '🧪', cost: 1560, req: 'l26', section: 'destil', x: 990, y: 580, h: 300,
      desc: 'Pot still med kort kolonne. Washen destilleres kun én gang, og pladerne giver en lettere sprit.',
      fact: 'Kobberkedel med en lille kolonne. Tunge dele løber tilbage i kedlen (reflux), så du får ca. 88 % new make i én destillation i stedet for to.',
      quiz: [
        { q: 'Hvad er reflux i et hybridanlæg?', options: ['Damp, der bliver til væske og løber tilbage i kedlen', 'Spritten, der løber ud i fadet', 'Vandet, der køler kondensatoren', 'Gæren, der sættes til washen'], a: 0, why: 'Pladerne og dephlegmatoren sender de tungeste dele tilbage, så spritten bliver lettere.' },
        { q: 'Hvor mange destillationer bruger washen i et hybridanlæg?', options: ['Én', 'To', 'Tre', 'Ingen, den kommer direkte på fad'], a: 0, why: 'Pladerne gør det arbejde, som anden destillation ellers gør.' }
      ],
      draw: () => `
        <rect x="-54" y="-22" width="108" height="22" rx="3" fill="#8a4b36"/>
        <path d="M-48 -18 C-72 -64 -46 -118 0 -124 C46 -118 72 -64 48 -18 Z" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
        <circle cx="-18" cy="-62" r="9" fill="#bfe9ff" stroke="#6d3712" stroke-width="3"/>
        <rect x="-17" y="-250" width="34" height="132" rx="8" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
        <circle cx="0" cy="-160" r="6" fill="#bfe9ff" stroke="#6d3712" stroke-width="2"/><circle cx="0" cy="-190" r="6" fill="#bfe9ff" stroke="#6d3712" stroke-width="2"/><circle cx="0" cy="-220" r="6" fill="#bfe9ff" stroke="#6d3712" stroke-width="2"/>
        <rect x="-21" y="-262" width="42" height="14" rx="6" fill="#d98a4e" stroke="#6d3712" stroke-width="2"/>
        <path d="M18 -255 Q50 -266 64 -236" stroke="#b8672d" stroke-width="7" fill="none" stroke-linecap="round"/>`
    },
    {
      id: 'safe', name: 'Kondensator & spirit safe', icon: '🔒', cost: 70, req: 'l10', section: 'destil', x: 862, y: 580, h: 200,
      desc: 'Kondensatoren køler dampen til væske. Uden den kan ingen af dine anlæg destillere.',
      fact: 'Spirit safes blev indført i Skotland i 1800-tallet, så toldvæsenet kunne holde øje med produktionen.',
      quiz: [
        { q: 'Hvad bruges et spirit safe til?', options: ['At se og styre spritten under snittet', 'At opbevare de dyreste fade sikkert', 'At køle dampen ned til væske igen', 'At filtrere farven fra spritten'], a: 0, why: 'Destillatøren kan styre spritten uden at røre den.' },
        { q: 'Hvad gør kondensatoren?', options: ['Køler dampen til væske', 'Varmer washen op', 'Måler alkoholprocenten', 'Gærer urten'], a: 0, why: 'Uden kondensator forsvinder alkoholdampen.' }
      ],
      draw: () => `
        <rect x="-50" y="-195" width="40" height="175" rx="10" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
        <path d="M-30 -20 L-30 -10 L0 -10" stroke="#b8672d" stroke-width="6" fill="none"/>
        <rect x="-4" y="-100" width="58" height="62" rx="4" fill="url(#gBrass)" stroke="#6b5318" stroke-width="2"/>
        <rect x="3" y="-92" width="20" height="34" rx="2" fill="#bfe9ff" opacity=".85"/><rect x="28" y="-92" width="20" height="34" rx="2" fill="#bfe9ff" opacity=".85"/>
        <circle cx="25" cy="-46" r="4" fill="#3b3b3b"/>
        <rect x="6" y="-38" width="6" height="38" fill="#6b5318"/><rect x="38" y="-38" width="6" height="38" fill="#6b5318"/>`
    },
    {
      id: 'melassetank', name: 'Melassetank', icon: '🍯', cost: 50, req: 'l14', section: 'romhal', x: 985, y: 580, h: 150,
      desc: 'Opbevarer melasse til rom. Den fortyndes med vand og gæres i romgærkarret.',
      fact: 'Melasse er et biprodukt fra rørsukkerfabrikker. Den kommer fx fra lande som Indien, Thailand, Pakistan, Brasilien og Mellemamerika.',
      quiz: [
        { q: 'Hvad er melasse?', options: ['Et biprodukt fra sukkerproduktion', 'Frisk saft presset direkte af sukkerrør', 'Glukosesirup lavet af majsstivelse', 'Brændt sukker, der bruges til farve'], a: 0, why: 'Melasse er den mest brugte råvare til rom.' },
        { q: 'Hvad gør man med melasse, før den kan gæres?', options: ['Fortynder den med vand', 'Mæsker den ved 65 °C', 'Koger den med humle', 'Malter den'], a: 0, why: 'Der er allerede sukker i, så der skal ikke mæskes.' }
      ],
      draw: () => `
        <rect x="-40" y="-150" width="80" height="142" rx="10" fill="#3b2412" stroke="#24150a" stroke-width="2"/>
        <rect x="-30" y="-140" width="10" height="120" rx="5" fill="#5b3a1f" opacity=".7"/>
        <rect x="-46" y="-8" width="92" height="8" rx="2" fill="#5c666f"/>
        <text x="4" y="-78" text-anchor="middle" font-size="12" font-weight="800" fill="#f3d9b1" transform="rotate(-90 4 -78)">MELASSE</text>`
    },
    {
      id: 'romkar', name: 'Romgærkar', icon: '🪵', cost: 60, req: 'l14', section: 'romhal', x: 1030, y: 580, h: 150,
      desc: 'Åbent gærkar til melasse. I spillet gæres rom kun her. I virkeligheden holder man lange, sure romgæringer adskilt fra andre gæringer eller rengør karrene grundigt imellem. Du kan bygge flere og opgradere dem.',
      fact: 'Mange romdestillerier gærer i åbne kar. På Jamaica gærer nogle stadig i gamle trækar.',
      quiz: [
        { q: 'Hvad skal melasse, før den kan gæres?', options: ['Fortyndes med vand', 'Mæskes ved 65 °C', 'Koges med humle', 'Maltes'], a: 0, why: 'Melassen har allerede sukker, så den skal bare fortyndes og gæres.', help: 'Sukkerrør indeholder allerede **sukker**, så melasse skal hverken mæskes eller maltes. Men melassen fra sukkerfabrikken er **for tyk og sød** til, at gæren kan arbejde i den.' },
        { req: 'l15', q: 'Hvad giver en lang gæring i rom?', options: ['Flere estere og en tung, frugtig smag', 'En let og ren smag', 'Mere restsukker', 'En højere alkoholprocent i flasken'], a: 0, why: 'Jo længere gæringen går, jo flere estere dannes der.' }
      ],
      draw: () => `
        <path d="M-42 -120 L42 -120 L36 -8 L-36 -8 Z" fill="#9a6a3a" stroke="#5c3a1c" stroke-width="2"/>
        <rect x="-44" y="-100" width="88" height="6" fill="#5c666f"/><rect x="-41" y="-50" width="82" height="6" fill="#5c666f"/>
        <ellipse cx="0" cy="-120" rx="42" ry="8" fill="#5a3414"/>`
    },
    {
      id: 'dundergrube', name: 'Dundergrube', icon: '🕳️', cost: 80, req: 'l15', section: 'romhal', x: 1050, y: 580, h: 60,
      desc: 'Gemmer dunder: den sure rest i kedlen, når du destillerer rom-wash i råbrændingskedlen. Lidt dunder i en lang gæring giver flere estere og en mere funky rom.',
      fact: 'På Jamaica gemmer nogle destillerier dunder og andre rester i gruber i årevis. Det er en del af hemmeligheden bag de tunge, frugtige romtyper.',
      quiz: [
        { q: 'Hvad er dunder?', options: ['Resten fra en tidligere destillation', 'En særlig gærstamme fra Jamaica', 'Brændt sukker, der giver farve', 'Skummet fra toppen af gærkarret'], a: 0, why: 'Dunder er den sure rest fra kedlen. Den kommes i næste gæring og giver flere estere.' }
      ],
      draw: () => `
        <rect x="-46" y="-30" width="92" height="26" rx="4" fill="#8a4b36" stroke="#5a2e20" stroke-width="2"/>
        <ellipse cx="0" cy="-28" rx="38" ry="7" fill="#2b1708"/>
        <circle cx="-10" cy="-30" r="3" fill="#6b4a2a"/><circle cx="12" cy="-29" r="2" fill="#6b4a2a"/>`
    },
    {
      id: 'kolonne', name: 'Kolonneapparat', icon: '🗼', cost: 100, req: 'l15', section: 'romhal', x: 1075, y: 580, h: 400,
      desc: 'Destillerer uafbrudt og giver en let, ren rom i ét trin. Tung rom (funky) mister noget af sin smag her.',
      fact: 'Aeneas Coffey patenterede i 1830 en forbedret kolonne med to søjler, som blev standard. Derfor kaldes den også en Coffey still eller patent still.',
      quiz: [
        { q: 'Hvad giver et kolonneapparat?', options: ['En let, ren og stærk sprit', 'En tung og olieret sprit', 'Mere røgsmag', 'Farve fra træet'], a: 0, why: 'Kolonnen destillerer højt og rent.' },
        { q: 'Hvordan kører en kolonne?', options: ['Uafbrudt', 'Én portion ad gangen', 'Kun to gange om dagen', 'Kun med tørvet malt'], a: 0, why: 'En pot still kører derimod én portion ad gangen.' }
      ],
      draw: () => {
        let w = '';
        for (let y = -330; y < -60; y += 45) w += `<circle cx="0" cy="${y}" r="8" fill="#bfe9ff" stroke="#6d3712" stroke-width="2.5"/>`;
        return `
          <rect x="-34" y="-24" width="68" height="24" rx="3" fill="#8a4b36"/>
          <rect x="-26" y="-370" width="52" height="348" rx="12" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
          ${w}
          <path d="M-26 -372 Q0 -392 26 -372" fill="url(#gCu)" stroke="#6d3712" stroke-width="2"/>
          <path d="M0 -385 L0 -398 L36 -398 L36 -300" stroke="#b8672d" stroke-width="6" fill="none"/>`;
      }
    },
    {
      id: 'lagerreol', name: 'Flaskereol', icon: '📦', cost: 40, req: 'l3b', section: 'bryghus', h: 120,
      desc: 'Pallereol til færdige flasker. Hver reol giver plads til 48 flasker mere (2 batches øl).',
      fact: 'Spiritusflasker opbevares stående, fordi den stærke alkohol kan nedbryde proppen. Vinflasker med kork ligger ofte ned, så korken holdes fugtig.',
      quiz: [
        { q: 'Hvorfor opbevares flasker med spiritus stående?', options: ['Den høje alkohol kan nedbryde proppen', 'Så etiketten ikke falmer', 'Fordi flaskerne ellers går i stykker', 'Så spritten ikke fordamper gennem glasset'], a: 0, why: 'Vin lægges ned for at holde korken fugtig. Stærk sprit kan angribe proppen.' },
        { q: 'Lageret er fuldt. Hvad gør du?', options: ['Sælger flasker eller bygger en reol mere', 'Hælder den ældste øl ud', 'Stiller kasserne ude på gården', 'Tapper alligevel, kasserne venter'], a: 0, why: 'Flaskerne skal stå på et lager. Er der ikke plads, må aftapningen vente.' }
      ],
      draw: (fill = 0) => {
        let crates = '';
        const n = Math.round(fill * 6);
        for (let i = 0; i < n; i++) { const x = -24 + (i % 3) * 24, y = -12 - Math.floor(i / 3) * 44; crates += `<rect x="${x - 10}" y="${y - 22}" width="20" height="22" rx="2" fill="#c8964f" stroke="#7a5424" stroke-width="2"/><line x1="${x - 10}" y1="${y - 11}" x2="${x + 10}" y2="${y - 11}" stroke="#7a5424" stroke-width="1.5"/>`; }
        return `<rect x="-40" y="-100" width="6" height="100" fill="#3d6ea8"/><rect x="34" y="-100" width="6" height="100" fill="#3d6ea8"/>
          <rect x="-40" y="-56" width="80" height="6" fill="#e0a800"/><rect x="-40" y="-100" width="80" height="6" fill="#e0a800"/><rect x="-40" y="-8" width="80" height="6" fill="#e0a800"/>${crates}`;
      }
    },
    {
      id: 'fadlager', name: 'Fadreol', icon: '🛢️', cost: 70, req: 'l13', section: 'fadlager', x: 1290, y: 580, h: 150,
      desc: 'En reol med plads til 6 fade. Fyld new make eller rom på fad, og lad tiden arbejde. Byg flere reoler for flere fade.',
      fact: 'Fadene ligger ofte i dunnage-lagre med jordgulv, hvor luftfugtigheden er høj og temperaturen stabil.',
      quiz: [
        { q: 'Hvor længe skal whisky mindst lagre på fad i EU?', options: ['3 år', '1 år', '5 år', '10 år'], a: 0, why: 'Før 3 år må det ikke kaldes whisky.' },
        { q: 'Hvad er englenes andel?', options: ['Den sprit, der fordamper fra fadet', 'Den sprit, træet suger til sig', 'Destillatørens del af salget', 'Heads fra destillationen'], a: 0, why: 'Ca. 2 % om året i Skotland. Det, træet suger til sig, kaldes djævlens del.' }
      ],
      draw: (casks = []) => {
        let b = `<rect x="-62" y="-4" width="124" height="6" fill="#4a2a12"/><rect x="-62" y="-44" width="124" height="5" fill="#4a2a12"/><rect x="-62" y="-84" width="124" height="5" fill="#4a2a12"/>
          <rect x="-64" y="-86" width="6" height="90" fill="#4a2a12"/><rect x="58" y="-86" width="6" height="90" fill="#4a2a12"/>`;
        for (let i = 0; i < 6; i++) {
          const x = -38 + (i % 3) * 38, y = -22 - Math.floor(i / 3) * 40, c = casks[i];
          if (!c) { b += `<circle cx="${x}" cy="${y}" r="16" fill="rgba(0,0,0,.08)" stroke="rgba(0,0,0,.25)" stroke-width="2" stroke-dasharray="4 3"/>`; continue; }
          const d = Math.min(1, c.age / 8), col = `rgb(${Math.round(190 - 90 * d)},${Math.round(130 - 70 * d)},${Math.round(80 - 45 * d)})`;
          b += `<circle cx="${x}" cy="${y}" r="17" fill="${col}" stroke="${c.ready ? '#ffc800' : '#3a2210'}" stroke-width="${c.ready ? 4 : 2}"/><circle cx="${x}" cy="${y}" r="11" fill="none" stroke="#2f2f2f" stroke-width="2"/>
            <text x="${x}" y="${y + 4}" text-anchor="middle" font-size="10" font-weight="900" fill="#fff">${c.label}</text>`;
        }
        return b;
      }
    },
    {   // F5-B14
      id: 'fadvaerksted', name: 'Fadværksted', icon: '🔨', cost: 180, req: 'l27', section: 'fadlager', x: 1340, y: 600, h: 150,
      desc: 'Køb rå fade, rist og brænd dem, og lad dem stå med en anden drik (sæsonering), før du fylder din egen sprit på. Tappede fade kommer tilbage hertil.',
      fact: 'En bødker bygger fadet af stave og varmer dem over ild, så de kan bøjes. Den varme ændrer træets smag, og derefter kan indersiden brændes (char).',
      quiz: [
        { q: 'Hvad sker der, når et fad ristes?', options: ['Træets egne smagsstoffer ændrer sig, fx mere vanilje og krydderi', 'Fadet bliver tættere, så intet fordamper', 'Fadet får bourbon i træet', 'Der sker ikke noget med smagen'], a: 0, why: 'Varmen nedbryder træets stoffer og danner nye smagsstoffer. For meget varme giver brændt smag.', help: '**Ristning** ved lav varme i lang tid danner **vanillin og karamel** i træet. Varmen frigiver vanilje, karamel og sødme. Rister man for meget, ødelægges aromastofferne.' },
        { q: 'Hvorfor sæsonerer man et fad med fx sherry eller rom?', options: ['Så fadet afgiver lidt af den smag til spritten bagefter', 'Så træet bliver hårdere', 'Så fadet kan tåle højere styrke', 'Det er kun for at rense fadet'], a: 0, why: 'Træet suger drikken til sig og afgiver noget af smagen igen, når der kommer ny sprit på.', help: '**Sæsonering** betyder, at fadet først fyldes med noget andet. Tænk på et **ex-sherryfad**: det beriger whiskyen med tørret frugt og rosiner fra det, der lå i fadet før.' }
      ],
      draw: () => `<rect x="-46" y="-30" width="92" height="8" rx="2" fill="#7a5424"/><rect x="-40" y="-22" width="6" height="22" fill="#4a2a12"/><rect x="34" y="-22" width="6" height="22" fill="#4a2a12"/>
        <ellipse cx="-14" cy="-52" rx="22" ry="22" fill="#b97b3c" stroke="#3a2210" stroke-width="3"/><ellipse cx="-14" cy="-52" rx="13" ry="13" fill="none" stroke="#2f2f2f" stroke-width="2"/><rect x="-36" y="-62" width="44" height="4" fill="#3d3d3d"/><rect x="-36" y="-42" width="44" height="4" fill="#3d3d3d"/>
        <path d="M22 -34 l12 -34 l5 2 l-9 33 z" fill="#8a8a8a" stroke="#3a3a3a" stroke-width="2"/><rect x="28" y="-76" width="16" height="10" rx="2" fill="#5a3a1a" transform="rotate(22 36 -70)"/>`
    },
    {
      id: 'butik', name: 'Smagerum', icon: '🥂', cost: 80, req: 'm3', section: 'smagehus', x: 1580, y: 580, h: 175,
      desc: 'Gæsterne smager dine produkter. Gæster, der har smagt, køber meget oftere i butikken. Starter som et lille smagsbord og kan blive en bar og en lounge.',
      fact: 'Sælger du selv til gæsterne, beholder du den del af prisen, som en forhandler ellers ville tage.',
      quiz: [
        { q: 'Hvorfor tjener du mest pr. flaske i smagerummet?', options: ['Du beholder selv butikkens avance', 'Der er ingen afgift på stedet', 'Der er ingen moms ved direkte salg', 'Flaskerne er billigere at lave'], a: 0, why: 'Afgift og moms skal betales uanset kanal.' },
        { q: 'Hvad kræver det at sælge drinks i smagerummet?', options: ['En alkoholbevilling fra kommunen', 'Kun et CVR-nummer', 'En tilladelse fra Skattestyrelsen', 'Ingenting særligt'], a: 0, why: 'Salg af drinks på stedet kræver en alkoholbevilling, og som producent først en tilladelse fra Erhvervsstyrelsen. Gratis smagsprøver kræver ingen bevilling.', help: '**Smagsprøver** i egne lokaler kræver ingen bevilling, så længe du ikke tjener penge på dem. At **sælge drinks** er noget andet: det kræver en bevilling, og den giver **kommunen**.' }
      ],
      draw: () => `
        <rect x="-68" y="-132" width="136" height="132" fill="#f3e9dc" stroke="#b7a58f" stroke-width="2"/>
        <polygon points="-78,-130 0,-172 78,-130" fill="#2d3640"/>
        <rect x="-50" y="-122" width="100" height="20" rx="3" fill="#1b2233"/>
        <text x="0" y="-107" text-anchor="middle" font-size="12" font-weight="800" fill="#e8c77a" letter-spacing="1">SMAGERUM</text>
        <rect x="-56" y="-90" width="60" height="46" fill="#bfe9ff" stroke="#8aa" stroke-width="2"/>
        <line x1="-56" y1="-66" x2="4" y2="-66" stroke="#8a6a3a" stroke-width="3"/>
        ${[-48, -36, -24, -12].map(x => `<rect x="${x}" y="-86" width="7" height="18" rx="2" fill="#6b3e26"/>`).join('')}
        ${[-48, -36, -24, -12].map(x => `<rect x="${x}" y="-62" width="7" height="16" rx="2" fill="#1b2233"/>`).join('')}
        <rect x="18" y="-80" width="34" height="80" rx="3" fill="#8b3a2a"/><circle cx="46" cy="-40" r="3" fill="#e8c77a"/>`
    },
    {
      id: 'shop', name: 'Butiksdisk', icon: '🛍️', cost: 60, req: 'm3', section: 'butikhus', x: 1680, y: 580, h: 150,
      desc: 'Gæsterne køber flasker og merch. Gæster, der har smagt, køber oftere. Kan opgraderes med merch og gaveæsker.',
      fact: 'Mange destillerier sælger deres limited editions kun i egen butik, så fans rejser langt for at købe dem.',
      quiz: [
        { q: 'Hvad skal butikken sikre, når en gæst køber en flaske spiritus?', options: ['At kunden er fyldt 18 år', 'At kunden har smagt først', 'At kunden bor i kommunen', 'At kunden betaler kontant'], a: 0, why: 'Spiritus må kun sælges til personer, der er fyldt 18 år.' },
        { q: 'Hvem køber oftest i butikken?', options: ['Gæster, der har smagt først', 'Gæster, der kommer i bus', 'Gæster uden parkering', 'Gæster, der kun ser webshoppen'], a: 0, why: 'En smagning får gæsterne til at købe meget oftere.' }
      ],
      draw: () => `
        <rect x="-60" y="-110" width="120" height="110" fill="#f6efe4" stroke="#b7a58f" stroke-width="2"/>
        <rect x="-46" y="-100" width="92" height="18" rx="3" fill="#1b2233"/>
        <text x="0" y="-87" text-anchor="middle" font-size="11" font-weight="800" fill="#e8c77a" letter-spacing="1">BUTIK</text>
        <rect x="-50" y="-70" width="100" height="8" fill="#8a6a3a"/><rect x="-50" y="-44" width="100" height="8" fill="#8a6a3a"/>
        ${[-42, -28, -14, 0, 14, 28].map(x => `<rect x="${x}" y="-86" width="8" height="16" rx="2" fill="#6b3e26"/>`).join('')}
        <rect x="-56" y="-30" width="112" height="30" fill="#5a3a20"/>`
    },
    {
      id: 'parkering', name: 'Parkeringsplads', icon: '🅿️', cost: 50, req: 'm3', section: 'butikhus', x: 1780, y: 640, h: 40,
      desc: 'Gæsterne skal kunne parkere. Uden parkering kommer kun gående og cyklister. Kan udvides, så busser kan komme med grupper.',
      fact: 'Især i Skotland giver mange destillerier bilister en "driver\'s dram": en lille prøve med hjem, så de kan smage, når de ikke skal køre.',
      quiz: [
        { q: 'Hvad er en "driver\'s dram"?', options: ['En prøve med hjem til bilisten', 'En gratis taxa hjem efter smagningen', 'En alkoholfri drink i baren', 'En rabat på flasken i butikken'], a: 0, why: 'Bilisten må ikke køre med over 0,5 promille, men kan smage sin prøve derhjemme.' }
      ],
      draw: () => `
        <rect x="-80" y="-20" width="160" height="20" fill="#5d6268"/>
        ${[-56, -20, 16, 52].map(x => `<rect x="${x}" y="-20" width="3" height="20" fill="#fff"/>`).join('')}
        <rect x="-70" y="-60" width="14" height="40" fill="#1f6fb2"/><text x="-63" y="-46" text-anchor="middle" font-size="12" font-weight="900" fill="#fff">P</text>`
    },
    {
      id: 'blendetank', name: 'Blendetank', icon: '⚖️', cost: 120, req: 'l17', section: 'fadlager', x: 1380, y: 580, h: 160,
      desc: 'Her blander du indholdet af flere fade. Blendet "gifter sig" i tanken og tappes som én batch, fx en limited edition.',
      fact: 'En master blender kan bruge snesevis af fade til én batch for at ramme den samme smag år efter år.',
      quiz: [
        { q: 'Hvilken alder må der stå på en blend?', options: ['Alderen på den yngste whisky i blendet', 'Gennemsnittet af alle fadene i blendet', 'Alderen på den ældste whisky i blendet', 'Alderen på det største fad i blendet'], a: 0, why: 'Skriver du en alder på flasken, skal det være den yngste del af blendet.' },
        { q: 'Hvad betyder "cask strength"?', options: ['Aftappet i fadstyrke uden fortynding', 'Lagret i et ekstra tykt egetræsfad', 'Aftappet på præcis 40 % alkohol', 'Blandet af mindst tre forskellige fade'], a: 0, why: 'Fadstyrke er typisk 55-65 %. De fleste flasker fortyndes til 40-46 %.' }
      ],
      draw: () => `
        <rect x="-36" y="-150" width="72" height="140" rx="10" fill="#c9d1d8" stroke="#7d8790" stroke-width="2"/>
        <rect x="-40" y="-12" width="80" height="12" fill="#5c666f"/>
        <rect x="-26" y="-110" width="52" height="18" rx="3" fill="#1b2233"/><text x="0" y="-97" text-anchor="middle" font-size="10" font-weight="800" fill="#e8c77a">BLEND</text>`
    },
    {
      id: 'kaelder', name: 'Kælderen', icon: '🕯️', cost: 3000, req: 'k1', section: 'fadlager', x: 1460, y: 600, h: 90,
      desc: 'En kølig jordkælder til dine bedste fade. Her lagrer de langsomt i årevis, du samler sjældne udgaver i kælderbogen, handler med fade og sælger på auktion.',
      fact: 'I et traditionelt jordgulvslager (dunnage) ligger fadene køligt og fugtigt i få lag. Det giver en langsom, jævn modning.',
      quiz: [
        { q: 'Hvorfor kan et fad ligge længe i en kølig kælder?', options: ['Kulden bremser træets arbejde', 'Kulden stopper englenes andel helt', 'Kulden gør spritten stærkere', 'Kulden fjerner tanninerne fra træet'], a: 0, why: 'Modningen går langsommere i kulden, så whiskyen ikke så hurtigt bliver for træet.' }
      ],
      draw: () => `
        <path d="M-60 -10 L-60 -60 Q0 -110 60 -60 L60 -10 Z" fill="#8a8178" stroke="#4d453d" stroke-width="3"/>
        <path d="M-34 -10 L-34 -52 Q0 -80 34 -52 L34 -10 Z" fill="#2a1d14"/>
        ${[-24, -12, 0].map((y, i) => `<rect x="${-30 + i * 4}" y="${y - 6}" width="${60 - i * 8}" height="6" fill="#6d645b"/>`).join('')}
        <circle cx="-46" cy="-62" r="6" fill="#ffcf6b"/><circle cx="46" cy="-62" r="6" fill="#ffcf6b"/>`
    },
    {
      id: 'reollager', name: 'Højreol', icon: '🗄️', cost: 400, req: 'l30', section: 'fadlager', x: 1540, y: 600, h: 130,   // F7b-hook (B20)
      desc: 'Reol med 3 etager til fade, 4 pladser pr. etage. Øverst er det varmere (+3 °C), nederst køligere (−2 °C). Rotér fadene mellem etagerne. Højst 2 reoler.',
      fact: 'Varm luft stiger: fade i toppen af et højt lagerhus modner hurtigere og mister mere til englene end fade nederst. Derfor roterer man dem.',
      quiz: [
        { q: 'Hvorfor roterer man fade mellem etagerne i et højt lager?', options: ['For at udjævne forskellen mellem varmt øverst og koldt nederst', 'For at fadene ikke skal gå i stykker af at stå stille', 'For at gøre whiskyen stærkere', 'Fordi loven kræver det'], a: 0, why: 'Der er flere grader forskel mellem top og bund, og det giver forskellig modning og englenes andel.' }
      ],
      draw: () => `
        <rect x="-60" y="-110" width="120" height="104" fill="#6b4a2e" stroke="#3a2314" stroke-width="3"/>
        ${[-84, -56, -28].map(y => `<rect x="-56" y="${y}" width="112" height="6" fill="#3a2314"/>${[-40, -14, 12, 38].map(x => `<circle cx="${x}" cy="${y - 10}" r="10" fill="#8a5a32" stroke="#2a180c" stroke-width="2"/>`).join('')}`).join('')}
        <text x="0" y="-116" text-anchor="middle" font-size="11" font-weight="800" fill="#ff8a3c">+3° / −2°</text>`
    },
    {
      id: 'varmtlager', name: 'Varmt lager', icon: '🔥', cost: 250, req: 'l28', section: 'fadlager', x: 1500, y: 600, h: 100,   // F5b-hook
      desc: 'En opvarmet lagerhal til fade. Du vælger temperaturen (15-35 °C) og, om den skal svinge. 6 fade pr. lager, højst 2 lagre. En niche: hurtigere smag til ung whisky, men færre flasker.',
      fact: 'Varme sætter modningen i gang hurtigere, men også englenes andel. Ligger lageret i en hal med et anlæg, er der spildvarme at hente.',
      quiz: [
        { q: 'Hvad sker der med englenes andel i et varmt lager?', options: ['Den stiger', 'Den falder', 'Den er uændret', 'Den bliver til nul'], a: 0, why: 'Varme driver mere sprit ud gennem træet, så englene tager en større del.' }
      ],
      draw: () => `
        <rect x="-56" y="-70" width="112" height="62" rx="4" fill="#c98b5a" stroke="#7a4a26" stroke-width="3"/>
        <path d="M-62 -70 L0 -104 L62 -70 Z" fill="#8a3a1c" stroke="#4a2010" stroke-width="3"/>
        <rect x="-34" y="-50" width="68" height="42" fill="#3a2314"/>
        ${[-26, -8, 10].map(x => `<circle cx="${x + 8}" cy="-30" r="9" fill="#8a5a32" stroke="#2a180c" stroke-width="2"/>`).join('')}
        <rect x="42" y="-100" width="10" height="26" fill="#6b4a2e"/><circle cx="47" cy="-104" r="6" fill="#ff8a3c"/>`
    }
  ];

  // Maskinens rolle i processen og næste skridt. Vises i maskinvinduet og som hjælp til maskinens spørgsmål,
  // så alt, Kobbi spørger om, står i teksten.
  const ROLE = {
    silo: ['Siloen opbevarer din malt (maltet byg). Malten skal holdes tør, for fugt kan give mug. Én batch øl bruger 1 sæk malt og 1 pose humle.', 'Næste: ⚙️ møllen knuser malten, og 🥣 mæskekarret laver sukker.'],
    molle: ['Møllen knuser malten groft, så vandet kan komme ind til stivelsen. Den må ikke males til fint mel: skallerne skal bevares, fordi de virker som filter, når urten løber fra.', 'Den bruges automatisk, når du mæsker.'],
    maeskekar: ['Knust malt blandes med varmt vand. Ved ca. 62-68 °C laver enzymerne stivelsen om til sukker, så du får en sød væske: urt.', 'Næste: 🌿 urtkedlen koger øl-urten med humle. Whisky-urt går direkte til 🫧 gærkarret.'],
    roegeri: ['Røgeriet koldrøger malt med bøg. Du vælger røgtid, fugtig eller tør malt og temperatur. Den røgede malt vælges i mæskekarret.', 'Næste: 🥣 mæskekarret.'],
    urtkedel: ['Øl-urten koges i ca. 60 minutter med humle. Kogningen dræber bakterier. Humle ved kogestart koger hele timen og giver bitterhed. Humle de sidste minutter giver aroma. Whisky-urt koges ikke og får ingen humle.', 'Næste: 🫧 gærkarret, hvor gæren laver alkohol.'],
    gaerkar: ['Gæren spiser sukkeret og laver alkohol og CO₂. Gærtype og temperatur bestemmer smagen. Øl ender på ca. 5 % alkohol og whisky-wash på ca. 8 %.', 'Næste: 🍾 aftapning (øl) eller 🏺 råbrændingskedlen (whisky).'],
    aftapning: ['Her kommer produktet på flaske med et lot-nummer, så hver batch kan spores. Øl får lidt sukker med i flasken, så gæren laver naturlig kulsyre.', 'Næste: 📦 kasserne skal på flaskereolen. Derefter kan du sælge dem under Salg.'],
    lagerreol: ['Færdige flasker står her, indtil de sælges. Hver reol har plads til 48 flasker. Er lageret fuldt, må aftapningen vente, til du sælger eller bygger en reol mere.', 'Sælg flaskerne under Salg.'],
    lab: ['Lav små forsøg: ændr én ting, se hvad det gør ved smagen, og gem det bedste. Laboratoriet fanger også fejl, så alle flasker får +5 % kvalitet. Hydrometeret måler væskens massefylde (sukker og alkohol), og alkoholmålingen bruges også til at beregne afgiften.', ''],
    hybrid: ['Hybridanlægget destillerer washen én gang (ca. 88 %). Plader, spiral og dephlegmator gør spritten lettere. Hele grøden kræver en omrører.', 'Næste: 🛢️ fad.'],
    washstill: ['Første destillation: washen (ca. 8 %) varmes op. Alkoholen fordamper før vandet og bliver til low wines på ca. 20-30 %. Kobberet binder svovlstoffer, så spritten ikke lugter af svovl.', 'Næste: ⚗️ finbrændingskedlen.'],
    spiritstill: ['Anden destillation: low wines bliver til new make (ca. 70 %). Her laver du snittet: du beholder hearts, den rene sprit, og destillerer heads og tails igen. Den kan også lave gin.', 'Næste: 🛢️ fad (whisky) eller 🍾 aftapning (gin og rom).'],
    safe: ['Kondensatoren køler dampen, så den bliver til væske igen. I spirit safen kan du se og styre spritten under snittet uden at røre den. Uden den kan ingen af dine anlæg destillere.', ''],
    melassetank: ['Melasse er et biprodukt fra sukkerproduktion: en sød, sort sirup. Den har allerede sukker, så den skal ikke mæskes. Den fortyndes med vand og gæres til rom. Tanken kan stå i romhallen eller udenfor som på store romdestillerier. I kulde bliver melassen tyk, så en tank udenfor skal være isoleret og varmes lidt op.', 'Næste: 🪵 romgærkarret.'],
    romkar: ['Her gæres melassen til rom-wash. Kort gæring giver en let og ren rom. Lang gæring giver flere estere og en tung rom (funky). I spillet gæres rom kun her. I virkeligheden holder man romgæringen adskilt fra andre gæringer eller rengør karrene grundigt, så syre og bakterier ikke smitter.', 'Næste: 🏺 råbrændingskedlen (pot still) eller 🗼 kolonnen.'],
    dundergrube: ['Når du destillerer rom-wash i råbrændingskedlen, bliver den sure rest i kedlen (dunder) gemt her. Kom lidt dunder i en lang gæring, så får rommen flere estere og bliver mere funky.', 'Næste: 🪵 romgærkarret med lang gæring.'],
    kolonne: ['Kolonnen destillerer uafbrudt og giver en let, ren og stærk rom. En pot still kører derimod én portion ad gangen.', 'Næste: 🍾 aftapning eller 🛢️ fad.'],
    fadlager: ['Fadene ligger her i årevis. Træet giver farve og smag, og whisky skal ligge mindst 3 år på fad. Noget sprit fordamper gennem træet: englenes andel, ca. 2 % om året.', 'Klar whisky og rom tappes i 🍾 aftapningen.'],
    fadvaerksted: ['Her køber du rå fade og behandler dem: ristning, brænding og sæsonering. Behandlede fade ligger klar til dig i værkstedet, og dem, du tapper, kommer tilbage som tomme fade.', 'Næste: 🛢️ fyld dit eget fad i fadreolen.'],
    butik: ['Gæsterne smager dine produkter, og dem, der har smagt, køber meget oftere i butikken. Smagsprøver må kun gives til gæster, der er fyldt 18 år.', 'Næste: 🛍️ butikken, hvor gæsterne køber.'],
    shop: ['Butikken sælger dine flasker og merch til gæsterne. Gæster, der har smagt, køber oftere. Spiritus må kun sælges til personer, der er fyldt 18 år.', 'Fordel flasker til butikken under Salg.'],
    parkering: ['Uden parkering kommer kun gående og cyklister. Jo større plads, jo flere gæster ad gangen. Bilister må ikke køre med over 0,5 promille, så mange destillerier, især i Skotland, giver en "driver\'s dram": en lille prøve med hjem.', 'Kendskab fra marketing får gæsterne til at komme.'],
    reollager: ['Her står fadene i tre etager. I spillet er det varmest i toppen (+3 °C) og køligst i bunden (−2 °C). Rotér fadene (eller lad en ansat gøre det), så modningen bliver jævn.', 'Sæt fade på en etage, og rotér dem med knappen eller en ansat.'],
    varmtlager: ['Her står fadene varmt (15-35 °C). I spillet giver varme hurtigt træ, sødme og farve. Rundheden kommer langsommere. Englenes andel stiger, og styrken stiger i tør varme.', 'Flyt fade ind og ud fra 🛢️ fadlageret. Tap dem derfra som altid.'],
    kaelder: ['Kælderen er dit skatkammer. Læg dine bedste fade i reserven, hvor de modner langsomt i årevis. Udfyld kælderbogen med sjældne udgaver, køb modne fade, og sælg de ældste på auktion.', 'Næste: 🔨 auktion eller 🍾 aftapning.'],
    blendetank: ['Her blander du indholdet af flere fade. Blendet hviler i tanken, så smagene "gifter sig", og tappes som én batch. Skriver du en alder på flasken, skal det være den yngste whisky i blendet. Fadstyrke ("cask strength") er typisk 55-65 %, de fleste flasker fortyndes til 40-46 %.', 'Næste: 🏷️ navngiv og lancér blendet under Salg.']
  };
  window.EQUIPMENT.forEach(e => { if (ROLE[e.id]) { e.role = ROLE[e.id][0]; e.next = ROLE[e.id][1]; } });


  // Indretning og pynt: ingen proces, men "stemning", der trækker flere gæster til smagehuset.
  const deco = (id, name, icon, cost, req, mood, desc, fact) => ({ id, name, icon, cost, req, decor: true, mood, h: 60, desc, fact, quiz: [],
    draw: () => `<text x="0" y="-10" text-anchor="middle" font-size="44">${icon}</text>` });
  window.EQUIPMENT.push(
    // 2.1 trin D: indretning af smagehus og butik
    // 2.1 del 2 (ejeren): borde giver pladser i smagehuset, hylder til butikken, og whiskygrotte-sættet giver stor stemning
    Object.assign(deco('d_langbord', 'Langbord', '🪵', 140, 'm3', 3, 'Et langt egebord med plads til 6 gæster. Kun i smagehuset. Stemning +3.', 'Ved et langbord kan guiden holde smagning for en hel gruppe, der sidder ansigt til ansigt.'), { seats: 6 }),
    Object.assign(deco('d_laenestol', 'Lænestol i læder', '💺', 60, 'm3', 4, 'En dyb lænestol til én gæst. Stemning +4. Del af whiskygrotten.', 'Gæster, der sidder godt, bliver længere og smager mere roligt.'), { seats: 1, set: 'grotte' }),
    Object.assign(deco('d_pejs', 'Pejs', '🔥', 180, 'm3', 10, 'En muret pejs med knitrende ild. Stemning +10. Del af whiskygrotten.', 'Varme, lyd og lys fra en pejs får et rum til at føles som et sted, man vil blive.'), { set: 'grotte' }),
    Object.assign(deco('d_taeppe', 'Persisk tæppe', '🟥', 45, 'm3', 3, 'Et tykt tæppe på gulvet. Stemning +3. Del af whiskygrotten.', 'Tæpper dæmper lyden, så rummet føles roligt og intimt.'), { set: 'grotte' }),
    Object.assign(deco('d_stearin', 'Stearinlys', '🕯️', 15, 'm3', 2, 'Levende lys på bordene. Stemning +2. Del af whiskygrotten.', 'Lavt, varmt lys får farven i glasset til at stå frem.'), { set: 'grotte' }),
    Object.assign(deco('d_gamleflasker', 'Hylde med gamle flasker', '🍶', 60, 'm3', 5, 'Støvede, tomme flasker fra destilleriets første år. Stemning +5. Del af whiskygrotten.', 'Gamle flasker fortæller, at stedet har en historie.'), { set: 'grotte' }),
    Object.assign(deco('d_fadbund', 'Fadbund på væggen', '🪵', 45, 'm3', 4, 'En fadbund med brændemærke hængt op på væggen. Stemning +4. Del af whiskygrotten.', 'Fadbunden er fadets ende. Destillerier brænder ofte deres navn og årstal ind i den.'), { set: 'grotte' }),
    Object.assign(deco('d_kort', 'Kort over whiskyegne', '🗺️', 30, 'm3', 3, 'Et gammelt kort over whiskyens egne i rammer. Stemning +3. Del af whiskygrotten.', 'Whisky laves i mange lande. Hver egn har sin stil, fx røget whisky fra øerne ud for Skotlands vestkyst.'), { set: 'grotte' }),
    Object.assign(deco('d_lysekrone', 'Lysekrone af fadbøjler', '🪔', 120, 'm3', 6, 'En lysekrone lavet af gamle fadbøjler. Stemning +6. Del af whiskygrotten.', 'Bøjlerne er de jernringe, der holder fadets stave sammen.'), { set: 'grotte' }),
    Object.assign(deco('d_vaerktoej', 'Gammelt bødkerværktøj', '🔨', 35, 'm3', 3, 'Bødkerens gamle værktøj på en tavle. Stemning +3. Del af whiskygrotten.', 'En bødker bygger og reparerer fade. Faget er flere tusind år gammelt.'), { set: 'grotte' }),
    Object.assign(deco('d_etiketter', 'Indrammede etiketter', '🖼️', 30, 'm3', 3, 'Dine egne etiketter i rammer på væggen. Stemning +3. Del af whiskygrotten.', 'Etiketten er flaskens ansigt: den skal fortælle, hvad der er i flasken, og hvem der har lavet den.'), { set: 'grotte' }),
    Object.assign(deco('d_gondol', 'Gondol til merch', '🧺', 80, 'm3', 2, 'En fritstående hylde til merch: 16 varer. Kun i butikken. Stemning +2.', 'Varer, gæsterne kan tage og røre ved, sælger bedre end varer bag disken.'), { shelf: 'merch', cap: 16 }),
    Object.assign(deco('d_gavebord', 'Bord med gaveæsker', '🎁', 70, 'm3', 3, 'Et bord, hvor gaveæsker og små gaver står fremme: 10 varer. Kun i butikken. Stemning +3.', 'Mange gæster køber en gave med hjem til en, der ikke var med på turen.'), { shelf: 'merch', cap: 10 }),
    Object.assign(deco('d_flaskevitrine', 'Vitrine til fine flasker', '💎', 150, 'm3', 5, 'Et oplyst glasskab til dine fineste flasker: 6 flasker, som sælges 10 % dyrere. Kun i butikken. Stemning +5.', 'Når en flaske står bag glas med lys på, opfatter gæsterne den som mere værdifuld.'), { shelf: 'fine', cap: 6 }),
    deco('d_bord', 'Smagebord', '🍷', 50, 'm3', 4, 'Et rundt bord, hvor gæsterne kan smage. Kun i smagehuset. Stemning +4.', 'Et smagebord med plads til at stå tæt sammen gør det lettere for guiden at fortælle til hele gruppen.'),
    deco('d_lampe', 'Gulvlampe', '🏮', 35, 'm3', 3, 'Varmt, lavt lys. Stemning +3.', 'Varmt lys får gæsterne til at blive længere. Mange smagerum er lidt mørke med lys over bordene.'),
    Object.assign(deco('d_reol', 'Vægreol med flasker', '🍾', 70, 'm3', 5, 'Flaskerne på række, så gæsterne kan se hele udvalget: 12 flasker. Stemning +5.', 'Gæster køber oftere det, de kan se og holde i hånden. Derfor står flaskerne i øjenhøjde i butikker.'), { shelf: 'fl', cap: 12 }),
    deco('d_vitrine', 'Vitrine med fad og præmier', '🏆', 110, 'm3', 7, 'Et lille fad bag glas og to hylder, hvor dine medaljer og pokaler stiller sig af sig selv. Tryk på vitrinen for at se dem. Stemning +7 og +1 pr. pokal.', 'En vitrine fortæller historien uden ord: gæsterne kan se, hvad whiskyen har ligget i.'),   // ØK 2.2 F22-OK9: +1 stemning pr. pokal (game.js vtBonus)
    deco('d_baenk', 'Ølbænkesæt', '🪑', 40, 'l3', 4, 'Bord og bænke til gæsterne udenfor. Stemning +4.', 'En god butik med smagehus er en del af brandet: gæster, der har været der, fortæller om det.'),
    deco('d_lys', 'Lyskæde', '💡', 30, 'l3', 3, 'Lyskæde på stolper. Hyggeligt om aftenen. Stemning +3.', 'Events som smagninger og koncerter er en af de bedste måder at skabe kendskab lokalt.'),
    deco('d_neon', 'Neonskilt', '🔆', 60, 'l3', 5, 'Brandets logo i neon på væggen. Stemning +5.', 'Et genkendeligt logo og en fast farvepalet gør brandet let at huske.'),
    deco('d_sofa', 'Chesterfield-sofa', '🛋️', 90, 'l3', 7, 'Læder og knapper: gentleman-stil i smagehuset. Stemning +7.', 'Oplevelsen i smagehuset påvirker, hvor meget gæsterne køber med hjem.'),
    deco('d_bar', 'Smagedisk', '🍸', 120, 'l3', 8, 'En lille disk til smagninger i smagehuset (ikke den rigtige bar). Stemning +8.', 'Bartendere er vigtige ambassadører for nye spiritusmærker.'),
    // 2.2 BAR: baren (bardisken følger med huset). 2.2 N10b: barstole og bagbar følger barens niveau og står ikke i Byg-menuen (barAuto)
    Object.assign(deco('bardisk', 'Skænkedisk', '🍸', 0, 'm3', 4, 'Hjertet i baren: her skænker bartenderen glas til barpris. Følger med huset. Stemning +4.', 'Et almindeligt barmål for spiritus er 2 cl (enkel) eller 4 cl (dobbelt). En 70 cl-flaske giver 35 × 2 cl eller ca. 17 × 4 cl.'), { barDisk: true, barAuto: true }),   // ØK: balanceres i fase 8
    Object.assign(deco('d_barstol', 'Barstol', '🪑', 30, 'm3', 1, 'En høj stol ved skænkedisken: én gæst kan sidde og få et glas. Kun i baren. Stemning +1.', 'I baren serveres der ikke alkohol for gæster under 18 år, og ikke for synligt berusede gæster.'), { barStol: true, barAuto: true }),   // ØK: balanceres i fase 8
    Object.assign(deco('d_bagbar', 'Bagbar med flasker', '🍾', 80, 'm3', 4, 'Reolen bag baren med flasker og glas. Kun i baren. Stemning +4.', 'Bagbaren viser gæsterne, hvad baren kan skænke. Flaskerne står med etiketten ud.'), { barAuto: true }),   // ØK: balanceres i fase 8
    deco('d_plante', 'Plante i krukke', '🪴', 15, 'l3', 1, 'Grønt gør rummet venligere. Stemning +1.', 'Små detaljer i indretningen fortæller gæsterne, hvem brandet er.'),
    deco('d_palle', 'Palle med maltsække', '🌾', 20, 'l2', 1, 'Maltsække på en palle. Stemning +1.', 'Malt skal opbevares tørt, så den ikke bliver angrebet af fugt og skadedyr.'),
    deco('d_truck', 'Foodtruck', '🚚', 150, 'l3', 10, 'Mad til gæsterne ved ølbænkene. Stemning +10.', 'Mad og drikke hører sammen: gæster bliver længere, når der er noget at spise.'),
    deco('d_gaffel', 'Gaffeltruck', '🚜', 80, 'l6', 2, 'Til paller og fade. Stemning +2.', 'Et fuldt 200-liters fad vejer omkring 250 kg, så de flyttes med gaffeltruck eller fadruller.'),
    deco('d_container', 'Containerbar', '🍻', 140, 'l3', 8, 'En skibscontainer bygget om til bar. Stemning +8.', 'Genbrugte containere er populære til pop-up-barer og festivaler, fordi de er billige at flytte.'),
    deco('d_sol', 'Solcellepanel', '☀️', 60, 'l19', 2, 'Grøn strøm til destilleriet. Stemning +2.', 'Destillation bruger meget energi til opvarmning. Mange destillerier genbruger varmen fra kondensatoren til at forvarme næste batch.'),
    deco('d_fade', 'Fadstabel', '🛢️', 35, 'l13', 2, 'Tomme fade stablet som pynt. Stemning +2.', 'Brugte bourbonfade er populære, fordi amerikansk bourbon skal lagres på nye, brændte egetræsfade.')
  );

  // 2.1 del 2: eksisterende pynt, der også hører til whiskygrotten, og møbler med pladser
  [['d_sofa', { set: 'grotte', seats: 2 }], ['d_vitrine', { set: 'grotte' }], ['d_fade', { set: 'grotte' }], ['d_lampe', { set: 'grotte' }], ['d_bord', { seats: 2 }]].forEach(([id, x]) => { const e = window.EQUIPMENT.find(q => q.id === id); if (e) Object.assign(e, x); });

  // Maskotten Kobbi: en lille kobber-pot still.
  // F22-FX4: unikke gradient-id'er pr. instans. Faste id'er (mCu) kolliderede, når flere Kobbi'er var i DOM'en,
  // og url(#mCu) pegede så på en skjult kopi, så Kobbi blev hvid.
  let mascotSeq = 0;
  window.mascotSVG = function (mood = 'happy') {
    if (mood === 'dizzy') return dizzySVG();
    const gid = 'mCu' + (++mascotSeq);
    const mouth = mood === 'sad'
      ? '<path d="M-12 16 Q0 6 12 16" stroke="#5a2a0c" stroke-width="4" fill="none" stroke-linecap="round"/>'
      : mood === 'wow'
        ? '<ellipse cx="0" cy="12" rx="7" ry="9" fill="#5a2a0c"/>'
        : '<path d="M-15 6 Q0 22 15 6 Z" fill="#5a2a0c"/><path d="M-9 12 Q0 17 9 12" fill="#ff8a8a"/>';
    const brows = mood === 'sad' ? '<path d="M-24 -24 L-8 -20" stroke="#5a2a0c" stroke-width="3" stroke-linecap="round"/><path d="M24 -24 L8 -20" stroke="#5a2a0c" stroke-width="3" stroke-linecap="round"/>' : '';
    return `<svg class="mascot" viewBox="-62 -92 124 150" aria-hidden="true">
      <defs><linearGradient id="${gid}" x1="0" x2="1"><stop offset="0" stop-color="#a4561f"/><stop offset=".4" stop-color="#ec9d5c"/><stop offset=".6" stop-color="#f5bd86"/><stop offset="1" stop-color="#9a4c18"/></linearGradient></defs>
      <path d="M0 -58 C0 -84 26 -90 40 -74" stroke="#c46a2b" stroke-width="9" fill="none" stroke-linecap="round"/>
      <circle cx="42" cy="-70" r="5" fill="#c46a2b"/>
      <path d="M-11 -40 L-8 -60 L8 -60 L11 -40 Z" fill="#c46a2b"/>
      <path d="M-44 34 C-62 -6 -36 -42 0 -42 C36 -42 62 -6 44 34 Z" fill="url(#${gid})" stroke="#7a3d14" stroke-width="3"/>
      <path d="M-30 -14 C-34 -26 -26 -34 -16 -36" stroke="#fff" stroke-width="5" opacity=".5" fill="none" stroke-linecap="round"/>
      <circle cx="-15" cy="-8" r="11" fill="#fff"/><circle cx="15" cy="-8" r="11" fill="#fff"/>
      <circle cx="-13" cy="-6" r="5.5" fill="#2b2b2b"/><circle cx="17" cy="-6" r="5.5" fill="#2b2b2b"/>
      <circle cx="-11" cy="-8" r="1.8" fill="#fff"/><circle cx="19" cy="-8" r="1.8" fill="#fff"/>
      ${brows}
      <circle cx="-30" cy="10" r="6" fill="#ff9d7a" opacity=".6"/><circle cx="30" cy="10" r="6" fill="#ff9d7a" opacity=".6"/>
      ${mouth}
      <rect x="-30" y="32" width="18" height="10" rx="5" fill="#7a3d14"/><rect x="12" y="32" width="18" height="10" rx="5" fill="#7a3d14"/>
    </svg>`;
  };
  // Rundtosset Kobbi (ved forkerte svar): spiral-øjne, røde kinder, skæv mund, en lille "hik" og en vuggende krop
  const spiral = (cx, cy) => `<path d="M${cx} ${cy} m0 -1 a1 1 0 1 1 -1 1 a2.5 2.5 0 1 1 2.5 2.5 a4 4 0 1 1 -4 -4 a5.5 5.5 0 1 1 5.5 5.5" fill="none" stroke="#2b2b2b" stroke-width="2.2" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="2.4s" repeatCount="indefinite"/></path>`;
  function dizzySVG() {
    const gid = 'mCuD' + (++mascotSeq);
    return `<svg class="mascot dizzy" viewBox="-62 -92 124 150" aria-hidden="true">
      <defs><linearGradient id="${gid}" x1="0" x2="1"><stop offset="0" stop-color="#a4561f"/><stop offset=".4" stop-color="#ec9d5c"/><stop offset=".6" stop-color="#f5bd86"/><stop offset="1" stop-color="#9a4c18"/></linearGradient></defs>
      <g><animateTransform attributeName="transform" type="rotate" values="-5 0 30;5 0 30;-5 0 30" dur="1.6s" repeatCount="indefinite"/>
      <path d="M0 -58 C0 -84 26 -90 40 -74" stroke="#c46a2b" stroke-width="9" fill="none" stroke-linecap="round"/>
      <circle cx="42" cy="-70" r="5" fill="#c46a2b"/>
      <path d="M-11 -40 L-8 -60 L8 -60 L11 -40 Z" fill="#c46a2b"/>
      <path d="M-44 34 C-62 -6 -36 -42 0 -42 C36 -42 62 -6 44 34 Z" fill="url(#${gid})" stroke="#7a3d14" stroke-width="3"/>
      <path d="M-30 -14 C-34 -26 -26 -34 -16 -36" stroke="#fff" stroke-width="5" opacity=".5" fill="none" stroke-linecap="round"/>
      <circle cx="-15" cy="-8" r="11" fill="#fff"/><circle cx="15" cy="-8" r="11" fill="#fff"/>
      ${spiral(-15, -8)}${spiral(15, -8)}
      <circle cx="-30" cy="10" r="7" fill="#ff6b6b" opacity=".75"/><circle cx="30" cy="10" r="7" fill="#ff6b6b" opacity=".75"/>
      <path d="M-13 14 Q-6 8 0 14 T13 13" stroke="#5a2a0c" stroke-width="4" fill="none" stroke-linecap="round"/>
      <rect x="-30" y="32" width="18" height="10" rx="5" fill="#7a3d14"/><rect x="12" y="32" width="18" height="10" rx="5" fill="#7a3d14"/></g>
      <g opacity="0"><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.15;.7;1" dur="2.2s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" values="0 0;6 -18" dur="2.2s" repeatCount="indefinite"/>
        <circle cx="42" cy="-30" r="13" fill="#fff" stroke="#7a3d14" stroke-width="2"/><text x="42" y="-26" text-anchor="middle" font-size="11" font-weight="900" fill="#7a3d14" font-family="Nunito, Arial, sans-serif">hik</text></g>
    </svg>`;
  }
})();
