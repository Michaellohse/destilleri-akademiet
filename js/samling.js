// samling.js - 2.2 K1: smagsnoter som samlekort.
// Hver aftappet batch får 2-3 smagsnoter fra en fast liste på 20. Noterne udledes af profilen (Profile.newMake/mature/bottle):
// akserne F/K/KR/S/R/M og kilderne i p.src (snit, mæsketemperatur, gæring, fad, tørv ...). Øl og gin har ingen kilder, så de
// får noter efter stil og botanicals. Kortet (vare, noter, stjerner, dato) lægges i G().samling. Gamle gem uden feltet virker.
// API: Samling.noter(lot) -> [{id, kommer}], Samling.tap(lot, info), Samling.aabn(id?), Samling.profilHTML(), Samling.NOTER.
var Samling = (function () {
  'use strict';

  // Kildernes navne i "kommer af ..."-linjen (nøglerne fra profile.js)
  var KILDE = {
    gaer: 'gæren og gæringen', lab: 'en lang gæring, hvor mælkesyrebakterierne når at arbejde', plantarum: 'mælkesyrebakterier i en lang gæring',
    snit: 'et smalt snit (du skiftede tidligt til efterløb)', efterloeb: 'et bredt snit (mere af efterløbet med)', forloeb: 'snit-starten',
    plader: 'pladerne i hybridkolonnen', deph: 'en kold deflegmator', spiral: 'kobberspiralen', hast: 'destillationshastigheden', hybrid: 'hybridanlægget',
    iltning: 'mange år på fad (iltningen runder spritten)', maeskT: 'mæsketemperaturen', urt: 'uklar urt fra mæskekarret',
    hel: 'uklar urt eller hel grød', gaertid: 'en kort gæring', gamle: 'gammeldags korn i maltet', malt: 'maltet', melasse: 'melassen',
    tannin: 'lang tid i egetræet (tanniner)', char: 'et brændt fad (karamelliseret træ)', ristning: 'et ristet fad',
    dunder: 'dunder og lang gæring', toerv: 'tørvet malt', boeg: 'bøgerøget malt fra røgeriet', kolonne: 'kolonnen', b0: 'en lavere fyldestyrke',
    fad_bourbon: 'bourbonfadet', fad_oloroso: 'oloroso-sherryfadet', fad_px: 'PX-sherryfadet', fad_portvin: 'portvinsfadet', fad_roedvin: 'rødvinsfadet',
    fad_nyAmEg: 'nyt amerikansk egetræ', fad_nyEuEg: 'nyt europæisk egetræ', fad_bjergeg: 'bjergeg',
    saes_gin: 'et fad sæsoneret med gin', saes_rom: 'et fad sæsoneret med rom', saes_sherry: 'et fad sæsoneret med sherry', saes_akvavit: 'et fad sæsoneret med akvavit', saes_negroni: 'et fad sæsoneret med negroni'
  };
  var BASE = { base: 1, malt: 1, melasse: 1 };

  // De 20 noter. ax/keys: aksen og de kilder, der tæller med (kilder: sum af bidrag). thr = tærskel. Øl og gin styres af ware().
  var NOTER = [
    { id: 'frugtig', ic: '🍐', navn: 'Frugtig', ax: 'F', thr: 5.0, ord: 'pære, æble og moden frugt',
      forkl: 'Frugten er estere fra gæringen. De kommer først i destillatet, så et smalt snit, en lang gæring og en frugtig gærstamme giver mere frugt.',
      hint: 'Prøv et smallere snit eller en længere gæring', kommer: 'estere fra gæringen' },
    { id: 'kornet', ic: '🌾', navn: 'Kornet', ax: 'K', thr: 2.9, ord: 'kiks, brød og malt',
      forkl: 'Kornet kommer fra maltet. En kort gæring og et bredere snit lader mere af kornet og de tungere stoffer komme med.',
      hint: 'Prøv en kort gæring eller et lidt bredere snit', kommer: 'maltet' },
    { id: 'noed', ic: '🌰', navn: 'Nøddeagtig', keys: { 'K.hel': 1 }, thr: 0.9, ord: 'nødder og havre',
      forkl: 'Uklar urt tager små korndele med fra mæskekarret ned i gæringen. Det giver nødder, havre og mere fylde, men mindre frugt.',
      hint: 'Prøv uklar urt i mæskekarret', kommer: 'uklar urt fra mæskekarret' },
    { id: 'toervroeg', ic: '🌫️', navn: 'Tørverøg', keys: { 'R.toerv': 1 }, thr: 1.0, ord: 'tørverøg, tjære og jod',
      forkl: 'Malt tørret over tørv får fenoler. Et bredt snit tager flere fenoler med, fordi de tunge røgstoffer kommer sent i destillationen.',
      hint: 'Prøv tørvet malt (ppm) i siloen', kommer: 'tørvet malt' },
    { id: 'baalroeg', ic: '🔥', navn: 'Bålrøg', keys: { 'R.boeg': 1 }, thr: 0.5, ord: 'bål og mild røg',
      forkl: 'Malt, du selv røger over bøgetræ, giver en mildere, sødere røg end tørv. Lang tid i røgeriet giver mere.',
      hint: 'Røg selv malten over bøg i røgeriet', kommer: 'bøgerøget malt fra røgeriet' },
    { id: 'vanilje', ic: '🍦', navn: 'Vanilje', keys: { 'S.fad_bourbon': 1, 'S.fad_nyAmEg': 1, 'S.fad_nyEuEg': 1, 'S.fad_bjergeg': 1 }, thr: 1.2, ord: 'vanilje og honning',
      forkl: 'Vanillin kommer fra ligninet i egetræet. Amerikansk eg og bourbonfade giver mest, og mere tid på fad giver mere.',
      hint: 'Lagr whisky eller rom på bourbonfad', kommer: 'egetræet' },
    { id: 'kokos', ic: '🥥', navn: 'Kokos', keys: { 'S.fad_nyAmEg': 1 }, thr: 1.0, ord: 'kokos og fløde',
      forkl: 'Nyt amerikansk egetræ er fuldt af lactoner (whisky-lacton), der dufter af kokos. Brugte fade har mindre tilbage.',
      hint: 'Prøv et nyt amerikansk egefad', kommer: 'nyt amerikansk egetræ' },
    { id: 'karamel', ic: '🍮', navn: 'Karamel', keys: { 'S.char': 1 }, thr: 0.1, ord: 'karamel og toffee',
      forkl: 'Når fadet brændes indvendigt, karamelliseres sukkerstofferne i træet. Laget giver karamel og toffee og filtrerer svovl væk.',
      hint: 'Vælg et brændt fad (char)', kommer: 'et brændt fad' },
    { id: 'rosin', ic: '🍇', navn: 'Rosin', keys: { 'F.fad_oloroso': 1, 'F.fad_px': 1, 'S.fad_px': 0.3, 'F.saes_sherry': 1 }, thr: 0.5, ord: 'rosin, figen og dadler',
      forkl: 'Sherryfade har haft oloroso eller PX. Vinen i træet giver tørret frugt: rosin, figen og dadler.',
      hint: 'Lagr på et sherryfad', kommer: 'sherryfadet' },
    { id: 'baer', ic: '🍒', navn: 'Røde bær', keys: { 'F.fad_portvin': 1, 'F.fad_roedvin': 1 }, thr: 0.5, ord: 'røde bær og blomme',
      forkl: 'Portvins- og rødvinsfade giver røde bær og blomme, og rødvinen giver også lidt tannin.',
      hint: 'Prøv et portvins- eller rødvinsfad', kommer: 'vinfadet' },
    { id: 'krydret', ic: '🌶️', navn: 'Krydret', keys: { 'KR.fad_nyEuEg': 1, 'KR.fad_bjergeg': 1, 'KR.ristning': 2, 'KR.gamle': 1, 'KR.fad_roedvin': 0.5, 'KR.fad_oloroso': 0.5 }, thr: 0.7, ord: 'kanel, nellike og peber',
      forkl: 'Europæisk eg og bjergeg har eugenol (nellike) og mere tannin. Et ristet fad giver ristede toner og peber. Gammeldags korn giver krydret korn.',
      hint: 'Prøv nyt europæisk egetræ eller et ristet fad', kommer: 'egetræet' },
    { id: 'honning', ic: '🍯', navn: 'Honning', keys: { 'S.lab': 2, 'S.gaer': 1 }, thr: 0.4, ord: 'honning og sødme',
      forkl: 'Honningtoner kommer fra estere, som gær og mælkesyrebakterier laver i en lang gæring. Ellers kommer sødmen i whisky mest fra fadet (vanillin og lactoner).',
      hint: 'Prøv en længere gæring', kommer: 'en lang gæring' },
    { id: 'cremet', ic: '🧈', navn: 'Cremet', ax: 'M', thr: 5.0, ord: 'fyldig og cremet',
      forkl: 'Mundfølelsen kommer fra de tunge stoffer i efterløbet, fra uklar urt og fra mange års iltning på fad.',
      hint: 'Lagr længere, eller prøv uklar urt', kommer: 'de tunge stoffer i spritten' },
    { id: 'let', ic: '💧', navn: 'Let og ren', ax: 'M', lav: 3.2, ord: 'let, ren og frisk',
      forkl: 'Mange plader og en kold deflegmator giver mere tilbageløb (reflux). Spritten bliver lettere og renere. Kolonnen giver den letteste.',
      hint: 'Prøv kolonnen eller flere plader', kommer: 'meget tilbageløb' },
    { id: 'eg', ic: '🪵', navn: 'Tør eg', keys: { 'KR.tannin': 1 }, thr: 0.45, ord: 'tør eg og tannin',
      forkl: 'Jo længere spritten ligger, jo flere tanniner trækker den ud af træet. Et varmt lager går hurtigere. For meget bliver bittert.',
      hint: 'Lad et fad ligge mange år, eller på et varmt lager', kommer: 'lang tid i egetræet' },
    { id: 'banan', ic: '🍌', navn: 'Banan', keys: { 'F.dunder': 1 }, thr: 0.8, ord: 'banan og ananas',
      forkl: 'Dunder (resten fra kedlen) og en lang romgæring giver mange estere. Det er det, der gør tung rom "funky".',
      hint: 'Lav tung rom med lang gæring og dunder', kommer: 'dunder og lang gæring' },
    { id: 'humle', ic: '🌿', navn: 'Humle', ord: 'harpiks og grønne urter',
      forkl: 'Humlens olier giver aroma. En IPA får meget humle sent i kogningen, så aromaen ikke koger væk.',
      hint: 'Bryg en IPA', kommer: 'humlen' },
    { id: 'enebaer', ic: '🫐', navn: 'Enebær', ord: 'enebær og fyrrenål',
      forkl: 'Enebær skal dominere smagen, for at det må hedde gin. Pinen i enebærrene giver fyrrenål og harpiks.',
      hint: 'Destillér en gin med enebær', kommer: 'enebærrene' },
    { id: 'citrus', ic: '🍋', navn: 'Citrus', ord: 'citronskal og appelsin',
      forkl: 'Citrusskallerne har de aromatiske olier. I øl kommer citrus fra humlen, og i whisky kan en lang gæring give citrusskal.',
      hint: 'Prøv citrusskal i ginnen eller en IPA', kommer: 'citrusskal' },
    { id: 'blomst', ic: '🌸', navn: 'Blomstret', keys: { 'F.plader': 1, 'F.deph': 1, 'F.spiral': 1 }, thr: 1.2, ord: 'blomster og parfume',
      forkl: 'De sarte blomsterdufte er lette stoffer. I ginnen bevares de i dampkurven; i hybridkolonnen giver mange plader et blomstret destillat.',
      hint: 'Prøv blomster i ginnen eller flere plader', kommer: 'de lette, sarte stoffer' }
  ];
  var BY = {}; NOTER.forEach(function (n) { BY[n.id] = n; });

  function G() { return window.__game && __game.G ? __game.G() : null; }
  function S() { var g = G(); if (!g) return null; return g.samling = g.samling || { kort: [], kendt: {}, n: 0 }; }   // gem-kompatibelt: oprettes ved første brug
  function src(p, a, k) { return (p && p.src && p.src[a] && p.src[a][k]) || 0; }
  function sumKeys(p, keys) { var s = 0; Object.keys(keys).forEach(function (ak) { var x = ak.split('.'); s += keys[ak] * src(p, x[0], x[1]); }); return s; }
  // Den største ikke-standard kilde til noten -> "kommer af ..."
  function topKilde(p, note) {
    var best = null, bv = 0.15;
    if (note.keys) Object.keys(note.keys).forEach(function (ak) { var x = ak.split('.'), v = src(p, x[0], x[1]); if (v > bv) { bv = v; best = x[1]; } });
    else if (note.ax && p.src && p.src[note.ax]) Object.keys(p.src[note.ax]).forEach(function (k) {
      var v = p.src[note.ax][k] - (k === 'gaer' && note.ax === 'F' && p.type !== 'rom' ? 4 : 0);   // gærens grundfrugt (4) er standard; kun det ekstra tæller
      if (note.lav != null) v = -v;   // "let og ren": det, der trak fylden ned
      if (!BASE[k] && v > bv) { bv = v; best = k; } });
    return best && KILDE[best] ? KILDE[best] : null;
  }

  // Øl og gin: noter efter stil og botanicals (de har ingen kilder i profilen)
  var GIN = { std: ['enebaer', 'citrus'], citrus: ['enebaer', 'citrus'], frisk: ['enebaer', 'citrus'], krydret: ['enebaer', 'krydret'], blomst: ['enebaer', 'blomst'],
              nordisk: ['enebaer', 'krydret', 'baer'], urter: ['enebaer', 'humle'], jordet: ['enebaer', 'noed'], 'enebær': ['enebaer'] };
  var GINK = { citrus: 'citrusskal i kurven', frisk: 'friske citrusskaller', krydret: 'krydderier i ginnen', blomst: 'blomster i dampkurven', nordisk: 'nordiske botanicals (grantop og havtorn)', urter: 'urter i ginnen', jordet: 'rødder i ginnen' };
  function ware(lot) {
    var sku = lot.sku || '';
    if (sku === 'beer_ipa') return [['humle', 'meget humle sent i kogningen'], ['citrus', 'aromahumlen'], ['frugtig', 'den varmere ale-gæring']];
    if (sku === 'beer_pils') return [['kornet', 'pilsnermaltet'], ['let', 'den kolde, rene lager-gæring']];
    if (sku === 'citrus_spirit') return [['citrus', 'citrusskallerne'], ['blomst', 'de lette botanicals']];
    if (sku === 'gin') {
      var pr = lot.profile && GIN[lot.profile] ? lot.profile : 'std';
      return GIN[pr].map(function (id, i) { return [id, i === 0 ? 'enebærrene' : (GINK[pr] || 'korianderfrø og citrusskal')]; });
    }
    return null;
  }

  // noter(lot) -> 2-3 noter [{id, kommer}]
  function noter(lot) {
    var w = ware(lot);
    if (w) return w.slice(0, 3).map(function (x) { return { id: x[0], kommer: x[1] }; });
    var p = lot.prof || lot, ax = (p && p.ax) || {}, fl = (p && p.flt) || {}, cand = [];
    NOTER.forEach(function (n) {
      var s = null;
      if (n.lav != null) { if (ax[n.ax] != null && ax[n.ax] <= n.lav && (fl.SV || 0) + (fl.FU || 0) < 2.2) s = 1 + (n.lav - ax[n.ax]) / n.lav; }
      else if (n.keys) { var v = sumKeys(p, n.keys); if (v >= n.thr) s = v / n.thr; }
      else if (n.ax && ax[n.ax] != null && ax[n.ax] >= n.thr) s = ax[n.ax] / n.thr;
      if (s != null) cand.push({ id: n.id, s: s });
    });
    if (lot.sku === 'rum_funky' && !cand.some(function (c) { return c.id === 'banan'; })) cand.push({ id: 'banan', s: 2 });
    if (cand.some(function (c) { return c.id === 'banan'; })) cand = cand.filter(function (c) { return c.id !== 'frugtig'; });   // banan er den frugtige note i tung rom
    if (cand.some(function (c) { return c.id === 'kokos'; })) cand.forEach(function (c) { if (c.id === 'vanilje') c.s *= 0.9; });
    cand.sort(function (a, b) { return b.s - a.s; });
    var ud = cand.slice(0, 3);
    // Mindst 2 noter: den stærkeste akse, der ikke allerede er med
    if (ud.length < 2) {
      var fb = [['F', 'frugtig', 5], ['K', 'kornet', 3], ['S', /^rum/.test(lot.sku) && !lot.cask ? 'honning' : 'vanilje', 2.5], ['M', 'cremet', 5], ['KR', 'krydret', 2], ['R', 'toervroeg', 2]]
        .map(function (x) { return { id: x[1], s: (ax[x[0]] || 0) / x[2] }; }).sort(function (a, b) { return b.s - a.s; });
      var grund = /^rum/.test(lot.sku) ? 'grundsmagen fra melassen' : 'grundsmagen fra maltet og gæren';
      for (var i = 0; i < fb.length && ud.length < 2; i++) if (!ud.some(function (c) { return c.id === fb[i].id; })) { fb[i].grund = grund; ud.push(fb[i]); }
    }
    return ud.map(function (c) { var n = BY[c.id]; return { id: c.id, kommer: topKilde(p, n) || c.grund || n.kommer }; });
  }

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function antal() { var s = S(); return s ? Object.keys(s.kendt).length : 0; }

  // Kaldes fra game.js (finishJob), når en batch kommer på flaske. info = {icon, navn, stj, vis}
  function tap(lot, info) {
    var s = S(); if (!s || !lot) return null;
    info = info || {};
    var nl = noter(lot); if (!nl.length) return null;
    var ny = nl.filter(function (n) { return !s.kendt[n.id]; }).map(function (n) { return n.id; });
    var kort = { id: (s.n = (s.n || 0) + 1), sku: lot.sku, ic: info.icon || '🍾', navn: lot.name || info.navn || lot.sku, batch: lot.batch || null, q: lot.q, stj: info.stj || '',
                 alder: lot.age ? Math.floor(lot.age) : 0, noter: nl.map(function (n) { return n.id; }), kommer: nl.map(function (n) { return n.kommer; }), ny: ny, t: Date.now() };
    s.kort.push(kort); if (s.kort.length > 200) s.kort.splice(0, s.kort.length - 200);
    nl.forEach(function (n) { var k = s.kendt[n.id] || (s.kendt[n.id] = { t: kort.t, n: 0, ses: false }); k.n++; });
    if (info.vis !== false && (ny.length || info.altid)) visKort(kort);
    return kort;
  }

  // ---------- Visning ----------
  var CSS = '' +
    /* 2.2 N11a (punkt 1): smagsnoterne er en lille note i højre side, ikke et stort kort midt på skærmen */
    '.sm-card{position:fixed;right:12px;left:auto;top:calc(76px + env(safe-area-inset-top));transform:translateX(16px);opacity:0;z-index:95;width:min(240px,calc(100vw - 32px));' +
    'background:linear-gradient(180deg,#fff8ec,#fbecd3);border:2px solid #d9a46e;border-radius:14px;box-shadow:0 4px 12px rgba(90,45,10,.22);padding:7px 10px 6px;color:#4a2e17;transition:transform .3s,opacity .3s;cursor:pointer;text-align:left}' +
    '.sm-card.ind{transform:translateX(0);opacity:.96}' +
    /* dobbelt klasse: skal vinde over de almindelige regler længere nede */
    '.sm-card.sm-card .sm-chips{margin-top:5px;gap:4px}.sm-card.sm-card .sm-chip{font-size:11.5px;padding:2px 7px 2px 4px;border-width:1.5px}.sm-card.sm-card .sm-ny{font-size:8px;top:-7px}' +
    '.sm-card.sm-card .sm-top{gap:7px}.sm-card.sm-card .sm-ic{font-size:22px}.sm-card.sm-card b{font-size:13px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px}.sm-card.sm-card small{font-size:10px}' +
    '.sm-card.sm-card .sm-foot{margin-top:4px;font-size:10.5px}' +
    '.sm-card.sm-kompakt .sm-say,.sm-card.sm-kompakt .sm-foot{display:none}.sm-card.sm-gennem{pointer-events:none}' +   /* 2.2 FX2 */
    '.sm-card .sm-top{display:flex;align-items:center;gap:10px}.sm-card .sm-ic{font-size:34px;line-height:1;filter:drop-shadow(0 2px 1px rgba(80,40,10,.25))}' +
    '.sm-card small{display:block;font-size:11px;font-weight:900;letter-spacing:.06em;color:#a4561f;text-transform:uppercase}.sm-card b{font-size:15px;font-weight:900}' +
    '.sm-card .sm-say{font-size:13px;font-weight:700;margin:6px 0 8px;color:#5b3a1e}' +
    '.sm-chips{display:flex;flex-wrap:wrap;gap:6px}.sm-chip{position:relative;display:inline-flex;align-items:center;gap:4px;background:#fff;border:2px solid #e8c99a;border-radius:999px;padding:4px 10px 4px 6px;font-weight:800;font-size:13px;color:#4a2e17}' +
    '.sm-chip.ny{border-color:#c46a2b;background:#fff3e0}.sm-ny{position:absolute;top:-9px;right:-6px;background:#c46a2b;color:#fff;font-size:9px;font-weight:900;border-radius:8px;padding:1px 5px;box-shadow:0 1px 0 #8a4517;animation:smPop .5s ease}' +
    '.sm-foot{display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:12px;font-weight:800;color:#8a5a33}.sm-foot .stars{color:#e0a100;letter-spacing:1px}' +
    '@keyframes smPop{0%{transform:scale(0)}70%{transform:scale(1.25)}100%{transform:scale(1)}}' +
    '.sm-prof{background:linear-gradient(180deg,#fff8ec,#fbecd3);border:2px solid #e8c99a;border-radius:16px;padding:12px 14px;margin:6px 0 14px;text-align:left;color:#4a2e17}' +
    '.sm-prof .sm-ph{display:flex;align-items:center;justify-content:space-between;gap:8px}.sm-prof b{font-size:16px;font-weight:900}.sm-prof .sm-cnt{font-weight:900;color:#a4561f;font-size:15px}' +
    '.sm-bar{height:10px;border-radius:6px;background:#ead7b8;margin:8px 0;overflow:hidden}.sm-bar i{display:block;height:100%;background:linear-gradient(90deg,#f2a766,#c46a2b);border-radius:6px}' +
    '.sm-mini{font-size:20px;letter-spacing:2px;min-height:24px}.sm-mini .g{filter:grayscale(1) brightness(0);opacity:.26}' +
    '.sm-modal{text-align:left}.sm-modal h3{text-align:center}.sm-sub{text-align:center;color:#8a5a33;font-weight:800;margin:0 0 10px}' +
    '.sm-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}@media (min-width:520px){.sm-grid{grid-template-columns:repeat(5,1fr)}}' +
    '.sm-cell{position:relative;background:linear-gradient(180deg,#fffaf2,#f6e6cb);border:2px solid #e8c99a;border-radius:14px;padding:8px 2px 6px;text-align:center;cursor:pointer;font:inherit;color:#4a2e17;min-height:78px}' +
    '.sm-cell .e{font-size:28px;line-height:1.1;display:block}.sm-cell small{display:block;font-size:11px;font-weight:800;line-height:1.15;margin-top:3px}' +
    '.sm-cell.ukendt{background:#f1efec;border-color:#dedad4;color:#9a948c}.sm-cell.ukendt .e{filter:grayscale(1) brightness(0);opacity:.24}' +
    '.sm-cell .sm-ny{top:-7px;right:-4px}.sm-cell.ny{border-color:#c46a2b}' +
    '.sm-det{background:#fffaf2;border:2px solid #e8c99a;border-radius:16px;padding:12px}.sm-det .e{font-size:44px}.sm-det .hd{display:flex;align-items:center;gap:10px}' +
    '.sm-det p{margin:8px 0;font-size:14px;line-height:1.4}.sm-hint{background:#fff3e0;border-radius:10px;padding:8px 10px;font-weight:800;font-size:13px;color:#8a4517}' +
    '.sm-row{display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px solid #f0e1c8;font-size:13px}.sm-row .i{font-size:20px}.sm-row div{flex:1}.sm-row small{display:block;color:#8a5a33;font-weight:700}' +
    '.sm-row .stars{color:#e0a100;white-space:nowrap}.sm-back{margin-bottom:8px}';
  function css() { if (document.getElementById('sm-css')) return; var st = document.createElement('style'); st.id = 'sm-css'; st.textContent = CSS; document.head.appendChild(st); }
  function chip(id, ny) { var n = BY[id]; return '<span class="sm-chip' + (ny ? ' ny' : '') + '">' + n.ic + ' ' + esc(n.navn) + (ny ? '<span class="sm-ny">NY!</span>' : '') + '</span>'; }
  function say(kort) {
    var n0 = BY[kort.noter[0]], ny = kort.ny.length;
    var l = ['Kobbi snuser til glasset: ' + n0.ord + '.', 'Kobbi nikker: der er ' + n0.ord + ' i denne.', 'Kobbi smager efter: ' + n0.ord + '.'];
    return l[kort.id % l.length] + (ny ? (ny === 1 ? ' En ny note til samlingen!' : ' ' + ny + ' nye noter til samlingen!') : '');
  }
  var kø = [], vises = false, lydt = new WeakSet();   // FX6: et kort, der har ventet, siger ikke lyden igen
  function visKort(kort) { kø.push(kort); if (!vises) næste(); }
  // 2.2 FX6 (F22-TST2 B3): kortet må ikke dække et åbent vindue (fx et annonce-spørgsmål). Er der ikke plads ved siden af vinduet, venter kortet
  function modalRet() { var m = document.querySelector('.modal-bg .modal'); if (!m) return null; var q = m.getBoundingClientRect(); return q.width && q.height ? q : null; }
  function placér(el) {
    var mr = modalRet(), w = el.offsetWidth, l = innerWidth - 12 - w, r = l + w, h, y;   // 2.2 N11a (punkt 1): højre side
    var fri = function (y0) { h = el.offsetHeight; var y = DA.freeY(h, w, y0, l); if (y != null && mr && mr.left < r && mr.right > l && mr.top < y + h + 4 && mr.bottom > y - 4) y = mr.bottom + 4 + h <= innerHeight - 8 ? DA.freeY(h, w, mr.bottom + 4) : null; return y; };
    el.classList.remove('sm-kompakt', 'sm-gennem');
    y = fri(76); if (y == null) { el.classList.add('sm-kompakt'); y = fri(76); }
    if (y == null && mr) return 'vent';
    if (y == null || mr) el.classList.add('sm-gennem');   // står et vindue åbent, kan kortet ikke trykkes (så det ikke lukker vinduet)
    if (y != null) el.style.top = y + 'px';
    return el.classList.contains('sm-kompakt') ? 'kompakt' : 'ok';
  }
  // 2.2 N11a (punkt 1): venter flere batches, samles de til én note ("3 batches på flaske"). Kun de nye noter vises som chips
  function saml(liste) {
    if (liste.length === 1) return liste[0];
    var ny = [], navne = [];
    liste.forEach(function (k) { k.ny.forEach(function (id) { if (ny.indexOf(id) < 0) ny.push(id); }); if (navne.indexOf(k.navn) < 0) navne.push(k.navn); });
    var sidst = liste[liste.length - 1];
    return { id: sidst.id, samlet: liste.length, ic: '🃏', navn: navne.slice(0, 2).join(', ') + (navne.length > 2 ? ' m.fl.' : ''), noter: ny.length ? ny : sidst.noter, ny: ny, stj: '' };
  }
  function næste() {
    if (!kø.length) { vises = false; return; }
    var kort = saml(kø.splice(0, kø.length));
    vises = true; css();
    var el = document.createElement('div'); el.className = 'sm-card'; el.setAttribute('role', 'status');
    var vis = (kort.ny.length ? kort.ny : kort.noter).slice(0, 3);
    el.innerHTML = '<div class="sm-top"><span class="sm-ic">' + kort.ic + '</span><div><small>' + (kort.samlet ? 'Smagsnoter · ' + kort.samlet + ' batches' : 'Smagsnoter · batch ' + esc(kort.batch || kort.id)) + '</small><b>' + esc(kort.navn) + '</b></div></div>' +
      '<div class="sm-chips">' + vis.map(function (id) { return chip(id, kort.ny.indexOf(id) >= 0); }).join('') + '</div>' +
      '<div class="sm-foot"><span class="stars">' + esc(kort.stj) + '</span><span>🃏 ' + antal() + '/' + NOTER.length + ' · tryk</span></div>';
    el.title = say(kort.samlet ? { id: kort.id, noter: kort.noter, ny: kort.ny } : kort) + ' Tryk for samlingen.';
    el.setAttribute('aria-label', el.title);
    document.body.appendChild(el);
    // 2.2 FX2 (NY2 fund 7): kortet lægges, hvor det ikke dækker en knap (fx Styrings LUK). Er der ingen fri plads, bliver det kort og forsvinder hurtigere
    var kort3 = false;
    try { if (window.DA && DA.freeY) { var p = placér(el); if (p === 'vent') { el.remove(); kø.unshift(kort); setTimeout(næste, 600); return; } kort3 = p === 'kompakt'; } } catch (e) { /* standardplads */ }
    if (kort.ny.length && !lydt.has(kort) && window.DA && DA.sound) try { lydt.add(kort); DA.sound('ok'); } catch (e) { /* lyd er valgfri */ }
    requestAnimationFrame(function () { el.classList.add('ind'); });
    var iv = null;
    var luk = function () { clearInterval(iv); if (!el.parentNode) return; el.classList.remove('ind'); setTimeout(function () { el.remove(); næste(); }, 320); };
    var tm = setTimeout(luk, kort3 ? 2500 : kort.ny.length ? 5000 : 3000);   // 2.2 N11a (punkt 1): kortere
    // Åbnes et vindue, mens kortet står, flyttes kortet væk fra det, eller det trækker sig og kommer igen, når vinduet er lukket
    iv = setInterval(function () {
      if (!el.parentNode) { clearInterval(iv); return; }
      var p = 'ok'; try { if (window.DA && DA.freeY) p = placér(el); } catch (e) { /* standardplads */ }
      if (p === 'vent') { clearInterval(iv); clearTimeout(tm); el.classList.remove('ind'); kø.unshift(kort); setTimeout(function () { el.remove(); næste(); }, 320); }
    }, 300);
    el.onclick = function () { clearTimeout(tm); luk(); aabn(kort.ny[0] || null); };
  }

  function dato(t) { try { return new Date(t).toLocaleDateString('da-DK'); } catch (e) { return ''; } }
  function gitter() {
    var s = S() || { kendt: {} };
    return '<div class="sm-grid">' + NOTER.map(function (n) {
      var k = s.kendt[n.id];
      return '<button class="sm-cell ' + (k ? (k.ses ? '' : 'ny') : 'ukendt') + '" data-smn="' + n.id + '"><span class="e">' + n.ic + '</span><small>' + (k ? esc(n.navn) : '?') + '</small>' + (k && !k.ses ? '<span class="sm-ny">NY!</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function detalje(id) {
    var s = S() || { kendt: {}, kort: [] }, n = BY[id], k = s.kendt[id];
    if (!k) return '<div class="sm-det"><div class="hd"><span class="e" style="filter:grayscale(1) brightness(0);opacity:.2">' + n.ic + '</span><div><small class="muted">UKENDT NOTE</small><h3 style="margin:0">???</h3></div></div>' +
      '<p class="sm-hint">💡 ' + esc(n.hint) + '.</p><p class="muted small">Kobbi har ikke smagt den endnu. Når en batch med noten kommer på flaske, dukker den op her.</p></div>';
    var rows = s.kort.filter(function (c) { return c.noter.indexOf(id) >= 0; }).slice(-8).reverse().map(function (c) {
      var i = c.noter.indexOf(id), ko = (c.kommer && c.kommer[i]) || n.kommer;
      return '<div class="sm-row"><span class="i">' + c.ic + '</span><div><b>' + esc(c.navn) + '</b><small>Batch ' + esc(c.batch || c.id) + ' · ' + dato(c.t) + ' · kommer af ' + esc(ko) + '</small></div><span class="stars">' + esc(c.stj) + '</span></div>';
    }).join('');
    return '<div class="sm-det"><div class="hd"><span class="e">' + n.ic + '</span><div><small class="muted">SMAGSNOTE · ' + k.n + ' ' + (k.n === 1 ? 'batch' : 'batches') + '</small><h3 style="margin:0">' + esc(n.navn) + '</h3><small>' + esc(n.ord) + '</small></div></div>' +
      '<p>' + esc(n.forkl) + '</p><p class="sm-hint">💡 Kommer af: ' + esc(n.kommer) + '. ' + esc(n.hint) + ' for mere.</p>' + (rows ? '<b>Dine batches med noten</b>' + rows : '') + '</div>';
  }
  function aabn(id) {
    if (!window.DA || !DA.modal) return;
    css();
    var s = S(), m = DA.modal('<div class="sm-modal"><div class="sm-body"></div><button class="btn ghost wide sm-luk" style="margin-top:12px">LUK</button></div>', { cls: 'station' });
    var body = m.querySelector('.sm-body');
    var vis = function (nid) {
      if (nid) {
        body.innerHTML = '<button class="btn ghost small sm-back">◂ ALLE NOTER</button>' + detalje(nid);
        if (s && s.kendt[nid]) { s.kendt[nid].ses = true; if (DA.save) DA.save(); opfrisk(); }
        body.querySelector('.sm-back').onclick = function () { vis(null); };
      } else {
        body.innerHTML = '<h3>🃏 Smagsnoter</h3><p class="sm-sub">' + antal() + '/' + NOTER.length + ' noter i samlingen</p><div class="sm-bar"><i style="width:' + (antal() / NOTER.length * 100) + '%"></i></div>' + gitter() +
          '<p class="muted small" style="margin-top:10px">Hver batch, du tapper på flaske, får 2-3 smagsnoter efter dine valg. Tryk på en note for at se, hvor den kommer fra. Grå noter har du ikke smagt endnu.</p>';
        body.querySelectorAll('[data-smn]').forEach(function (b) { b.onclick = function () { vis(b.dataset.smn); }; });
      }
      var md = m.querySelector('.modal'); if (md) md.scrollTop = 0;
    };
    vis(id || null);
    m.querySelector('.sm-luk').onclick = function () { DA.closeModal(); if (DA.tab === 'profile' && DA.go) DA.go('profile'); };
  }
  // Opdatér Profil-kortet bag modalen (også når den lukkes med ✕ eller baggrunden)
  function opfrisk() {
    var gl = document.querySelector('.sm-prof'); if (!gl) return;
    var d = document.createElement('div'); d.innerHTML = profilHTML();
    var nyt = d.querySelector('.sm-prof'); if (nyt) gl.replaceWith(nyt);
  }
  // Kortet på Profil (sættes ind over Hall of fame via DA.hofHTML)
  function profilHTML() {
    css();
    var s = S(); if (!s) return '';
    var n = antal(), ny = Object.keys(s.kendt).filter(function (k) { return !s.kendt[k].ses; }).length;
    return '<h3 class="sec-title">🃏 Smagsnoter</h3><div class="sm-prof" data-smopen="1"><div class="sm-ph"><b>Samlingen</b><span class="sm-cnt">' + n + '/' + NOTER.length + ' noter</span></div>' +
      '<div class="sm-bar"><i style="width:' + (n / NOTER.length * 100) + '%"></i></div><div class="sm-mini">' + NOTER.map(function (x) { return '<span class="' + (s.kendt[x.id] ? '' : 'g') + '">' + x.ic + '</span>'; }).join('') + '</div>' +
      '<button class="btn small orange" data-smopen="1" style="margin-top:8px">ÅBN SAMLINGEN' + (ny ? ' · ' + ny + ' NY' + (ny > 1 ? 'E' : '') : '') + '</button></div>';
  }
  document.addEventListener('click', function (e) { var t = e.target && e.target.closest && e.target.closest('[data-smopen]'); if (t) { e.preventDefault(); aabn(null); } });

  return { NOTER: NOTER, noter: noter, tap: tap, aabn: aabn, profilHTML: profilHTML, antal: antal, travl: function () { return vises || kø.length > 0; } };   // 2.2 FX7 C12
})();
