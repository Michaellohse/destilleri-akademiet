// sensorik.js - Fase 6 B17: blindsmagnings-panelet (minispil). Bruger Profile (profile.js) og DA.modal (app.js).
// Sensorik.spots(c) -> [s1, s2]: 2 deterministiske sweet spots 45-59 % (mindst 3 % imellem), seed = fadets id/nummer.
// Sensorik.open({ prof, fadstyrke, spots, navn }, cb): trin 1 grov (5 glas, hele %), trin 2 fin (3 glas, 0,1 %), vælg -> cb({ b, fundet }).
//   fundet = 'praecis' (<= 0,3) | 'naer' (<= 1) | null. Sweet spots er en SPILREGEL med fysisk rationale, ikke dokumenteret sensorik.
var Sensorik = (function () {
  'use strict';
  var GROV = 5, FIN = 3;

  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rnd(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function f1(v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function spots(c) {
    var r = rnd(hash('sweet:' + (c && (c.id != null ? c.id : c.no) != null ? (c.id != null ? c.id : c.no) : c)));
    var a = 45 + r() * 14, b;
    do { b = 45 + r() * 14; } while (Math.abs(a - b) < 3);
    a = Math.round(a * 10) / 10; b = Math.round(b * 10) / 10;
    if (Math.abs(a - b) < 3) b = a + 3 <= 59 ? a + 3 : a - 3;
    return [a, b];
  }

  function game() { return window.__game || null; }
  function extraGlas() {
    try { var g = game() && game().G(); return !!(g && g.objs && g.objs.some(function (o) { return o.type === 'lab'; })); } catch (e) { return false; }
  }

  // Sanseoplevelse for ét glas ved styrke b. fin: strengere grænser for "blomstrende".
  function smag(st, b, fin) {
    var d = 99; st.spots.forEach(function (s) { d = Math.min(d, Math.abs(b - s)); });
    var noise = (rnd(hash(st.seed + ':' + b.toFixed(1)))() - 0.5) * (fin ? 0.3 : 1.0);   // fast pr. glas: samme glas smager ens, hver gang
    var dn = Math.max(0, d + noise);
    var naese = fin ? (dn <= 0.12 ? 3 : dn <= 0.3 ? 2 : dn <= 1 ? 1 : 0) : (dn <= 0.5 ? 2 : dn <= 2 ? 1 : 0);   // fin: 3 = "i fuld blomst" (kun meget tæt på)
    var q = window.Profile.bottle(st.prof, { styrke: b }), q46 = window.Profile.bottle(st.prof, { styrke: 46 });
    // bid følger styrken (blød < 45, tydelig 45-55, skarp > 55), skubbet af batchens skarphed SK (ung/skarp batch = skarpere ved samme styrke)
    var eff = b + 5 * (q46.flt.SK - 0.6);
    var m = q.ax.M - 0.15 * Math.max(0, 46 - b);   // mund følger batchens M; tyndt og vandigt under 46 %
    return { b: b, naese: naese, bid: eff < 45 ? 0 : eff <= 55 ? 1 : 2, mund: m < 3.5 ? 0 : m < 4.7 ? 1 : m < 5.7 ? 2 : m < 6.7 ? 3 : 4 };
  }
  var NAESE = ['lukket', 'åben', 'blomstrende', 'i fuld blomst'], NI = ['🔒', '🌸', '💐', '💐✨'], BID = ['blød', 'tydelig', 'skarp'], MUND = ['tynd', 'let', 'rund', 'fyldig', 'olieagtig'];

  function glasSvg(fyld, valgt) {
    return '<svg viewBox="0 0 24 32" width="28" height="36" aria-hidden="true"><path d="M5 3h14l-1.6 12c-.4 3-2.4 5-5.4 5s-5-2-5.4-5z" fill="#fff" stroke="#8a6a3a" stroke-width="1.6"/>' +
      (fyld ? '<path d="M6.4 11h11.2l-.6 4c-.4 2.6-2.2 4.2-5 4.2s-4.6-1.6-5-4.2z" fill="' + (valgt ? '#d8a03e' : '#e6c27a') + '"/>' : '') +
      '<path d="M12 20v8M8 29h8" stroke="#8a6a3a" stroke-width="1.8" stroke-linecap="round"/></svg>';
  }

  function open(o, cb) {
    o = o || {};
    var Pm = window.Profile; if (!Pm || !o.prof) { if (cb) cb({ b: 46, fundet: null }); return null; }
    var DAx = window.DA, modal = DAx && DAx.modal;
    var maxB = Math.floor(Math.min(o.fadstyrke || 65, 65));
    var sp = o.spots && o.spots.length ? o.spots : spots(o.navn || o.fadstyrke);
    var store = o.store || {};   // gemmes pr. fad (c.sens): glassene er brugt, også hvis vinduet lukkes og åbnes igen
    store.glas = store.glas || {}; store.fin = store.fin || {};
    var st = { prof: o.prof, spots: sp, seed: String(o.navn || '') + ':' + sp.join(','), trin: 1, glas: store.glas, finAll: store.fin, valgt: store.valgt != null ? store.valgt : null, fin: {}, ekstra: extraGlas() ? 1 : 0, b: store.b != null ? store.b : null, slut: false };
    function saveSt() { store.valgt = st.valgt; store.b = st.b; if (DAx && DAx.save) { try { DAx.save(); } catch (e) { /* ingen gem */ } } }
    var maxGrov = GROV + st.ekstra, m, done = false;

    function antal(obj) { return Object.keys(obj).length; }
    function smagte(obj) {
      return Object.keys(obj).map(Number).sort(function (a, b) { return a - b; }).map(function (b) {
        var s = obj[b];
        return '<div class="sens-note' + (st.valgt === b ? ' valgt' : '') + '"><b>' + f1(b) + ' %</b> <span>' + NI[s.naese] + ' næse ' + NAESE[s.naese] + '</span> <span>· bid ' + BID[s.bid] + '</span> <span>· mund ' + MUND[s.mund] + '</span></div>';
      }).join('');
    }
    function rawB(b, fin) { return fin ? Math.round(b * 10) / 10 : Math.round(b); }

    function view() {
      var fin = st.trin === 2, html = '<h3>🍷 Blindsmagning</h3>';
      if (st.slut) { m.querySelector('.modal').innerHTML = slutHTML(); bindSlut(); return; }
      var obj = fin ? st.fin : st.glas, max = fin ? FIN : maxGrov;
      html += '<p class="muted sens-intro">' + (fin ? 'Finsmagning omkring ' + f1(st.valgt) + ' %: smag op til ' + FIN + ' glas i trin på 0,1 %.' : 'Smag op til ' + maxGrov + ' glas ved forskellige styrker. Næsen afslører, om du er tæt på en sweet spot.') + (st.ekstra && !fin ? ' <small>(+1 glas: laboratoriet giver dig en trænet næse)</small>' : '') + '</p>';
      html += '<div class="sens-rest">Glas tilbage: <b>' + (max - antal(obj)) + '</b> af ' + max + '</div>';
      if (!fin) {
        html += '<div class="sens-row" role="group" aria-label="Glas ved 40 til ' + maxB + ' procent">';
        for (var b = 40; b <= maxB; b++) html += '<button class="sens-glas' + (st.glas[b] ? ' smagt' : '') + (st.valgt === b ? ' valgt' : '') + '" data-b="' + b + '" aria-label="' + b + ' procent">' + glasSvg(!!st.glas[b], st.valgt === b) + '<small>' + b + '</small></button>';
        html += '</div>';
      } else {
        html += '<div class="sens-row fin" role="group">';
        for (var k = -10; k <= 10; k++) { var bb = rawB(st.valgt + k / 10, true); if (bb < 40 || bb > maxB) continue; html += '<button class="sens-glas' + (st.fin[bb] ? ' smagt' : '') + (k === 0 ? ' mid' : '') + '" data-b="' + bb + '" aria-label="' + f1(bb) + ' procent">' + glasSvg(!!st.fin[bb], false) + '<small>' + f1(bb) + '</small></button>'; }
        html += '</div>';
      }
      html += '<div class="sens-notes">' + (antal(obj) ? smagte(obj) : '<p class="muted">Tryk på et glas for at smage.</p>') + '</div>';
      html += '<div class="sens-pick"><label for="sensSl">Din endelige styrke: <b id="sensV">' + f1(st.b != null ? st.b : (st.valgt != null ? st.valgt : 46)) + ' %</b></label><input type="range" id="sensSl" min="40" max="' + maxB + '" step="0.1" value="' + (st.b != null ? st.b : (st.valgt != null ? st.valgt : 46)) + '"></div>';
      html += '<div class="sens-btns">';
      if (!fin) html += '<button class="btn blue wide" id="sensFin"' + (st.valgt == null ? ' disabled' : '') + '>🔬 FINSMAG OMKRING ' + (st.valgt != null ? st.valgt + ' %' : 'VALGT GLAS') + '</button>';
      html += '<button class="btn green wide" id="sensOk">VÆLG DENNE STYRKE</button><button class="btn ghost wide" id="sensCancel">ANNULLÉR</button></div>';
      m.querySelector('.modal').innerHTML = html;
      bind();
    }
    function bind() {
      var q = function (s) { return m.querySelector(s); }, fin = st.trin === 2;
      [].forEach.call(m.querySelectorAll('.sens-glas'), function (el) {
        el.onclick = function () {
          var b = +el.dataset.b, obj = fin ? st.fin : st.glas, max = fin ? FIN : maxGrov;
          if (!obj[b]) { if (antal(obj) >= max) { var r = q('.sens-rest'); if (r) { r.classList.add('shake'); r.innerHTML = 'Du har smagt alle dine glas. Tryk på et smagt glas for at vælge det.'; } return; } obj[b] = smag(st, b, fin); }
          if (!fin) st.valgt = b; st.b = b; saveSt(); view();
        };
      });
      var sl = q('#sensSl'); if (sl) sl.oninput = function () { st.b = +sl.value; q('#sensV').textContent = f1(st.b) + ' %'; };
      var fb = q('#sensFin'); if (fb) fb.onclick = function () { st.trin = 2; st.fin = st.finAll[st.valgt] = st.finAll[st.valgt] || {}; st.b = st.valgt; saveSt(); view(); };   // samme center: samme finglas (ingen nye ved genåbning)
      var cb2 = q('#sensCancel'); if (cb2) cb2.onclick = function () { cancel(); };
      q('#sensOk').onclick = function () { st.b = Math.round((+q('#sensSl').value) * 10) / 10; st.slut = true; saveSt(); view(); };
    }
    function slutHTML() {
      var d = 99, b = st.b; st.spots.forEach(function (s) { d = Math.min(d, Math.abs(b - s)); });
      st.fundet = d <= 0.3 + 1e-9 ? 'praecis' : d <= 1 + 1e-9 ? 'naer' : null;
      var tekst = st.fundet === 'praecis' ? 'Du ramte præcist!' : st.fundet === 'naer' ? 'Tæt på: du er inden for 1 %.' : 'Forbi denne gang. Smag tættere på, hvor næsen blomstrer.';
      return '<h3>' + (st.fundet === 'praecis' ? '🎯' : st.fundet === 'naer' ? '👍' : '🍷') + ' Du valgte ' + f1(b) + ' %</h3>' +
        '<p>Sweet spot lå ved <b>' + f1(st.spots[0]) + ' %</b> og <b>' + f1(st.spots[1]) + ' %</b>. ' + tekst + '</p>' +
        '<p class="fact sens-fact">Sweet spots er en <b>spilregel</b>: aromastoffer frigives forskelligt ved forskellig styrke, så hver batch har steder, hvor duften åbner sig. Der findes ingen sensorisk dokumentation for helt præcise "pletter".</p>' +
        '<button class="btn green wide" id="sensDone">OK</button>';
    }
    function bindSlut() { m.querySelector('#sensDone').onclick = function () { finish(); }; }
    function cancel() { if (done) return; done = true; saveSt(); if (DAx && DAx.closeModal) DAx.closeModal(); else if (m && m.remove) m.remove(); if (cb) cb(null); }   // lukker kun blindsmagningen
    function finish() { if (done) return; done = true; var r = { b: st.b, fundet: st.fundet || null }; if (DAx && DAx.closeModal) DAx.closeModal(); if (cb) cb(r); }

    if (modal) m = modal('', { cls: 'sens' });
    else { m = document.createElement('div'); m.className = 'modal-bg show'; m.innerHTML = '<div class="modal sens"></div>'; document.body.append(m); }
    view();
    return m;
  }

  return { spots: spots, open: open, smag: smag };
})();
