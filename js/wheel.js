// wheel.js - smagshjul v2 (SVG-radar) til Destilleri-akademiet 2.0. Bruger Profile (profile.js) til match og smagsnote.
// Wheel.svg(profil, { size: 'small'|'large', target, ghost, farve }) -> HTML-streng.
//   Skala 0-8 (over 8 klemmes ved kanten), gitter ved 2/4/6/8. Fladens farve = væskens farve (profil.farve 0-10, eller o.farve).
//   small: ren <svg> (44 px, ingen tekst).  large: <div class="wheel wheel-large"> med navn+værdi ved hver akse, spøgelse (stiplet = new make),
//   "hvorfor smager den sådan?" (tryk på en akse), fejlnoter som bjælker, evt. "Match NN %" og smagsnoten.
//   Wheel.raw(...) giver altid kun selve <svg>.
var Wheel = (function () {
  'use strict';
  var AXES = [
    { k: 'F', ikon: '🍎', navn: 'Frugt' }, { k: 'S', ikon: '🍯', navn: 'Sødme' }, { k: 'KR', ikon: '🌶️', navn: 'Krydderi' },
    { k: 'R', ikon: '🔥', navn: 'Røg' }, { k: 'K', ikon: '🌾', navn: 'Korn' }, { k: 'M', ikon: '🧈', navn: 'Mundfølelse' }
  ];
  var FEJL = { SV: 'svovl', FU: 'fusel', SK: 'skarp', SU: 'sur', TR: 'træet', BR: 'brændt', UK: 'uklar' };
  var MAXV = 8;
  var KILDE = { gaer: 'gær', melasse: 'melasse', malt: 'malt', toerv: 'tørv', dest: 'destillation', base: 'grundprofil', tannin: 'tannin',
    b0: 'fyldestyrke', iltning: 'iltning i fadet', dunder: 'dunder', urt: 'urt', lab: 'mælkesyrebakterier', fad: 'fadet', ristning: 'fadets ristning',
    boeg: 'bøg', gaertid: 'gæringstid', gamle: 'gamle fade', hel: 'hele korn', plantarum: 'plantarum-gær',
    char: 'brænding', hast: 'destillationshastighed', forloeb: 'forløbssnittet', efterloeb: 'efterløbssnittet', plader: 'kolonnens plader', spiral: 'kobberspiralen',
    deph: 'dephlegmatoren', kolonne: 'kolonneapparatet', kobber: 'kobberets tilstand', hybrid: 'hybridanlægget', stor_kedel: 'stor kedel', drift: 'drift og vedligehold',
    variation: 'batch-variation', afvigelse: 'procesafvigelse', styrke: 'aftapningsstyrke', ukoelefiltreret: 'lav styrke uden kølefiltrering', saes_gin: 'gin-sæsonering', saes_akvavit: 'akvavit-sæsonering', saes_rom: 'rom-sæsonering', saes_sherry: 'sherry-sæsonering', saes_negroni: 'negroni-sæsonering' };
  var FADNAVN = { bourbon: 'ex-bourbonfad', oloroso: 'ex-oloroso-fad', px: 'ex-PX-fad', portvin: 'ex-portvinsfad', roedvin: 'ex-rødvinsfad', nyAmEg: 'nyt amerikansk egefad', nyEuEg: 'nyt europæisk egefad', bjergeg: 'tæt bjergegefad' };
  var FARVER = [[0, [243, 236, 200]], [2, [236, 214, 130]], [4.5, [216, 160, 62]], [7, [168, 92, 28]], [10, [92, 40, 16]]];

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function f1(v) { return v.toFixed(1).replace('.', ','); }
  function fs(v) { return (v < 0 ? '−' : '+') + Math.abs(v).toFixed(1).replace('.', ','); }
  function kl(v) { return Math.max(0, Math.min(MAXV, v)); }
  function pt(cx, cy, r, i) { var a = -Math.PI / 2 + i * 2 * Math.PI / 6; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
  function poly(cx, cy, R, vals) {
    return vals.map(function (v, i) { var p = pt(cx, cy, R * kl(v) / MAXV, i); return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
  }
  function kildeNavn(k) {
    if (KILDE[k]) return KILDE[k];
    if (k.indexOf('fad_') === 0) return FADNAVN[k.slice(4)] || (k.slice(4) + '-fad');
    return k;
  }
  // Væskens farve (0-10) -> [fyld, kant] som rgb-strenge
  function farveAf(profil, o) {
    var f = o.farve != null ? o.farve : (profil.farve || 0), i, c;
    f = Math.max(0, Math.min(10, +f || 0));
    for (i = 1; i < FARVER.length - 1 && f > FARVER[i][0]; i++) {}
    var a = FARVER[i - 1], b = FARVER[i], t = (f - a[0]) / (b[0] - a[0]);
    c = a[1].map(function (x, j) { return Math.round(x + (b[1][j] - x) * t); });
    return ['rgb(' + c.join(',') + ')', 'rgb(' + c.map(function (x) { return Math.round(x * 0.62); }).join(',') + ')'];
  }
  function ghostAf(profil, o) {
    if (o.ghost && o.ghost.ax) return o.ghost.ax;
    var b = profil.base;
    if (b && b.ax && profil.alder > 0) {
      var d = 0; AXES.forEach(function (a) { d += Math.abs((profil.ax[a.k] || 0) - (b.ax[a.k] || 0)); });
      if (d >= 0.5) return b.ax;
    }
    return null;
  }
  function hvorfor(profil, k, navn, v) {
    var src = (profil.src && profil.src[k]) || {}, nm = profil.base && profil.base.ax ? profil.base.ax[k] : null;
    var liste = Object.keys(src).filter(function (x) { return Math.abs(src[x]) >= 0.05; })
      .sort(function (a, b) { return Math.abs(src[b]) - Math.abs(src[a]); }).slice(0, 4)
      .map(function (x) { return kildeNavn(x) + ' ' + fs(src[x]); });
    var h = '<b>' + navn + ' ' + f1(v) + '</b>' + (nm != null ? ' (new make ' + f1(nm) + ')' : '');
    return h + (liste.length ? ': ' + esc(liste.join(', ')) : ': ingen enkelte bidrag at vise');
  }
  var FKILDE = { gaer: 'for varm gæring', hel: 'hel grød uden omrører', fad: 'for længe i fadet', lab: 'lang gæring (bakterier)', urt: 'uklar urt / grød' };
  function fejlHvorfor(profil, f, v) {
    var src = (profil.fsrc && profil.fsrc[f]) || {}, keys = Object.keys(src).filter(function (x) { return src[x] > 0.01; }), tot = 0;
    keys.forEach(function (x) { tot += src[x]; });
    var h = '<b>' + FEJL[f][0].toUpperCase() + FEJL[f].slice(1) + ' ' + f1(v) + '</b>';
    if (!profil.fsrc) return h + ': kilderne blev ikke registreret for dette ældre parti';
    if (!keys.length) return h + ': stammer fra grundprofilen (små mængder findes i al sprit)';
    var liste = keys.sort(function (a, b) { return src[b] - src[a]; }).slice(0, 4).map(function (x) { return (FKILDE[x] || kildeNavn(x)) + ' ' + Math.round(100 * src[x] / tot) + ' %'; });
    var nm = profil.base && profil.base.flt ? profil.base.flt[f] : null;
    return h + ': ' + esc(liste.join(', ')) + (nm != null && profil.alder > 0 && nm - v >= 0.3 ? ' (fadet har dæmpet den fra ' + f1(nm) + ')' : '');
  }
  function raw(profil, o) {
    o = o || {};
    var big = o.size === 'large', mid = o.size === 'mid', let_ = !big && !mid && o.labels === 'letters', S = big ? 300 : mid ? 240 : let_ ? 60 : 44, H = mid ? 210 : S, cx = S / 2, cy = H / 2, R = big ? 78 : mid ? 74 : 18, i, h = '';   // F22-PLANTOP: mid = planens top (ikoner, før-figur og ▲▼)   // LABFX B6: labels 'letters' = små bogstaver om det lille hjul
    var vals = AXES.map(function (a) { return profil.ax[a.k] || 0; });
    var label = AXES.map(function (a, j) { return a.navn + ' ' + f1(vals[j]); }).join(', ');
    var col = farveAf(profil, o), gh = big || o.ghost ? ghostAf(profil, o) : null;
    h += '<svg class="wheel-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + S + ' ' + H + '" width="' + S + '" height="' + H + '" role="img" aria-label="Smagshjul: ' + esc(label) + '">';
    [2, 4, 6, 8].forEach(function (g) { h += '<polygon class="wheel-grid" points="' + poly(cx, cy, R, [g, g, g, g, g, g]) + '"/>'; });
    for (i = 0; i < 6; i++) { var e = pt(cx, cy, R, i); h += '<line class="wheel-axis" x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '"/>'; }
    var pv = mid && o.prev ? AXES.map(function (a) { return o.prev[a.k] || 0; }) : null, fr = mid && o.from ? AXES.map(function (a) { return o.from[a.k] || 0; }) : null;
    h += '<polygon class="wheel-area" style="fill:' + col[0].replace(')', ',.78)').replace('rgb', 'rgba') + ';stroke:' + col[1] + '" points="' + poly(cx, cy, R, vals) + '"' + (fr ? ' data-from="' + poly(cx, cy, R, fr) + '"' : '') + '/>';
    if (gh) h += '<polygon class="wheel-ghost" points="' + poly(cx, cy, R, AXES.map(function (a) { return gh[a.k] || 0; })) + '"/>';
    if (pv) h += '<polygon class="wheel-prev" points="' + poly(cx, cy, R, pv) + '"/>';   // før-figuren ligger øverst, så den ses gennem fladen
    if (o.target) h += '<polygon class="wheel-target" points="' + poly(cx, cy, R, AXES.map(function (a) { return o.target[a.k] || 0; })) + '"/>';
    if (let_) for (i = 0; i < 6; i++) { var lp = pt(cx, cy, R + 8, i); h += '<text class="wheel-let" x="' + lp[0].toFixed(1) + '" y="' + (lp[1] + 2.5).toFixed(1) + '" text-anchor="middle" font-size="7" font-weight="800" fill="#6b4a2c">' + '<title>' + AXES[i].navn + ' ' + f1(vals[i]) + '</title>' + ['F', 'S', 'Kr', 'R', 'K', 'M'][i] + '</text>'; }   // 2.2 FX7 C15: tooltip med det fulde ord
    if (mid) {
      for (i = 0; i < 6; i++) {
        var M = AXES[i], q2 = pt(cx, cy, R + 17, i), d = pv ? vals[i] - pv[i] : 0, up = d >= 0.1, dn = d <= -0.1, lft = i >= 4, dx = lft ? -11 : 11;   // ▲▼ ved siden af ikonet (venstre side: til venstre)
        h += '<g class="wheel-mx' + (up ? ' up' : dn ? ' dn' : '') + '"><title>' + M.navn + ' ' + f1(vals[i]) + (up || dn ? ' (' + fs(d) + ')' : '') + '</title>' +
          '<text class="wheel-mi" x="' + q2[0].toFixed(1) + '" y="' + (q2[1] + 5.5).toFixed(1) + '" text-anchor="middle">' + M.ikon + '</text>' +
          (up || dn ? '<text class="wheel-md" x="' + (q2[0] + dx).toFixed(1) + '" y="' + (q2[1] + 4).toFixed(1) + '" text-anchor="' + (lft ? 'end' : 'start') + '">' + (up ? '▲' : '▼') + f1(Math.abs(d)) + '</text>' : '') + '</g>';
      }
    }
    if (big) {
      for (i = 0; i < 6; i++) {
        var A = AXES[i], q = pt(cx, cy, R + 30, i), v = pt(cx, cy, R * kl(vals[i]) / MAXV, i), why = esc(hvorfor(profil, A.k, A.navn, vals[i]));
        h += '<g class="wheel-ax" data-ax="' + A.k + '" data-why="' + why + '" tabindex="0" role="button" aria-label="' + A.navn + ' ' + f1(vals[i]) + ', vis hvorfor">' +
          '<circle class="wheel-hit" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="26"/>' +
          '<text class="wheel-navn" x="' + q[0].toFixed(1) + '" y="' + (q[1] - 6).toFixed(1) + '" text-anchor="middle">' + A.ikon + ' ' + A.navn + '</text>' +
          '<text class="wheel-val" x="' + q[0].toFixed(1) + '" y="' + (q[1] + 10).toFixed(1) + '" text-anchor="middle">' + f1(vals[i]) + '</text></g>';
        h += '<circle class="wheel-dot" data-ax="' + A.k + '" data-why="' + why + '" style="fill:' + col[1] + '" cx="' + v[0].toFixed(1) + '" cy="' + v[1].toFixed(1) + '" r="4"/>';
      }
    }
    return h + '</svg>';
  }
  function svg(profil, o) {
    o = o || {};
    if (o.size !== 'large') return raw(profil, o);
    var flt = profil.flt || {}, fe = Object.keys(FEJL).filter(function (f) { return (flt[f] || 0) >= 0.3; }).sort(function (a, b) { return flt[b] - flt[a]; });
    var h = '<div class="wheel wheel-large">' + raw(profil, o);
    h += '<div class="wheel-leg">' + (ghostAf(profil, o) ? '<span class="wheel-leg-g">stiplet grå = ' + esc(o.ghostLabel || 'new make') + '</span>' : '') + (o.target ? '<span class="wheel-leg-t">stiplet blå = mål</span>' : '') + '</div>';
    if (o.target && typeof Profile !== 'undefined' && Profile.match) h += '<div class="wheel-match">Match ' + Math.round(Profile.match(profil, o.target) * 100) + ' %</div>';
    h += '<div class="wheel-why" aria-live="polite">Tryk på en akse eller en fejlnote for at se, hvorfor den smager sådan.</div>';
    if (fe.length) {
      h += '<div class="wheel-fejl">' + fe.map(function (f) {
        var v = flt[f], t = Math.max(0, Math.min(1, (v - 0.3) / 3.7)), li = Math.round(78 - 30 * t);
        return '<div class="wheel-frow" data-ax="f_' + f + '" data-why="' + esc(fejlHvorfor(profil, f, v)) + '" tabindex="0" role="button"><span class="wheel-fnavn">' + FEJL[f] + '</span><span class="wheel-bar"><i style="width:' + Math.min(100, v * 10).toFixed(0) + '%;background:hsl(0,72%,' + li + '%)"></i></span><b>' + f1(v) + '</b></div>';
      }).join('') + '</div>';
    } else h += '<div class="wheel-ingen">Ingen fejlnoter</div>';
    if (typeof Profile !== 'undefined' && Profile.note) h += '<p class="wheel-note">' + esc(Profile.note(profil)) + '</p>';
    return h + '</div>';
  }
  function vis(el) {
    var w = el.closest && el.closest('.wheel-large'); if (!w) return;
    var box = w.querySelector('.wheel-why'); if (!box) return;
    Array.prototype.forEach.call(w.querySelectorAll('.wheel-sel'), function (x) { x.classList.remove('wheel-sel'); });
    Array.prototype.forEach.call(w.querySelectorAll('[data-ax="' + el.getAttribute('data-ax') + '"]'), function (x) { x.classList.add('wheel-sel'); });
    box.innerHTML = el.getAttribute('data-why');
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-why]'); if (t) vis(t); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target.closest && e.target.closest('.wheel-ax, .wheel-frow'); if (t) { e.preventDefault(); vis(t); }
    });
  }
  // F22-PLANTOP: formen glider fra data-from til den nye form (ca. 0,4 s)
  function anim(el) {
    var ps = el ? el.querySelectorAll('.wheel-area[data-from]') : [];
    Array.prototype.forEach.call(ps, function (pg) {
      var to = pg.getAttribute('points'), fr = pg.getAttribute('data-from'); pg.removeAttribute('data-from');
      if (fr === to || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || !window.requestAnimationFrame) return;
      var a = fr.split(/[ ,]/).map(Number), b = to.split(/[ ,]/).map(Number), t0 = null;
      if (a.length !== b.length) return;
      function step(t) {
        if (t0 == null) t0 = t;
        var k = Math.min(1, (t - t0) / 400), e = 1 - Math.pow(1 - k, 3), out = [];
        for (var j = 0; j < a.length; j += 2) out.push((a[j] + (b[j] - a[j]) * e).toFixed(1) + ',' + (a[j + 1] + (b[j + 1] - a[j + 1]) * e).toFixed(1));
        pg.setAttribute('points', out.join(' '));
        if (k < 1) requestAnimationFrame(step); else pg.setAttribute('points', to);
      }
      pg.setAttribute('points', fr); requestAnimationFrame(step);
    });
  }
  return { svg: svg, raw: raw, anim: anim, AXES: AXES, FEJL: FEJL };
})();
