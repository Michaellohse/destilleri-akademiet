// vaerksted.js - Fadværkstedet (Fase 5a, B14): køb rå fade, ristning, brænding, sæsonering og tomme fade (g.tomFade).
// Game.js giver ctx via Vaerksted.init({...}) (ligesom Korn og Hybrid). Panelet tilføjes via Hooks.on('stationPanel').
// Data i spillets gem:
//   g.tomFade = [{ id, type, V, genbrug, char, ristning: {T, t}|null, saesonering: {type, m}|null }]  (B13 læser listen til "fyld fra eget fad")
//   g.vaerk   = { run: null | { cask, kind, label, start, end }, nid }   (ét job ad gangen; fadet er ude af tomFade, mens det arbejdes på)
//   2.2 N11b1: f.res = destillationsplanens id. Fadet er reserveret til planen (planen køber, rister og brænder det selv) og kan ikke vælges, sælges eller fyldes manuelt.
// Selve smagen regnes i profile.js. Her laves kun valg, priser, job og data.
var Vaerksted = (function () {
  'use strict';
  var C = null;
  var MAX = 12;                       // højst så mange tomme fade
  var P_RIST = 15, P_BRAEND = 10;     // pris pr. fad
  var SIZES = [50, 200, 500], SIZE_F = { 50: 0.45, 200: 1, 500: 1.9 };
  var CAP = [1.0, 0.5, 0.25, 0.1];
  var FADE = {
    nyAmEg:  { navn: 'Nyt amerikansk eg', ikon: '🌳', nyt: true, note: 'Meget vanilje og kokos, hurtig modning. Risiko for træet smag, hvis den ligger for længe.' },
    nyEuEg:  { navn: 'Nyt europæisk eg', ikon: '🌲', nyt: true, note: 'Krydret og tør: kanel, nellike og lidt vanilje. Kan give tannin.' },
    bjergeg: { navn: 'Tæt bjergeg', ikon: '⛰️', nyt: true, note: 'Tæt træ med peber og nellike. Modner roligt og tåler lange år.' },
    bourbon: { navn: 'Ex-bourbon', ikon: '🥃', nyt: false, note: 'Vanilje og honning. Fadet er brugt og allerede ristet.' },
    oloroso: { navn: 'Ex-oloroso (sherry)', ikon: '🍷', nyt: false, note: 'Tørret frugt, nød og krydderi.' },
    px:      { navn: 'Ex-PX (sherry)', ikon: '🍇', nyt: false, note: 'Rosiner, figner og mørk sirup.' },
    portvin: { navn: 'Ex-portvin', ikon: '🍷', nyt: false, note: 'Røde bær, blommer og sødme.' },
    roedvin: { navn: 'Ex-rødvin', ikon: '🍒', nyt: false, note: 'Bær, tannin og krydderi.' }
  };
  var FADKEYS = ['nyAmEg', 'nyEuEg', 'bjergeg', 'bourbon', 'oloroso', 'px', 'portvin', 'roedvin'];
  var PRESET = { let: { T: 185, t: 25, navn: 'Let', note: 'Friskt træ med lidt vanilje.' }, medium: { T: 195, t: 35, navn: 'Medium', note: 'Mere vanilje, brød og krydderi.' }, kraftig: { T: 205, t: 45, navn: 'Kraftig', note: 'Ristet, krydret og dyb.' } };
  var CHAR = ['Ingen char', 'Let char: lidt karamel', 'Mellem char: karamel og toffee', 'Kraftig char: karamel, toffee og mindre kokos', 'Meget kraftig char: dyb karamel, mindre kokos'];
  var SAES = {
    gin:     { navn: 'Gin', ikon: '🍸', note: 'Urteagtige og krydrede toner.', gray: true, kilde: ['gin'], per: 0, mark: 6 },
    akvavit: { navn: 'Akvavit', ikon: '🥃', note: 'Kommen og krydderi.', per: 6 },
    rom:     { navn: 'Rom', ikon: '🥥', note: 'Frugt og lidt sødme.', kilde: ['rum_let', 'rum_funky', 'rum_lagret'], mark: 7 },
    sherry:  { navn: 'Sherry', ikon: '🍷', note: 'Tørret frugt og sødme.', per: 8 },
    negroni: { navn: 'Negroni', ikon: '🍹', note: 'Bitter appelsin og krydderi.', gray: true, per: 10 }
  };
  var SAESKEYS = ['gin', 'akvavit', 'rom', 'sherry', 'negroni'];
  var MONTHS = [1, 3, 6, 12];
  var RIST_DUR = 20000, BRAEND_DUR = 15000;   // ristning og brænding, i millisekunder (spillets tid)
  var ui = { type: 'nyAmEg', V: 200, sel: null, rp: 'medium', T: 195, t: 35, char: 3, saes: 'rom', m: 6, kilde: 'eget' };
  var wired = false;

  function st() { var g = C.G(); if (!g.tomFade) g.tomFade = []; if (!g.vaerk) g.vaerk = { run: null, nid: 1 }; return g.vaerk; }
  function lager() { st(); return C.G().tomFade; }
  function init(ctx) {
    C = ctx;
    if (!wired) {
      wired = true;
      Hooks.on('stationPanel', function (d) { if (d.id === 'fadvaerksted') d.html.push(panelHTML()); });
      Hooks.on('caskTapped', function (d) { tilbage(d.cask); });
      Hooks.on('tick', function () { tick(); });
      document.addEventListener('click', onClick);
      document.addEventListener('input', onInput);
    }
  }

  // ---------- hjælp ----------
  function r1(x) { return Math.round(x * 10) / 10; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function tau(T, t) { return Math.max(0, (T - 175) / 10 * Math.sqrt(t / 35)); }
  function nyEg(type) { return !!(FADE[type] && FADE[type].nyt); }
  function prisFad(type, V) { return Math.max(1, Math.round(C.fadPris(type) * SIZE_F[V] * (C.disc ? C.disc() : 1))); }
  function fmtDur(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s'; }
  function nyId() { var s = st(), mx = s.nid || 1; lager().forEach(function (f) { mx = Math.max(mx, (+f.id || 0) + 1); }); if (s.run && s.run.cask) mx = Math.max(mx, (+s.run.cask.id || 0) + 1); s.nid = mx + 1; return mx; }
  function antal() { return lager().length + (st().run ? 1 : 0); }
  function nameOf(f) { return (FADE[f.type] ? FADE[f.type].navn : f.type) + ' · ' + f.V + ' L'; }
  function tagsOf(f) {
    var t = [];
    t.push(f.genbrug ? 'brugt ' + f.genbrug + ' gang' + (f.genbrug > 1 ? 'e' : '') : 'ubrugt');
    if (f.ristning) t.push('ristet ' + f.ristning.T + ' °C / ' + f.ristning.t + ' min');
    if (f.char) t.push('char ' + f.char);
    if (f.saesonering) t.push('sæsoneret med ' + SAES[f.saesonering.type].navn.toLowerCase() + ' i ' + f.saesonering.m + ' mdr.');
    return t.join(' · ');
  }
  function find(id) { var a = lager(); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function sel() { var f = find(ui.sel); if (f && f.res) f = null; if (!f && frie().length) { f = frie()[0]; ui.sel = f.id; } return f; }
  function profFad(f) { var o = { type: f.type, V: f.V, genbrug: f.genbrug || 0, char: f.char || 0 }; if (f.ristning) o.ristning = { T: f.ristning.T, t: f.ristning.t }; if (f.saesonering) o.saesonering = { type: f.saesonering.type, m: f.saesonering.m }; if (f.b0 != null) o.b0 = f.b0; return o; }
  // Forventet smagshjul: standard new make modnet 5 år i fadet
  function wheelFor(fad) {
    try {
      if (!window.Profile || !window.Wheel) return '';
      var nm = Profile.newMake({ type: 'whisky' });
      var mat = Profile.matureSegments(nm, fad, [{ lager: 'normal', aar: 5 }]);
      var bot = Profile.bottle(mat, { styrke: 46, koelefilter: false });
      return '<span class="vk-wheel">' + Wheel.svg(bot, { size: 'small' }) + '</span>';
    } catch (e) { return ''; }
  }
  // 2.2 N11a (punkt 6): når pladsen spærrer, siger værkstedet hvorfor og hvad man gør
  function brugte() { return frie().filter(function (f) { return (f.genbrug || 0) > 0; }); }
  function frie() { return lager().filter(function (f) { return !f.res; }); }
  function fuldtHTML() {
    var u = brugte(), sum = function (a) { return C.tomScrap ? a.reduce(function (t, f) { return t + C.tomScrap(f); }, 0) : 0; };
    var h = '<div class="vk-full"><b>📦 Værkstedet er fuldt (' + antal() + '/' + MAX + ' fade).</b><small>Du kan ikke købe et nyt fad, før der er plads. Sælg gamle fade til bødkeren først, eller brug et tomt fad, når du fylder new make i 🛢️ fadreolen.</small>';
    if (u.length) h += '<button class="btn orange wide" data-tomsell="used">♻️ SÆLG ' + u.length + ' BRUGTE FADE' + (C.tomScrap ? ' · ' + sum(u) + ' ' + C.COIN : '') + '</button>';
    else if (frie().length) h += '<button class="btn orange wide" data-tomsell="all">♻️ SÆLG ALLE ' + frie().length + ' TOMME FADE' + (C.tomScrap ? ' · ' + sum(frie()) + ' ' + C.COIN : '') + '</button>';
    return h + '</div>';
  }
  // Hvorfor kan det valgte fad ikke ristes? Peg på et fad, der kan, eller på at købe et (og sælge først, hvis der er fuldt)
  function ristHvad() {
    var andet = frie().filter(function (f) { return nyEg(f.type) && !f.ristning && !f.genbrug; })[0];
    if (andet) return ' Vælg et ubrugt egefad i listen ovenfor, fx ' + esc(nameOf(andet)) + '.';
    if (antal() >= MAX) return ' <b>Værkstedet er fuldt</b>, så du kan ikke købe et nyt. Sælg gamle fade først (knappen øverst), og køb så et nyt egefad.';
    return ' Køb et nyt egefad ovenfor, så kan du riste det.';
  }
  function hvorforIkke(busy, pris) {
    if (busy) return '<p class="muted small">⏳ Værkstedet arbejder allerede. Vent, til det er færdigt.</p>';
    if (C.coins() < pris) return '<p class="muted small">💰 Du mangler ' + Math.ceil(pris - C.coins()) + ' ' + C.COIN + '.</p>';
    return '';
  }
  function lock(id) { return '<p class="muted small">🔒 Lektion: ' + esc(C.lt(id)) + ' <button class="btn small blue" data-learn="' + id + '">LÆR</button></p>'; }

  // ---------- sæsonerings-spiritus ----------
  function flasker(V) { return Math.max(1, Math.round(V / 50)); }
  function stockLots(skus) { return C.G().stock.filter(function (l) { return l.qty > 0 && l.rel !== false && skus.indexOf(l.sku) >= 0; }); }
  function stockQty(skus) { return stockLots(skus).reduce(function (a, l) { return a + l.qty; }, 0); }
  function takeStock(skus, n) {
    stockLots(skus).forEach(function (l) { if (n <= 0) return; var k = Math.min(l.qty, n); l.qty -= k; n -= k; });
    var g = C.G(); g.stock = g.stock.filter(function (l) { return l.qty > 0; });
  }
  // { eget: kan bruges, koeb: pris hvis købt, pris: valgt pris, kilde }
  function saesPlan(type, V) {
    var s = SAES[type], n = flasker(V), r = { n: n, eget: 0, brugEget: false, pris: 0 };
    if (s.kilde) {
      r.har = stockQty(s.kilde);
      r.koeb = n * s.mark;
      r.eget = r.har >= n;
      var k = ui.kilde === 'koeb' || !r.eget ? 'koeb' : 'eget';
      r.brugEget = k === 'eget'; r.pris = k === 'eget' ? 0 : r.koeb;
    } else r.pris = n * s.per, r.koeb = r.pris;
    return r;
  }

  // ---------- job ----------
  function startJob(f, kind, label, dur, data) {
    var s = st();
    if (s.run) { C.toast('Værkstedet arbejder allerede på et fad'); return; }
    var a = lager(), i = a.indexOf(f); if (i < 0) return;
    a.splice(i, 1);
    s.run = { cask: f, kind: kind, label: label, start: C.now(), end: C.now() + dur, data: data };
    C.sound('buy'); C.save(); C.rerender();
  }
  var ACT = {
    rist: function (c, d) { c.ristning = { T: d.T, t: d.t }; },
    braend: function (c, d) { c.char = d.char; },
    saes: function (c, d) { c.saesonering = { type: d.type, m: d.m }; }
  };
  function finish() {
    var s = st(), r = s.run; if (!r) return;
    if (ACT[r.kind]) ACT[r.kind](r.cask, r.data || {});
    lager().push(r.cask); s.run = null;
    if (!r.cask.res) ui.sel = r.cask.id;
    C.toast('🔨 ' + r.label + ' er færdig. ' + (r.cask.res ? 'Planens fad er klar.' : 'Fadet ligger klar i værkstedet.'));
    C.sound('ding'); C.save(); C.rerender();
  }
  function tick() {
    var s = st(); if (!s.run) return;
    if (C.now() >= s.run.end) { finish(); return; }
    var el = document.querySelector('.vk-run');
    if (el) { var p = Math.min(1, (C.now() - s.run.start) / (s.run.end - s.run.start)); el.querySelector('i').style.width = p * 100 + '%'; el.querySelector('.vk-left').textContent = fmtDur(s.run.end - C.now()); }
  }

  // ---------- tappede fade tilbage ----------
  function tilbage(c) {
    if (!c || !C.isDone('l27')) return;
    var sp = c.spec || {}, ty = sp.type || c.type || 'bourbon';
    if (ty === 'sherry') ty = 'oloroso';
    if (!FADE[ty]) ty = 'bourbon';
    var gb = sp.genbrug != null ? sp.genbrug : (sp.C != null ? Math.max(0, CAP.reduce(function (b, v, i) { return Math.abs(v - sp.C) < Math.abs(CAP[b] - sp.C) ? i : b; }, 0)) : 0);
    var V = SIZES.indexOf(sp.V) >= 0 ? sp.V : 200;
    var f = { id: nyId(), type: ty, V: V, genbrug: gb + 1, char: sp.char || 0, ristning: sp.ristning ? { T: sp.ristning.T, t: sp.ristning.t } : null, saesonering: null };
    if (sp.b0 != null) f.b0 = sp.b0;
    var a = lager();
    if (antal() >= MAX) {   // fuldt: det ældste (mest brugte) fad går som brænde
      var w = -1; a.forEach(function (x, i) { if (!x.res && (w < 0 || (x.genbrug || 0) > (a[w].genbrug || 0))) w = i; });
      if (w >= 0) { a.splice(w, 1); C.addCoins(1); C.toast('Værkstedet var fuldt: det mest brugte fad blev solgt som brænde (+1)'); }
    }
    a.push(f);
    C.toast('🛢️ Det tappede fad er tilbage i fadværkstedet som tomt fad.');
    C.save(); C.rerender();
  }

  // ---------- handlinger (spillerens klik) ----------
  function koeb() {
    var f = FADE[ui.type]; if (!f) return;
    if (antal() >= MAX) { C.toast('📦 Værkstedet er fuldt (' + MAX + ' fade). Sælg gamle fade til bødkeren først'); return; }
    var p = prisFad(ui.type, ui.V);
    if (C.coins() < p) { C.toast('Ikke nok mønter'); return; }
    C.spend(p);
    var id = nyId();
    lager().push({ id: id, type: ui.type, V: ui.V, genbrug: 0, char: 0, ristning: null, saesonering: null });
    ui.sel = id;
    C.sound('buy'); C.toast('🛢️ ' + f.navn + ' ' + ui.V + ' L er købt og ligger i værkstedet'); C.save(); C.rerender();
  }
  function ristStart() {
    var f = sel(); if (!f || !nyEg(f.type) || f.ristning || f.genbrug) { C.toast('🔥 Det fad kan ikke ristes.' + ristHvad().replace(/<[^>]+>/g, '')); return; }
    if (C.coins() < P_RIST) { C.toast('Ikke nok mønter'); return; }
    var T = ui.T, t = ui.t;
    C.spend(P_RIST);
    startJob(f, 'rist', 'Ristning ' + T + ' °C i ' + t + ' min', RIST_DUR, { T: T, t: t });
  }
  function braendStart() {
    var f = sel(); if (!f) return;
    if (C.coins() < P_BRAEND) { C.toast('Ikke nok mønter'); return; }
    C.spend(P_BRAEND);
    startJob(f, 'braend', 'Brænding (char ' + ui.char + ')', BRAEND_DUR, { char: ui.char });
  }
  function saesStart() {
    var f = sel(); if (!f || f.saesonering) return;
    var pl = saesPlan(ui.saes, f.V);
    if (C.coins() < pl.pris) { C.toast('Ikke nok mønter'); return; }
    if (pl.brugEget) takeStock(SAES[ui.saes].kilde, pl.n);
    if (pl.pris) C.spend(pl.pris);
    var dur = Math.round(ui.m / 12 * C.YEAR);
    startJob(f, 'saes', 'Sæsonering med ' + SAES[ui.saes].navn.toLowerCase() + ' i ' + ui.m + ' mdr.', dur, { type: ui.saes, m: ui.m });
  }
  function braende(id) { var f = find(id); if (!f || f.res || (f.genbrug || 0) < 3) return; var a = lager(); a.splice(a.indexOf(f), 1); C.addCoins(1); C.toast('Fadet er solgt som brænde (+1)'); C.save(); C.rerender(); }

  // ---------- 2.2 N11b1: destillationsplanens eget fad ----------
  // Planen køber et råt fad (reserveret med res = planens id), rister og brænder det, når værkstedet er ledigt, og fylder det, når det er klar.
  // Betalingen sker i game.js (planens forskud); her laves kun fadet og jobbet.
  function room() { return antal() < MAX; }
  function busy() { return !!st().run; }
  function job() { return st().run; }
  function planKoeb(type, V, res) {
    if (!room() || !FADE[type]) return null;
    var f = { id: nyId(), type: type, V: V, genbrug: 0, char: 0, ristning: null, saesonering: null, res: res };
    lager().push(f); C.save(); C.rerender(); return f;
  }
  function planJob(f, kind, d) {
    var s = st(); if (s.run) return false;
    var a = lager(), i = a.indexOf(f); if (i < 0) return false;
    a.splice(i, 1);
    var lbl = kind === 'rist' ? '📋 Plan · Ristning ' + d.T + ' °C i ' + d.t + ' min' : '📋 Plan · Brænding (char ' + d.char + ')';
    s.run = { cask: f, kind: kind, label: lbl, start: C.now(), end: C.now() + (kind === 'rist' ? RIST_DUR : BRAEND_DUR), data: d };
    C.save(); C.rerender(); return true;
  }
  // Passer fadet til planens opskrift? spec = { type, V, rist: {T, t}|null, char }
  function passer(f, sp) {
    var r = f.ristning, rOk = sp.rist ? !!(r && r.T === sp.rist.T && r.t === sp.rist.t) : !r;
    return f.type === sp.type && f.V === sp.V && !(f.genbrug || 0) && !f.saesonering && rOk && (f.char || 0) === (sp.char || 0);
  }
  // Ledige, færdige fade, der passer (frie, eller reserveret af planen fri)
  function match(sp, fri) { return lager().filter(function (f) { return (!f.res || f.res === fri) && passer(f, sp); }); }
  function tag(f) { var a = lager(), i = a.indexOf(f); if (i < 0) return false; a.splice(i, 1); return true; }

  function onClick(e) {
    var b = e.target.closest ? e.target.closest('[data-vk]') : null; if (!b || !b.closest('.vk-box')) return;
    e.preventDefault();
    var k = b.dataset.vk, v = b.dataset.v;
    if (k === 'type') ui.type = v;
    else if (k === 'size') ui.V = +v;
    else if (k === 'buy') return koeb();
    else if (k === 'pick') { var pf = find(+v); if (pf && !pf.res) ui.sel = +v; }
    else if (k === 'rp') { ui.rp = v; if (PRESET[v]) { ui.T = PRESET[v].T; ui.t = PRESET[v].t; } }
    else if (k === 'char') ui.char = +v;
    else if (k === 'saes') ui.saes = v;
    else if (k === 'm') ui.m = +v;
    else if (k === 'kilde') ui.kilde = v;
    else if (k === 'rist') return ristStart();
    else if (k === 'braend') return braendStart();
    else if (k === 'saesgo') return saesStart();
    else if (k === 'ved') return braende(+v);
    C.rerender();
  }
  function onInput(e) {
    var r = e.target; if (!r.classList || !r.classList.contains('vk-range')) return;
    var box = r.closest('.vk-box'); if (!box) return;
    if (r.dataset.vk === 'T') ui.T = +r.value; else ui.t = +r.value;
    ui.rp = 'eget';
    var o = box.querySelector('.vk-tt'); if (o) o.textContent = ui.T + ' °C · ' + ui.t + ' min';
    var w = box.querySelector('.vk-warn'); if (w) w.style.display = tau(ui.T, ui.t) > 4 ? '' : 'none';
    box.querySelectorAll('[data-vk="rp"]').forEach(function (x) { var on = x.dataset.v === 'eget'; x.classList.toggle('blue', on); x.classList.toggle('ghost', !on); });
  }

  // ---------- panel ----------
  function chip(k, v, txt, on, dis) { return '<button class="btn small ' + (on ? 'blue' : 'ghost') + '" data-vk="' + k + '" data-v="' + v + '"' + (dis ? ' disabled' : '') + '>' + txt + '</button>'; }
  function panelHTML() {
    var s = st(), h = '<div class="vk-box st-sub">', fd = FADE[ui.type];
    // Kør
    if (s.run) {
      h += '<h4>🔨 Værkstedet arbejder</h4><div class="vk-run"><b>' + esc(s.run.label) + '</b> · ' + esc(nameOf(s.run.cask)) + '<div class="pbar"><i style="width:' + Math.min(100, (C.now() - s.run.start) / (s.run.end - s.run.start) * 100) + '%"></i></div><small class="muted">Færdig om <span class="vk-left">' + fmtDur(s.run.end - C.now()) + '</span></small></div>';
    }
    // 1. Køb
    h += '<h4>🛢️ Køb et råt fad</h4><div class="vk-row">' + FADKEYS.map(function (k) { return chip('type', k, FADE[k].ikon + ' ' + FADE[k].navn, ui.type === k); }).join('') + '</div>';
    h += '<div class="vk-row">' + SIZES.map(function (V) { return chip('size', V, V + ' L', ui.V === V); }).join('') + '</div>';
    h += '<p class="muted small">' + fd.note + '</p>';
    h += '<div class="vk-pre">' + wheelFor({ type: ui.type, V: ui.V, genbrug: 0, char: 0 }) + '<small class="muted">Sådan kan new make smage efter 5 år i fadet (forventet hjul).</small></div>';
    var full = antal() >= MAX, p = prisFad(ui.type, ui.V);
    h += '<button class="btn green wide" data-vk="buy"' + (full || C.coins() < p ? ' disabled' : '') + '>KØB ' + fd.navn.toUpperCase() + ' ' + ui.V + ' L · ' + p + ' ' + C.COIN + '</button>';
    if (full) h += fuldtHTML();   // 2.2 N11a (punkt 6)
    else if (C.coins() < p) h += '<p class="muted small">💰 Du mangler ' + Math.ceil(p - C.coins()) + ' ' + C.COIN + ' til fadet.</p>';
    // 2. Mine fade
    var a = lager();
    h += '<h4>📦 Mine tomme fade <small class="muted">(' + antal() + '/' + MAX + ')</small></h4>';
    if (!a.length && !s.run) h += '<p class="muted small">Ingen tomme fade endnu. Køb et rå fad ovenfor, eller tap et fad: det kommer tilbage hertil.</p>';
    var cur = sel();
    h += a.map(function (f) {
      if (f.res) return '<div class="vk-cask vk-res"><div><b>' + esc(nameOf(f)) + '</b><br><small class="muted">' + esc(tagsOf(f)) + '</small></div><div><small class="vk-plan">🔒 Planlagt: 📋 destillationsplanen</small></div></div>';   // 2.2 N11b1
      return '<div class="vk-cask' + (cur && cur.id === f.id ? ' on' : '') + '"><div><b>' + esc(nameOf(f)) + '</b><br><small class="muted">' + esc(tagsOf(f)) + '</small></div><div>' +
        chip('pick', f.id, cur && cur.id === f.id ? 'VALGT' : 'VÆLG', cur && cur.id === f.id) +
        ((f.genbrug || 0) >= 3 ? ' <button class="btn small orange" data-vk="ved" data-v="' + f.id + '">BRÆNDE · 1 ' + C.COIN + '</button>' : '') + '</div></div>';
    }).join('');
    // 3. Behandling
    if (cur) {
      var busy = !!s.run, T = ui.T, t = ui.t, ta = tau(T, t);
      h += '<h4>🔧 Behandl: ' + esc(nameOf(cur)) + '</h4>';
      // ristning
      h += '<details open><summary><b>🔥 Ristning</b></summary>';
      if (!nyEg(cur.type)) h += '<p class="muted small">Kun nyt eg kan ristes. Brugte fade er allerede behandlet.' + ristHvad() + '</p>';
      else if (cur.ristning) h += '<p class="muted small">Ristet ' + cur.ristning.T + ' °C i ' + cur.ristning.t + ' min.' + ristHvad() + '</p>';
      else if (cur.genbrug) h += '<p class="muted small">Fadet er brugt og kan ikke ristes igen.' + ristHvad() + '</p>';
      else {
        h += '<div class="vk-row">' + ['let', 'medium', 'kraftig'].map(function (k) { return chip('rp', k, PRESET[k].navn + ' ' + PRESET[k].T + '/' + PRESET[k].t, ui.rp === k); }).join('') + chip('rp', 'eget', 'Eget', ui.rp === 'eget') + '</div>';
        if (PRESET[ui.rp]) h += '<p class="muted small">' + PRESET[ui.rp].note + '</p>';
        h += '<div class="vk-sl"><label>Temperatur 180-220 °C</label><input type="range" class="vk-range" data-vk="T" min="180" max="220" step="5" value="' + T + '"><label>Tid 25-90 min</label><input type="range" class="vk-range" data-vk="t" min="25" max="90" step="5" value="' + t + '"><b class="vk-tt">' + T + ' °C · ' + t + ' min</b></div>';
        h += '<p class="warn small vk-warn" style="' + (ta > 4 ? '' : 'display:none') + '">⚠️ Over-ristning: risiko for brændt smag.</p>';
        h += '<button class="btn orange wide" data-vk="rist"' + (busy || C.coins() < P_RIST ? ' disabled' : '') + '>RIST FADET · ' + P_RIST + ' ' + C.COIN + ' · ' + fmtDur(RIST_DUR) + '</button>' + hvorforIkke(busy, P_RIST);
      }
      h += '</details>';
      // brænding
      h += '<details open><summary><b>🪵 Brænding (char)</b></summary><div class="vk-row">' + [0, 1, 2, 3, 4].map(function (c) { return chip('char', c, String(c), ui.char === c); }).join('') + '</div><p class="muted small">' + CHAR[ui.char] + '.</p>';
      if (cur.genbrug) h += '<p class="muted small">Genbrænding af et brugt fad ændrer kun smagen lidt. Fadet får ikke ny kapacitet.</p>';
      if (cur.char === ui.char) h += '<p class="muted small">Fadet har allerede char ' + cur.char + '.</p>';
      h += '<button class="btn orange wide" data-vk="braend"' + (busy || C.coins() < P_BRAEND || cur.char === ui.char ? ' disabled' : '') + '>BRÆND FADET · ' + P_BRAEND + ' ' + C.COIN + ' · ' + fmtDur(BRAEND_DUR) + '</button>' + (cur.char === ui.char ? '' : hvorforIkke(busy, P_BRAEND)) + '</details>';
      // sæsonering
      h += '<details open><summary><b>🍷 Sæsonering</b></summary>';
      if (cur.saesonering) h += '<p class="muted small">Sæsoneret med ' + SAES[cur.saesonering.type].navn.toLowerCase() + ' i ' + cur.saesonering.m + ' mdr.</p>';
      else {
        var sx = SAES[ui.saes], pl = saesPlan(ui.saes, cur.V);
        h += '<div class="vk-row">' + SAESKEYS.map(function (k) { return chip('saes', k, SAES[k].ikon + ' ' + SAES[k].navn, ui.saes === k); }).join('') + '</div>';
        h += '<div class="vk-row">' + MONTHS.map(function (m) { return chip('m', m, m + ' mdr.', ui.m === m); }).join('') + '</div>';
        h += '<p class="muted small">' + sx.note + ' ' + ui.m + ' måneder i spiltid tager ' + fmtDur(Math.round(ui.m / 12 * C.YEAR)) + '.</p>';
        if (sx.gray) h += '<p class="warn small">Gråzone: ' + sx.navn + ' i fadet er ulovligt for Scotch og uafklaret i Danmark. Det koster ikke noget i spillet.</p>';
        if (sx.kilde) {
          h += '<p class="muted small">Du skal bruge ' + pl.n + ' flaske' + (pl.n > 1 ? 'r' : '') + ' ' + sx.navn.toLowerCase() + ' (1 pr. 50 L). Du har ' + pl.har + ' på lageret.</p><div class="vk-row">' + chip('kilde', 'eget', 'Fra eget lager', pl.brugEget, !pl.eget) + chip('kilde', 'koeb', 'Køb til markedspris · ' + pl.koeb, !pl.brugEget) + '</div>';
        } else h += '<p class="muted small">' + sx.navn + ' købes: ' + sx.per + ' ' + C.COIN + ' pr. 50 L, i alt ' + pl.pris + ' ' + C.COIN + '.</p>';
        var fx = profFad(cur); fx.saesonering = { type: ui.saes, m: ui.m };
        h += '<div class="vk-pre">' + wheelFor(fx) + '<small class="muted">Forventet hjul med denne sæsonering.</small></div>';
        h += '<button class="btn orange wide" data-vk="saesgo"' + (busy || C.coins() < pl.pris ? ' disabled' : '') + '>SÆSONÉR · ' + pl.pris + ' ' + C.COIN + '</button>' + hvorforIkke(busy, pl.pris);
      }
      h += '</details>';
      h += '<div class="vk-pre">' + wheelFor(profFad(cur)) + '<small class="muted">Det valgte fad som det er nu: forventet smag af new make efter 5 år.</small></div>';
    }
    h += '</div>';
    return h;
  }

  return { init: init, FADE: FADE, MAX: MAX, tilbage: tilbage, lager: lager, frie: frie,
    PRESET: PRESET, CHAR: CHAR, P_RIST: P_RIST, P_BRAEND: P_BRAEND, RIST_DUR: RIST_DUR, BRAEND_DUR: BRAEND_DUR, SIZES: SIZES, prisFad: prisFad, nyEg: nyEg,
    room: room, busy: busy, job: job, planKoeb: planKoeb, planJob: planJob, passer: passer, match: match, tag: tag };   // 2.2 N11b1: planens API
})();
