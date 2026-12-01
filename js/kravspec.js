// kravspec.js - kravspecifikation til hybridanlægget + Lab-variablen 'hast' (pot still-hastighed).
// 2.2 (ejeren): ingen prikker. Kun økonomien begrænser. Hvert ønske slås til og fra, og prisen står med det samme.
// Let og Fyldig udelukker hinanden (plader giver let sprit; fyldig kræver færre plader). Ellers er der ingen låse,
// og rækkefølgen ændrer aldrig, hvad man kan vælge. Øverst vælges kedlens størrelse (lille/mellem/stor, se Hybrid.SIZES).
// Kobbersmeden siger, hvad du får, og hvad du opgiver. Øverst drejer en 3D-model af anlægget, og modulerne kommer på, når du vælger dem.
// API: Kravspec.init(ctx), Kravspec.open(opt). ctx: { coins, modal, closeModal, toast, sound, COIN, basePris, order(sæt, pris), getPlacing }
var Kravspec = (function () {
  'use strict';
  var C = null;
  var HAST = ['langsom', 'normal', 'hurtig'];
  function P() { var H = Hybrid.PRIS; return { p2: H.pl2, p4: H.pl2 + H.pl4, spiral: H.sp, deph: H.de, omr: H.om }; }
  function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  var WISH = [
    { k: 'let', ikon: '🍎', navn: 'Let og frugtig', faa: function () { return PL + ' plader i kolonnen'; }, pris: function () { return PL === 4 ? P().p4 : P().p2; }, mod: 'Kan ikke kombineres med Fyldig.' },
    { k: 'fyld', ikon: '🌾', navn: 'Fyldig og kornet', faa: function () { return 'ingen plader (har du en dephlegmator, stilles den varm)'; }, pris: function () { return 0; }, mod: 'Kan ikke kombineres med Let.' },
    { k: 'ren', ikon: '🧪', navn: 'Ren, uden svovl', faa: function () { return 'kobberspiral'; }, pris: function () { return P().spiral; } },
    { k: 'hele', ikon: '🥣', navn: 'Hele grøden', faa: function () { return 'omrører i kedlen'; }, pris: function () { return P().omr; } },
    { k: 'flex', ikon: '🎛️', navn: 'Fleksibel', faa: function () { return 'dephlegmator, så du kan stille refluxen fra batch til batch'; }, pris: function () { return P().deph; } }
  ];
  function info(k) {
    return {
      let: 'Plader giver mere reflux: dampen kondenserer og koger igen, så de tunge stoffer bliver tilbage. Spritten bliver lettere og mere frugtig, men mister korn og mundfølelse. 4 plader giver mere af det end 2.',
      fyld: 'Uden plader er der mindre reflux, så flere tunge stoffer kommer med: mere korn og mundfølelse, tættere på en pot still. Det koster ikke ekstra, for det er pladerne, der koster. Har du en dephlegmator, stilles den varm.',
      ren: 'Kobber binder svovl. En kobberspiral giver dampen mere kobberkontakt, så spritten bliver renere uden kødede og svovlede toner.',
      hele: 'Hele grøden (med kornrester) giver mere korn og fylde, men tyk grød brænder på i kedlen uden en omrører.',
      flex: 'En dephlegmator er en kold flade øverst i kolonnen. Du kan stille den kold, mellem eller varm fra batch til batch: kold giver lettere sprit, varm giver mere korn. Pladerne sidder dog fast.'
    }[k];
  }
  var W = {}, PL = 2, SIZE = 'mellem', NOTE = '', OPEN = {}, MODE = null, PREV = null, LAST = null;
  var any = function () { return Object.keys(W).some(function (k) { return W[k]; }); };

  // Sættet ud fra ønskerne. Der er ingen skjulte låse: hvert ønske giver præcis sit modul.
  function ideal(w, pl, size) {
    w = w || W;
    var deph = !!w.flex;
    return {
      budget: false,
      size: Hybrid.sizeK(size || SIZE),
      plader: w.let ? (pl || PL) : 0,
      deph: deph,
      spiral: !!w.ren,
      omr: !!w.hele,
      stil: deph ? (w.let ? 'kold' : w.fyld ? 'varm' : 'mellem') : 'mellem'
    };
  }
  function modPris(s) { var p = P(); return (s.plader === 4 ? p.p4 : s.plader === 2 ? p.p2 : 0) + (s.spiral ? p.spiral : 0) + (s.deph ? p.deph : 0) + (s.omr ? p.omr : 0); }
  function grund(s) { return Hybrid.basePris(s.size); }
  function pris(s) { return grund(s) + modPris(s); }
  function indbyt() { var o = MODE && MODE.rebuild && Hybrid.obj(); return o ? Hybrid.salg(o) : 0; }

  // Hvad du får, og hvad du opgiver (det er sætningen, der lærer sammenhængen)
  function forklar(s) {
    var faa = [], opg = [], Z = Hybrid.SIZES[s.size];
    faa.push('en ' + Z.navn.toLowerCase() + ' kedel på ' + fmt(Z.L) + ' L: ca. ' + Hybrid.flasker(s.size) + ' flasker pr. kørsel');
    if (s.plader === 4) { faa.push('meget let og frugtig sprit (4 plader)'); opg.push('korn og mundfølelse'); }
    else if (s.plader === 2) { faa.push('lettere og frugtig sprit (2 plader)'); opg.push('lidt mundfølelse'); }
    else { faa.push('fyldig og kornet sprit (ingen plader)'); opg.push('den lette, frugtige stil'); }
    if (s.spiral) faa.push('renere sprit uden svovl'); else opg.push('renhed: spritten får lidt svovl og kødede toner');
    if (s.deph) faa.push('en dephlegmator, du kan stille ' + (s.stil === 'kold' ? '(kold passer til din stil)' : s.stil === 'varm' ? '(varm passer til din stil)' : 'fra batch til batch'));
    if (s.omr) faa.push('hele grøden uden at brænde på'); else opg.push('hele grøden (den ville brænde på)');
    return { faa: faa, opg: opg };
  }
  function svar(s) {
    var h = '';
    if (NOTE) h += '<p class="kv-conf">⚖️ ' + NOTE + '</p>';
    if (!any()) h += '<p>Slå de ønsker til, du vil have. Hvert modul koster ekstra, og prisen står nederst. Så bygger jeg anlægget.</p>';
    var f = forklar(s);
    h += '<p>✅ <b>Du får:</b> ' + f.faa.join(', ') + '.</p><p>➖ <b>Du opgiver:</b> ' + f.opg.join(', ') + '.</p>';
    return h;
  }
  function chips(s) {
    var L = [[s.plader ? s.plader + ' plader' : 'ingen plader', 'pl', !!s.plader], ['kobberspiral', 'sp', s.spiral], ['dephlegmator', 'de', s.deph], ['omrører', 'om', s.omr]];
    var prev = LAST || {};
    var isNew = { pl: s.plader > (prev.plader || 0), sp: s.spiral && !prev.spiral, de: s.deph && !prev.deph, om: s.omr && !prev.omr };
    return '<div class="kv-chips">' + L.map(function (c) { return '<span class="kv-chip' + (c[2] ? ' on' : '') + (isNew[c[1]] ? ' new' : '') + '">' + (c[2] ? '✓ ' : '') + c[0] + '</span>'; }).join('') + '</div>';
  }
  function sizesHTML() {
    return '<div class="kv-size" role="group" aria-label="Kedlens størrelse">' + Hybrid.SIZE_KEYS.map(function (k) {
      var Z = Hybrid.SIZES[k];
      return '<button class="kv-sz' + (SIZE === k ? ' sel' : '') + '" data-size="' + k + '" aria-pressed="' + (SIZE === k) + '"><b>' + Z.navn + '</b><span>' + fmt(Z.L) + ' L</span><small>ca. ' + Hybrid.flasker(k) + ' fl./kørsel</small><small>' + Hybrid.washTxt(k) + ' wash</small><em>' + fmt(Hybrid.basePris(k)) + ' ' + C.COIN + '</em></button>';
    }).join('') + '</div>';
  }
  function html(s) {
    var p = pris(s), rb = MODE && MODE.rebuild;
    var h = '<div class="st-head"><h3>📋 Kravspecifikation' + (rb ? ' (byg om)' : '') + '</h3><button class="btn small ghost" data-act="close">LUK</button></div>';
    h += '<h4 class="kv-h">🫕 Kedlens størrelse</h4>' + sizesHTML();
    h += '<p class="kv-hint muted">En større kedel koster mere og bruger mere wash pr. kørsel, men giver flere flasker pr. kørsel. "1 wash" er én portion fra gærkarret, og den fylder ét 200 L-fad. Små kørsler samles i samme fad.</p>';
    h += '<div class="kv-stage"><div class="kv-3d"></div>' + chips(s) + '</div>';
    if (rb) h += '<p class="muted small">Dit nuværende anlæg byttes ind til halv værdi: <b>' + fmt(indbyt()) + ' ' + C.COIN + '</b>. Det nye sæt installeres uden ny placering.</p>';
    h += '<h4 class="kv-h">✨ Dine ønsker</h4><p class="kv-hint">Slå til og fra. Kun prisen sætter grænsen. Tryk ⓘ for at se hvorfor.</p>';
    h += '<div class="kv-wishes">' + WISH.map(function (x) {
      var on = !!W[x.k], pr = x.pris();
      var sub = x.k === 'let' && on ? '<div class="seg seg2 kv-pl" role="group" aria-label="Antal plader">' + [2, 4].map(function (n) { return '<button data-pl="' + n + '" class="' + (PL === n ? 'sel' : '') + '">' + n + ' plader · ' + fmt(n === 4 ? P().p4 : P().p2) + '</button>'; }).join('') + '</div>' : '';
      return '<div class="kv-wish' + (on ? ' on' : '') + (OPEN[x.k] ? ' open' : '') + '" data-k="' + x.k + '"><div class="kv-t"><b>' + x.ikon + ' ' + x.navn + '</b><small class="muted">Du får: ' + x.faa() + (x.mod ? '. ' + x.mod : '') + '</small></div>'
        + '<button class="kv-ib" data-i="' + x.k + '" aria-label="Forklaring: ' + x.navn + '" aria-expanded="' + (OPEN[x.k] ? 'true' : 'false') + '">ⓘ</button>'
        + '<button class="kv-tgl' + (on ? ' on' : '') + '" data-w="' + x.k + '" aria-pressed="' + on + '" aria-label="' + x.navn + '"><span class="kv-pr">' + (pr ? '+' + fmt(pr) : '0') + '</span><span class="kv-sw"><i></i></span></button>'
        + sub + '<div class="kv-info small">' + info(x.k) + '</div></div>';
    }).join('') + '</div>';
    h += '<div class="kv-smith"><div class="kv-wheel">' + hjul(s) + '<small>smagshjul</small></div><div class="kv-say"><b>🔨 Kobbersmeden</b>' + svar(s) + '</div></div>';
    h += '<div class="kv-price">' + Hybrid.SIZES[s.size].navn + ' kedel ' + fmt(grund(s)) + ' + moduler ' + fmt(modPris(s)) + ' = <b>' + fmt(p) + ' ' + C.COIN + '</b>' + (rb ? '<br>− indbytning ' + fmt(indbyt()) + ' = <b>' + fmt(p - indbyt()) + ' ' + C.COIN + '</b> at betale' : '') + '</div>';
    var net = p - indbyt(), ok = C.coins() >= net;
    h += '<button class="btn ' + (ok ? 'green' : 'ghost') + ' wide" data-bestil="1" ' + (ok ? '' : 'disabled') + '>' + (rb ? 'BYG OM' : 'BESTIL') + ' · ' + fmt(net) + ' ' + C.COIN + '</button>';
    if (!ok) h += '<p class="warn small">Du mangler ' + fmt(net - Math.floor(C.coins())) + ' ' + C.COIN + '. Slå et modul fra, eller vælg en mindre kedel.</p>';
    h += '<p class="muted small">🔒 Pladerne og kedlen sidder fast, når anlægget er bygget. Spiral, dephlegmator og omrører kan eftermonteres i anlæggets panel til ×' + String(Hybrid.EFTER).replace('.', ',') + ' pris.</p>';
    return h;
  }
  function hjul(s) {
    if (!window.Profile || !window.Wheel) return '';
    var p = Profile.newMake({ type: 'whisky', anlaeg: 'hybrid', hybrid: { plader: s.plader, spiral: !!s.spiral, deph: s.deph ? s.stil : 'mellem' }, omroerer: !!s.omr });
    return Wheel.svg(p, { size: 'small' });
  }
  var box = null;
  function draw() {
    if (!box) return;
    var s = ideal();
    var keep = box.querySelector('.kv-3d canvas');   // 3D-modellen beholdes mellem tegningerne
    box.innerHTML = html(s);
    var slot = box.querySelector('.kv-3d');
    if (slot) {
      if (keep) slot.appendChild(keep);
      else if (window.Scene3D && Scene3D.preview) { try { PREV = Scene3D.preview(slot); } catch (e) { PREV = null; } }
      if (!PREV && !keep) slot.innerHTML = '<div class="kv-noview">🧪</div>';
    }
    if (PREV) PREV.set({ plader: s.plader, spiral: s.spiral, deph: s.deph, omr: s.omr, size: s.size });
    LAST = s;
    bind();
  }
  function toggle(k) {
    var nu = !W[k];
    NOTE = '';
    if (nu && k === 'let' && W.fyld) { W.fyld = false; NOTE = 'Let og Fyldig kan ikke være på samme anlæg: plader giver let sprit, og fyldig sprit kræver færre plader. Jeg har slået Fyldig fra.'; }
    if (nu && k === 'fyld' && W.let) { W.let = false; NOTE = 'Let og Fyldig kan ikke være på samme anlæg: fyldig sprit kræver færre plader, og plader giver let sprit. Jeg har slået Let fra.'; }
    W[k] = nu;
  }
  function bind() {
    box.querySelector('[data-act="close"]').onclick = C.closeModal;
    Array.prototype.forEach.call(box.querySelectorAll('[data-w]'), function (b) { b.onclick = function () { toggle(b.dataset.w); if (C.sound) C.sound('ok'); draw(); }; });
    Array.prototype.forEach.call(box.querySelectorAll('[data-pl]'), function (b) { b.onclick = function () { PL = +b.dataset.pl === 4 ? 4 : 2; NOTE = ''; if (C.sound) C.sound('ok'); draw(); }; });
    Array.prototype.forEach.call(box.querySelectorAll('[data-size]'), function (b) { b.onclick = function () { SIZE = Hybrid.sizeK(b.dataset.size); NOTE = ''; if (C.sound) C.sound('ok'); draw(); }; });
    Array.prototype.forEach.call(box.querySelectorAll('.kv-ib'), function (b) { b.onclick = function (e) { e.stopPropagation(); OPEN[b.dataset.i] = !OPEN[b.dataset.i]; draw(); }; });
    var o = box.querySelector('[data-bestil]');
    if (o) o.onclick = function () {
      var S = ideal(), p = pris(S), set = { plader: S.plader, spiral: !!S.spiral, deph: !!S.deph, omr: !!S.omr, budget: false, size: S.size, stil: S.stil, v: p };
      if (C.coins() < p - indbyt()) { C.toast('Du har ikke råd'); return; }
      if (MODE && MODE.rebuild) { if (Hybrid.rebuild(set, p)) C.closeModal(); return; }
      C.order(set, p);
    };
  }
  function open(opt) {
    if (!C) return;
    MODE = opt || null; OPEN = {}; W = {}; PL = 2; SIZE = 'mellem'; NOTE = ''; LAST = null;
    if (MODE && MODE.rebuild) {   // byg om: start fra det nuværende anlæg
      var o = Hybrid.obj(), I = Hybrid.inst(o), h = (o && o.hyb) || {};
      if (I.plader) { W.let = true; PL = I.plader === 4 ? 4 : 2; } else if (h.stil === 'varm') W.fyld = true;
      W.ren = I.spiral; W.hele = I.omr; W.flex = I.deph; SIZE = I.size;
    }
    if (PREV) { try { PREV.stop(); } catch (e) { /* allerede stoppet */ } PREV = null; }
    box = C.modal('<div class="kv-box"></div>', { cls: 'station kravspec' });
    box = box.querySelector('.kv-box') || box;
    draw();
  }
  function init(ctx) {
    C = ctx;
    // Pot still-hastighed som forsøgsvariabel (kræver lektion A)
    if (window.Lab && Lab.addVar) Lab.addVar('hast', { navn: 'Destillations\u00ADhastighed', enhed: '', names: ['langsom', 'normal', 'hurtig'], lo: 0, hi: 2, step: 1, def: 1, typ: 'whisky', ikon: '🐢', lock: 'l25', mod: function (o, x) { o.hast = HAST[Math.max(0, Math.min(2, Math.round(x)))] || 'normal'; } });
    if (window.Hooks) Hooks.on('placed', function (d) {
      var pl = C.getPlacing && C.getPlacing();
      if (d.type === 'hybrid' && pl && pl.hyb) { d.obj.hyb = JSON.parse(JSON.stringify(pl.hyb)); if (d.obj.hyb.deph && Hybrid.nyStil) Hybrid.nyStil(d.obj.hyb.stil); }
    });
  }
  return { init: init, open: open, ideal: ideal, pris: pris, HAST: HAST };
})();
