// korn.js - Korn og røg (Fase 3, B7): malttyper, tørv i ppm, Røgeriet (koldrøg med bøg).
// API: Korn.init(ctx), Korn.mashHTML(), Korn.read(m), Korn.upd(m), Korn.cost(x, n), Korn.recOf(x, tmalt), Korn.yldF(extra),
//      Korn.useLot(lot, n), Korn.panelHTML(), Korn.bindPanel(m), Korn.lots(), Korn.MALT, Korn.PPM.
// Data i spillets gem: g.korn = { lots: [{ n, h, f, t }], run: null | { n, h, f, t, end } }
// Selve smagen regnes i profile.js (afsnit 2.2 og 2.3). Her laves kun valg, oplåsning, priser og røgeriets arbejde.
var Korn = (function () {
  'use strict';
  var C = null;
  var LOCK_PPM = 'l24', LOCK_ROEG = 'l24';
  var MALT = [
    { id: 'destillerimalt', navn: 'Destillerimalt', pct: 0, ikon: '🌾', note: 'Standard. Ren og kiksagtig.' },
    { id: 'pilsner', navn: 'Pilsnermalt', pct: -0.05, ikon: '🍺', note: 'Lidt mere kornsmag (K +0,5), men 1 % mindre udbytte. 5 % billigere.' },
    { id: 'oekologisk', navn: 'Økologisk', pct: 0.25, ikon: '🌱', note: 'Lidt mere kornsmag (K +0,3), 2 % mindre udbytte, og gæringen giver mere. +25 %. Flasken får etiketten Økologisk og sælges ×1,08.' },
    { id: 'gamle', navn: 'Gamle kornsorter', pct: 0.40, ikon: '🌾', note: 'Rugbrød og krydret korn (K +1,5, KR +0,75), men 12 % mindre udbytte. +40 %. Flasken får etiketten Gammel kornsort (krydret korn) og sælges ×1,12.' }
  ];
  var PPM = [0, 10, 25, 50, 80];
  var PPM_PCT = 0.15 / 25;   // +15 % pr. 25 ppm
  var ui = { n: 1, h: 24, f: 0, t: 30 };
  var timer = null;

  function st() { var g = C.G(); if (!g.korn) g.korn = { lots: [], run: null }; g.korn.lots = g.korn.lots || []; return g.korn; }
  function init(ctx) { C = ctx; if (!timer) timer = setInterval(tick, 1000); }
  function done(id) { return C.isDone(id); }
  function ppmLocked(p) { return p > 25 && !done(LOCK_PPM); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function maltOf(id) { for (var i = 0; i < MALT.length; i++) if (MALT[i].id === id) return MALT[i]; return MALT[0]; }
  function lotName(l) { return '🌳 ' + l.h + ' t · ' + (l.f ? 'fugtig' : 'tør') + ' · ' + l.t + ' °C'; }
  function lots() { return st().lots; }

  // ---------- priser og udbytte ----------
  // x = { malt, ppm, lot }. Priser er procenter af maltprisen pr. sæk.
  function cost(x, n) {
    if (!x || x.lot) return 0;
    return r1(C.price('malt') * n * (maltOf(x.malt).pct + (x.ppm || 0) * PPM_PCT));
  }
  // Valgene som de lægges ind i batchens opskrift (rec)
  function recOf(x, tmalt) {
    var r = { malt: x ? x.malt : 'destillerimalt', ppm: tmalt ? 50 : (x ? x.ppm : 0) };
    if (x && x.lot) { r.roegH = x.lot.h; r.roegF = x.lot.f ? 1 : 0; r.roegT = x.lot.t; }
    return r;
  }
  // Det profilen ændrer i udbyttet af malt og røg (forholdet til standardopskriften)
  function yldF(rec) {
    if (!rec || !window.Profile) return 1;
    var a = Profile.newMake(optsOf(rec)), b = Profile.newMake({ type: 'whisky' });
    return a.yld && b.yld ? a.yld / b.yld : 1;
  }
  // Opskriftens felter oversat til Profile.newMake (bruges af game.js makeProf)
  function optsOf(rec) {
    var o = { type: 'whisky', maeskT: 64, toerv: rec.ppm || 0 };
    o.malt = rec.malt === 'gamle' ? 'destillerimalt' : (rec.malt || 'destillerimalt');
    o.gamle = rec.malt === 'gamle' ? 1 : 0;
    if (rec.roegH > 0) o.roeg = { h: rec.roegH, fugtig: !!rec.roegF, temp: rec.roegT != null ? rec.roegT : 30 };
    return o;
  }
  // Planen og andre automatiske batches: spillerens sidste valg i mæskekarret (gemt i spillets indstillinger)
  function plan() {
    var set = C.setGet, pp = +set('kppm', 0); if (ppmLocked(pp)) pp = 0;
    var li = set('krl', ''), lot = li !== '' && li != null ? st().lots[+li] : null;
    return { malt: set('kmalt', 'destillerimalt'), ppm: pp, lot: lot || null };
  }
  function useLot(lot, n) {
    var s = st(), i = s.lots.indexOf(lot); if (i < 0) return;
    lot.n -= n; if (lot.n <= 0) s.lots.splice(i, 1);
  }

  // ---------- valg i mæskekarret (whisky) ----------
  function mashHTML() {
    var g = C.G(), s = st(), seg = C.seg, set = C.setGet;
    var mo = MALT.map(function (m) { return { v: m.id, t: m.ikon + ' ' + m.navn + (m.pct ? ' · ' + (m.pct > 0 ? '+' : '−') + Math.round(Math.abs(m.pct) * 100) + ' %' : '') }; });
    var po = PPM.map(function (p) {
      var lk = ppmLocked(p);
      return { v: String(p), t: lk ? '🔒 ' + p + ' ppm' : p + ' ppm' + (p === 0 && !done(LOCK_PPM) ? ' · anbefalet' : ''), dis: lk };
    });
    var lo = [{ v: '', t: 'Ingen røgeri-malt' }].concat(s.lots.map(function (l, i) { return { v: String(i), t: lotName(l) + ' ×' + l.n }; }));
    var selM = Math.max(0, MALT.map(function (m) { return m.id; }).indexOf(set('kmalt', 'destillerimalt')));
    var selP = Math.max(0, PPM.indexOf(+set('kppm', 0))); if (po[selP].dis) selP = 0;
    var h = '<div class="korn-box"><label>Malttype <small class="muted">(prisen er i forhold til almindelig malt)</small></label>' + seg('kmalt', mo, selM) +
      '<p class="muted small k-mnote"></p>' +
      '<label>Tørv i malten <small class="muted">(ppm fenoler · røg er en smagsstil, ikke et kvalitetsmål · i spillet betaler røg-fans +15 % pr. 25 ppm)</small></label>' + seg('kppm', po, selP) +
      (done(LOCK_PPM) ? '' : '<p class="muted small">🔒 50 og 80 ppm: lektion <b>' + C.lt(LOCK_PPM) + '</b> <button class="btn small blue" data-learn="' + LOCK_PPM + '">LÆR</button> Indtil da er 0 ppm anbefalet.</p>');
    if (s.lots.length) h += '<label>Bøgrøget malt fra 🌳 Røgeriet</label>' + seg('krl', lo, 0) + '<p class="muted small">Røgeri-malt bruges i stedet for sække fra siloen.</p>';
    else if (C.owns('roegeri')) h += '<p class="muted small">🌳 Røgeriet har ingen færdig malt. Røg malt i røgeriet for at få bøgrøg.</p>';
    return h + '<p class="k-cost small"></p></div>';
  }
  function read(m) {
    var q = function (n) { var b = m.querySelector('[data-seg="' + n + '"] .sel'); return b ? b.dataset.v : null; };
    var mk = q('kmalt'); if (mk == null) return null;
    var pp = +(q('kppm') || 0); if (ppmLocked(pp)) pp = 0;
    var li = q('krl'), lot = li !== null && li !== '' && li != null ? st().lots[+li] : null;
    return { malt: mk, ppm: pp, lot: lot || null };
  }
  function upd(m) {
    var x = read(m); if (!x) return;
    var nb = m.querySelector('[data-seg="n"] .sel'), n = nb ? +nb.dataset.v || 1 : 1;
    var a = m.querySelector('.k-mnote'), b = m.querySelector('.k-cost');
    if (a) a.textContent = maltOf(x.malt).note;
    if (b) {
      var c = cost(x, n);
      b.textContent = x.lot ? 'Røgeri-malt: ingen ekstra pris.' : (c === 0 ? 'Ingen merpris.' : (c > 0 ? 'Merpris: +' : 'Besparelse: −') + Math.abs(c).toString().replace('.', ',') + ' mønter for ' + n + ' sæk' + (n > 1 ? 'ke' : '') + '.');
    }
  }

  // ---------- Røgeriet ----------
  function roegStyrke(h, f) { var rb = 3 * (1 - Math.exp(-h / 24)) * (f ? 1.3 : 1); return rb < 1.5 ? 'let røg' : rb < 2.4 ? 'mellem røg' : 'kraftig røg'; }
  function fmtT(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' sek' : s + ' sek'; }
  var SPAANER = 0.4;   // mønter pr. sæk pr. 24 t røgning (bøgespåner)
  function spaaner(n, h) { return r1(SPAANER * n * h / 24); }
  function secsOf(h) { return Math.max(10, Math.round(h * 1.5)); }
  function panelHTML() {
    var g = C.G(), s = st(), h = '';
    h += '<p class="muted small">Røgeriet koldrøger malt med bøg, før den mæskes. Røgen sætter sig i malten, og smagen følger med til new make. Jo længere tid, jo kraftigere røg.</p>';
    if (s.run) {
      var r = s.run, tot = secsOf(r.h) * 1000, left = r.end - C.now();
      h += '<h4>Røgen ryger</h4><p class="small">' + r.n + ' sæk · ' + lotName(r) + '</p><div class="pbar"><i style="width:' + Math.max(0, Math.min(100, 100 * (1 - left / tot))) + '%"></i></div><p class="muted small">Færdig om ' + fmtT(left) + '.</p>';
    } else {
      var maxN = Math.min(6, g.inv.malt); if (ui.n > maxN) ui.n = Math.max(1, maxN);
      var b = function (key, val, txt) { return '<button data-k-' + key + '="' + val + '" class="' + (ui[key] === val ? 'sel' : '') + '">' + txt + '</button>'; };
      h += '<h4>Røg malt</h4><label>Sække malt <small class="muted">(du har ' + g.inv.malt + ')</small></label><div class="seg seg3 k-seg">' + [1, 2, 4, 6].map(function (n) { return '<button data-k-n="' + n + '" class="' + (ui.n === n ? 'sel' : '') + '" ' + (n > g.inv.malt ? 'disabled' : '') + '>' + n + '</button>'; }).join('') + '</div>';
      h += '<label>Røgtid</label><div class="seg seg3 k-seg">' + [12, 24, 36, 48].map(function (t) { return b('h', t, t + ' t'); }).join('') + '</div>';
      h += '<label>Malten</label><div class="seg k-seg">' + b('f', 0, 'Tør malt') + b('f', 1, 'Fugtig malt') + '</div>';
      h += '<label>Temperatur</label><div class="seg seg3 k-seg">' + [20, 30, 40, 50, 60].map(function (t) { return b('t', t, t + ' °C'); }).join('') + '</div>';
      var y = yldF({ roegH: ui.h, roegF: ui.f, roegT: ui.t });
      h += '<p class="small">Bøgespåner: <b>' + String(spaaner(Math.min(ui.n, Math.max(1, g.inv.malt)), ui.h)).replace('.', ',') + '</b> mønter (0,4 pr. sæk pr. 24 t).</p>';
      h += '<p class="small">Forventet: <b>' + roegStyrke(ui.h, ui.f) + '</b> · udbytte ×' + y.toFixed(2).replace('.', ',') + '. Fugtig malt giver kraftigere røg, men taber udbytte over 50 °C (−1 % pr. °C). Tør malt tåler varmen.</p>';
      h += '<button class="btn green wide" data-k-go="1" ' + (g.inv.malt < 1 ? 'disabled' : '') + '>START RØGNING · ' + secsOf(ui.h) + ' sek</button>';
      if (g.inv.malt < 1) h += '<p class="warn small">Du har ingen malt. Køb malt i 🌾 kornsiloen.</p>';
    }
    if (s.lots.length) h += '<h4>Færdig malt</h4><div class="buf-list">' + s.lots.map(function (l) { return '<span class="buf-chip">' + lotName(l) + ' <b>×' + l.n + '</b></span>'; }).join('') + '</div><p class="muted small">Vælg den i 🥣 mæskekarret, når du mæsker whisky.</p>';
    return h;
  }
  function bindPanel(m) {
    var all = function (s2, f) { [].slice.call(m.querySelectorAll(s2)).forEach(f); };
    ['n', 'h', 'f', 't'].forEach(function (k) {
      all('[data-k-' + k + ']', function (b) { b.onclick = function () { ui[k] = +b.getAttribute('data-k-' + k); C.rerender(); }; });
    });
    all('[data-k-go]', function (b) { b.onclick = start; });
  }
  function start() {
    var g = C.G(), s = st(); if (s.run) return;
    var n = Math.min(ui.n, g.inv.malt); if (n < 1) { C.toast('Du har ingen malt at røge.'); return; }
    var cost = spaaner(n, ui.h); if (C.coins() < cost) { C.toast('Du mangler ' + String(cost).replace('.', ',') + ' mønter til bøgespåner.'); return; }
    g.inv.malt -= n; if (cost > 0) C.spend(cost);
    s.run = { n: n, h: ui.h, f: ui.f ? 1 : 0, t: ui.t, end: C.now() + secsOf(ui.h) * 1000 };
    C.sound('buy'); C.save(); C.rerender();
  }
  function finish() {
    var s = st(), r = s.run; if (!r) return;
    var ex = null;
    s.lots.forEach(function (l) { if (l.h === r.h && l.f === r.f && l.t === r.t) ex = l; });
    if (ex) ex.n += r.n; else s.lots.push({ n: r.n, h: r.h, f: r.f, t: r.t });
    s.run = null; C.sound('done'); C.toast('🌳 Røgningen er færdig: ' + r.n + ' sæk bøgrøget malt.'); C.save(); C.refresh();
  }
  function tick() {
    if (!C) return;
    var s = C.G().korn; if (!s || !s.run) return;
    if (C.now() >= s.run.end) finish(); else C.refresh();
  }

  return { init: init, MALT: MALT, PPM: PPM, mashHTML: mashHTML, read: read, upd: upd, cost: cost, recOf: recOf, yldF: yldF, optsOf: optsOf, useLot: useLot, plan: plan, lots: lots, panelHTML: panelHTML, bindPanel: bindPanel, ppmLocked: ppmLocked };
})();
