// F7b-B20: Reollager i etager (rotation), stor blendetank + Small batch, to hold, rengøringsdag og kobberslid.
// Ctx fra game.js via Reollager.init (nederst i game.js).
window.Reollager = (function () {
  var X = null;
  var N_PER = 4;                       // pladser pr. etage pr. reol
  var OFF = { 1: -2, 2: 0, 3: 3 };     // °C i forhold til normalt fadlager (14 °C): bund -2, top +3 (Smagsmodel 3.6)
  var ENAME = { 1: 'Etage 1 (bund)', 2: 'Etage 2 (midt)', 3: 'Etage 3 (top)' };
  var DAG = 40000;                     // én spil-"dag" = 40 sek. En uge = 7 dage; den 7. dag er rengøringsdag
  var UGE = 7 * DAG;

  function G() { return X.G(); }
  function open() { return X.isDone('l30'); }
  function D() {
    var g = G();
    if (!g.drift) g.drift = { hold2: false, rengor: true, k: 1, lastClean: X.now(), last: X.now(), cleanings: 0, cleanNow: false };
    return g.drift;
  }
  function num(x, d) { return X.num(x, d == null ? 1 : d); }
  function YEAR() { return X.YEAR; }
  function nowC() { return X.now() - (G().caskOff || 0); }

  // ---------------- Reollager ----------------
  function inRack() { return G().casks.filter(function (c) { return c.etage; }); }
  function capEt() { return N_PER * X.count('reollager'); }
  function usedEt(e) { return inRack().filter(function (c) { return c.etage === e; }).reduce(function (a, c) { return a + X.slotsOf(c); }, 0); }
  function fits(c, e) { return usedEt(e) + X.slotsOf(c) <= capEt(); }
  function etageYears(c) {
    var r = { 1: 0, 2: 0, 3: 0 };
    (c.etLog || []).forEach(function (p) { r[p.e] += p.y; });
    if (c.etage && c.etAt != null) r[c.etage] += Math.max(0, nowC() - c.etAt) / YEAR();
    return r;
  }
  function onYears(c) { return c.etage && c.etAt != null ? Math.max(0, nowC() - c.etAt) / YEAR() : 0; }
  // Segmenter til caskCalc: erstatter "normalt lager"-segmentet, hvis fadet har stået i reollageret
  function segs(c, norm) {
    if (!(c.etage || (c.etLog && c.etLog.length))) return null;
    var actual = Math.max(0, X.ageYears(c) - X.resYears(c) - X.varmYears(c)), ey = etageYears(c);
    var tot = ey[1] + ey[2] + ey[3];
    if (tot > norm && tot > 0) { var f = norm / tot; ey = { 1: ey[1] * f, 2: ey[2] * f, 3: ey[3] * f }; tot = norm; }
    var future = Math.max(0, norm - Math.max(actual, tot)), pre = Math.max(0, Math.min(actual, norm) - tot);
    var o = [{ lager: 'normal', aar: pre + (c.etage ? 0 : future) }];
    [1, 2, 3].forEach(function (e) { o.push({ lager: 'etage', T: 14 + OFF[e], aar: ey[e] + (c.etage === e ? future : 0) }); });
    return o;
  }
  function key(c) {
    if (!(c.etage || (c.etLog && c.etLog.length))) return '';
    var ey = etageYears(c);
    return '|e' + (c.etage || 0) + ':' + ey[1].toFixed(1) + ',' + ey[2].toFixed(1) + ',' + ey[3].toFixed(1);
  }
  function stamp(c, to) {   // afslut nuværende periode og start en ny (to = 0: ud af reollageret)
    if (c.etage && c.etAt != null) { (c.etLog = c.etLog || []).push({ e: c.etage, y: Math.round(Math.max(0, nowC() - c.etAt) / YEAR() * 1000) / 1000 }); }
    c.etage = to || 0; c.etAt = to ? nowC() : null;
  }
  function eligible(c) { return !c.varm && !c.kael && c.resAt == null && !c.moving; }
  function place(id, e) {
    var c = G().casks.find(function (x) { return x.id === id; });
    if (!c || !X.owns('reollager') || !open() || !eligible(c) || c.etage === e) return false;
    if (!fits(c, e)) { X.toast('Etage ' + e + ' er fuld (' + usedEt(e) + '/' + capEt() + ' pladser; et 500 L-fad optager 2, et 700 L-fad 3)'); return false; }
    var from = c.etage; stamp(c, e); if (from) G().flags.reolRot = true;   // F7: mission reol1
    X.log('🗄️ Fad nr. ' + (c.no || c.id) + (from ? ' rotéret fra etage ' + from + ' til ' + e : ' sat på etage ' + e + ' (' + (14 + OFF[e]) + ' °C)'));
    return true;
  }
  function out(c) { if (c && c.etage) { stamp(c, 0); return true; } return false; }
  // Rotation: det fad, der har stået længst på sin etage, flytter én etage ned (top, midt, bund, og så op i top). Er målet fuldt, bytter det plads
  function rotate() {
    var l = inRack().filter(function (c) { return onYears(c) >= 0.05; });
    if (!l.length) return null;
    l.sort(function (a, b) { return onYears(b) - onYears(a); });
    var c = l[0], to = c.etage === 1 ? 3 : c.etage - 1, from = c.etage;
    if (!fits(c, to)) {
      var sw = inRack().find(function (x) { return x.etage === to && x !== c && X.slotsOf(x) === X.slotsOf(c); });
      if (!sw) return null;
      stamp(sw, from);
    }
    stamp(c, to);
    X.log('🔄 Fad nr. ' + (c.no || c.id) + ' er rotéret fra etage ' + from + ' til ' + to);
    return c;
  }
  // 3D: antal pladser i brug pr. etage [top, midt, bund] i reol nr. idx (fordelt i rækkefølge, 4 pr. etage pr. reol)
  // 2.2 FX3: også fadenes alder pr. plads (top, midt, bund), så 3D-reolen kan farve fadene og skrive kridtmærket som i fadreolen (K2)
  function slotAges(e) { var a = []; inRack().filter(function (c) { return c.etage === e; }).forEach(function (c) { var y = X.ageYears(c), rd = X.atTarget ? X.atTarget(c) : false; for (var k = 0; k < X.slotsOf(c); k++) a.push({ age: y, ready: rd }); }); return a; }
  function counts(idx) { return { etager: [3, 2, 1].map(function (e) { return Math.max(0, Math.min(N_PER, usedEt(e) - N_PER * idx)); }), ages: [3, 2, 1].map(function (e) { return slotAges(e).slice(N_PER * idx, N_PER * idx + N_PER); }) }; }
  function canRotate() { return inRack().some(function (c) { return onYears(c) >= 0.05; }); }
  function canSell() { var m = Math.max(usedEt(1), usedEt(2), usedEt(3)); return m <= N_PER * (X.count('reollager') - 1); }

  function caskRow(c, e) {
    var btns = [1, 2, 3].filter(function (x) { return x !== e; }).map(function (x) { return '<button class="btn small ghost" data-rl="mv" data-c="' + c.id + '" data-e="' + x + '">→ ' + x + '</button>'; }).join('');
    return '<div class="cask-row"><span class="cr-icon">🛢️</span><div class="cr-info"><b>Fad nr. ' + (c.no || c.id) + '</b><small>' + X.caskTxt(c) + ' · ' + X.fmtAge(X.ageYears(c)) + ' · ' + num(onYears(c), 1) + ' år på etagen</small></div>' + btns + '<button class="btn small blue" data-rl="out" data-c="' + c.id + '">UD</button></div>';
  }
  function rackHTML() {
    var h = '<h4>🗄️ Reollager: ' + X.count('reollager') + ' reol(er), ' + capEt() + ' pladser pr. etage</h4>';
    if (!open()) return h + '<p class="muted small">🔒 Lektion: ' + X.lt('l30') + ' <button class="btn small blue" data-rl="learn">LÆR</button></p>';
    h += '<p class="muted small">I spillet står de øverste fade varmest (+3 °C): hurtigere træ og flere engle. Nederst er det køligere (−2 °C): langsommere og mere rolig modning. Rotér fadene, så ingen står for længe det samme sted. Et fad kan ikke stå i højreolen og i varmt lager eller kælder samtidig.</p>';
    [3, 2, 1].forEach(function (e) {
      var cs = inRack().filter(function (c) { return c.etage === e; });
      h += '<div class="flow-info on"><b>' + ENAME[e] + ' · ' + (14 + OFF[e]) + ' °C</b> <small>' + usedEt(e) + '/' + capEt() + ' pladser</small>' + (cs.length ? '<div class="cask-list">' + cs.map(function (c) { return caskRow(c, e); }).join('') + '</div>' : '<div class="muted small">Tom</div>') + '</div>';
    });
    var free = G().casks.filter(function (c) { return !c.etage && eligible(c); });
    h += '<h4>Fade i fadlageret</h4>';
    if (!free.length) h += '<p class="muted small">Ingen fade at flytte.</p>';
    else h += '<div class="cask-list">' + free.map(function (c) {
      return '<div class="cask-row"><span class="cr-icon">🛢️</span><div class="cr-info"><b>Fad nr. ' + (c.no || c.id) + '</b><small>' + X.caskTxt(c) + ' · ' + X.fmtAge(X.ageYears(c)) + '</small></div>' +
        [3, 2, 1].map(function (e) { return '<button class="btn small ' + (fits(c, e) ? 'orange' : 'ghost') + '" data-rl="mv" data-c="' + c.id + '" data-e="' + e + '" ' + (fits(c, e) ? '' : 'disabled') + '>E' + e + '</button>'; }).join('') + '</div>';
    }).join('') + '</div>';
    h += '<button class="btn blue wide" data-rl="rot" ' + (canRotate() ? '' : 'disabled') + '>🔄 ROTÉR ET FAD</button><p class="muted small">En ansat i fadlageret kan klare det selv: vælg opgaven "Rotér fade mellem etager" under Ansatte.</p>';
    return h;
  }

  // ---------------- Stor blendetank og Small batch ----------------
  function blendMax() { return X.hasInv('stortank') ? 8 : 4; }
  function spread(n) { return Math.round(100 / Math.sqrt(Math.max(1, n))); }
  function tankHTML() {
    var has = X.hasInv('stortank'), h = '<div class="flow-info on"><b>⚖️ ' + (has ? 'Stor blendetank' : 'Blendetank') + '</b><br><small>Op til ' + blendMax() + ' fade i ét blend. Spredningen i smagen falder med √n: 1 fad = 100 %, 4 fade = ' + spread(4) + ' %, 8 fade = ' + spread(8) + ' %. Små batches (højst 2 fade) kan sælges som "Small batch" til ×1,05.</small>';
    if (!has) {
      if (!open()) h += '<small>🔒 Lektion: ' + X.lt('l30') + '</small> <button class="btn small blue" data-rl="learn">LÆR</button>';
      else h += '<button class="btn small ' + (X.coins() >= X.invCost('stortank') ? 'green' : 'ghost') + '" data-rl="tank">⬆️ STOR BLENDETANK · ' + X.invCost('stortank') + ' ' + X.COIN + '</button><small>Dobbelt kapacitet: 8 fade i stedet for 4.</small>';
    }
    return h + '</div>';
  }
  function smallOpt(n) { return { v: '2', t: 'Small batch · ×1,05' + (open() ? '' : ' 🔒'), dis: n > 2 || !open() }; }

  // ---------------- Drift: to hold, rengøringsdag, kobberslid ----------------
  function holdF() { return open() && D().hold2 ? 1.5 : 1; }
  function wageF() { return open() && D().hold2 ? 2 : 1; }
  function isCleaning(t) { return Math.floor(t / DAG) % 7 === 6; }
  function overlap(a, b) {   // millisekunder mellem a og b, der ligger i en rengøringsdag
    if (b <= a) return 0;
    var tot = 0, w = Math.floor(a / UGE);
    for (var i = 0; i < 20 && w * UGE <= b; i++, w++) {
      var s = w * UGE + 6 * DAG, e = (w + 1) * UGE;
      tot += Math.max(0, Math.min(b, e) - Math.max(a, s));
    }
    return tot;
  }
  function tick() {
    var d = D(), t = X.now();
    if (!open()) { d.last = t; return; }
    var prev = d.last || t; d.last = t;
    if (!d.rengor) { d.cleanNow = false; return; }
    var ov = Math.min(overlap(prev, t), Math.max(0, t - prev), 2 * DAG);
    if (ov > 0) {
      var jobs = G().jobs;
      Object.keys(jobs).forEach(function (st) { (jobs[st] || []).forEach(function (j) { if (j && !j.pending) { j.end += ov; if (j.start) j.start += ov; } }); });
      if (!d.cleanNow) {
        d.cleanNow = true; d.k = 1; d.lastClean = t; d.cleanings = (d.cleanings || 0) + 1;
        var rp = X.renserD ? X.renserD() : null;   // 2.2 N10d: de ansatte i destillationshallen står for rengøringsdagen
        X.toast(rp ? '🧽 Rengøringsdag: ' + rp.name + ' pudser kobberet, og maskinerne pauser (k = 1)' : '🧽 Rengøringsdag: alle maskiner pauser, og kobberet bliver pudset (k = 1)', { key: 'rengor' });   // 2.2 FX10 (NY3 B3): start og slut afløser hinanden
      }
    } else if (d.cleanNow) { d.cleanNow = false; d.lastClean = t; X.toast('Rengøringsdagen er slut. Maskinerne kører igen', { key: 'rengor' }); }
  }
  function dirt() {   // fejlnote SV og SU: +0,1 pr. dag uden rengøring, højst +1
    var d = D(); if (!open() || d.rengor) return 0;
    return Math.min(1, 0.1 * Math.floor(Math.max(0, X.now() - (d.lastClean || X.now())) / DAG));
  }
  // Kaldes før makeProf i en destillation: opskriften får kobberets k og fejlnoterne fra manglende rengøring
  function beforeMake(rec) {
    if (!open() || !rec) return;
    var d = D(), dd = dirt();
    rec.k = Math.max(0, Math.min(1, d.k));
    if (dd > 0) { rec.afv = rec.afv || {}; rec.afv.SV = (rec.afv.SV || 0) + dd; rec.afv.SU = (rec.afv.SU || 0) + dd; }
    rec.dirt = dd;
    d.k = Math.max(0, Math.round((d.k - 0.02) * 1000) / 1000);   // k falder 0,02 pr. kørsel (Smagsmodel 2.6)
  }
  function toggle(what) {
    var d = D(); if (!open()) return;
    if (what === 'hold') { d.hold2 = !d.hold2; X.toast(d.hold2 ? '👥 To hold: +50 % kapacitet, dobbelt løn' : 'Ét hold igen'); }
    else if (what === 'rengor') { if (d.rengor && (d.cleanNow || isCleaning(X.now()))) { X.toast('🔒 Rengøring i gang: den kan ikke slås fra under selve dagen'); return; } d.rengor = !d.rengor; X.toast(d.rengor ? '🧽 Rengøringsdag slået til: 1 dag ud af 7' : 'Rengøringsdag slået fra. Fejlnoterne stiger med tiden'); }
  }
  function nextCleanMs() { var t = X.now(), w = Math.floor(t / UGE), s = w * UGE + 6 * DAG; if (t >= s + DAG) s += UGE; return Math.max(0, s - t); }
  function driftHTML() {
    var d = D(), h = '<div class="staff-box"><h4>🏭 Drift</h4>';
    if (!open()) return h + '<p class="muted small">🔒 Lektion: ' + X.lt('l30') + ' <button class="btn small blue" data-rl="learn">LÆR</button></p></div>';
    h += '<div class="sc-row"><small>To hold: +50 % kapacitet på alle stationer, men dobbelt løn (nu ' + X.wageTotal() + ' ' + X.COIN + '/min.)</small><button class="btn small ' + (d.hold2 ? 'green' : 'ghost') + '" data-rl="hold">' + (d.hold2 ? '✅ TO HOLD' : 'ÉT HOLD') + '</button></div>';
    h += '<div class="sc-row"><small>Rengøringsdag: 1 dag ud af 7 (' + (DAG / 1000) + ' sek.) står maskinerne stille, og kobberet bliver pudset. ' + (d.rengor ? (isCleaning(X.now()) ? 'Er i gang nu.' : 'Næste om ' + Math.ceil(nextCleanMs() / 1000) + ' sek.') : '') + '</small>' + (d.rengor && (d.cleanNow || isCleaning(X.now())) ? '<button class="btn small ghost" data-rl="rengor" disabled>🔒 Rengøring i gang</button>' : '<button class="btn small ' + (d.rengor ? 'green' : 'ghost') + '" data-rl="rengor">' + (d.rengor ? '✅ TIL' : 'FRA') + '</button>') + '</div>';
    var dd = dirt(), rp = X.renserD ? X.renserD() : null;
    if (rp && d.rengor) h += '<p class="small ren-note">👤 ' + rp.name + ' står for rengøringsdagen. Du behøver ikke gøre noget.</p>';   // 2.2 N10d
    h += '<p class="muted small">🗓️ Dage uden rengøring: <b>' + Math.floor(Math.max(0, X.now() - (d.lastClean || X.now())) / DAG) + '</b></p>';
    h += '<p class="muted small">🔶 Kobberets tilstand k = <b>' + num(d.k, 2) + '</b> (smag: SV +' + num(1.5 * (1 - d.k), 2) + '). k falder 0,02 pr. destillation og nulstilles ved rengøring.' +
      (d.rengor ? '' : ' <span class="warn">Uden rengøring: fejlnoter SV og SU +' + num(dd, 1) + ' (op til +1,0, +0,1 pr. dag).</span>') + '</p></div>';
    return h;
  }

  // ---------------- Knapper (delegeret) ----------------
  function click(e) {
    var b = e.target.closest && e.target.closest('[data-rl]'); if (!b || !X) return;
    var a = b.dataset.rl, id = +b.dataset.c, ok = false;
    e.stopPropagation(); e.preventDefault();
    if (a === 'learn') { X.learn('l30'); return; }
    if (a === 'mv') ok = place(id, +b.dataset.e);
    else if (a === 'out') { var c = G().casks.find(function (x) { return x.id === id; }); ok = out(c); if (ok) X.toast('🛢️ Fad nr. ' + (c.no || c.id) + ' er tilbage i fadlageret'); }
    else if (a === 'rot') { var r = rotate(); ok = !!r; if (r) X.toast('🔄 Fad nr. ' + (r.no || r.id) + ' rotéret til etage ' + r.etage); }
    else if (a === 'hold' || a === 'rengor') { toggle(a); ok = true; }
    else if (a === 'tank') { X.buyInvest('stortank'); ok = true; }
    if (ok) { X.save(); X.refresh(); }
  }

  function init(ctx) {
    X = ctx;
    document.addEventListener('click', click, true);
    if (window.Hooks) Hooks.on('stationPanel', function (d) {
      if (d.id === 'reollager') d.html.push(rackHTML());
      if (d.id === 'blendetank') d.html.push(tankHTML());
    });
  }

  return { init: init, counts: counts, segs: segs, key: key, out: out, place: place, rotate: rotate, canRotate: canRotate, canSell: canSell, eligible: eligible, blendMax: blendMax, spread: spread, smallOpt: smallOpt,
    holdF: holdF, wageF: wageF, tick: tick, beforeMake: beforeMake, driftHTML: driftHTML, dirt: dirt, state: D, DAG: DAG, isCleaning: isCleaning };
})();
