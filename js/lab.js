// lab.js - Laboratoriet (Fase 2, B45): forsøg, journal og viden.
// API: Lab.addVar(key, def) (ny forsøgsvariabel fra en anden fil), Lab.init(ctx) (kaldes af game.js), Lab.open(fane), Lab.panelHTML().
// 2.2 (ejeren 17/11, note 8): kort og skydere i stedet for dropdowns, Kobbi guider det første forsøg (G().kguide.lab). Kobbi foreslår dagens forsøg ud fra seneste batch (Lab.dagens()).
//   Kontrakt til andre filer: Lab.openWith({ akse, param, note }) åbner laboratoriet med et foreslået forsøg (se funktionen).
// 2.2 LAB3 (ejeren 24/11): ingen specifikationer/signaturer og intet designark længere. Forsøg og produktion giver viden pr. variabel (g.viden),
//   og maskinpanelerne viser den ved hver skyder (Lab.vidPaint) og som forventet smag for hele batchen. Spilleren vælger selv; intet styres automatisk.
//   Viden-API: Lab.vidLvl(k) 0-3, Lab.vidStars(k), Lab.vidHTML(k, x), Lab.vidPaint(rod, læsere), Lab.forecastHTML(værdier, typ), Lab.viden().
// Data i spillets gem: g.lab = { journal: [], win: {}, run: null, n: 0 }, g.viden = { [variabel]: { n, lo, hi, punkter: [{ x, akser, k, w }] } }, g.lab3 = migreringsmarkør (+ arkiv over gamle specifikationer)
var Lab = (function () {
  'use strict';
  var C = null;   // ctx fra game.js
  var VARS = {
    ferH: { navn: 'Gæringstid', enhed: 't', lo: 48, hi: 336, step: 1, def: 72, typ: 'whisky', ikon: '🫧' },
    gStart: { navn: 'Starttemperatur, gæring', enhed: '°C', lo: 16, hi: 26, step: 1, def: 19, typ: 'whisky', ikon: '🌡️' },   // F3
    stamme: { navn: 'Gærstamme', enhed: '0 destilleri, 1 frugtig, 2 ren', lo: 0, hi: 2, step: 1, def: 0, typ: 'whisky', ikon: '🧫' },   // F3
    mashT: { navn: 'Mæsketemperatur', enhed: '°C', lo: 60, hi: 70, step: 0.5, def: 64, typ: 'whisky', ikon: '🥣' },
    urt: { navn: 'Urttype', enhed: '0 klar, 1 uklar, 2 hel', lo: 0, hi: 2, step: 1, def: 0, typ: 'whisky', ikon: '🌾' },   // F3-B8
    s2: { navn: 'Slut på snittet', enhed: '%', lo: 58, hi: 68, step: 0.5, def: 63, typ: 'whisky', ikon: '✂️', hint: 'højt tal = du stopper hjertet tidligt = smalt snit' },   // LABFX B5
    ppm: { navn: 'Tørv', enhed: 'ppm', lo: 0, hi: 80, step: 5, def: 0, typ: 'whisky', ikon: '🔥' },   // F3-hook
    roegH: { navn: 'Røgtid, koldrøg', enhed: 't', lo: 12, hi: 48, step: 2, def: 0, typ: 'whisky', ikon: '🌳' },   // F3-hook: def 0 = ingen røg
    dunder: { navn: 'Dunder, rom', enhed: '%', lo: 0, hi: 5, step: 0.5, def: 0, typ: 'rom', ikon: '🍌' }
  };
  var LOCK = { urt: 'l22', stamme: 'l23', ppm: 'l24', roegH: 'l24' };   // variabler, der først kan vælges, når lektionen er taget
  var NAMES = { urt: ['klar', 'uklar', 'hel grød'], stamme: ['destillerigær', 'frugtig gær', 'ren gær'] };
  function lessonLocked(k) { return !!(LOCK[k] && C && C.isDone && !C.isDone(LOCK[k])); }
  function needLocked(k) { var V = VARS[k]; return !!(V && V.need && !V.need()); }   // F4: kræver fx et ejet anlæg
  function locked(k) { return lessonLocked(k) || needLocked(k); }
  function lockTxt(k) { return lessonLocked(k) ? '🔒 Lektion: ' + esc(C.lt(LOCK[k])) : '🔒 Kræver ' + esc(VARS[k].needTxt || 'et anlæg'); }
  function valTxt(k, x) { var V = VARS[k]; return NAMES[k] ? (NAMES[k][Math.round(x)] != null ? NAMES[k][Math.round(x)] : x) : (fm(x, V.step < 1 ? 1 : 0).replace(',0', '') + ' ' + V.enhed); }
  var KEYS = ['ferH', 'gStart', 'stamme', 'mashT', 'urt', 's2', 'dunder', 'ppm', 'roegH'];   // F3: gStart og stamme
  var METRICS = { q: 'Kvalitet (forventet efter 3 år)', F: 'Frugt', S: 'Sødme', KR: 'Krydderi', R: 'Røg', K: 'Korn', M: 'Mundfølelse', fej: 'Fejl i alt', yld: 'Udbytte' };   // 2.2: alle seks smagsakser
  var MET_K = { q: ['⭐', 'Kvalitet'], F: ['🍎', 'Frugt'], S: ['🍯', 'Sødme'], KR: ['🌶️', 'Krydderi'], R: ['🔥', 'Røg'], K: ['🌾', 'Korn'], M: ['🧈', 'Mundfølelse'], fej: ['⚠️', 'Fejl'], yld: ['💧', 'Udbytte'] };
  var AXN = { F: ['frugt', 'frugten'], S: ['sødme', 'sødmen'], KR: ['krydderi', 'krydderiet'], R: ['røg', 'røgen'], K: ['korn', 'kornet'], M: ['mundfølelse', 'mundfølelsen'] };
  var FEJLN = { SV: 'svovl', FU: 'fusel', SK: 'skarp', SU: 'sur', TR: 'træet', BR: 'brændt', UK: 'uklar' };
  // ui.touch: hvad spilleren selv har valgt (Kobbis trin), ui.note: Kobbi-tekst fra openWith, ui.kgNext: forklaringer, der er læst
  var ui = { tab: 'forsoeg', v: 'ferH', n: 3, lo: null, hi: null, met: 'q', touch: {}, note: null, kgNext: {}, kgForce: false, kgSug: false, kgKey: null };
  var timer = null;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function fm(x, d) { return (+x).toFixed(d == null ? 2 : d).replace('.', ','); }
  function st() {
    var g = C.G();
    vmig(g);
    if (!g.lab) g.lab = { journal: [], win: {}, run: null, n: 0 };
    var l = g.lab; l.journal = l.journal || []; l.win = l.win || {}; l.n = l.n || 0;
    return l;
  }
  // Registrér en forsøgsvariabel fra en anden fil. def: { navn, enhed, lo, hi, step, def, typ: 'whisky'|'rom', ikon,
  //   lock?: lektions-id, names?: ['tekst for 0', ...], mod?: function (opskrift, vaerdi, forsoegsVariabel) som sætter værdien ind i forsøgets opskrift (Profile.newMake),
//   canRun?: function (x) -> kan produktionen køre værdien (ellers kan fundet ikke gemmes), canTxt?: function (x) -> HTML-forklaring, runTxt?: function () -> ekstra tekst i trin 4,
//   hint?: kort forklaring af skalaen }
  function addVar(key, d) {
    if (!key || !d || VARS[key]) return false;
    VARS[key] = { navn: d.navn || key, enhed: d.enhed || '', lo: d.lo, hi: d.hi, step: d.step || 1, def: d.def != null ? d.def : d.lo, typ: d.typ || 'whisky', ikon: d.ikon || '🔬', mod: d.mod || null, need: d.need || null, needTxt: d.needTxt || '', canRun: d.canRun || null, canTxt: d.canTxt || null, runTxt: d.runTxt || null, hint: d.hint || '' };
    if (d.lock) LOCK[key] = d.lock;
    if (d.names) NAMES[key] = d.names;
    KEYS.push(key);
    return true;
  }
  function init(ctx) { C = ctx; if (!timer) { timer = setInterval(tick, 1000); if (window.Hooks) { Hooks.on('batchDone', vidBatch); Hooks.on('caskTapped', function (d) { try { if (d && d.cask && d.cask.content === 'whisky') seeFad(d.cask.type, d.age != null ? d.age : 3, d.cask.no || d.cask.id); } catch (e) { /* kun visning */ } }); } } }

  // ---------- 2.2 LAB3: viden pr. variabel (g.viden) ----------
  // g.viden[k] = { n: samlet vægt, lo/hi: laveste/højeste målte værdi, xs: forskellige målte værdier, punkter: [{ x, akser: {F,S,KR,R,K,M}, k: 'lab'|'prod'|'spec', w }] }
  // Et forsøg i laboratoriet giver et punkt pr. prøve, en rigtig aftapning fra spirit safe/romkar-kæden giver ét punkt pr. variabel, den kørte med.
  var VID_W = { lab: 1, prod: 0.34, spec: 1 };   // ØK: vægt pr. punkt (en produktionsbatch lærer mindre end en ren prøve, fordi alt andet også varierer)
  var VID_MAX = 40;                              // ØK: højst 40 punkter pr. variabel (de ældste produktionspunkter ryger først; n, lo og hi huskes)
  var VID_N = [0, 0, 3, 6];                      // ØK: samlet vægt for ★★ og ★★★. ØK 2.2 F22-OK9: ★★★ 8 -> 6 (to almindelige 3-trinsforsøg)
  var VID_ND = [0, 0, 3, 3];                     // ØK 2.2 F22-OK9: antal forskellige målte værdier for ★★ og ★★★ (★★★ før 4: et gentaget 3-trinsforsøg måler altid de samme 3 værdier, så ★★★ kom aldrig af gentagelser, selv om kortet lover det)
  var VID_SPAN = [0, 0, 0.4, 0.6];               // ØK: hvor stor en del af skalaen der skal være målt for ★★ og ★★★
  var VID_BAND = [1.6, 1.1, 0.6, 0.25];          // ØK: usikkerhedsbånd (smagspoint) pr. vidensniveau
  var VID_UD = 1.6;                              // ØK: båndet bliver 1,6× bredere uden for det målte område
  var VID_TXT = ['ukendt', 'groft gæt', 'godt bud', 'sikker'];
  function vroot(g) { g = g || C.G(); if (!g.viden || typeof g.viden !== 'object') g.viden = {}; return g.viden; }
  function vxk(x) { return (+x).toFixed(2); }
  // 2.2 N10c: lab-færdighederne (x1-x3 i game.js SKILLS). Laves altid via C.skill, så lab.js virker uden dem.
  var LAB_RASK = 0.75;   // ØK: Rutineret laborant: et forsøg tager 75 % af tiden
  var VID_SKARP = 1.5;   // ØK: Skarp gane: en lab-prøve tæller 1,5 i din viden
  function sk(id) { try { return !!(C && C.skill && C.skill(id)); } catch (e) { return false; } }
  function glasX() { return sk('x2') ? 1 : 0; }   // Flere prøveglas: +1 gratis glas
  function vW(kind) { return (VID_W[kind] || 1) * (kind === 'lab' && sk('x3') ? VID_SKARP : 1); }
  function vpush(k, x, akser, kind, g) {
    if (!VARS[k] || x == null || isNaN(+x) || !akser) return;
    var vd = vroot(g), e = vd[k] || (vd[k] = { n: 0, lo: null, hi: null, xs: [], punkter: [] }), a = {};
    AX6.forEach(function (q) { if (akser[q] != null && !isNaN(+akser[q])) a[q] = Math.round(+akser[q] * 100) / 100; });
    x = +x;
    e.punkter.push({ x: x, akser: a, k: kind, w: vW(kind) });
    e.n = Math.round(((e.n || 0) + vW(kind)) * 100) / 100;
    e.lo = e.lo == null ? x : Math.min(e.lo, x); e.hi = e.hi == null ? x : Math.max(e.hi, x);
    e.xs = e.xs || []; if (e.xs.indexOf(vxk(x)) < 0 && e.xs.length < 30) e.xs.push(vxk(x));
    while (e.punkter.length > VID_MAX) { var i = -1, j; for (j = 0; j < e.punkter.length; j++) if (e.punkter[j].k === 'prod') { i = j; break; } e.punkter.splice(i < 0 ? 0 : i, 1); }
  }
  // Modellens akser for opskriften med k = x (alt andet på standard). Bruges til migrering og pilene ved skyderne.
  function modelAx(k, x) { try { return Profile.newMake(opskrift(k, x)).ax; } catch (e) { return null; } }
  // Gamle gem (specifikationer og journal) bliver til viden én gang. Intet går tabt: specifikationerne arkiveres i g.lab3.specs.
  function vmig(g) {
    if (!g || g.lab3) return;
    var l = g.lab || null, ark = [];
    try {
      if (l && Array.isArray(l.journal)) l.journal.forEach(function (p) { if (p && VARS[p.v] && p.x != null) vpush(p.v, p.x, p, 'lab', g); });
      if (l && Array.isArray(l.specs)) l.specs.forEach(function (sp) {
        var set = {};   // samme værdi i flere versioner tæller kun én gang
        (sp.versions || []).forEach(function (ver) {
          var rec = ver.rec || {}, vin = ver.vinduer || {};
          Object.keys(rec).forEach(function (k) {
            if (!VARS[k] || rec[k] == null) return;
            var xs = [rec[k]].concat(Array.isArray(vin[k]) ? vin[k] : []);
            xs.filter(function (x, i) { return xs.indexOf(x) === i && !set[k + '|' + x]; }).forEach(function (x) { set[k + '|' + x] = 1; var a = modelAx(k, x); if (a) vpush(k, x, a, 'spec', g); });
          });
        });
        ark.push(clone(sp));
      });
    } catch (e) { /* migreringen må aldrig stoppe spillet */ }
    g.lab3 = { v: 1, t: Date.now(), specs: ark };
    if (l) { delete l.specs; delete l.active; delete l.val; delete l.fund; }
  }
  // Værdien af variabel k i en batchs opskrift (game.js' rec), eller null hvis batchen ikke kørte med den
  var STR = { urt: ['klar', 'uklar', 'hel'], stamme: ['destilleri', 'frugtig', 'ren'], hast: ['langsom', 'normal', 'hurtig'], deph: ['kold', 'mellem', 'varm'] };
  function recVal(k, r) {
    var hy = r.anlaeg === 'hybrid', v;
    if (r.rum) return k === 'dunder' && r.dunder != null ? +r.dunder : null;
    if (k === 'dunder') return null;
    if (k === 'plader' || k === 'deph') { if (!hy || !r.hyb) return null; v = r.hyb[k]; }
    else if (k === 's2' || k === 'hast') { if (hy) return null; v = r[k]; }
    else if (k === 'roegH') { if (r.roegF == null) return null; v = r.roegH; }
    else v = r[k];
    if (v == null) return null;
    if (typeof v === 'string') { var i = (STR[k] || []).indexOf(v); return i < 0 ? null : i; }
    return isNaN(+v) ? null : +v;
  }
  // Hook batchDone: en færdig new make eller rom (aftapningen fra spirit safe) giver ét punkt pr. variabel, den er kørt med
  function vidBatch(d) {
    try {
      var b = d && d.batch, o = d && d.out, r = (b && b.rec) || (o && o.rec);
      if (!C || !b || !r || !b.prof || !b.prof.ax || (window.DA && DA.inLesson)) return;
      if (o && o.t && ['newmake', 'rum'].indexOf(o.t) < 0) return;
      var typ = r.rum ? 'rom' : 'whisky', ny = [];
      KEYS.forEach(function (k) {
        if (VARS[k].typ !== typ || lessonLocked(k)) return;
        var x = recVal(k, r); if (x == null) return;
        var f = vidLvl(k); vpush(k, x, b.prof.ax, 'prod'); if (vidLvl(k) > f) ny.push(k);
      });
      var nyL = []; try { nyL = laertSync().filter(function (id) { return !laertOf(id).fad; }); } catch (e) { nyL = []; }
      if (!d.quiet) {
        if (nyL.length) laertToast(nyL);
        else if (ny.length) C.toast('📚 Batchen lærte dig mere: ' + ny.map(function (k) { return lcN(VARS[k]) + ' ' + vidStars(k); }).join(', ') + '.');
      }
    } catch (e) { /* viden er kun til visning */ }
  }
  function vidOf(k) { return C ? vroot()[k] || null : null; }
  function nVals(k) { var V = VARS[k]; return Math.round((V.hi - V.lo) / V.step) + 1; }
  // Vidensniveau 0-3: 0 = ukendt (højst én målt værdi), 1 = groft gæt, 2 = godt bud, 3 = sikker
  function vidLvl(k) {
    var e = vidOf(k), V = VARS[k]; if (!e || !V || !e.punkter || !e.punkter.length) return 0;
    var nd = (e.xs || []).length; if (nd < 2) return 0;
    var span = (e.hi - e.lo) / ((V.hi - V.lo) || 1), nv = nVals(k);
    if (e.n >= VID_N[3] && nd >= Math.min(VID_ND[3], nv) && span >= VID_SPAN[3]) return 3;   // ØK 2.2 F22-OK9
    if (e.n >= VID_N[2] && nd >= Math.min(VID_ND[2], nv) && span >= VID_SPAN[2]) return 2;
    return 1;
  }
  // F22-REST: navnet i løbende tekst ("Dunder, rom" → "dunder", "Plader i kolonnen (hybrid)" → "plader i kolonnen")
  function lcN(V) { return String(V.navn).toLowerCase().replace(/,.*$/, '').replace(/ \(.*\)$/, ''); }
  function vidStars(k) { var n = vidLvl(k); return '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n); }
  // Modellens forskel (pr. akse) mellem k = x og standardværdien. Gemmes, så skyderne kan tegnes om ved hver bevægelse.
  var effC = {}, effN = 0;
  function effekt(k, x) {
    var ck = k + '|' + vxk(x); if (effC[ck]) return effC[ck];
    if (++effN > 300) { effC = {}; effN = 0; }
    var a = modelAx(k, x), b = modelAx(k, VARS[k].def), d = {};
    AX6.forEach(function (q) { d[q] = a && b ? (a[q] || 0) - (b[q] || 0) : 0; });
    return (effC[ck] = d);
  }
  function grad(d) { var m = Math.abs(d); return m >= 2 ? 'meget ' : m >= 1 ? '' : 'lidt '; }
  function retTxt(d, lvl) {
    var ax = AX6.filter(function (q) { return Math.abs(d[q]) >= 0.3; }).sort(function (a, b) { return Math.abs(d[b]) - Math.abs(d[a]); }).slice(0, lvl >= 2 ? 2 : 1);   // ØK: 0,3 smagspoint = en mærkbar forskel
    if (!ax.length) return 'næsten som standard';
    return ax.map(function (q) { return (lvl >= 2 ? grad(d[q]) : '') + (d[q] > 0 ? 'mere ' : 'mindre ') + AXN[q][0]; }).join(', ');
  }
  function ude(k, x) { var e = vidOf(k); return !e || x < e.lo - 1e-9 || x > e.hi + 1e-9; }
  function band(k, x, l) { return VID_BAND[l] * (ude(k, x) ? VID_UD : 1); }
  // Lille pil-linje til en skyder: stjerner, retning og (fra ★★) to bjælker med usikkerhedsbånd. Niveau 0: knap til laboratoriet.
  function vidHTML(k, x) {
    if (!C || !VARS[k]) return '';
    var l = vidLvl(k), e = vidOf(k), V = VARS[k], lab = !C.owns || C.owns();
    if (!l) {
      var kun = e && e.xs && e.xs.length === 1 ? 'Du kender kun smagen ved ' + esc(lvTxt(k, e.lo)) + '. ' : '';
      if (!lab && !kun) return '';
      return '<div class="vid vid0" data-vid="' + k + '"><span class="vid-st" title="Din viden: ukendt">☆☆☆</span><span class="vid-tx">' + kun + (lab ? '<button type="button" class="vid-lab" data-vid-lab="' + k + '">? Undersøg i laboratoriet</button>' : 'Byg et laboratorium for at undersøge det.') + '</span></div>';
    }
    var d = effekt(k, x), b = band(k, x, l), u = ude(k, x);
    var h = '<div class="vid vid' + l + '" data-vid="' + k + '"><span class="vid-st" title="Din viden om ' + esc(lcN(V)) + ': ' + VID_TXT[l] + '">' + vidStars(k) + '</span><span class="vid-tx">→ ' + (l === 1 ? 'måske ' : '') + retTxt(d, l) + (l === 1 ? ' (groft gæt)' : '') + (u ? ' <i>(uden for det, du har målt)</i>' : '') + '</span>';
    if (l >= 2) {
      var ax = AX6.slice().sort(function (p, q) { return Math.abs(d[q]) - Math.abs(d[p]); }).slice(0, 2), S = 3;   // ØK: bjælken viser ±3 smagspoint fra standard
      h += '<span class="vid-bars">' + ax.map(function (q) {
        var pc = function (z) { return Math.max(0, Math.min(100, 50 + 50 * z / S)); }, lo = pc(d[q] - b), hi = pc(d[q] + b);
        return '<span class="vid-bar" title="' + MET_K[q][1] + ' ' + (d[q] >= 0 ? '+' : '') + fm(d[q], 1) + ' ±' + fm(b, 1) + ' i forhold til standard"><i class="vid-ic">' + MET_K[q][0] + '</i><span class="vid-tr"><span class="vid-0"></span><span class="vid-bd" style="left:' + lo.toFixed(1) + '%;width:' + Math.max(2, hi - lo).toFixed(1) + '%"></span><span class="vid-pt" style="left:' + pc(d[q]).toFixed(1) + '%"></span></span></span>';
      }).join('') + '</span>';
    }
    return h + '</div>';
  }
  // Forventet smag for hele batchen ud fra det, spilleren ved. vals = { variabel: værdi } fra panelet. Ukendte variabler står på standard og gør båndet bredere.
  var REL_U = [0, 0.6, 0.3, 0.1];   // ØK: hvor stor en del af en variabels effekt der er usikker pr. vidensniveau
  function opskriftR(r, typ) {
    if (typ === 'rom') return { type: 'rom', rom: { dunder: r.dunder || 0, lang: false }, anlaeg: 'pot' };
    var me = C.mashEq ? C.mashEq() : {};
    var o = { type: 'whisky', maeskT: r.mashT, urt: ['klar', 'uklar', 'hel'][r.urt] || 'klar', skivemoelle: !!me.skive, dampkappe: !!me.damp, toerv: r.ppm || 0, roeg: r.roegH > 0 ? { h: r.roegH, fugtig: false, temp: 30 } : null, gaer: { t: r.ferH, start: r.gStart, stamme: ['destilleri', 'frugtig', 'ren'][r.stamme] || 'destilleri', koele: C.koele ? C.koele() : null }, s1: 72, s2: r.s2 };
    return o;
  }
  function forecastHTML(vals, typ) {
    if (!C || !window.Profile || !window.Wheel) return '';
    typ = typ || 'whisky'; vals = vals || {};
    var r = {}, r0 = {}, ukendt = [], bnd = { F: 0.2, S: 0.2, KR: 0.2, R: 0.2, K: 0.2, M: 0.2 };   // ØK: grundusikkerhed 0,2 pr. akse
    KEYS.forEach(function (k) { if (VARS[k].typ === typ) r[k] = r0[k] = VARS[k].def; });
    Object.keys(vals).forEach(function (k) {
      if (!VARS[k] || VARS[k].typ !== typ || vals[k] == null || isNaN(+vals[k])) return;
      var x = +vals[k], l = vidLvl(k);
      if (Math.abs(x - VARS[k].def) < 1e-9) return;
      if (!l) { ukendt.push(k); AX6.forEach(function (q) { bnd[q] += 0.5 * sens(k, q); }); return; }   // ØK: en ukendt variabels halve spænd lægges til båndet
      r[k] = x; var d = effekt(k, x);
      AX6.forEach(function (q) { bnd[q] += REL_U[l] * Math.abs(d[q]) * (ude(k, x) ? VID_UD : 1); });
    });
    var mod = function (o, rr) { KEYS.forEach(function (k) { if (VARS[k].mod && VARS[k].typ === typ) VARS[k].mod(o, rr[k], null); }); return o; };
    var p, p0;
    try { p = Profile.newMake(mod(opskriftR(r, typ), r)); p0 = Profile.newMake(mod(opskriftR(r0, typ), r0)); } catch (e) { return ''; }
    var top = AX6.slice().sort(function (a, b) { return (p.ax[b] || 0) - (p.ax[a] || 0); }).slice(0, 3);
    return '<div class="vid-fc"><div class="vid-fw" title="F = frugt, S = sødme, Kr = krydderi, R = røg, K = korn, M = mundfølelse">' + Wheel.raw({ ax: p.ax, farve: 1 }, { size: 'small', labels: 'letters', ghost: { ax: p0.ax } }) + '</div><div class="vid-fi" title="Forventet smag for hele batchen ud fra din viden. Stiplet i hjulet = standardopskriften. ± er usikkerheden.">' +
      '<span class="vid-chips"><b>Forventet smag</b>' + top.map(function (q) { return '<span class="vid-chip">' + MET_K[q][0] + ' ' + fm(p.ax[q] || 0, 1) + ' <small>±' + fm(bnd[q], 1) + '</small></span>'; }).join('') + '</span>' +
      (ukendt.length ? '<small class="vid-uk">Ikke regnet med endnu (undersøg i 🔬): ' + ukendt.map(function (k) { return esc(lcN(VARS[k])); }).join(', ') + '</small>' : '') + '</div></div>';
  }
  // Lært-rækkerne kan også låses op af videnspunkter (laboratoriet og gamle specifikationer, ikke produktionen, hvor alt andet også varierer)
  function seenViden(r) {
    var e = vidOf(r.v); if (!e || !e.punkter) return null;
    var g = {}; e.punkter.forEach(function (p) { if (p.k === 'prod' || p.akser[r.ax] == null) return; var b = g[vxk(p.x)] || (g[vxk(p.x)] = { x: p.x, s: 0, c: 0 }); b.s += p.akser[r.ax]; b.c++; });
    var lv = Object.keys(g).map(function (x) { return { x: g[x].x, y: g[x].s / g[x].c }; }).sort(function (a, b) { return a.x - b.x; });
    if (lv.length < 2) return null;
    var a = lv[0], b = lv[lv.length - 1], d;
    if (r.ret === 'midt') { var m1 = lv.filter(function (z) { return z.x === 1; })[0], o = lv.filter(function (z) { return z.x !== 1; }).sort(function (p, q) { return p.y - q.y; })[0]; if (!m1 || !o) return null; a = o; b = m1; d = m1.y - o.y; }
    else d = r.ret > 0 ? b.y - a.y : a.y - b.y;
    return d >= r.min ? 'Din viden: ' + lvTxt(r.v, a.x) + ' → ' + lvTxt(r.v, b.x) + ' gav ' + MET_K[r.ax][0] + ' ' + fm(a.y, 1) + ' → ' + fm(b.y, 1) : null;
  }
  function vidAll() { var o = {}; if (C) KEYS.forEach(function (k) { o[k] = { lvl: vidLvl(k), txt: VID_TXT[vidLvl(k)], n: (vidOf(k) || {}).n || 0 }; }); return o; }
  // Lab.vidPaint(rod, læsere, fc): tegner viden ved maskinens skydere. læsere = [{ k: variabel, at: element, x: værdi }]: en .vid-linje sættes lige efter elementet.
  //   fc = { at: element, typ: 'whisky'|'rom', vals: { variabel: værdi } } (valgfri): forventet smag sættes efter elementet. Alt andet .vid i roden fjernes.
  //   Knappen "? Undersøg i laboratoriet" åbner laboratoriet med et forsøg på variablen (spilleren starter det selv).
  function vidPut(root, at, cls, key, html, keep) {
    var sel = '.' + cls + (key ? '[data-vid="' + key + '"]' : ''), old = root.querySelector(sel);
    if (!html) return;
    if (old && old._vh === html && old.previousElementSibling === at) { keep.push(old); return; }
    var t = document.createElement('div'); t.innerHTML = html; var el = t.firstElementChild; if (!el) return;
    el._vh = html; if (old) old.remove(); at.insertAdjacentElement('afterend', el); keep.push(el);
  }
  function vidPaint(root, rs, fc) {
    if (!C || !root) return;
    var keep = [];
    (rs || []).forEach(function (r) {
      if (!r || !r.at || !r.at.isConnected || !VARS[r.k] || r.x == null || isNaN(+r.x) || locked(r.k)) return;
      vidPut(root, r.at, 'vid', r.k, vidHTML(r.k, +r.x), keep);
    });
    if (fc && fc.at && fc.at.isConnected) vidPut(root, fc.at, 'vid-fc', null, forecastHTML(fc.vals, fc.typ), keep);
    Array.prototype.forEach.call(root.querySelectorAll('.vid, .vid-fc'), function (e) { if (keep.indexOf(e) < 0) e.remove(); });
    if (!root._vidB) {
      root._vidB = 1;
      root.addEventListener('click', function (ev) {
        var b = ev.target && ev.target.closest && ev.target.closest('[data-vid-lab]'); if (!b) return;
        ev.preventDefault(); ev.stopPropagation();
        var k = b.getAttribute('data-vid-lab'); if (!VARS[k]) return;
        if (C.closeModal) C.closeModal();
        openWith({ param: k, akse: topAxes(k)[0] || 'q', note: 'Du ved endnu ikke, hvad ' + lcN(VARS[k]) + ' gør ved smagen. Kobbi har sat et forsøg op med 3 niveauer. Tryk START FORSØG, når du er klar.' });
      }, true);
    }
  }

  // ---------- forsøg ----------
  function levelsOf(v, n, lo, hi) {
    var V = VARS[v], r = [], i, x;
    for (i = 0; i < n; i++) { x = lo + (hi - lo) * i / (n - 1); x = Math.round(x / V.step) * V.step; r.push(+x.toFixed(2)); }
    return r.filter(function (x, i) { return r.indexOf(x) === i; });
  }
  function baseRec(v, x) {
    var V = VARS[v], r = {};
    KEYS.forEach(function (k2) { if (VARS[k2].typ === V.typ) r[k2] = VARS[k2].def; });
    r[v] = x; return r;
  }
  function opskrift(v, x) {
    var r = baseRec(v, x), o = opskriftR(r, VARS[v].typ);
    KEYS.forEach(function (k) { if (VARS[k].mod && VARS[k].typ === VARS[v].typ) VARS[k].mod(o, r[k], v); });   // addVar: variabler fra andre filer ændrer opskriften her
    return o;
  }
  function measureLevel(v, x, seed) {
    var stars = C.labStars(), p = Profile.newMake(opskrift(v, x));
    var m = Profile.noise(p, 0.3 * (1 - 0.15 * stars), seed);
    var yn = Profile.measure(p, seed + 1, stars).yld / (p.yld || 1);   // udbyttets målestøj
    m.base = JSON.parse(JSON.stringify({ ax: m.ax, flt: m.flt, src: m.src })); m.log = [];   // støjen skal med i modningens udgangspunkt (som i game.js reBase)
    var proj = Profile.bottle(Profile.matureSegments(m, { type: 'bourbon', V: 200, C: 1 }, [{ lager: 'normal', aar: 3 }]), { styrke: 46, koelefilter: false });
    var q = Profile.quality(proj, { qCap: C.qCap() }).q, fej = 0;
    Profile.FLT.forEach(function (f) { fej += m.flt[f]; });
    // udbyttet er målt med lidt støj (modellen kender kun et grundudbytte)
    var yld = (m.yld != null ? m.yld : 1) * yn * (v === 'mashT' && C.mashY ? C.mashY(x) : 1);
    if (v === 'mashT') q *= mashQY(x);   // 2.2 FX7 (F22-SLUT C24): kvaliteten regner alkoholudbyttet med, så den passer med skiltet "MÆSK 62-68 °C"
    return { F: m.ax.F, K: m.ax.K, M: m.ax.M, S: m.ax.S, KR: m.ax.KR, R: m.ax.R, fej: fej, yld: yld, q: q };   // 2.2: alle seks akser, så smagshjulet kan tegnes pr. prøve
  }
  // 2.2 FX7 (C24): mæsk ved ca. 63-67 °C giver mest gærbart sukker og dermed mest sprit. Varmere mæsk giver
  //   mindre alkohol (FX9: dextrinerne destilleres ikke over), og over ca. 68 °C begynder enzymerne at tage skade. Uden denne vægt vandt 70 °C på "kvalitet" (kun smagen).
  function mashQY(x) { return x >= 63 && x <= 67 ? 1 - 0.015 * Math.abs(x - 65) : x < 63 ? 0.97 - 0.035 * (63 - x) : 0.97 - 0.09 * (x - 67); }   // ØK: 63-67 °C bedst (65 = 1), 67,5 °C = 0,925, 70 °C = 0,70, 60 °C = 0,865
  function runCost(v, n) { return Math.max(2, Math.ceil(0.2 * ((VARS[v].typ === 'rom' ? C.price('melasse') : C.price('malt')) + 4))) * n; }
  // 2.2 LAB3b (ejeren 24/11): et forsøg tager ca. 3 minutter og kører videre, når panelet er lukket (sluttidspunktet gemmes i g.lab.run.end).
  //   Det allerførste forsøg (Kobbi-guiden og missionen lab1) er kort, så en ny spiller ikke sidder fast.
  var LAB_SEK = 180;   // ØK: et forsøg tager 3 minutter
  var LAB_SEK1 = 20;   // ØK: det første forsøg nogensinde tager 20 sekunder
  function runSecs() { var l = st(); return l.journal.length || l.run ? Math.round(LAB_SEK * (sk('x1') ? LAB_RASK : 1)) : LAB_SEK1; }
  function glasCost(v, lv) { return runCost(v, Math.max(1, lv.length - glasX())); }   // det gratis glas koster ikke råvarer
  function tidTxt(s) { s = Math.max(0, Math.ceil(s)); return s < 60 ? s + ' sek.' : Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2) + ' min.'; }
  function tidKort(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function leftOf(r) { return Math.max(0, Math.ceil((r.end - C.now()) / 1000)); }
  function startRun() {
    var l = st(); if (l.run) return;
    var V = VARS[ui.v], lo = ui.lo != null ? ui.lo : V.lo, hi = ui.hi != null ? ui.hi : V.hi;
    var lv = levelsOf(ui.v, ui.n + glasX(), lo, hi); if (lv.length < 3) { C.toast('Vælg et bredere område, så der er mindst 3 forskellige niveauer.'); return; }
    var cost = glasCost(ui.v, lv);
    if (C.coins() < cost) { C.toast('Du mangler mønter til råvarerne.'); return; }
    C.spend(cost);
    var secs = runSecs();
    l.n++;
    l.run = { v: ui.v, met: ui.met, lv: lv, seeds: lv.map(function () { return Math.floor(Math.random() * 2147483647); }), start: C.now(), end: C.now() + secs * 1000, cost: cost, n: l.n };
    if (!kgOn()) C.toast('🔬 Forsøget er i gang (' + tidTxt(secs) + '). Du kan godt lukke: 🔬 nederst på skærmen tæller ned.');
    C.sound('buy'); C.save(); render();
  }
  function finishRun() {
    var l = st(), r = l.run; if (!r) return;
    try {
      if (!VARS[r.v] || !Array.isArray(r.lv) || !Array.isArray(r.seeds) || r.lv.length < 1) throw new Error('korrupt forsøg');
      finishRun2(l, r);
    } catch (e) { l.run = null; C.toast('Et forsøg kunne ikke læses og blev ryddet. Du kan starte et nyt.'); C.save(); }
  }
  function xpTilladt(l) {   // forsøg giver kun XP de første 3 gange pr. spildag
    var d = new Date().toDateString(), x = l.xpDag && l.xpDag.d === d ? l.xpDag : (l.xpDag = { d: d, n: 0 });
    if (x.n >= 3) return false; x.n++; return true;
  }
  function finishRun2(l, r) {
    r.lv.forEach(function (x, i) {
      var m = measureLevel(r.v, x, r.seeds[i]);
      l.journal.push({ v: r.v, x: x, n: r.n, F: m.F, K: m.K, M: m.M, S: m.S, KR: m.KR, R: m.R, fej: m.fej, yld: m.yld, q: m.q });
      vpush(r.v, x, m, 'lab');   // LAB3: hver prøve er et videnspunkt
    });
    l.last = { n: r.n, v: r.v, met: r.met || 'q', saved: false, seen: false, t: C.now() };   // LAB3b: seen = resultatet er åbnet (chippen viser "Klar!" indtil da)   // 2.2: forsøgets fund vises, til det er gemt eller et nyt forsøg starter
    var nyL = []; try { nyL = laertSync().filter(function (id) { return !laertOf(id).fad; }); } catch (e) { nyL = []; }   // LABFX B8
    l.nyLaert = { n: r.n, ids: nyL };
    if (nyL.length) { C.addXP(2 * nyL.length); if (modalOpen() && ui.tab === 'forsoeg') setTimeout(function () { laertToast(nyL); }, 1600); }   // LAB3b: med lukket panel venter sammenhængen på resultatkortet (ingen spoiler, og "færdig"-toasten bliver stående)   // ØK: balanceres i fase 8 (+2 XP pr. ny sammenhæng)
    if (modalOpen()) { ui.v = r.v; ui.met = r.met || ui.met; }
    l.run = null; if (xpTilladt(l)) C.addXP(5); C.sound('ok');
    if (!(modalOpen() && ui.tab === 'forsoeg')) C.toast('🔬 Forsøg #' + r.n + ' er færdigt! Kobbi er klar til at smage. Tryk på 🔬 Klar! nederst.');
    C.save();
  }
  function tick() {
    try { tick2(); } catch (e) { try { st().run = null; C.toast('Laboratoriet blev nulstillet efter en fejl.'); } catch (e2) { /* intet */ } }
  }
  function tick2() {
    if (!C) return;
    var l = st();
    if (l.run && C.now() >= l.run.end) { finishRun(); if (modalOpen()) render(); }
    if (modalOpen()) live();   // 2.2: kun fremdriften tegnes om hvert sekund (ikke hele vinduet, så skydere og Kobbi står stille)
  }

  // ---------- journal: andengrads mindste kvadrater ----------
  function fitQuad(pts, x0, x1) {
    var xs = pts.map(function (p) { return p[0]; }), mid = (x0 + x1) / 2, half = (x1 - x0) / 2 || 1;
    var distinct = xs.filter(function (x, i) { return xs.indexOf(x) === i; }).length;
    if (distinct < 3) return null;
    var S = [0, 0, 0, 0, 0], T = [0, 0, 0], i, j;
    pts.forEach(function (p) { var u = (p[0] - mid) / half, y = p[1]; for (i = 0; i < 5; i++) S[i] += Math.pow(u, i); for (i = 0; i < 3; i++) T[i] += y * Math.pow(u, i); });
    var A = [[S[0], S[1], S[2], T[0]], [S[1], S[2], S[3], T[1]], [S[2], S[3], S[4], T[2]]], k, f;
    for (i = 0; i < 3; i++) {
      var mx = i; for (k = i + 1; k < 3; k++) if (Math.abs(A[k][i]) > Math.abs(A[mx][i])) mx = k;
      var tmp = A[i]; A[i] = A[mx]; A[mx] = tmp;
      if (Math.abs(A[i][i]) < 1e-12) return null;
      for (k = i + 1; k < 3; k++) { f = A[k][i] / A[i][i]; for (j = i; j < 4; j++) A[k][j] -= f * A[i][j]; }
    }
    var c = [0, 0, 0];
    for (i = 2; i >= 0; i--) { var s = A[i][3]; for (j = i + 1; j < 3; j++) s -= A[i][j] * c[j]; c[i] = s / A[i][i]; }
    return function (x) { var u = (x - mid) / half; return c[0] + c[1] * u + c[2] * u * u; };
  }
  // Teksten om trenden beskriver den samme tilpassede kurve, som grafen tegner (stigende, faldende eller optimum/laveste punkt ved X)
  function trendText(v, met) {
    var V = VARS[v], pts = st().journal.filter(function (p) { return p.v === v && p[met] != null; });
    var f = fitQuad(pts.map(function (p) { return [p.x, p[met]]; }), V.lo, V.hi);
    var nm = METRICS[met].replace(/ \(.*\)/, '').toLowerCase();
    if (!f) return 'Der skal være målinger på mindst 3 forskellige niveauer, før der kan tegnes en trend.';
    var N = 60, ys = [], i, imax = 0, imin = 0;
    for (i = 0; i <= N; i++) { ys.push(f(V.lo + (V.hi - V.lo) * i / N)); if (ys[i] > ys[imax]) imax = i; if (ys[i] < ys[imin]) imin = i; }
    var span = ys[imax] - ys[imin], edge = N * 0.08, at = function (j) { return valTxt(v, V.lo + (V.hi - V.lo) * j / N); };
    if (span < 0.02 * Math.max(1, Math.abs(ys[imax]))) return 'Kurven er næsten flad: ' + nm + ' ændrer sig næsten ikke med ' + lcN(V) + '.';
    var inner = function (j) { return j > edge && j < N - edge; };
    var xs = pts.map(function (p) { return p.x; }), few = xs.filter(function (x, i) { return xs.indexOf(x) === i; }).length < 4;   // LABFX C4: 3 punkter er et tyndt grundlag
    if (few) {   // LABFX C4: med under 4 niveauer bruges de målte gennemsnit, ikke kurvens toppunkt (som kan ligge mellem to plader eller to gærstammer)
      var ux = xs.filter(function (x, i) { return xs.indexOf(x) === i; }).sort(function (a, b) { return a - b; });
      var my = ux.map(function (x) { var q = pts.filter(function (p) { return p.x === x; }); return q.reduce(function (s0, p) { return s0 + p[met]; }, 0) / q.length; });
      var jx = my.indexOf(Math.max.apply(null, my)), jn = my.indexOf(Math.min.apply(null, my)), gt = ' (gentag forsøget, eller brug flere prøver, for at være sikker).';
      if (jx > 0 && jx < ux.length - 1) return 'Målingerne ser ud til at toppe omkring ' + valTxt(v, ux[jx]) + gt;
      if (jn > 0 && jn < ux.length - 1) return 'Målingerne ser ud til at have deres laveste punkt omkring ' + valTxt(v, ux[jn]) + gt;
      return (my[my.length - 1] > my[0] ? 'Målingerne stiger: jo højere ' + lcN(V) + ', jo mere ' + nm : 'Målingerne falder: jo højere ' + lcN(V) + ', jo mindre ' + nm) + gt;
    }
    if (inner(imax)) return few ? 'Kurven ser ud til at toppe omkring ' + at(imax) + ' (gentag forsøget, eller brug flere prøver, for at være sikker).' : 'Kurven har et optimum ved ca. ' + at(imax) + ': der er ' + nm + ' højest. Både lavere og højere værdier giver mindre.';
    if (inner(imin)) return few ? 'Kurven ser ud til at have sit laveste punkt omkring ' + at(imin) + ' (gentag forsøget, eller brug flere prøver, for at være sikker).' : 'Kurven har sit laveste punkt ved ca. ' + at(imin) + ': der er ' + nm + ' lavest. Både lavere og højere værdier giver mere.';
    return ys[N] > ys[0] ? 'Kurven er stigende: jo højere ' + lcN(V) + ', jo mere ' + nm + '.' : 'Kurven er faldende: jo højere ' + lcN(V) + ', jo mindre ' + nm + '.';
  }
  function graphSVG(v, met, win) {
    var V = VARS[v], pts = st().journal.filter(function (p) { return p.v === v && p[met] != null; }), lastN = st().last ? st().last.n : -1;
    var W = 320, H = 210, ml = 40, mr = 10, mt = 10, mb = 30, pw = W - ml - mr, ph = H - mt - mb;
    var h = '<svg class="lab-graf" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Journal: ' + esc(METRICS[met]) + ' mod ' + esc(V.navn) + '">';
    var ys = pts.map(function (p) { return p[met]; });
    var y0 = ys.length ? Math.min.apply(null, ys) : 0, y1 = ys.length ? Math.max.apply(null, ys) : 1;
    if (y1 - y0 < 0.1) { y0 -= 0.05; y1 += 0.05; } var pad = (y1 - y0) * 0.12; y0 -= pad; y1 += pad;
    var X = function (x) { return ml + pw * (x - V.lo) / (V.hi - V.lo); }, Y = function (y) { return mt + ph * (1 - (y - y0) / (y1 - y0)); };
    var i;
    h += '<rect x="' + ml + '" y="' + mt + '" width="' + pw + '" height="' + ph + '" fill="#fffaf2" stroke="#efdfc6" rx="6"/>';
    if (win) h += '<rect class="lab-vindue" x="' + X(win[0]).toFixed(1) + '" y="' + mt + '" width="' + Math.max(1, X(win[1]) - X(win[0])).toFixed(1) + '" height="' + ph + '" fill="#58cc02" opacity=".18"/>';
    for (i = 0; i <= 4; i++) {
      var xv = V.lo + (V.hi - V.lo) * i / 4, yv = y0 + (y1 - y0) * i / 4;
      if (!NAMES[v] || xv % 1 === 0) h += '<text x="' + X(xv).toFixed(1) + '" y="' + (H - 12) + '" font-size="10" text-anchor="middle" fill="#8a6a4a">' + (NAMES[v] ? esc(NAMES[v][xv] != null ? NAMES[v][xv] : xv) : fm(xv, V.step < 1 ? 1 : 0).replace(',0', '')) + '</text>';
      h += '<text x="' + (ml - 4) + '" y="' + (Y(yv) + 3).toFixed(1) + '" font-size="10" text-anchor="end" fill="#8a6a4a">' + fm(yv, 2) + '</text>';
      h += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(yv).toFixed(1) + '" y2="' + Y(yv).toFixed(1) + '" stroke="#f1e4cf"/>';
    }
    h += '<text x="' + (ml + pw / 2) + '" y="' + (H - 1) + '" font-size="10" text-anchor="middle" fill="#6b4a2c" font-weight="700">' + esc(V.navn) + (NAMES[v] ? '' : ' (' + V.enhed + ')') + '</text>';
    var f = fitQuad(pts.map(function (p) { return [p.x, p[met]]; }), V.lo, V.hi);
    if (f) { var d = ''; for (i = 0; i <= 60; i++) { var x = V.lo + (V.hi - V.lo) * i / 60, y = Math.max(y0, Math.min(y1, f(x))); d += (i ? 'L' : 'M') + X(x).toFixed(1) + ',' + Y(y).toFixed(1); } h += '<path class="lab-trend" d="' + d + '" fill="none" stroke="#8a4a1f" stroke-width="2.5" stroke-linecap="round"/>'; }
    pts.forEach(function (p) { var nu = p.n === lastN; h += '<circle class="lab-punkt' + (nu ? ' nu' : '') + '" cx="' + X(p.x).toFixed(1) + '" cy="' + Y(p[met]).toFixed(1) + '" r="' + (nu ? 5 : 3.6) + '" fill="#e08a4a" stroke="' + (nu ? '#5a2e12' : '#fff') + '" stroke-width="' + (nu ? 1.6 : 1) + '" opacity=".9"/>'; });
    if (!pts.length) h += '<text x="' + (W / 2) + '" y="' + (H / 2) + '" font-size="12" text-anchor="middle" fill="#a08060">Ingen målinger endnu</text>';
    return h + '</svg>';
  }

  // ---------- 2.2 smag, fund og Kobbis forslag ----------
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function lvTxt(k, x) { var t = valTxt(k, x); return NAMES[k] ? t : String(t).replace(/ $/, ''); }
  function lvTxtL(k, x) { return lvTxt(k, x) + (k === 's2' ? (x >= 65 ? ' (smalt snit)' : x <= 61 ? ' (bredt snit)' : '') : ''); }   // LABFX B5
  function metNavn(met) { return MET_K[met] ? MET_K[met][1].toLowerCase() : met; }
  // Hvor meget flytter variablen k målingen key (en akse eller en fejlnote) i modellen (newMake ved laveste, midterste og højeste værdi)?
  function metOf(p, key) {
    if (AXN[key]) return p.ax[key];
    if (key === 'fej') { var s = 0; Profile.FLT.forEach(function (f) { s += p.flt[f]; }); return s; }
    if (FEJLN[key]) return p.flt[key];
    return null;
  }
  // LABFX B1: sens kaldes mange gange (kortene viser "påvirker"), så resultatet gemmes
  var sensC = {};
  function sens(k, key) {
    var ck = k + '|' + key;
    if (!(ck in sensC)) sensC[ck] = sens0(k, key);
    return sensC[ck];
  }
  var AX6 = ['F', 'S', 'KR', 'R', 'K', 'M'];
  // De (højst 2) smagsakser, variablen flytter mest i modellen
  function topAxes(k) { return AX6.map(function (a) { return [a, sens(k, a)]; }).filter(function (x) { return x[1] > 0.25; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 2).map(function (x) { return x[0]; }); }
  function sens0(k, key) {
    var V = VARS[k];
    try {
      var ys = [V.lo, (V.lo + V.hi) / 2, V.hi].map(function (x) { return metOf(Profile.newMake(opskrift(k, Math.round(x / V.step) * V.step)), key); });
      return Math.max.apply(null, ys) - Math.min.apply(null, ys);
    } catch (e) { return 0; }
  }
  // Kobbis faglige førstevalg pr. akse (frugt styres af snittet), hvis variablen kan bruges og faktisk flytter aksen. FX9: sødme følger ikke længere mæsketemperaturen
  var PREF = { whisky: { F: 's2' } };
  function bestVar(key, typ, avoid) {
    var pk = (PREF[typ] || {})[key];
    if (pk && VARS[pk] && pk !== avoid && !locked(pk) && sens(pk, key) > 0.25) return pk;
    var best = null, bs = 0.25;
    KEYS.forEach(function (k) { if (VARS[k].typ !== typ || locked(k) || k === avoid) return; var s = sens(k, key); if (s > bs) { bs = s; best = k; } });
    return best;
  }
  // Seneste whisky eller rom fra spillets "forrige batch"-hukommelse (g.lastProf, samme som smagshjulets spøgelse)
  function latestBatch(typ) {
    var lp = C.G().lastProf || {}, best = null;
    (typ === 'rom' ? ['rum'] : typ === 'whisky' ? ['newmake', 'newmake_p'] : ['newmake', 'newmake_p', 'rum']).forEach(function (k) { var b = lp[k]; if (b && b.ax && (!best || (b.batch || 0) >= (best.b.batch || 0))) best = { k: k, b: b }; });
    return best;
  }
  // Dagens forsøg: Kobbi kigger på den seneste batch. Først en tydelig fejlnote, ellers den svageste smagsakse, som et forsøg kan flytte.
  function dagens() {
    if (!C) return null;
    var lb = latestBatch(), typ = lb && lb.k === 'rum' ? 'rom' : 'whisky', last = st().last, avoid = last ? last.v : null;
    var nm = lb ? 'din seneste ' + (typ === 'rom' ? 'rom' : 'whisky') + (lb.b.batch ? ' (batch #' + lb.b.batch + ')' : '') : '';
    var pv = function (k) { return 'Prøv ' + lcN(VARS[k]) + ' på 3 niveauer'; };
    if (lb) {
      var fe = Object.keys(FEJLN).filter(function (f) { return (lb.b.flt[f] || 0) >= 1; }).sort(function (a, b) { return lb.b.flt[b] - lb.b.flt[a]; })[0];
      if (fe) { var kf = bestVar(fe, typ, avoid) || bestVar(fe, typ); if (kf) return { v: kf, met: 'fej', txt: nm[0].toUpperCase() + nm.slice(1) + ' havde fejlnoten ' + FEJLN[fe] + ' (' + fm(lb.b.flt[fe], 1) + '). ' + pv(kf) + ', og se, hvad der sker med fejlene.' }; }
      var axs = ['F', 'S', 'K', 'M', 'KR'].map(function (a) { return [a, lb.b.ax[a] || 0, bestVar(a, typ, avoid)]; }).filter(function (x) { return x[2]; }).sort(function (a, b) { return a[1] - b[1]; });
      if (axs.length) { var a = axs[0]; return { v: a[2], met: a[0], txt: nm[0].toUpperCase() + nm.slice(1) + ' havde ' + (a[1] < 2.5 ? 'kun lidt ' : '') + AXN[a[0]][0] + ' (' + fm(a[1], 1) + '). ' + pv(a[2]) + ', og se, hvad der sker med ' + AXN[a[0]][1] + '.' }; }
    }
    // Model 19/11: uden batch foreslår Kobbi snittet målt på frugt (gæringstid som reserve)
    var k0 = bestVar('F', 'whisky', avoid) || (avoid !== 'ferH' && !locked('ferH') ? 'ferH' : 's2'), m0 = sens(k0, 'F') > 0.25 ? 'F' : 'q';
    return { v: k0, met: m0, txt: 'Du har ikke en færdig batch at kigge på endnu, så Kobbi foreslår ' + (st().journal.length ? 'et nyt forsøg' : 'et godt første forsøg') + ': ' + pv(k0).toLowerCase() + ', og se, hvad der sker med ' + AXN[m0][1] + '.' };
  }
  // Fund: middel pr. niveau (journalen midler støjen), det bedste niveau og et vindue halvvejs ud til nabo-niveauerne
  function fundOf(v, met, n) {
    var V = VARS[v]; if (!V) return null;
    var pts = st().journal.filter(function (p) { return p.v === v && p[met] != null && (n == null || p.n === n); }); if (!pts.length) return null;
    var by = {}; pts.forEach(function (p) { var b = by[p.x] || (by[p.x] = { x: p.x, s: 0, c: 0, ax: { F: 0, S: 0, KR: 0, R: 0, K: 0, M: 0 }, ca: 0 }); b.s += p[met]; b.c++; if (p.S != null) { Object.keys(b.ax).forEach(function (a) { b.ax[a] += p[a] || 0; }); b.ca++; } });
    var lv = Object.keys(by).map(function (x) { var b = by[x]; b.y = b.s / b.c; if (b.ca) Object.keys(b.ax).forEach(function (a) { b.ax[a] /= b.ca; }); else b.ax = null; return b; }).sort(function (a, b) { return a.x - b.x; });
    var low = met === 'fej', best = lv[0];
    lv.forEach(function (b) { if (low ? b.y < best.y : b.y > best.y) best = b; });
    var ys = lv.map(function (b) { return b.y; }), span = Math.max.apply(null, ys) - Math.min.apply(null, ys);
    var i = lv.indexOf(best), sn = function (x, up) { x = (up ? Math.ceil : Math.floor)(x / V.step - 1e-9) * V.step; return Math.max(V.lo, Math.min(V.hi, +x.toFixed(2))); };
    var w0 = i > 0 ? sn((lv[i - 1].x + best.x) / 2, true) : best.x, w1 = i < lv.length - 1 ? sn((best.x + lv[i + 1].x) / 2, false) : best.x;
    if (w0 > best.x) w0 = best.x; if (w1 < best.x) w1 = best.x;
    var flat = lv.length < 2 || span < 0.05 * Math.max(1, Math.abs(Math.max.apply(null, ys)));
    var hvad = low ? 'færrest fejl' : met === 'q' ? 'den højeste forventede kvalitet' : 'mest ' + metNavn(met);
    var nv = lcN(V); nv = nv.charAt(0).toUpperCase() + nv.slice(1);   // F22-REST: "Dunder 5 %" i stedet for "Dunder, rom 5 %"
    var txt = flat ? nv + ' ændrede næsten ikke ' + metNavn(met) + ' i dette forsøg. Det er også et fund.' : nv + (V.names ? ': ' : ' ') + lvTxtL(v, best.x) + ' gav ' + hvad + '.';   // LABFX: "Gærstamme: frugtig gær" i stedet for "Gærstamme frugtig gær"
    return { v: v, met: met, n: n, x: best.x, y: best.y, win: [w0, w1], flat: flat, lv: lv, txt: txt, html: flat ? esc(txt) : '<b>' + esc(nv + (V.names ? ': ' : ' ') + lvTxtL(v, best.x)) + '</b> gav ' + esc(hvad) + '.' };
  }

  // ---------- 2.2 LABFX (B8): "Det har du lært" ----------
  // Én række pr. sammenhæng mellem et valg og en smag. Teksterne følger spillets model (Profile, model 19/11) og er bevidst forsigtige.
  // v = forsøgsvariabel, ax = aksen, der skal flytte sig, ret = +1 (højere værdi = mere), -1 (lavere værdi = mere) eller 'midt' (niveau 1 er højest),
  // min = mindste forskel (laveste → højeste niveau), der tæller som "set selv", les = lektioner (én af dem taget = "fra lektionen").
  var LAERT = [
    { id: 'maeskT', ik: '🥣→💧', t: 'Mæsketemperatur → udbytte', tq: 'Mæsketemperatur → ?', regel: 'Ca. 63-65 °C giver mest sprit. En varm mæsk (over 66 °C) giver mindre sprit, men ikke en sødere sprit.', hvorfor: 'En varm mæsk efterlader flere dextriner, som gæren ikke kan spise, så der bliver mindre alkohol. Dextrinerne fordamper ikke og bliver i kedlen. Sødmen i whisky kommer fra fadet og fra estere.', v: 'mashT', ax: 'yld', ret: -1, min: 0.04, les: ['l2', 'l22'] },   // FX9: før 'sødme og fylde' (dekstrin-myten)
    { id: 'snitF', ik: '✂️→🍎', t: 'Snittet → frugt', tq: 'Snittet → ?', regel: 'Højt %-tal = du stopper hjertet tidligt = smalt snit = mere frugt.', hvorfor: 'De frugtige estere kommer tidligt i hjertet. De tunge stoffer kommer sidst, så et smalt snit holder dem ude.', v: 's2', ax: 'F', ret: 1, min: 0.5, les: ['l9'] },
    { id: 'snitM', ik: '✂️→🧈', t: 'Snittet → fylde og korn', tq: 'Snittet → ?', regel: 'Bredt snit (lavt %-tal) = mere fylde og korn. Under ca. 61 % kommer der også fusel med.', hvorfor: 'Den sidste del af hjertet og efterløbet er tung og fedt. Tager du mere med, bliver spritten fyldigere, men også mindre ren.', v: 's2', ax: 'M', ret: -1, min: 0.5, les: ['l9'] },
    { id: 'gaerT', ik: '🫧→🍎', t: 'Gæringstid → frugt eller korn', tq: 'Gæringstid → ?', regel: 'Lang gæring = mere frugt. Kort gæring (ca. 2 døgn) = mere korn og nød.', hvorfor: 'Når gæringen får lov at stå, når gær og mælkesyrebakterier at lave flere estere.', v: 'ferH', ax: 'F', ret: 1, min: 0.5, les: ['l5', 'l23'] },
    { id: 'stamme', ik: '🧫→🍎', t: 'Gærstamme → frugt', tq: 'Gærstamme → ?', regel: 'Frugtig gær = mere frugt. Ren gær = mere neutral.', hvorfor: 'Gærstammer laver forskellige mængder estere under gæringen.', v: 'stamme', ax: 'F', ret: 'midt', min: 0.5, les: ['l23'] },
    { id: 'urt', ik: '🌾→🌾', t: 'Urttype → korn og fylde', tq: 'Urttype → ?', regel: 'Uklar urt med kornrester giver en mere nøddeagtig, fyldig karakter (og mindre frugt).', hvorfor: 'Kornresterne er med i gæringen og sætter deres præg på spritten.', v: 'urt', ax: 'K', ret: 1, min: 0.5, les: ['l22'] },
    { id: 'toerv', ik: '🔥→🔥', t: 'Tørv → røg', tq: 'Tørv → ?', regel: 'Flere ppm = mere røg. Effekten flader ud ved meget høje ppm.', hvorfor: 'Røgen fra tørven sætter sig i maltet som fenoler (det er dem, ppm måler).', v: 'ppm', ax: 'R', ret: 1, min: 0.5, les: ['l24'] },
    { id: 'koldroeg', ik: '🌳→🔥', t: 'Koldrøg → mild røg', tq: 'Koldrøg → ?', regel: 'Længere røgtid = mere røg, men mildere end tørverøg.', hvorfor: 'Røg fra træ som bøg giver færre fenoler i maltet end tørv.', v: 'roegH', ax: 'R', ret: 1, min: 0.3, les: ['l24'] },
    { id: 'plader', ik: '🧪→🍎', t: 'Plader → lettere og mere frugtig', tq: 'Plader → ?', regel: 'Flere plader = mere frugt, mindre korn og fylde.', hvorfor: 'Flere plader giver mere reflux, som holder de tunge stoffer tilbage.', v: 'plader', ax: 'F', ret: 1, min: 0.5, les: ['l26'] },
    { id: 'fadSoed', ik: '🛢️→🍯', t: 'Fadtype → sødme, vanilje og farve', tq: 'Fadtype → ?', regel: 'Ex-bourbon-fad giver vanilje og lys gylden farve; nyt eg giver mørkere farve og karamel; sherryfad giver tørret frugt.', hvorfor: 'Træet afgiver bl.a. vanillin, sukre og farve, og fadets tidligere indhold sætter sit præg.', fad: true, les: ['l13', 'l27'] },
    { id: 'fadTid', ik: '⏳→🧈', t: 'Tid på fad → rundhed', tq: 'Tid på fad → ?', regel: 'Flere år = rundere og mere cremet. Tiden kan også dæmpe røgen lidt.', hvorfor: 'Ilt trænger langsomt ind gennem træet, og spritten og træet når at påvirke hinanden.', fad: true, les: ['l28'] }
  ];
  var FADN = { bourbon: 'ex-bourbonfad', oloroso: 'ex-oloroso-fad', sherry: 'sherryfad', px: 'ex-PX-fad', portvin: 'ex-portvinsfad', roedvin: 'ex-rødvinsfad', nyAmEg: 'nyt amerikansk egefad', nyEuEg: 'nyt europæisk egefad', bjergeg: 'tæt bjergegefad' };
  function laertOf(id) { return LAERT.filter(function (r) { return r.id === id; })[0]; }
  function lae() { var l = st(); if (!l.laert || typeof l.laert !== 'object') l.laert = {}; return l.laert; }
  // Er sammenhængen set i ét af journalens forsøg? Giver bevislinjen eller null
  function seenIn(r) {
    var by = {};
    st().journal.forEach(function (p) { if (p.v === r.v && p[r.ax] != null && p.n != null) (by[p.n] = by[p.n] || []).push(p); });
    var ns = Object.keys(by).map(Number).sort(function (a, b) { return a - b; }), i;
    for (i = 0; i < ns.length; i++) {
      var g = {}; by[ns[i]].forEach(function (p) { var b = g[p.x] || (g[p.x] = { x: p.x, s: 0, c: 0 }); b.s += p[r.ax]; b.c++; });
      var lv = Object.keys(g).map(function (x) { var b = g[x]; return { x: b.x, y: b.s / b.c }; }).sort(function (a, b) { return a.x - b.x; });
      if (lv.length < 2) continue;
      var a = lv[0], b = lv[lv.length - 1], d;
      if (r.ret === 'midt') { var m1 = lv.filter(function (z) { return z.x === 1; })[0]; if (!m1) continue; var o = lv.filter(function (z) { return z.x !== 1; }).sort(function (p, q2) { return p.y - q2.y; })[0]; if (!o) continue; a = o; b = m1; d = m1.y - o.y; }
      else d = r.ret > 0 ? b.y - a.y : a.y - b.y;
      if (d >= r.min) return 'Forsøg #' + ns[i] + ': ' + lvTxt(r.v, a.x) + ' → ' + lvTxt(r.v, b.x) + ' gav ' + MET_K[r.ax][0] + ' ' + fm(a.y, 1) + ' → ' + fm(b.y, 1);
    }
    return null;
  }
  // Fad: aftappede whiskyer (lageret og nye aftapninger via caskTapped)
  function fadBevis(type, age, no) { return (no ? 'Fad nr. ' + no + ' · ' : '') + (FADN[type] || 'fad') + (age ? ' · ' + fm(age, 0) + ' år' : ''); }
  function seeFad(type, age, no, quiet) {
    var L = lae(), ny = [];
    if (!type) return ny;
    if (!L.fadSoed) { L.fadSoed = { t: C.now(), bevis: fadBevis(type, age, no) }; ny.push('fadSoed'); }
    if (!L.fadTid && age >= 3) { L.fadTid = { t: C.now(), bevis: fadBevis(type, age, no) }; ny.push('fadTid'); }
    if (ny.length && !quiet) laertToast(ny);
    return ny;
  }
  // Opdatér g.lab.laert ud fra journalen og lageret (gamle gem får deres ✓ første gang). Returnerer nye id'er.
  function laertSync() {
    var L = lae(), ny = [];
    LAERT.forEach(function (r) { if (r.fad || L[r.id]) return; var bv = seenIn(r) || seenViden(r); if (bv) { L[r.id] = { t: C.now(), bevis: bv }; ny.push(r.id); } });
    if (!L.fadSoed || !L.fadTid) (C.G().stock || []).forEach(function (s) { if (s && s.cask && s.age != null && /^whisky/.test(s.sku || '')) ny = ny.concat(seeFad(s.cask, s.age, s.caskNo, true)); });
    return ny;
  }
  function laertToast(ny) { var r = laertOf(ny[0]); if (r) C.toast('🎓 Ny sammenhæng: ' + r.t + (ny.length > 1 ? ' (+' + (ny.length - 1) + ')' : '') + '. Se alt, du har lært, i 🔬 laboratoriet.'); }
  function laertStatus(r) { return lae()[r.id] ? 'set' : r.les.some(function (x) { return !C.isDone || C.isDone(x); }) ? 'les' : 'lock'; }
  function laertN() { var L = lae(); return LAERT.filter(function (r) { return L[r.id]; }).length; }
  function laertMangler() { return LAERT.filter(function (r) { return !r.fad && laertStatus(r) === 'les' && !locked(r.v); })[0] || null; }
  var LST = { set: ['✓', 'Set selv'], les: ['📖', 'Fra lektionen'], lock: ['🔒', 'Ikke mødt'] };
  function tabLaert() {
    laertSync();
    var L = lae(), n = laertN(), N = LAERT.length, h = '', g = C.G();
    if (!(g.kguide && g.kguide.laert)) h += kobbiCard('Her samler jeg alt, du selv har set i laboratoriet. Grå rækker kan du teste med ét tryk.', '<button class="btn small ghost" data-lae-ok>OK</button>');
    // LAB3b: "Din viden" pr. ting, du kan skrue på (g.viden): stjerner, og et tryk undersøger den i laboratoriet
    var kend = KEYS.filter(function (k) { return vidLvl(k) > 0; }).length;
    h += '<div class="lab-vidl"><h4>📚 Din viden: <b>' + kend + ' af ' + KEYS.length + '</b> ting</h4><p class="small muted">Forsøg giver mest viden. Hver rigtig batch giver også lidt. Din viden står ved skyderne i maskinerne.</p><div class="lab-vidrows">' + KEYS.slice().sort(function (a, b) { return (locked(a) - locked(b)) || (vidLvl(b) - vidLvl(a)); }).map(function (k) {
      var V = VARS[k], lv = vidLvl(k), lk = locked(k);
      return '<div class="lab-vidr' + (lk ? ' lk' : '') + '"><span class="lv-ic" aria-hidden="true">' + (lk ? '🔒' : V.ikon) + '</span><span class="lv-tx"><b>' + esc(V.navn) + '</b><small>' + (lk ? lockTxt(k).replace(/^🔒 /, '') : lv ? esc(REGEL[k] || VID_TXT[lv]) : 'ukendt endnu') + '</small></span><em class="lv-st" title="' + VID_TXT[lv] + '">' + vidStars(k) + '</em>' + (lk || lv >= 3 ? '' : '<button class="btn small ' + (lv ? 'ghost' : 'blue') + '" data-lab-und="' + k + '">🧪</button>') + '</div>';
    }).join('') + '</div></div><h4 class="lae-h">🎓 Sammenhænge, du har set</h4>';
    h += '<div class="lae-top"><p>Du har set <b>' + n + ' af ' + N + '</b> sammenhænge selv</p><div class="pbar lae-bar"><i style="width:' + Math.round(n / N * 100) + '%"></i></div><small class="muted">✓ set selv · 📖 kendt fra lektionen · 🔒 ikke mødt endnu</small></div>';
    var ord = { set: 0, les: 1, lock: 2 };
    h += LAERT.slice().sort(function (a, b) { return ord[laertStatus(a)] - ord[laertStatus(b)]; }).map(function (r) {
      var s = laertStatus(r), btn = '';
      if (s === 'set' && !r.fad) btn = '<button class="btn small ghost" data-lae-kurve="' + r.id + '">📓 SE KURVEN</button>';
      else if (s === 'les' && !r.fad) btn = '<button class="btn small blue" data-lae-test="' + r.id + '">🧪 TEST DET</button>';
      else if (s === 'les') btn = '<p class="small muted">Ses, når du tapper en whisky fra fad.</p>';
      else if (s === 'lock') btn = '<button class="btn small blue" data-lab-learn="' + r.les[0] + '">📘 LÆR</button>';
      return '<details class="lae-row ' + s + '" data-lae="' + r.id + '"' + (ui.laeOpen === r.id ? ' open' : '') + '><summary><span class="lae-ic" aria-hidden="true">' + r.ik + '</span><span class="lae-tx"><b>' + esc(s === 'lock' ? r.tq : r.t) + '</b>' + (s === 'lock' ? '<small>Tag lektionen "' + esc(C.lt ? C.lt(r.les[0]) : r.les[0]) + '" for at møde den.</small>' : '<small>' + esc(r.regel) + '</small>') + '</span><em class="lae-st">' + LST[s][0] + ' ' + LST[s][1] + '</em></summary>' +
        '<div class="lae-more">' + (s !== 'lock' ? '<p class="small"><b>Hvorfor?</b> ' + esc(r.hvorfor) + '</p>' : '') + (L[r.id] ? '<p class="small lae-bevis">🔎 ' + esc(L[r.id].bevis) + '</p>' : '') + btn + '</div></details>';
    }).join('');
    return h;
  }
  // Den grønne stribe i resultatet, når forsøget lige har låst en sammenhæng op
  function laertStripe(f) {
    var nl = st().nyLaert; if (!nl || !f || nl.n !== f.n || !nl.ids.length) return '';
    var r = laertOf(nl.ids[0]); if (!r) return '';
    return '<div class="lae-ny">🎓 <b>Ny sammenhæng: ' + esc(r.t) + '.</b> ' + esc(r.regel) + (nl.ids.length > 1 ? ' <small>(+' + (nl.ids.length - 1) + ' mere)</small>' : '') + '<button class="btn small green" data-lab-tab="laert">SE ALT DU HAR LÆRT</button></div>';
  }
  // Hvorfor-linjen til et fund: rækken for variablen og den målte akse (ellers variablens første række)
  function hvorforOf(v, met) { var rs = LAERT.filter(function (r) { return r.v === v; }); return (rs.filter(function (r) { return r.ax === met; })[0] || rs[0] || null); }
  // LABFX A1: kan dit anlæg køre fundets værdi? (kun til information; spilleren vælger selv i maskinen)
  function canRunTxt(f) { var V = VARS[f.v]; return V && V.canRun && !V.canRun(f.x) ? (V.canTxt ? V.canTxt(f.x) : 'Dit anlæg kan ikke køre den værdi.') : ''; }
  // Hvilken maskine har skyderen for variablen? (knappen SE DET I MASKINEN)
  var MASKN = { maeskekar: 'mæskekarret', gaerkar: 'gærkarret', spiritstill: 'finbrændingskedlen', hybrid: 'hybridanlægget', roegeri: 'røgeriet', romkar: 'romkarret' };
  var MASK = { mashT: 'maeskekar', urt: 'maeskekar', ppm: 'maeskekar', ferH: 'gaerkar', gStart: 'gaerkar', stamme: 'gaerkar', s2: 'spiritstill', hast: 'spiritstill', plader: 'hybrid', deph: 'hybrid', roegH: 'roegeri', dunder: 'romkar' };

  // ---------- 2.2 kontrakt: åbn laboratoriet med et foreslået forsøg ----------
  // Lab.openWith({ akse, param, note }):
  //   akse:  'F' | 'S' | 'KR' | 'R' | 'K' | 'M' (smagsakse), en fejlnote 'SV' | 'FU' | 'SK' | 'SU' | 'TR' | 'BR' | 'UK', eller 'fej' | 'q' | 'yld'.
  //   param: valgfri forsøgsvariabel (Lab.VARS-nøgle, fx 'ferH', 's2', 'mashT'). Uden param vælger laboratoriet den variabel, der flytter aksen mest i modellen.
  //   note:  valgfri Kobbi-tekst (ren tekst), der vises øverst i laboratoriet.
  // Vælger variabel og måling, 3 niveauer over hele området, viser fanen Forsøg og returnerer true. Virker også, før spilleren har set Kobbis første forsøg
  // (så tager guiden over fra START FORSØG). Returnerer false, hvis spillet ikke har et laboratorium endnu (der vises en besked).
  function openWith(o) {
    if (!C) return false;
    o = o || {};
    if (C.owns && !C.owns()) { C.toast('🔬 Byg et laboratorium først (Byg → Bryghus).'); return false; }
    var ak = String(o.akse || ''), met = MET_K[ak] ? ak : FEJLN[ak] ? 'fej' : 'q', typ = VARS[o.param] ? VARS[o.param].typ : 'whisky';
    var v = VARS[o.param] ? o.param : (AXN[ak] || FEJLN[ak] || ak === 'fej') ? (bestVar(FEJLN[ak] || ak === 'fej' ? (FEJLN[ak] ? ak : 'fej') : ak, typ) || null) : ak === 'yld' ? 'mashT' : null;
    if (!v) v = met === 'q' || met === 'yld' ? (ak === 'yld' ? 'mashT' : 'ferH') : (ui.v || 'ferH');
    ui.v = v; ui.met = met; ui.n = 3; ui.lo = ui.hi = null; ui.tab = 'forsoeg';
    ui.touch = { v: true, met: true, n: true };
    ui.note = o.note ? String(o.note).slice(0, 400) : 'Kobbi har sat et forsøg op: ' + lcN(VARS[v]) + ' på 3 niveauer, målt på ' + metNavn(met) + '.';
    if (locked(v)) ui.note += ' ' + (lessonLocked(v) ? 'Tag først lektionen "' + C.lt(LOCK[v]) + '".' : 'Det kræver ' + (VARS[v].needTxt || 'et anlæg') + '.');
    if (modalOpen()) render(); else open('forsoeg');
    return true;
  }

  // ---------- UI ----------
  function modalOpen() { return !!document.querySelector('.modal.labm'); }
  var thumbUrl = null;
  function head() {
    var l = st(), r = l.run, ring;
    if (r) { var p = Math.max(0, Math.min(1, (C.now() - r.start) / (r.end - r.start))); ring = ['busy', p, Math.round(p * 100) + ' %', Math.max(0, Math.ceil((r.end - C.now()) / 1000)) + ' sek.']; }
    else if (l.last && !l.last.saved) ring = ['ready', 1, '🔎', 'nyt fund'];
    else ring = [l.journal.length ? 'busy' : 'free', Math.min(1, l.journal.length / 30), String(l.journal.length), 'målinger'];
    var kgBtn = kgDone() && !kgOn() ? '<button class="kg-open" data-lab-kg aria-label="Kobbi forklarer laboratoriet" title="Kobbi forklarer laboratoriet">' + (window.mascotSVG ? mascotSVG('happy') : '🫖') + '</button>' : '';
    return '<div class="st-head pn-head">' + kgBtn + '<span class="pn-pic' + (thumbUrl ? ' has' : '') + '"><span class="pn-plinth"></span><span class="pn-ic">🔬</span><img alt=""' + (thumbUrl ? ' src="' + thumbUrl + '"' : '') + '></span>' +
      '<div><h3>Laboratoriet</h3><small>Små prøvebatches: ændr én ting, mål, hvad der sker med smagen, og tag din viden med ud i maskinerne.</small></div>' +
      '<div class="pn-status" aria-live="polite"><div class="pn-rings"><div class="pn-ring ' + ring[0] + '" style="--p:' + Math.round(ring[1] * 100) + '"><div class="pn-ri"><b>' + ring[2] + '</b><small>' + ring[3] + '</small></div></div></div></div></div>';
  }
  function tabs() {
    var l = st(), bd = l.last && !l.last.saved ? 1 : 0;
    return '<div class="pn-tabs" role="tablist">' + [['forsoeg', '🔬', 'Forsøg'], ['journal', '📓', 'Journal'], ['laert', '📚', 'Din viden']].map(function (t) {
      return '<button class="pn-tab' + (ui.tab === t[0] ? ' on' : '') + '" role="tab" aria-selected="' + (ui.tab === t[0]) + '" data-lab-tab="' + t[0] + '"><span aria-hidden="true">' + t[1] + '</span>' + t[2] + (t[0] === 'journal' && bd ? '<em class="pn-badge">1</em>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function varCard(k, sel, attr) {
    var V = VARS[k], lk = locked(k), rng = NAMES[k] ? NAMES[k].filter(Boolean).join(' · ') : lvTxt(k, V.lo) + ' – ' + lvTxt(k, V.hi);   // LABFX C1: ingen tomme navne
    var ta = topAxes(k), pv = ta.length ? '<small class="lc-pv">påvirker: ' + ta.map(function (a) { return MET_K[a][0] + ' ' + MET_K[a][1].toLowerCase(); }).join(' · ') + '</small>' : '';   // LABFX B1
    return '<button class="lab-card' + (k === sel ? ' sel' : '') + (lk ? ' lk' : '') + '" ' + attr + '="' + k + '"' + (k === sel ? ' aria-pressed="true"' : '') + '>' +
      '<span class="lc-ic" aria-hidden="true">' + (lk ? '🔒' : V.ikon) + '</span><b>' + esc(V.navn) + '</b><small>' + (lk ? (lessonLocked(k) ? 'Lektion: ' + esc(C.lt(LOCK[k])) : 'Kræver ' + esc(V.needTxt || 'et anlæg')) : esc(rng)) + '</small>' + (V.hint && !lk ? '<small class="lc-hint">' + esc(V.hint) + '</small>' : '') + pv + (lk ? '' : '<small class="lc-vid" title="Din viden">' + vidStars(k) + ' ' + VID_TXT[vidLvl(k)] + '</small>') + (V.typ === 'rom' ? '<i class="lc-tag">rom</i>' : '') + '</button>';
  }
  // LAB3b: kortene grupperet efter, hvor i processen tingen sidder (ingen dropdowns)
  var GRP = [['🌾', 'Korn og mæsk', ['mashT', 'urt', 'ppm', 'roegH']], ['🫧', 'Gæring', ['ferH', 'gStart', 'stamme']], ['🔥', 'Destillation', ['s2', 'hast', 'plader', 'deph']], ['🍌', 'Rom', ['dunder']]];
  function varGroups(sel) {
    var brugt = {}, h = GRP.map(function (g0) {
      var ks = g0[2].filter(function (k) { return VARS[k]; }); ks.forEach(function (k) { brugt[k] = 1; });
      return ks.length ? '<div class="lab-grp"><h5><span aria-hidden="true">' + g0[0] + '</span> ' + g0[1] + '</h5><div class="lab-cards">' + ks.map(function (k) { return varCard(k, sel, 'data-lab-v'); }).join('') + '</div></div>' : '';
    }).join('');
    var rest = KEYS.filter(function (k) { return !brugt[k]; });
    if (rest.length) h += '<div class="lab-grp"><h5><span aria-hidden="true">🔬</span> Andet</h5><div class="lab-cards">' + rest.map(function (k) { return varCard(k, sel, 'data-lab-v'); }).join('') + '</div></div>';
    return h;
  }
  // ---------- LAB3b: laboratoriebordet (CSS-illustration, let på mobil) ----------
  // mode 'set': tomme glas med hver sin indstilling · 'run': glassene fyldes og bobler · 'fund': Kobbi smager, og glassene får farve og symbol efter resultatet
  var REGEL = {
    mashT: 'Varmere mæsk (over 66 °C) → mindre sprit, men ikke sødere',
    ferH: 'Længere gæring → mere frugt · kort gæring → mere korn',
    gStart: 'Varmere gærstart → hurtigere gæring, men for varmt giver fusel',
    stamme: 'Frugtig gær → mere frugt · ren gær → mere neutral',
    urt: 'Uklar urt → mere nød og kornfylde, lidt mindre frugt',
    s2: 'Smalt snit (højt %-tal) → mere frugt · bredt snit → mere fylde og korn',
    ppm: 'Flere ppm tørv → mere røg (flader ud ved høje ppm)',
    roegH: 'Længere koldrøg → mere røg, men mildere end tørv',
    dunder: 'Mere dunder → mere frugt og fylde, men for meget giver syre',
    plader: 'Flere plader → lettere og mere frugtig'
  };
  // Én linje i ét sprog: fast regel for de kendte ting, ellers ud fra dine egne prøver (laveste → højeste niveau)
  function regelOf(f) {
    if (REGEL[f.v]) return REGEL[f.v];
    var a = f.lv[0], b = f.lv[f.lv.length - 1]; if (!a || !b || a === b || !a.ax || !b.ax) return VARS[f.v].navn;
    var d = {}; AX6.forEach(function (q) { d[q] = (b.ax[q] || 0) - (a.ax[q] || 0); });
    var t = retTxt(d, 2);
    return lvTxt(f.v, a.x) + ' → ' + lvTxt(f.v, b.x) + ': ' + (t || 'næsten samme smag');
  }
  var KOBBI_PRE = ['Hmm …', 'Lad mig smage …', 'Interessant …'];
  function bench(mode, v, lv, f, pct) {
    var n = lv.length, by = {}, ys = [], low = f && f.met === 'fej';
    if (f) f.lv.forEach(function (b) { by[vxk(b.x)] = b; ys.push(b.y); });
    var y0 = ys.length ? Math.min.apply(null, ys) : 0, y1 = ys.length ? Math.max.apply(null, ys) : 1;
    var taste = mode === 'fund' && f && ui.taste === f.n;
    var glas = lv.map(function (x, i) {
      var b = by[vxk(x)], c = '#f3e3c3', em = '', val = '', cls = '';
      if (mode === 'fund' && b) {
        var t = f.flat || y1 - y0 < 1e-9 ? 0.5 : (b.y - y0) / (y1 - y0); if (low) t = 1 - t;
        c = 'hsl(' + Math.round(42 - 18 * t) + ',' + Math.round(70 + 15 * t) + '%,' + Math.round(76 - 30 * t) + '%)';   // fra lys strå til dyb rav
        var best = !f.flat && b.x === f.x;
        cls = best ? ' best' : '';
        em = f.flat ? '=' : best ? '★' : t < 0.34 ? '·' : '';
        val = MET_K[f.met][0] + ' ' + fm(b.y, f.met === 'yld' || f.met === 'q' ? 2 : 1);
      }
      var h = mode === 'set' ? 18 : mode === 'run' ? Math.round(12 + 70 * (pct || 0)) : 78;
      return '<div class="lb-g' + cls + '" style="--i:' + i + ';--c:' + c + ';--h:' + h + '%">' + (em ? '<em aria-hidden="true">' + em + '</em>' : '') + '<i><u></u></i><b>' + esc(lvTxt(v, x)) + '</b>' + (val ? '<small>' + val + '</small>' : '') + '</div>';
    }).join('');
    var kob = '<span class="lb-kobbi" aria-hidden="true">' + (window.mascotSVG ? mascotSVG('happy') : '🫖') + (taste ? '<span class="lb-hmm">' + KOBBI_PRE[(f.n || 0) % KOBBI_PRE.length] + '</span>' : '') + '</span>';
    var r = st().run, ur = mode === 'run' && r ? '<span class="lb-ur" data-lb-ur>⏱ ' + tidKort(leftOf(r)) + '</span>' : '';
    var alt = mode === 'set' ? 'Laboratoriebordet: ' + n + ' prøveglas, hver med sin egen indstilling.' : mode === 'run' ? 'Prøverne er ved at blive lavet.' : 'Kobbi har smagt på prøverne.';
    return '<div class="lb-bench lb-' + mode + (taste ? ' taste' : '') + '" style="--n:' + n + '" role="img" aria-label="' + esc(alt) + '"><div class="lb-wall"><span class="lb-hylde" aria-hidden="true"><i></i><i></i><i></i><i></i></span></div><div class="lb-top"></div><div class="lb-row">' + glas + '</div>' + kob + ur + '</div>';
  }
  function metChips(attr) {
    var top = attr === 'data-lab-met' ? topAxes(ui.v) : [];   // LABFX B2: "★ påvirkes mest"
    return '<div class="lab-chips" ' + attr + 's>' + Object.keys(MET_K).map(function (k) { var st0 = top.indexOf(k) >= 0; return '<button class="lab-chip' + (k === ui.met ? ' sel' : '') + (st0 ? ' top' : '') + '" data-' + attr.slice(5) + '="' + k + '">' + MET_K[k][0] + ' ' + MET_K[k][1] + (st0 ? '<small>★ påvirkes mest</small>' : '') + '</button>'; }).join('') + '</div>';
  }
  function pctOf(V, x) { return Math.max(0, Math.min(100, (x - V.lo) / (V.hi - V.lo) * 100)); }
  // To skydere på én kobberskinne. a/b = dataattributter for lav og høj, marks = niveauer, der vises som prikker på skinnen
  function dual(k, a, b, lo, hi, marks) {
    var V = VARS[k];
    return '<div class="lab-dual" style="--a:' + pctOf(V, lo) + '%;--b:' + pctOf(V, hi) + '%"><div class="ld-track"><i></i></div>' +
      '<input type="range" ' + a + ' min="' + V.lo + '" max="' + V.hi + '" step="' + V.step + '" value="' + lo + '" aria-label="Fra">' +
      '<input type="range" ' + b + ' min="' + V.lo + '" max="' + V.hi + '" step="' + V.step + '" value="' + hi + '" aria-label="Til">' +
      '<div class="ld-marks">' + (marks || []).map(function (x) { return '<span style="left:' + pctOf(V, x) + '%"><b></b><small>' + esc(lvTxt(k, x)) + '</small></span>'; }).join('') + '</div></div>';
  }
  function kobbiCard(txt, btn, cls) {
    return '<div class="lab-kobbi ' + (cls || '') + '"><span class="kb-m">' + (window.mascotSVG ? mascotSVG('happy') : '🫖') + '</span><div><small>' + (cls === 'lab-dag' ? 'Dagens forsøg' : 'Kobbi') + '</small><p>' + txt + '</p>' + (btn || '') + '</div></div>';
  }
  function miniWheels(f) {
    if (!window.Wheel || !f || !f.lv.some(function (b) { return b.ax; })) return '';
    // LABFX B2: kvalitet vises i procent i forhold til den laveste prøve. B6: små bogstaver om hjulet. C6: én række med n kolonner
    var ys = f.lv.map(function (b) { return b.y; }), y0 = Math.min.apply(null, ys), span = Math.max.apply(null, ys) - y0;
    var lab = function (b) { if (f.met !== 'q') return fm(b.y, f.met === 'yld' ? 2 : 1); if (b.y === y0) return 'laveste'; return '+' + Math.round((b.y / (y0 || 1) - 1) * 100) + ' %'; };
    return '<div class="lab-mw" style="grid-template-columns:repeat(' + f.lv.length + ',minmax(0,1fr))">' + f.lv.map(function (b) {
      return '<div class="lab-mwi' + (b === f.lv.filter(function (z) { return z.x === f.x; })[0] && !f.flat ? ' best' : '') + '">' + (b.ax ? Wheel.raw({ ax: b.ax, farve: 1 }, { size: 'small', labels: 'letters' }) : '') + '<b>' + esc(lvTxt(f.v, b.x)) + '</b><small>' + MET_K[f.met][0] + ' ' + lab(b) + '</small></div>';
    }).join('') + '</div><p class="small muted lab-mw-leg">F = frugt · S = sødme · Kr = krydderi · R = røg · K = korn · M = mundfølelse</p>' + (f.met === 'q' && span < 0.1 ? '<p class="small muted">Lille forskel i kvalitet: den kan være støj. Se på de andre smagsakser nedenfor.</p>' : '');
  }
  // LABFX B2/B4: det ændrede sig også (laveste → højeste niveau) og prisen (den akse, der faldt mest fra taberen til vinderen)
  function ogsaa(f) {
    var a = f.lv[0], b = f.lv[f.lv.length - 1]; if (!a || !b || a === b || !a.ax || !b.ax) return '';
    var d = AX6.filter(function (k) { return k !== f.met && Math.abs(b.ax[k] - a.ax[k]) >= 0.5; }).map(function (k) { var up = b.ax[k] > a.ax[k]; return MET_K[k][0] + ' ' + MET_K[k][1] + ' ' + fm(a.ax[k], 1) + ' → ' + fm(b.ax[k], 1) + ' ' + (up ? '↑' : '↓'); });
    return d.length ? '<p class="small lab-ogsaa"><b>Det ændrede sig også</b> (' + esc(lvTxt(f.v, a.x)) + ' → ' + esc(lvTxt(f.v, b.x)) + '): ' + d.join(' · ') + '</p>' : '';
  }
  function prisOf(f) {
    if (f.flat || f.lv.length < 2) return '';
    var low = f.met === 'fej', w = f.lv.filter(function (z) { return z.x === f.x; })[0], lo = f.lv.slice().sort(function (p, q2) { return low ? q2.y - p.y : p.y - q2.y; })[0];
    if (!w || !lo || w === lo || !w.ax || !lo.ax) return '';
    var k = AX6.filter(function (a) { return a !== f.met && lo.ax[a] - w.ax[a] >= 0.5; }).sort(function (a, b) { return (lo.ax[b] - w.ax[b]) - (lo.ax[a] - w.ax[a]); })[0];
    return '<p class="small"><b>Pris:</b> ' + (k ? esc(lvTxt(f.v, w.x)) + ' gav mindre ' + AXN[k][0] + ' (' + fm(lo.ax[k], 1) + ' → ' + fm(w.ax[k], 1) + ' i forhold til ' + esc(lvTxt(f.v, lo.x)) + '). Det bedste for én akse er ikke altid det bedste for whiskyen.' : 'ingen tydelig. De andre smagsakser ændrede sig kun lidt.') + '</p>';
  }
  function hoejest(met) { return met === 'fej' ? ' (lavest = færrest fejl)' : met === 'q' ? ' (højest er bedst)' : ' (højest = mest ' + metNavn(met) + ')'; }   // LABFX B4: mere frugt er ikke altid bedre
  function mashQTxt(f) { return f && f.v === 'mashT' && f.met === 'q' ? '<p class="small lab-mashq">🥃 Kvaliteten regner alkoholen med: omkring 63-67 °C giver mest sprit. Varmere mæsk giver mindre alkohol, og dextrinerne kommer ikke med i spritten.</p>' : ''; }   // 2.2 FX7 (C24)
  function fundCard(f, where) {
    if (!f) return '';
    var wl = !f.flat && !NAMES[f.v] && f.win[0] !== f.win[1] ? ' Det gode område (vinduet) er ' + esc(lvTxt(f.v, f.win[0])) + ' til ' + esc(lvTxt(f.v, f.win[1])) + '.' : '';
    var hv = hvorforOf(f.v, f.met), cant = f.flat ? '' : canRunTxt(f), l = st(), V = VARS[f.v], lv = vidLvl(f.v), mk = MASK[f.v];
    var venter = where === 'forsoeg' && l.last && !l.last.saved;
    // LAB3: fundet bliver til viden, ikke til en specifikation. Spilleren sætter selv skyderen i maskinen.
    var vid = '<p class="small lab-vid">📚 Din viden om ' + esc(lcN(V)) + ': <b>' + vidStars(f.v) + ' ' + VID_TXT[lv] + '</b>. ' + (lv >= 1 ? 'Den står nu ved skyderen i ' + (MASKN[mk] || 'maskinen') + ', så du kan se, hvad dit valg gør, før du starter.' : 'Mål på mindst to forskellige værdier for at få et første gæt.') + (lv && lv < 3 ? ' Flere forsøg på et bredt område gør den mere sikker.' : '') + '</p>';
    var hvad;
    if (f.flat) hvad = '<p class="small"><b>Hvad nu?</b> Prøv en anden ting at ændre eller en anden måling. Målingerne har lidt støj, så du kan også gentage forsøget.</p>';
    else if (cant) hvad = '<p class="small lab-cant">🔧 ' + cant + ' Forsøget viser, hvad du kunne få.</p>';
    else hvad = '<p class="small"><b>Hvad nu?</b> Vil du have ' + (f.met === 'fej' ? 'færre fejl' : f.met === 'q' ? 'den kvalitet' : 'mere ' + metNavn(f.met)) + ', så sæt ' + esc(lcN(V)) + ' til <b>' + esc(lvTxtL(f.v, f.x)) + '</b> i ' + (MASKN[mk] || 'maskinen') + '. Du vælger selv: det bedste for én akse er ikke altid det, du vil have.' + wl + '</p>';
    var gem = (venter ? '<button class="btn small green" data-lab-fok>OK, FORSTÅET</button>' : '') + (cant && (f.v === 'plader' || f.v === 'deph') ? '<button class="btn small blue" data-lab-hyopen>🔧 ÅBN HYBRIDANLÆGGET</button>' : mk && (!C.has || C.has(mk)) ? '<button class="btn small blue" data-lab-brug="' + f.v + '">🏭 SE DET I MASKINEN</button>' : '');
    hvad = vid + hvad;
    var mere = miniWheels(f) +
      '<p class="small lab-aflaes"><b>Sådan aflæser du det:</b> hvert lille smagshjul er én prøve (F frugt, S sødme, Kr krydderi, R røg, K korn, M mundfølelse), og tallet under er ' + metNavn(f.met) + hoejest(f.met) + '.' + (f.flat ? '' : ' Den grønne prøve vandt.') + '</p>' +
      (hv && !f.flat ? '<p class="small"><b>Hvorfor?</b> ' + esc(hv.hvorfor) + '</p>' : '') + ogsaa(f) + prisOf(f);
    if (where === 'forsoeg') {   // LAB3b: ét kort i ét sprog; alle målinger ligger under "Se alle målinger"
      var hvad2 = f.flat ? hvad.replace(vid, '') : cant ? hvad.replace(vid, '') : '';
      return '<div class="lab-fund lb-svar"><small>🔎 Kobbi har smagt · forsøg #' + f.n + ' · målt på ' + MET_K[f.met][0] + ' ' + metNavn(f.met) + '</small>' +
        '<p class="lb-regel">' + esc(regelOf(f)) + '</p><p class="small lb-dine">I dine prøver: ' + f.html + '</p>' + mashQTxt(f) + vid + hvad2 + laertStripe(f) +
        '<div class="lab-row">' + gem + '</div><details class="lab-more lb-alle"><summary>📊 Se alle målinger</summary>' + mere + (hvad2 ? '' : hvad.replace(vid, '')) + '<div class="lab-row"><button class="btn small ghost" data-lab-tab="journal">📓 SE KURVEN</button></div></details></div>';
    }
    return '<div class="lab-fund"><small>🔎 Resultat' + (f.n != null ? ' af forsøg #' + f.n : ' i journalen') + ' · målt på ' + MET_K[f.met][0] + ' ' + metNavn(f.met) + '</small><p>' + f.html + '</p>' + mashQTxt(f) + mere + hvad +
      '<div class="lab-row">' + gem + '</div></div>';
  }
  function tabForsoeg() {
    var l = st(), V = VARS[ui.v], h = '';
    if (l.run) {
      var r = l.run, pct = Math.max(0, Math.min(100, (C.now() - r.start) / (r.end - r.start) * 100));
      return '<div class="lab-run"><h4>' + VARS[r.v].ikon + ' Forsøg #' + r.n + ' kører</h4><p class="small">' + esc(VARS[r.v].navn) + ' på ' + r.lv.length + ' niveauer · måles på ' + (MET_K[r.met] ? MET_K[r.met][0] + ' ' + metNavn(r.met) : 'kvalitet') + '</p>' +
        bench('run', r.v, r.lv, null, pct / 100) +
        '<div class="pbar"><i style="width:' + pct + '%"></i></div><p class="muted small lab-left">' + runLeftTxt(r) + '</p></div>';
    }
    if (!l.journal.length || ui.intro) h += introCard();
    else h += '<button class="lab-help" data-lab-intro>❓ Hvad er et forsøg?</button>';
    if (ui.note && !kgOn()) h += kobbiCard(esc(ui.note), '<button class="btn small ghost" data-lab-noteok>OK</button>', 'lab-note');   // under guiden står noten i Kobbis boble
    if (l.last && !l.last.saved) {
      var fl = fundOf(l.last.v, l.last.met, l.last.n);
      if (fl && l.last.seen === false) { l.last.seen = true; ui.taste = fl.n; C.save(); (function (n) { setTimeout(function () { if (ui.taste === n) ui.taste = null; var hm = document.querySelectorAll('.lb-hmm'); for (var i = 0; i < hm.length; i++) hm[i].parentNode.removeChild(hm[i]); }, 3400); })(fl.n); }   // 2.2 FX7 C14: boblen fjernes efter smagningen (også når panelet tegnes om)   // LAB3b: resultatet er åbnet: Kobbi smager én gang, og chippen forsvinder
      if (fl) h += bench('fund', fl.v, fl.lv.map(function (b) { return b.x; }), fl) + fundCard(fl, 'forsoeg');
    }
    else if (!kgOn() && !ui.note) {
      var d = dagens(); if (d) h += kobbiCard(esc(d.txt), '<button class="btn small blue" data-lab-dag>🧪 PRØV DET</button>', 'lab-dag');
      var mg = laertMangler(); if (mg) h += '<div class="lae-mangler">🎓 Du mangler at teste: <b>' + esc(mg.t) + '</b> <button class="btn small ghost" data-lae-test="' + mg.id + '">🧪 TEST DET</button></div>';   // LABFX B8
    }
    var lo = ui.lo != null ? ui.lo : V.lo, hi = ui.hi != null ? ui.hi : V.hi, lv = levelsOf(ui.v, ui.n + glasX(), lo, hi), max = Math.round((V.hi - V.lo) / V.step) + 1, gx = glasX();
    h += '<div class="lab-step"><h4><i>1</i> Hvad vil du undersøge?</h4><p class="muted small">Ét forsøg ændrer kun én ting. Alt andet er som i din opskrift. Stjernerne er din viden indtil nu.</p><div class="lab-groups" data-lab-vars>' + varGroups(ui.v) + '</div></div>';
    h += '<div class="lab-step"><h4><i>2</i> Hvad måler du?</h4><p class="muted small">En akse fra smagshjulet, fejlnoterne, kvaliteten eller udbyttet.</p>' + metChips('data-lab-met') + '</div>';
    h += '<div class="lab-step" data-lab-lvls><h4><i>3</i> Prøveglassene</h4><p class="muted small">Hvert glas er en lille batch med sin egen ' + esc(lcN(V)) + '.</p>' + bench('set', ui.v, lv) + '<div class="seg seg3" data-lab-n>' + [3, 4, 5].map(function (n) { return '<button data-v="' + n + '" class="' + (n === ui.n ? 'sel' : '') + '"' + (n > max ? ' disabled' : '') + '>' + n + (gx ? '+1' : '') + ' prøver</button>'; }).join('') + '</div>' + (gx ? '<p class="muted small">🧪 +1 glas er gratis (Flere prøveglas).</p>' : '');
    if (!NAMES[ui.v]) h += '<label class="lab-l">Fra <b data-lab-rt>' + esc(lvTxt(ui.v, lo)) + ' til ' + esc(lvTxt(ui.v, hi)) + '</b>' + (V.hint ? ' <small class="muted">(' + esc(V.hint) + ')</small>' : '') + '</label>' + dual(ui.v, 'data-lab-lo', 'data-lab-hi', lo, hi, lv);
    h += '</div>';
    h += '<div class="lab-step lab-hvad"><h4><i>4</i> Hvad sker der, når du trykker?</h4><p class="small">Laboratoriet laver <b>' + lv.length + ' små prøvebatches</b>: ' + lv.map(function (x) { return '<b>' + esc(lvTxt(ui.v, x)) + '</b>'; }).join(', ') + '. ' + (V.runTxt ? esc(V.runTxt()) : 'Kun ' + esc(lcN(V)) + ' er forskellig, alt andet er som i din opskrift.') + ' Om ' + tidTxt(runSecs()) + ' har laboratoriet målt ' + metNavn(ui.met) + ' i hver prøve, og så viser det, hvilken der gav ' + (ui.met === 'fej' ? 'færrest fejl' : 'mest') + '. Dine rigtige maskiner bliver ikke rørt, men din viden følger med ud til dem.</p></div>';
    h += skLinje();
    return h;
  }
  // 2.2 N10c: én lille linje med lab-færdighederne og en knap til færdighedsvinduet
  function skLinje() {
    var a = C && C.labSkills ? C.labSkills() : []; if (!a.length) return '';
    var got = a.filter(function (x) { return x.got; });
    return '<div class="lab-sk"><span class="small">Dine lab-færdigheder: ' + (got.length ? got.map(function (x) { return x.icon + ' ' + esc(x.name); }).join(' · ') : '<span class="muted">ingen endnu</span>') + '</span>' +
      (C.openSkills ? '<button class="btn small ghost" data-lab-skills>⭐ FÆRDIGHEDER</button>' : '') + '</div>';
  }
  // Hvad er et forsøg? Fire trin i kort sprog, vises indtil første forsøg (og kan foldes ud igen)
  function introCard() {
    return '<div class="lab-intro"><h4>🔬 Hvad er et forsøg?</h4><p class="small">Du laver nogle små prøver af din whisky, hvor du kun ændrer <b>én ting</b>. Så kan du se præcis, hvad den ene ting gør ved smagen.</p>' +
      '<ol class="lab-4"><li><b>Vælg</b><small>hvad du ændrer, og hvad du måler</small></li><li><b>Start</b><small>laboratoriet laver prøverne</small></li><li><b>Aflæs</b><small>hvilken prøve vandt?</small></li><li><b>Brug</b><small>din viden står ved maskinernes skydere</small></li></ol></div>';
  }
  function footForsoeg() {
    var l = st(); if (l.run) return '';
    var V = VARS[ui.v], lo = ui.lo != null ? ui.lo : V.lo, hi = ui.hi != null ? ui.hi : V.hi, lv = levelsOf(ui.v, ui.n + glasX(), lo, hi), cost = glasCost(ui.v, lv), secs = tidTxt(runSecs());
    var vent = l.last && !l.last.saved;   // et fund venter: så er "gem" det næste skridt, og et nyt forsøg er sekundært
    return '<button class="btn ' + (vent ? 'ghost' : 'green') + ' wide" data-lab-start ' + (C.coins() >= cost && lv.length >= 3 && !locked(ui.v) ? '' : 'disabled') + '>▶ ' + (vent ? 'NYT FORSØG' : 'START FORSØG') + ' · ' + cost + ' ' + C.COIN + ' · ' + secs + '</button>';
  }
  function tabJournal() {
    var l = st(), V = VARS[ui.v], h = '', n = l.journal.filter(function (p) { return p.v === ui.v && p[ui.met] != null; }).length;
    var fj = fundOf(ui.v, ui.met), own = l.win[ui.v] && (!l.winMet || !l.winMet[ui.v] || l.winMet[ui.v] === ui.met);   // LABFX B7: et gemt vindue hører til den måling, det blev sat for
    var win = own ? l.win[ui.v] : fj && !fj.flat ? fj.win : null;
    var w0 = win ? win[0] : V.lo, w1 = win ? win[1] : V.hi;
    var used = KEYS.filter(function (k) { return l.journal.some(function (p) { return p.v === k; }); });
    if (used.indexOf(ui.v) < 0) used.unshift(ui.v);
    h += '<div class="lab-strip" data-lab-jvars>' + used.map(function (k) { return varCard(k, ui.v, 'data-lab-jv'); }).join('') + '</div>';
    h += metChips('data-lab-jmet');
    h += '<div class="lab-grafbox" data-lab-graf>' + graphSVG(ui.v, ui.met, win || null) + '</div>';
    h += '<p class="small lab-trendtxt"><b>Kurven:</b> ' + trendText(ui.v, ui.met) + '</p>';
    h += '<p class="muted small">' + n + ' målinger. Hver orange prik er én prøve (de store er fra dit seneste forsøg). Den mørke kurve er den tilpassede trend gennem prikkerne: jo flere forsøg, jo mere sikker er den. Det grønne felt er dit vindue.</p>';
    h += fundCard(fj, 'journal');
    if (!NAMES[ui.v]) {
      h += '<details class="lab-more"' + (win ? ' open' : '') + '><summary>🎚️ Sæt selv vinduet</summary><p class="muted small">Markér det område, hvor målingen er god: <b data-lab-wt>' + esc(lvTxt(ui.v, w0)) + ' til ' + esc(lvTxt(ui.v, w1)) + '</b></p>' + dual(ui.v, 'data-lab-w0', 'data-lab-w1', w0, w1, []);
      h += '<div class="lab-row"><button class="btn small blue" data-lab-wsave>GEM VINDUET</button>' + (win ? '<button class="btn small ghost" data-lab-wdel>FJERN</button>' : '') + '</div></details>';
    }
    return h;
  }
  function body() {
    if (['forsoeg', 'journal', 'laert'].indexOf(ui.tab) < 0) ui.tab = 'forsoeg';
    var main = ui.tab === 'forsoeg' ? tabForsoeg() : ui.tab === 'journal' ? tabJournal() : tabLaert();
    var ft = ui.tab === 'forsoeg' ? footForsoeg() : '';
    var lw = st().last, flat = ui.tab === 'forsoeg' && !st().run && lw && !lw.saved;   // 2.2 FX7 (F22-SLUT B4): et resultat venter: foden står fast nederst i stedet for at dække resultatet
    return head() + tabs() + '<div class="lab-body">' + main + '</div><div class="pn-foot lab-foot' + (flat ? ' lab-foot-flat' : '') + '">' + ft + '<div class="lab-row"><button class="btn small ghost" data-lab-close>LUK</button></div></div>';
  }
  function render() {
    var m = document.querySelector('.modal.labm'); if (!m) return;
    var sc = m.scrollTop; m.innerHTML = body(); bind(m); kgApply(m); m.scrollTop = sc;
  }
  // Hvert sekund: kun ringen og fremdriften
  function live() {
    var m = document.querySelector('.modal.labm'), l = st(); if (!m) return;
    var st0 = m.querySelector('.pn-status'), tmp = document.createElement('div'); tmp.innerHTML = head();
    var nst = tmp.querySelector('.pn-status'); if (st0 && nst && st0.innerHTML !== nst.innerHTML) st0.innerHTML = nst.innerHTML;
    if (l.run) {
      var r = l.run, pct = Math.max(0, Math.min(100, (C.now() - r.start) / (r.end - r.start) * 100));
      var bar = m.querySelector('.lab-run .pbar i'); if (bar) bar.style.width = pct + '%';
      [].slice.call(m.querySelectorAll('.lb-run .lb-g')).forEach(function (g0) { g0.style.setProperty('--h', Math.round(12 + 0.7 * pct) + '%'); });
      var ur = m.querySelector('[data-lb-ur]'); if (ur) ur.textContent = '⏱ ' + tidKort(leftOf(r));
      var lt = m.querySelector('.lab-left'); if (lt) lt.textContent = runLeftTxt(r);
    }
  }
  function runLeftTxt(r) { return 'Færdig om ' + tidTxt(leftOf(r)) + ' Du kan godt lukke laboratoriet: forsøget kører videre, og 🔬 nederst i destilleriet tæller ned og siger til, når Kobbi kan smage.'; }
  function q(m, s) { return m.querySelector(s); }
  function bindDual(m, a, b, k, onMove, onSet) {
    var A = q(m, '[' + a + ']'), B = q(m, '[' + b + ']'); if (!A || !B) return;
    var V = VARS[k], box = A.closest('.lab-dual');
    var upd = function (e) {
      var x = +A.value, y = +B.value;
      if (x > y) { if (e && e.target === A) { x = y; A.value = x; } else { y = x; B.value = y; } }
      box.style.setProperty('--a', pctOf(V, x) + '%'); box.style.setProperty('--b', pctOf(V, y) + '%');
      if (onMove) onMove(x, y);
    };
    A.oninput = upd; B.oninput = upd;
    if (onSet) { A.onchange = function () { onSet(+A.value, +B.value); }; B.onchange = A.onchange; }
  }
  function pick(v) { ui.v = v; ui.lo = ui.hi = null; var V = VARS[v], max = Math.round((V.hi - V.lo) / V.step) + 1; if (ui.n > max) ui.n = Math.max(3, Math.min(ui.n, max)); }
  function bind(m) {
    var l = st(), V = VARS[ui.v], all = function (s, f) { [].slice.call(m.querySelectorAll(s)).forEach(f); };
    all('[data-lab-tab]', function (b) { b.onclick = function () { ui.tab = b.dataset.labTab; C.sound('tap'); render(); }; });
    q(m, '[data-lab-close]').onclick = C.closeModal;
    var kb = q(m, '[data-lab-kg]'); if (kb) kb.onclick = function () { ui.kgForce = true; ui.kgNext = {}; ui.kgKey = null; ui.kgMax = 0; render(); };
    var img = q(m, '.pn-pic img');
    if (!thumbUrl && img && window.Scene3D && Scene3D.thumb) {
      var o = (C.G().objs || []).filter(function (x) { return x.type === 'lab'; })[0];
      Scene3D.thumb('lab', o).then(function (u) { if (!u) return; thumbUrl = u; var p = document.querySelector('.modal.labm .pn-pic'); if (p) { p.querySelector('img').src = u; p.classList.add('has'); } }).catch(function () { /* ikonet bliver stående */ });
    }
    // forsøg
    all('[data-lab-v]', function (b) { b.onclick = function () { var k = b.dataset.labV; if (locked(k)) { C.toast(lockTxt(k).replace(/<[^>]+>/g, '')); if (lessonLocked(k)) C.learn(LOCK[k]); return; } pick(k); ui.touch.v = true; if (!ui.touch.met) { var ta = topAxes(k); if (ta.length) ui.met = ta[0]; } C.sound('tap'); render(); }; });   // LABFX B2
    all('[data-lab-mets] button', function (b) { b.onclick = function () { ui.met = b.dataset.labMet || b.getAttribute('data-lab-met'); ui.touch.met = true; C.sound('tap'); render(); }; });
    all('[data-lab-n] button', function (b) { b.onclick = function () { if (b.disabled) return; ui.n = +b.dataset.v; ui.touch.n = true; C.sound('tap'); render(); }; });
    bindDual(m, 'data-lab-lo', 'data-lab-hi', ui.v, function (x, y) {
      var rt = q(m, '[data-lab-rt]'); if (rt) rt.textContent = lvTxt(ui.v, x) + ' til ' + lvTxt(ui.v, y);
    }, function (x, y) { if (y - x < V.step) { if (x > V.lo) x = y - V.step; else y = x + V.step; } ui.lo = x; ui.hi = y; ui.touch.n = true; render(); });
    var go = q(m, '[data-lab-start]'); if (go) go.onclick = function () { var la = st().last; if (la) la.saved = true; ui.note = null; startRun(); };   // LABFX C8
    var dg = q(m, '[data-lab-dag]'); if (dg) dg.onclick = function () { var d = dagens(); if (!d) return; pick(d.v); ui.met = d.met; ui.n = 3; ui.touch = { v: true, met: true, n: true }; C.sound('ok'); render(); };
    var it = q(m, '[data-lab-intro]'); if (it) it.onclick = function () { ui.intro = true; render(); };
    var skb = q(m, '[data-lab-skills]'); if (skb) skb.onclick = function () { C.sound('tap'); C.openSkills(); };
    var nok = q(m, '[data-lab-noteok]'); if (nok) nok.onclick = function () { ui.note = null; render(); };
    var fo = q(m, '[data-lab-fok]'); if (fo) fo.onclick = function () { if (l.last) l.last.saved = true; if (kgOn()) kgEnd(); C.sound('tap'); C.save(); render(); };   // LAB3: fundet er set (viden er allerede gemt)
    all('[data-lab-brug]', function (b) { b.onclick = function () { var k = b.dataset.labBrug; if (l.last) l.last.saved = true; if (kgOn()) kgEnd(); C.save(); if (MASK[k] && C.openSt) C.openSt(MASK[k]); }; });
    // journal
    all('[data-lab-jv]', function (b) { b.onclick = function () { if (locked(b.dataset.labJv) && !l.journal.some(function (p) { return p.v === b.dataset.labJv; })) return; pick(b.dataset.labJv); C.sound('tap'); render(); }; });
    all('[data-lab-jmets] button', function (b) { b.onclick = function () { ui.met = b.getAttribute('data-lab-jmet'); C.sound('tap'); render(); }; });
    bindDual(m, 'data-lab-w0', 'data-lab-w1', ui.v, function (x, y) {
      q(m, '[data-lab-wt]').textContent = lvTxt(ui.v, x) + ' til ' + lvTxt(ui.v, y);
      q(m, '[data-lab-graf]').innerHTML = graphSVG(ui.v, ui.met, [x, y]);
    });
    var ws = q(m, '[data-lab-wsave]'); if (ws) ws.onclick = function () { var a = +q(m, '[data-lab-w0]').value, b = +q(m, '[data-lab-w1]').value; l.win[ui.v] = [Math.min(a, b), Math.max(a, b)]; l.winMet = l.winMet || {}; l.winMet[ui.v] = ui.met; C.save(); C.toast('Vinduet er gemt.'); render(); };
    var wd = q(m, '[data-lab-wdel]'); if (wd) wd.onclick = function () { delete l.win[ui.v]; C.save(); render(); };
    // LABFX: Lært-fanen og hybridanlægget
    all('[data-lae-test]', function (b) { b.onclick = function (ev) { ev.preventDefault(); var r = laertOf(b.dataset.laeTest); if (r) openWith({ akse: r.ax, param: r.v, note: 'Test sammenhængen "' + r.t + '": ' + lcN(VARS[r.v]) + ' på 3 niveauer, målt på ' + (AXN[r.ax] ? AXN[r.ax][0] : metNavn(r.ax)) + '.' }); }; });
    all('[data-lae-kurve]', function (b) { b.onclick = function (ev) { ev.preventDefault(); var r = laertOf(b.dataset.laeKurve); if (!r) return; pick(r.v); ui.met = r.ax; ui.tab = 'journal'; C.sound('tap'); render(); }; });
    all('details[data-lae]', function (d) { d.ontoggle = function () { if (d.open) ui.laeOpen = d.dataset.lae; else if (ui.laeOpen === d.dataset.lae) ui.laeOpen = null; }; });
    var lok = q(m, '[data-lae-ok]'); if (lok) lok.onclick = function () { var g = C.G(); g.kguide = g.kguide || {}; g.kguide.laert = true; C.save(); render(); };
    all('[data-lab-und]', function (b) { b.onclick = function () { var k = b.dataset.labUnd; openWith({ param: k, akse: topAxes(k)[0] || 'q', note: 'Undersøg ' + lcN(VARS[k]) + ' på 3 niveauer over hele skalaen. Det giver mest viden.' }); }; });
    var hyo = q(m, '[data-lab-hyopen]'); if (hyo) hyo.onclick = function () { if (C.openSt) C.openSt('hybrid'); };
    all('[data-lab-learn]', function (b) { b.onclick = function () { C.learn(b.dataset.labLearn); }; });
  }
  // ---------- 2.2 Kobbi guider det første forsøg (samme boble, pil og knapper som maskinernes Kobbi-guide i game.js) ----------
  function kgDone() { var g = C.G(); return !!(g.kguide && g.kguide.lab); }
  function kgOn() { return !kgDone() || ui.kgForce; }
  function kgEnd() { var g = C.G(); if (!g.kguide) g.kguide = {}; g.kguide.lab = true; ui.kgForce = false; C.save(); }
  // Trinene i den tilstand, laboratoriet står i nu. { sel, txt, done, next (forklaring med FORSTÅET), end (sidste trin) }
  function kgSteps() {
    var l = st(), tx = ui.touch;
    if (ui.tab === 'forsoeg') {
      if (l.run) return [{ nr: 5, sel: '.lab-run', txt: 'Forsøget kører. Hvert glas er en lille batch: mæsk, gæring og destillation i det små. Dit første forsøg er hurtigt; senere tager et forsøg ca. 3 minutter. Du kan lukke imens: 🔬 nederst i destilleriet tæller ned.', next: 'run' }];
      if (l.last && !l.last.saved) { var f0 = fundOf(l.last.v, l.last.met, l.last.n); return [{ nr: 6, sel: '.lb-bench', txt: 'Jeg har smagt på glassene! Farven viser, hvor meget ' + (l.last.met === 'fej' ? 'fejl' : metNavn(l.last.met)) + ' hver prøve havde, og glasset med ★ gav ' + (l.last.met === 'fej' ? 'færrest fejl' : 'mest') + '. Under bordet står, hvad det betyder, i ét sprog.', next: 'fund' }, { nr: 6, sel: f0 && !f0.flat ? '.lab-vid' : '[data-lab-fok]', txt: f0 && !f0.flat ? 'Prøverne er nu din viden, og stjernerne viser, hvor sikker den er. Den står ved skyderen i maskinen, så du kan se, hvad dit valg gør, før du starter. Du bestemmer selv, hvad du vælger.' : 'Fundet var lille, men det er også viden. Stjernerne viser, hvor sikker du er. Tryk Journal for at se målingerne som en kurve.', next: 'brug', end: true }]; }
      return [
        { nr: 1, sel: '[data-lab-vars]', txt: 'Vælg, hvad du vil ændre. Kun den ene ting bliver forskellig i prøverne, så du kan se præcis, hvad den gør.', done: function () { return tx.v; } },
        { nr: 2, sel: '[data-lab-mets]', txt: 'Vælg, hvad du vil måle: en akse fra smagshjulet (fx sødme), fejlnoterne, kvaliteten eller udbyttet.', done: function () { return tx.met; } },
        { nr: 3, sel: '[data-lab-lvls]', txt: 'Vælg, hvor mange prøver du vil lave, og hvor langt de spænder. Hver prøve får sin egen værdi. Alt andet er ens.', done: function () { return tx.n; } },
        { nr: 4, sel: '[data-lab-start]', txt: 'Tryk START FORSØG. Laboratoriet laver de små prøver (boksen "Hvad sker der, når du trykker?" forklarer det), og om lidt kan du se, hvilken der vandt.' }];
    }
    if (ui.tab === 'journal') {
      if (!l.journal.length) return [{ sel: '[data-lab-tab="forsoeg"]', txt: 'Journalen er tom endnu. Start med et forsøg.' }];
      var s = [{ sel: '[data-lab-graf]', txt: 'Det her er kurven. Hver orange prik er én prøve: vandret står det, du ændrede, lodret det, du målte. Den mørke kurve er den bedste linje gennem prikkerne. Hvor den topper, er målingen højest.', next: 'graf' }];
      if (q(document, '.modal.labm [data-lab-brug]')) s.push({ sel: '[data-lab-brug]', txt: 'Tryk SE DET I MASKINEN. Ved skyderen står nu, hvad dit valg gør ved smagen.', next: 'brug2' });
      else s.push({ sel: '[data-lab-jmets]', txt: 'Kurven er flad her. Prøv en anden måling, eller lav et nyt forsøg.', next: 'flad' });
      return s;
    }
    return [];
  }
  function kgApply(m) {
    var old = m.querySelector('.kg-box'); if (old) old.remove();
    [].slice.call(m.querySelectorAll('.coach-hl')).forEach(function (x) { x.classList.remove('coach-hl'); });
    if (!kgOn()) return;
    var steps = kgSteps(), n = steps.length, i, el = null, s = null;
    for (i = 0; i < n; i++) { var e = q(m, steps[i].sel); if (!e) continue; if ((steps[i].done && steps[i].done()) || (steps[i].next && ui.kgNext[steps[i].next])) continue; el = e; s = steps[i]; break; }
    if (!s) return;
    var first = ui.tab === 'forsoeg' && !st().run && n === 4, last = !!s.end;
    var hd = q(m, '.pn-tabs');
    var flatKb = s.nr === 6;   // 2.2 FX7 (B4): ved resultatet klæber Kobbi-boksen ikke øverst, så den ikke dækker glassene og teksten
    var skip = s.nr && s.nr - (ui.kgMax || 0) > 1 && s.nr <= 4 ? 'Trin ' + ((ui.kgMax || 0) + 1) + (s.nr - 1 > (ui.kgMax || 0) + 1 ? '-' + (s.nr - 1) : '') + ' er allerede valgt for dig. ' : '';   // 2.2 FX7 (C21): sig det, når guiden springer trin over
    if (s.nr) ui.kgMax = Math.max(ui.kgMax || 0, s.nr);
    hd.insertAdjacentHTML('afterend', '<div class="kg-box' + (flatKb ? ' kg-flat' : '') + '" role="status"><span class="kb-m">' + (window.mascotSVG ? mascotSVG('happy') : '🫖') + '</span><div class="kg-body"><small>Kobbi guider: dit første forsøg' + (s.nr ? ' · trin ' + s.nr + ' af 6' : '') + '</small>' +
      (ui.note && ui.tab === 'forsoeg' ? '<p class="kg-note">' + esc(ui.note) + '</p>' : '') + '<b class="kg-line">' + skip + s.txt + '</b><div class="kg-btns">' +
      (first && !ui.kgSug && i < 3 ? '<button class="btn small green" data-kg="sug">BRUG KOBBIS FORSLAG</button>' : '') +
      (s.next ? '<button class="btn small blue" data-kg="next">' + (last ? 'FORSTÅET ✓' : 'FORSTÅET ➜') + '</button>' : '') +
      (last ? '' : '<button class="btn small ghost" data-kg="off">Jeg klarer det selv</button>') + '</div></div></div>');
    var kb = q(m, '.kg-box');
    var sb = q(kb, '[data-kg="sug"]'); if (sb) sb.onclick = function (ev) {
      ev.stopPropagation();
      if (ui.touch.v) {   // LABFX B3: spilleren har selv valgt, hvad der ændres. Kobbi vælger kun målingen til den variabel
        var ta = topAxes(ui.v); if (ta.length) { ui.met = ta[0]; ui.note = VARS[ui.v].navn + ' flytter mest ' + AXN[ta[0]][1] + ', så vi måler ' + AXN[ta[0]][0] + '.'; }
      } else { var d = dagens(); if (d) { pick(d.v); ui.met = d.met; } }
      ui.n = 3; ui.touch.v = true; ui.touch.met = true; ui.kgSug = true; C.sound('ok'); render();   // fortsætter til trin 3 (antal prøver)
    };
    var nb = q(kb, '[data-kg="next"]'); if (nb) nb.onclick = function (ev) { ev.stopPropagation(); ui.kgNext[s.next] = true; if (s.end) kgEnd(); C.sound('tap'); render(); };
    var ob = q(kb, '[data-kg="off"]'); if (ob) ob.onclick = function (ev) { ev.stopPropagation(); kgEnd(); render(); };
    el.classList.add('coach-hl');
    var key = ui.tab + ':' + s.sel;
    if (ui.kgKey !== key) { ui.kgKey = key; setTimeout(function () { kgReveal(m, el); }, 250); }
  }
  // 2.2 FX7 (F22-SLUT B4): før rullede scrollIntoView feltet helt op under den klæbende Kobbi-boks, og foden dækkede resten.
  //   Nu rulles feltet frem mellem Kobbi-boksen og foden; ved resultatet (boksen klæber ikke) står Kobbis tekst og glassene sammen.
  function kgReveal(m, el) {
    if (!el || !el.isConnected || !m.isConnected) return;
    var mr = m.getBoundingClientRect(), kb = q(m, '.kg-box'), ft = q(m, '.pn-foot'), cs = function (e) { return e ? getComputedStyle(e).position : ''; };
    var top = mr.top + 8 + (kb && cs(kb) === 'sticky' ? kb.offsetHeight : 0), bot = ft && cs(ft) === 'sticky' ? ft.getBoundingClientRect().top : mr.bottom - 8;
    var r = el.getBoundingClientRect(), d = 0;
    if (kb && cs(kb) !== 'sticky') { d = kb.getBoundingClientRect().top - (mr.top + 8); if (r.bottom - d > bot) d = Math.min(r.top - top, r.bottom - bot); }   // Kobbi-boksen øverst, feltet under den
    else if (r.top < top) d = r.top - top;
    else if (r.bottom > bot) d = Math.min(r.top - top, r.bottom - bot);
    if (Math.abs(d) < 2) return;
    try { m.scrollBy({ top: d, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } catch (er) { m.scrollTop += d; }
  }

  function open(tab) {
    if (tab === 'spec') tab = 'laert';   // LAB3: specifikationerne er væk; gamle links viser det, du har lært
    if (tab && ['forsoeg', 'journal', 'laert'].indexOf(tab) >= 0) ui.tab = tab;
    try { laertSync(); } catch (e) { /* kun visning */ }
    if (!ui.touch.met && ui.met === 'q') { var ta0 = topAxes(ui.v); if (ta0.length) ui.met = ta0[0]; }   // LABFX B2: fornuftig standardmåling
    var m = C.modal('', { cls: 'station labm pn22 lab22' });
    m = m.querySelector('.modal'); m.innerHTML = body(); bind(m); kgApply(m);
  }
  // Maskinpanelets hovedfane: tre store kort og Kobbis dagens forsøg
  function panelHTML() {
    var l = st(), d = l.run ? null : dagens(), f = l.last && !l.last.saved ? fundOf(l.last.v, l.last.met, l.last.n) : null;
    var card = function (t, ik, nm, sub, hot) { return '<button class="lab-pcard' + (hot ? ' hot' : '') + '" data-lab-open="' + t + '"><span aria-hidden="true">' + ik + '</span><b>' + nm + '</b><small>' + sub + '</small></button>'; };
    var h = '<p class="muted small">Lav små forsøg: ændr én ting, og se hvad det gør ved smagen. Din viden står bagefter ved maskinernes skydere. ✓ Laboratoriet giver også alle flasker +5 % kvalitet.</p><div class="lab-pcards">' +
      card('forsoeg', '🔬', 'Forsøg', l.run ? 'kører nu' : 'ændr én ting', !!l.run) +
      card('journal', '📓', 'Journal', f ? '🔎 nyt fund' : l.journal.length + ' målinger', !!f) +
      card('laert', '📚', 'Din viden', (function () { try { laertSync(); } catch (e) { /* kun visning */ } return laertN() + '/' + LAERT.length + ' sammenhænge'; })(), false) + '</div>';
    if (d) h += kobbiCard(esc(d.txt), '<button class="btn small blue" data-lab-dag2>🧪 PRØV DET</button>', 'lab-dag');
    return h;
  }
  function bindPanel(m) {
    [].slice.call(m.querySelectorAll('[data-lab-open]')).forEach(function (b) { b.onclick = function () { open(b.dataset.labOpen); }; });
    var dg = m.querySelector('[data-lab-dag2]'); if (dg) dg.onclick = function () { var d = dagens(); if (d) openWith({ param: d.v, akse: d.met, note: d.txt }); };
  }
  // LABFX B9: kort status til hurtigstyringen
  function hsStatus() {
    if (!C) return ''; var l = st();
    if (l.run) return '🔬 Forsøg kører · ' + tidTxt(leftOf(l.run));
    if (l.last && !l.last.saved) return '🔎 Nyt fund venter';
    return '🎓 Lært ' + laertN() + '/' + LAERT.length;
  }
  // LAB3b: den faste chip i destilleriet, boblen over laboratoriet i 3D og "Mens du var væk"
  function chip() {
    if (!C || (C.owns && !C.owns())) return null; var l = st();
    if (l.run) return { txt: '🔬 ' + tidKort(leftOf(l.run)), cls: 'run', tip: 'Forsøg #' + l.run.n + ' kører. Tryk for at åbne laboratoriet.' };
    if (l.last && !l.last.seen && l.last.seen !== undefined) return { txt: '🔬 Klar!', cls: 'klar', tip: 'Forsøget er færdigt. Tryk for at se resultatet.' };
    return null;
  }
  function badge() {
    if (!C) return null; var l = st();
    if (l.run) return { kind: 'busy', text: tidKort(leftOf(l.run)), p: Math.max(0, Math.min(1, (C.now() - l.run.start) / (l.run.end - l.run.start))), s: l.run.start, e: l.run.end, open: { t: '__lab' } };
    if (l.last && l.last.seen === false) return { kind: 'labklar', open: { t: '__lab' } };
    return null;
  }
  function awayRow(at) {
    if (!C) return null; var l = st(), la = l.last;
    if (!la || la.seen !== false || !(la.t >= at) || !VARS[la.v]) return null;
    return '🔬 <b>Laboratoriet:</b> forsøg #' + la.n + ' med ' + esc(lcN(VARS[la.v])) + ' blev færdigt. Kobbi venter med at smage, til du åbner det.';
  }
  var api = { chip: chip, badge: badge, awayRow: awayRow, hsStatus: hsStatus, LAERT: LAERT, init: init, addVar: addVar, open: open, openWith: openWith, dagens: dagens, vidLvl: function (k) { return C ? vidLvl(k) : 0; }, vidStars: vidStars, vidHTML: vidHTML, vidPaint: vidPaint, forecastHTML: forecastHTML, viden: vidAll, panelHTML: panelHTML, bindPanel: bindPanel, VARS: VARS, state: function () { return C ? st() : null; } };
  if (typeof window !== 'undefined') window.Lab = api;
  return api;
})();
