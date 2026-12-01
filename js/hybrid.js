// hybrid.js - Hybridanlægget (Fase 4, B10): panel, moduler, job og Lab-variabler.
// Game.js giver ctx via Hybrid.init({...}) (ligesom Korn). Data på det placerede objekt: o.hyb = { plader: 0|2|4, spiral, deph, omr } (installeret).
// Batchens valg står i rec: rec.anlaeg = 'hybrid', rec.hyb = { plader, spiral, deph: 'kold'|'mellem'|'varm' }, rec.omr, rec.s1, rec.s2.
var Hybrid = (function () {
  'use strict';
  var C = null;
  var LC = 'l26';
  // PRISERNE STÅR HER (kravspec.js læser Hybrid.PRIS). F4-R2: alt er ganget med FAKTOR (6) i forhold til ØK F4 (grundpris 260 -> 1560, i equipment.js).
  // Mål: ca. 25 spilminutters opsparing (ØK: 45-140 mønter/min ved 6-18 fadpladser). Grundpris + modulpriser skalerer med samme faktor.
  var FAKTOR = 6;
  var PRIS = { pl2: 40 * FAKTOR, pl4: 30 * FAKTOR, sp: 50 * FAKTOR, de: 80 * FAKTOR, om: 80 * FAKTOR };   // 4 plader koster pl2 + pl4 i alt
  // 2.1 (F21-KS2): lille anlæg = 70 % af grundprisen, men alle moduler koster ×2 (også ved bestilling). Moduler købt senere i et standardanlæg koster ×1,25 (eftermontering).
  var BUDGET = 0.7, SENERE = 2, EFTER = 1.25;
  // 2.2 (ejeren): kedlens størrelse vælges i kravspecifikationen. Mellem = anlægget, som det var (samme tal som før).
  // L: liter i kedlen. f: wash pr. kørsel (1 = én portion wash fra gærkarret) og dermed new make/flasker pr. kørsel. pris: × grundprisen. skala: kedlen i 3D.
  var SIZES = {
    lille: { navn: 'Lille', L: 300, f: 0.5, pris: 0.5, skala: 0.8 },     // ØK 2.2: pris 0,6 -> 0,5 (1560 -> 780 mønter), så kap. 10 kan nås
    mellem: { navn: 'Mellem', L: 600, f: 1, pris: 1, skala: 1 },          // ØK: balanceres i fase 8 (= tallene fra før 2.2)
    stor: { navn: 'Stor', L: 1000, f: 5 / 3, pris: 1.7, skala: 1.18 }      // ØK: balanceres i fase 8
  };
  var SIZE_KEYS = ['lille', 'mellem', 'stor'];
  var FL_PR_WASH = 16;   // whisky: ca. 16 flasker pr. portion new make på fad, før englenes andel (game.js bottlesCalc)
  function sizeK(x) { var k = x && typeof x === 'object' ? (x.hyb && x.hyb.size) : x; return SIZES[k] ? k : 'mellem'; }   // gamle anlæg uden størrelse = mellem
  function flasker(k) { return Math.round(FL_PR_WASH * SIZES[sizeK(k)].f); }
  function washTxt(k) { var f = SIZES[sizeK(k)].f; return f === 0.5 ? '½' : f === 1 ? '1' : f > 1.6 && f < 1.7 ? '1⅔' : String(Math.round(f * 10) / 10).replace('.', ','); }
  // basePris(size): grundpris for kedelstørrelsen. basePris(true) = det gamle "lille anlæg" (gamle gem med budget).
  function basePris(x) { var b = C.basePris(); if (x === true) return Math.round(b * BUDGET); return Math.round(b * SIZES[sizeK(x)].pris); }
  function minPris() { return basePris('lille'); }
  function mPris(k, o) { return Math.round(PRIS[k] * (inst(o).budget ? SENERE : EFTER)); }
  function nyStil(s) { if (C && C.setPut) C.setPut('hyDe', s || 'mellem'); }   // dephlegmatorens stilling fra kravspecifikationen
  var CUTS = { smalt: [92, 72, 'Smalt 92/72'], normalt: [92, 70, 'Normalt 92/70'], bredt: [90, 67, 'Bredt 90/67'] };
  var S1 = [88, 94], S2 = [65, 78], S1_MAX = 94;   // s1 må aldrig nå lovgrænsen 94,8
  var DEPH = ['kold', 'mellem', 'varm'];

  function init(ctx) {
    C = ctx;
    if (window.Lab && Lab.addVar) {
      var mk = function (o) {
        if (o.anlaeg !== 'hybrid') { o.anlaeg = 'hybrid'; o.s1 = 92; o.s2 = 70; }   // hybridets egne snit-standarder (pot-snittet s2 hører til pot still)
        o.hybrid = Object.assign({ plader: 0, spiral: false, deph: 'mellem' }, o.hybrid || {});
        return o.hybrid;
      };
      // 2.2 LABFX (A1): forsøget er rent. Når pladerne eller dephlegmatoren er det, der ændres (v), køres ALLE prøver på hybridanlægget med dets standardsnit,
      //   så kun den ene ting er forskellig. canRun(x): kan produktionen faktisk køre værdien? (pladerne sidder fast, dephlegmatoren skal være købt)
      var hyRun = function () { var I = inst(obj()); return 'Prøverne køres alle på et hybridanlæg med standardsnit (92/70 %), så kun ' + '%s' + ' er forskellig. Dit anlæg har i dag ' + (I.plader ? I.plader + ' plader' : '0 plader') + (I.deph ? ' og en dephlegmator' : ' og ingen dephlegmator') + '.'; };
      Lab.addVar('plader', { navn: 'Plader i kolonnen (hybrid)', enhed: '', lo: 0, hi: 4, step: 2, def: 0, typ: 'whisky', ikon: '🧪', lock: LC, need: function () { return !!(C && C.owns('hybrid')); }, needTxt: 'et hybridanlæg (byg det i destillationen)',
        names: ['0 plader', '', '2 plader', '', '4 plader'],
        mod: function (o, x, v) { if (v === 'plader' || x > 0) mk(o).plader = x; },
        canRun: function (x) { var I = inst(obj()); return x === I.plader; },
        canTxt: function (x) { var I = inst(obj()); return x > I.plader ? 'Det kræver <b>' + x + ' plader</b>. Dit hybridanlæg har <b>' + I.plader + '</b>. Pladerne sidder fast, så du skal bygge anlægget om (Ny kravspecifikation i hybridanlægget).' : 'Dit hybridanlæg har <b>' + I.plader + ' plader</b>, og de sidder fast. ' + x + ' plader kræver, at du bygger anlægget om (Ny kravspecifikation i hybridanlægget).'; },
        runTxt: function () { var I = inst(obj()); return hyRun().replace('%s', 'antallet af plader') + ' Prøverne viser, hvad ' + [0, 2, 4].filter(function (n) { return n !== I.plader; }).join(' og ') + ' plader ville give, men du kan kun gemme det antal, dit anlæg har.'; } });
      Lab.addVar('deph', { navn: 'Dephlegmator (hybrid)', enhed: '', lo: 0, hi: 2, step: 1, def: 1, typ: 'whisky', ikon: '🧊', lock: LC, need: function () { return !!(C && C.owns('hybrid')); }, needTxt: 'et hybridanlæg (byg det i destillationen)',
        names: ['Kold', 'Mellem', 'Varm'],
        mod: function (o, x, v) { if (v === 'deph' || x !== 1) mk(o).deph = DEPH[Math.round(x)] || 'mellem'; },
        canRun: function (x) { return x === 1 || inst(obj()).deph; },
        canTxt: function () { var I = inst(obj()); return 'Det kræver en <b>dephlegmator</b>, og dit hybridanlæg har ingen. ' + (I.budget ? 'På et lille anlæg kan den kun fås ved at bygge om.' : 'Du kan købe den under Moduler i hybridanlægget.'); },
        runTxt: function () { return hyRun().replace('%s', 'dephlegmatorens stilling') + (inst(obj()).deph ? '' : ' Uden dephlegmator kører anlægget altid som "mellem".'); } });
    }
  }

  // ---------- installerede moduler ----------
  function inst(o) {
    var h = (o && o.hyb) || {};
    return { plader: +h.plader || 0, spiral: !!h.spiral, deph: !!h.deph, omr: !!h.omr, budget: !!h.budget, size: sizeK(h.size) };
  }
  // Værdien af installerede moduler (til refusion ved salg: halv værdi, som spillets øvrige salg)
  function modulVaerdi(o) { var I = inst(o); return (I.plader >= 2 ? PRIS.pl2 : 0) + (I.plader >= 4 ? PRIS.pl4 : 0) + (I.spiral ? PRIS.sp : 0) + (I.deph ? PRIS.de : 0) + (I.omr ? PRIS.om : 0); }
  // Samlet værdi af anlægget (det spilleren har betalt; ældre gem: nominel pris). Salg og ombygning giver halv værdi.
  function vaerdi(o) { var h = (o && o.hyb) || {}; return typeof h.v === 'number' ? h.v : basePris(h.size) + modulVaerdi(o); }
  function salg(o) { return Math.round(vaerdi(o) / 2); }
  function obj() { return C.stationObj('hybrid'); }
  // Wash til én kørsel. Mellem tager som før op til capOf portioner fra én batch. Lille/stor tager f × capOf portioner
  // (evt. fra flere batches). Størrelsen styrer MÆNGDEN: new make kommer ud som ½, 1 eller 1⅔ portion (n), med samme udbytte (yld)
  // pr. portion. Et 200 L-fad kræver ca. 1 portion, så to små kørsler fylder ét fad, og en stor kørsel fylder ét fad + ⅔ af det næste.
  // Resten af en påbegyndt batch wash bliver liggende i lageret som en brøkdel (n < 1), ligesom new make allerede kan.
  function takeWash(pred, planItems) {
    var o = obj(); if (!o) return null;
    var Z = SIZES[sizeK(o)], cap = C.capOf(o);
    pred = pred || function () { return true; };
    if (Z.f === 1) return C.takeUnits('wash', pred, cap, planItems);   // mellem: præcis som før 2.2
    var r3 = function (x) { return Math.round(x * 1000) / 1000; };
    var need = r3(Z.f * cap), got = 0, ys = 0, qs = 0, first = null, b;
    while (got < need - 1e-6 && (b = C.takeUnits('wash', pred, r3(need - got), planItems))) {
      var n = b.n || 1, y = typeof b.yld === 'number' ? b.yld : 1;
      if (!first) first = b;
      got = r3(got + n); ys += y * n; qs += (b.q || 0) * n;
    }
    C.bufOf('wash').forEach(function (x) { if (x.n && x.n % 1) x.n = r3(x.n); });   // rester som 0,333 i stedet for 0,33333…
    if (!first) return null;
    return Object.assign({}, first, { n: got, yld: ys / got, q: qs / got });
  }
  function washVol() { return C.bufOf('wash').reduce(function (s, b) { return s + (b.n || 1); }, 0); }
  function hasOmr() { var o = obj(); return !!(o && inst(o).omr); }
  function isHel(b) { var u = b && b.rec && b.rec.urt; return u === 'hel' || u === 2; }

  // ---------- opskrift ----------
  function clampCut(s1, s2) {
    s1 = Math.max(S1[0], Math.min(S1_MAX, +s1 || 92));
    s2 = Math.max(S2[0], Math.min(S2[1], +s2 || 70));
    return [s1, s2];
  }
  // Panelets valg (eller de sidst gemte valg, når en ansat eller planen kører) -> rec
  function choice() {
    var o = obj(), I = inst(o);
    var pl = I.plader;   // 2.1 (ejeren): pladerne sidder fast. De vælges ved bestilling og kan ikke slås fra pr. batch, så et fuldt anlæg ikke kan alt
    var sp = I.spiral && C.setGet('hySp', '1') !== '0';
    var de = I.deph && DEPH.indexOf(C.setGet('hyDe', 'mellem')) >= 0 ? C.setGet('hyDe', 'mellem') : 'mellem';
    var sn = C.setGet('hySn', 'normalt'), cut;
    if (sn === 'egen') cut = clampCut(C.setGet('hyS1', 92), C.setGet('hyS2', 70));
    else { var c = CUTS[sn] || CUTS.normalt; cut = [c[0], c[1]]; }
    return { pl: pl, sp: sp, de: de, sn: sn, s1: cut[0], s2: cut[1], I: I };
  }
  function recOf(ch) {
    return { anlaeg: 'hybrid', hyb: { plader: ch.pl, spiral: ch.sp, deph: ch.de }, omr: ch.I.omr, s1: ch.s1, s2: ch.s2 };
  }
  // En ansat eller destillationsplanen kører hybridanlægget med de sidst gemte valg
  function autoRec() { return recOf(choice()); }

  // ---------- smagsforklaringer (kun retning, ingen tal fra modellen) ----------
  function note(ch) {
    var t = [];
    t.push(ch.pl === 0 ? 'Ingen plader: tungere og mere kornet, tættere på en pot still. Men stadig kun én destillation.'
      : ch.pl === 2 ? 'To plader: lidt lettere og frugtigere, lidt mindre mundfølelse.'
        : 'Fire plader: meget let og frugtig, men med mindre korn og mundfølelse. Flere plader giver en renere, tyndere sprit.');
    if (ch.I.spiral) t.push(ch.sp ? 'Kobberspiral til: færre svovlede og kødede toner og lidt mere frugt.' : 'Kobberspiral fra: mere af de tunge, svovlede toner bliver i spritten.');
    if (ch.I.deph) t.push(ch.de === 'kold' ? 'Kold dephlegmator: mere reflux, så spritten bliver lettere og frugtigere med mindre mundfølelse.'
      : ch.de === 'varm' ? 'Varm dephlegmator: mindre reflux, så der bliver mere korn og mundfølelse og lidt mindre frugt.'
        : 'Mellem dephlegmator: en rolig balance.');
    t.push(ch.sn === 'smalt' ? 'Smalt snit: renere og lettere, men du får mindre sprit.'
      : ch.sn === 'bredt' ? 'Bredt snit: mere mundfølelse og mere sprit, men lidt mindre rent.'
        : ch.sn === 'egen' ? 'Dit eget snit: starter du tidligere, får du mere sprit. Slutter du for tidligt, kommer der urene toner med.'
          : 'Normalt snit: en god midte mellem renhed og mængde.');
    return t;
  }
  function noteHTML(ch) { return '<ul class="hy-note small muted">' + note(ch).map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>'; }

  // ---------- panel ----------
  function lockLine(t) { return '<small class="muted">🔒 ' + t + '</small>'; }
  function modulesHTML(o) {
    var I = inst(o), coin = C.COIN, coins = C.coins(), h = '';
    var btn = function (k, txt) { var pris = mPris(k, o); return '<button class="btn small ' + (coins >= pris ? 'blue' : 'ghost') + '" data-hybuy="' + k + '" ' + (coins >= pris ? '' : 'disabled') + '>' + txt + ' · ' + pris + ' ' + coin + '</button>'; };
    var lock = '<small class="muted">🔒 Kræver et standardanlæg. Byg om nedenfor.</small>';
    h += '<div class="hy-upg"><label>Moduler til hybridanlægget</label>';
    h += '<p class="small hy-size">🫕 <b>' + sizeName(o) + '</b> · ca. ' + flasker(o) + ' flasker pr. kørsel · bruger ' + washTxt(o) + ' portion wash pr. kørsel. <small class="muted">Størrelsen skiftes ved at bygge om.</small></p>';
    h += '<p class="small muted">Moduler: ' + (I.plader ? I.plader + ' plader' : 'ingen plader') + ', ' + [I.spiral ? 'kobberspiral' : '', I.deph ? 'dephlegmator' : '', I.omr ? 'omrører' : ''].filter(Boolean).concat(I.spiral || I.deph || I.omr ? [] : ['ingen andre']).join(', ') + '.</p>';
    h += I.budget ? '<p class="warn small">💰 Lille anlæg: moduler koster ×2, og plader og dephlegmator kan kun fås ved at bygge om.</p>' : '<p class="muted small">Moduler, der eftermonteres, koster ×1,25. Billigst er at vælge dem i kravspecifikationen.</p>';
    h += '<div class="hy-row"><small class="muted">🧪 ' + (I.plader ? I.plader + ' plader' : 'Ingen plader') + ' (sidder fast; skift ved at bygge om)</small></div>';
    h += '<div class="hy-row">' + (I.spiral ? '<small class="muted">✅ Kobberspiral</small>' : btn('sp', '🌀 KØB KOBBERSPIRAL') + '<small class="muted">Kobberet renser spritten for svovl.</small>') + '</div>';
    h += '<div class="hy-row">' + (I.deph ? '<small class="muted">✅ Dephlegmator</small>' : I.budget ? '🧊 Dephlegmator ' + lock : btn('de', '🧊 KØB DEPHLEGMATOR') + '<small class="muted">En kold flade, der styrer refluxen.</small>') + '</div>';
    h += '<div class="hy-row">' + (I.omr ? '<small class="muted">✅ Omrører (hele grøden)</small>' : btn('om', '🌀 KØB OMRØRER') + '<small class="muted">Kræves til hele grøden, ellers brænder den på.</small>') + '</div>';
    h += '<div class="hy-row"><button class="btn small ghost" data-hyrebuild="1">📋 Ny kravspecifikation (byg om)</button><small class="muted">Anlægget byttes ind til halv værdi (' + salg(o) + ' ' + coin + '). Det skal være tomt.</small></div>';
    return h + '</div>';
  }
  function panelHTML() {
    var o = obj();
    if (!C.owns('safe')) return '<p class="warn">Du mangler 🔒 kondensator og spirit safe.</p><button class="btn blue wide" data-open="safe">BYG KONDENSATOR OG SPIRIT SAFE</button>' + (o ? modulesHTML(o) : '');
    var h = '', I = inst(o), free = C.freeSlot('hybrid') >= 0;
    var washes = C.bufOf('wash'), w = washes.length, hel = !!washes[0] && isHel(washes[0]), poorHel = hel && !I.omr;
    if (!free) h += '<p class="muted">Hybridanlægget destillerer.</p>';
    else if (!w) h += '<p class="muted">Ingen wash at destillere. Gær whisky-urt i 🫧 gærkarret.</p>' + (C.stVidHTML ? C.stVidHTML([['plader', I.plader]].concat(I.deph ? [['deph', Math.max(0, DEPH.indexOf(C.setGet('hyDe', 'mellem')))]] : []), 'dit anlæg (' + (I.plader ? I.plader + ' plader' : 'ingen plader') + (I.deph ? ', dephlegmator ' + C.setGet('hyDe', 'mellem') : '') + ')') : '') + '<button class="btn blue wide" data-open="gaerkar">ÅBN GÆRKARRET</button>';
    else {
      var ch = choice();
      h += '<h4>Destillér wash (én destillation)</h4><small class="muted">🫧 Wash på lager: ' + fm(washVol()) + ' portion' + (washVol() === 1 ? '' : 'er') + '. Kedlen tager ' + washTxt(o) + ' pr. kørsel. New make bliver ca. 88 %.</small>';
      // plader
      h += '<label>Plader</label><p class="small hy-pl" data-pl="' + I.plader + '">🧪 <b>' + (I.plader ? I.plader + ' plader' : 'Ingen plader') + '</b> sidder fast i kolonnen. ' + (I.plader === 4 ? 'Det giver en meget let og frugtig sprit.' : I.plader === 2 ? 'Det giver en lettere og frugtig sprit.' : 'Det giver en fyldig og kornet sprit.') + ' Vil du skifte stil, skal du bygge anlægget om.</p>';
      // spiral
      if (I.spiral) { var so = [{ v: '1', t: 'Spiral til' }, { v: '0', t: 'Spiral fra' }]; h += '<label>Kobberspiral</label>' + C.seg('hysp', so, ch.sp ? 0 : 1); }
      // dephlegmator
      if (I.deph) { var dO = [{ v: 'kold', t: 'Kold' }, { v: 'mellem', t: 'Mellem' }, { v: 'varm', t: 'Varm' }]; h += '<label>Dephlegmator</label>' + C.seg('hyde', dO, C.segSel(dO, ch.de)); }
      // snit
      var sOpts = Object.keys(CUTS).map(function (k) { return { v: k, t: CUTS[k][2] }; }).concat([{ v: 'egen', t: 'Eget snit' }]);
      h += '<label>Snit: hearts fra ' + '<b class="hy-s1">' + fm(ch.s1) + '</b> til <b class="hy-s2">' + fm(ch.s2) + '</b> %</label>' + C.seg('hysn', sOpts, C.segSel(sOpts, ch.sn));
      if (ch.sn === 'egen') h += '<div class="hy-sl"><small class="muted">Start (88-94 %)</small><input type="range" class="gk-r" data-hyr="hyS1" min="' + S1[0] + '" max="' + S1_MAX + '" step="0.5" value="' + ch.s1 + '"><small class="muted">Slut (65-78 %)</small><input type="range" class="gk-r" data-hyr="hyS2" min="' + S2[0] + '" max="' + S2[1] + '" step="1" value="' + ch.s2 + '"></div>';
      h += '<div class="hy-notes">' + noteHTML(ch) + '</div>';
      if (poorHel) h += '<p class="warn small">⚠️ Næste wash, der bliver destilleret, er hel grød, og du har ingen omrører. Hele grøden brænder på og får en brændt smag (BR). Køb omrøreren nedenfor først.</p>';
      else if (hel) h += '<p class="ok-tag small">✅ Omrøreren holder hele grøden i gang, så den ikke brænder på.</p>';
      h += '<button class="btn ' + (poorHel ? 'orange' : 'green') + ' wide" data-act="hybrid">' + (poorHel ? 'DESTILLÉR ALLIGEVEL' : 'DESTILLÉR') + '</button>';
    }
    return h + modulesHTML(o);
  }
  function sizeName(o) { var Z = SIZES[sizeK(o)]; return Z.navn + ' kedel (' + Z.L.toLocaleString('da-DK') + ' L)'; }
  function fm(x) { return String(Math.round(x * 10) / 10).replace('.', ','); }

  // ---------- bind og skift ----------
  function bind(m) {
    C.$$('[data-hybuy]', m).forEach(function (b) { b.onclick = function () { if (C.once()) buy(b.dataset.hybuy); }; });
    C.$$('[data-hyrebuild]', m).forEach(function (b) { b.onclick = function () {
      if (!C.idle()) { C.toast('Anlægget arbejder. Vent, til det er tomt, før du bygger om.'); return; }
      if (window.Kravspec) Kravspec.open({ rebuild: true });
    }; });
    C.$$('[data-hyr]', m).forEach(function (r) {
      r.oninput = function () { C.setPut(r.dataset.hyr, +r.value); upd(m); };
    });
  }
  function upd(m) {
    var ch = choice(), a = C.$('.hy-s1', m), b = C.$('.hy-s2', m), n = C.$('.hy-notes', m);
    if (a) a.textContent = fm(ch.s1); if (b) b.textContent = fm(ch.s2);
    if (n) n.innerHTML = noteHTML(ch);
  }
  // Kaldes af onSegChange for segmentvælgere, der starter med "hy"
  function onSeg(name, m) {
    var v = C.segVal(name);
    if (name === 'hypl') C.setPut('hyPl', +v);
    else if (name === 'hysp') C.setPut('hySp', v);
    else if (name === 'hyde') C.setPut('hyDe', v);
    else if (name === 'hysn') { C.setPut('hySn', v); if (v === 'egen') { var c = choice(); C.setPut('hyS1', c.s1); C.setPut('hyS2', c.s2); } C.rerender(); return; }
    upd(m);
  }
  function buy(k) {
    var o = obj(); if (!o || !C.isDone(LC)) return;
    var I = inst(o), pris = PRIS[k] ? mPris(k, o) : 0; if (!pris || C.coins() < pris) return;
    if (k === 'pl2' || k === 'pl4') return;   // pladerne sidder fast: kun ved ombygning
    if (I.budget && k === 'de') return;
    var v0 = vaerdi(o);
    var h = o.hyb = Object.assign({ plader: 0, spiral: false, deph: false, omr: false }, o.hyb || {});
    if (k === 'pl2') { if (I.plader >= 2) return; h.plader = 2; }
    else if (k === 'pl4') { if (I.plader !== 2) return; h.plader = 4; }
    else if (k === 'sp') { if (I.spiral) return; h.spiral = true; }
    else if (k === 'de') { if (I.deph) return; h.deph = true; }
    else if (k === 'om') { if (I.omr) return; h.omr = true; }
    else return;
    h.v = v0 + pris;
    C.spend(pris); C.sound('done');
    C.toast({ pl2: '🧪 2 plader er installeret.', pl4: '🧪 4 plader er installeret.', sp: '🌀 Kobberspiral er installeret.', de: '🧊 Dephlegmator er installeret.', om: '🌀 Omrører er installeret: du kan nu køre hele grøden.' }[k]);
    C.save(); C.refreshAll(true);
  }

  // Ombygning: kravspecifikationen åbnes igen. Det gamle anlæg byttes ind til 50 % af værdien; det nye sæt installeres uden ny placering.
  function rebuild(set, pris) {
    var o = obj(); if (!o) return false;
    if (!C.idle()) { C.toast('Anlægget arbejder. Vent, til det er tomt.'); return false; }
    var net = pris - salg(o);
    if (C.coins() < net) { C.toast('Du har ikke råd'); return false; }
    C.spend(net);
    o.hyb = { plader: set.plader, spiral: !!set.spiral, deph: !!set.deph, omr: !!set.omr, budget: !!set.budget, size: sizeK(set.size), stil: set.stil || 'mellem', v: pris }; if (set.deph) nyStil(set.stil);
    C.sound('done'); C.toast('📋 Anlægget er bygget om.'); C.save(); C.refreshAll(true);
    return true;
  }

  // ---------- job ----------
  function run() {
    var o = obj(); if (!o) return;
    var ch = choice(), b = takeWash(); if (!b) return;
    var n = b.n || 1;
    if (isHel(b) && !ch.I.omr) C.feedback('Hele grøden uden omrører brænder på i hybridanlægget og giver en brændt tone.', false);
    C.setPut('hyPl', ch.pl);
    var rec = recOf(ch);
    C.requestJob('hybrid', C.stillSlot('hybrid'), { n: n, label: 'Wash → new make (hybrid) · ' + SIZES[sizeK(o)].L + ' L · ' + (ch.pl ? ch.pl + ' plader' : 'uden plader') + ' · ' + fm(n) + ' portion' + (n === 1 ? '' : 'er'), dur: Math.round(C.T.hybrid * C.speedF()), done: 'New make er klar (ca. 88 %)',
      out: { t: 'newmake', q: b.q, peat: b.peat, yld: b.yld, rec: rec } }, C.srcOf(b, 'gaerkar'));
  }

  return { SIZES: SIZES, SIZE_KEYS: SIZE_KEYS, sizeK: sizeK, flasker: flasker, washTxt: washTxt, minPris: minPris, takeWash: takeWash, PRIS: PRIS, BUDGET: BUDGET, SENERE: SENERE, EFTER: EFTER, nyStil: nyStil, basePris: basePris, vaerdi: vaerdi, salg: salg, rebuild: rebuild, obj: obj, modulVaerdi: modulVaerdi, init: init, panelHTML: panelHTML, bind: bind, onSeg: onSeg, run: run, inst: inst, hasOmr: hasOmr, isHel: isHel, autoRec: autoRec, LC: LC };
})();
