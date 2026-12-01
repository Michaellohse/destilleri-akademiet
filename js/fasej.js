// fasej.js - 2.2 fase J: "altid noget at trykke på" (plan 2.2, afsnit Fase J)
// J1 gæster med ønsker · J2 små pligter · J3 dagens batch. Krogene i game.js er mærket "2.2 J" (window.__j, FaseJ.job, FaseJ.bobler, '__pligt', FaseJ.maalHTML).
// Alt er stille, indtil spilleren har solgt sin første øl (mission sell1); gæsterne kommer først, når butikken ved porten er bygget.
(function () {
  'use strict';
  const J = () => window.__j;
  const SEC = 1000;

  // ------------------------------------------------------------------ ØK: alle belønninger og tider i fase J samlet ét sted (balanceres i fase 8)
  const J_OEK = {
    gaestFoerst: 25,        // ØK: sek. spilletid, før den første gæst kommer
    gaestHver: 80,          // ØK: sek. spilletid mellem nye gæster (±20 %)
    gaestMax: 3,            //      højst 3 gæster ad gangen (plan J1.2)
    gaestTaal: 6 * 60,      // ØK: sek., før en gæst går videre (ingen straf)
    gaestPris: 1.0,         // ØK: gæsten betaler butiksprisen (× butikkens kanal-faktor) minus afgift
    drikkeGod: 0.20,        // ØK: drikkepenge ved godt match (andel af prisen)
    drikkeHalv: 0.05,       // ØK: drikkepenge ved dårligt match
    gaestXP: 2,             // ØK: XP pr. serveret gæst
    pligtMoent: { rens: 2, fyld: 1, fej: 3 },   // ØK: 1-3 mønter pr. pligt (plan J2.3)
    pligtMs: 3000,          //      ét tryk + 3 sekunders animation
    pligtMax: 2,            //      højst 2 åbne pligter (I5's 🧽 tæller med)
    rensEfter: 3,           //      kedlen skal renses efter 3 batches
    fyldUnder: 0.2,         //      siloen tjekkes under 20 % af det højeste lager, du har haft
    fejHver: 10 * 60,       //      gulvet fejes hver 10. min. aktiv spilletid
    dagMoent: 60,           // ØK: dagens batch
    dagStime: 10,           // ØK: + pr. dag i træk (flammen), højst dagStimeMax dage
    dagStimeMax: 5,
    dagXP: 20               // ØK
  };

  // ------------------------------------------------------------------ J1: gæsternes ønsker (simple stilønsker; profilordrer først efter laboratoriet)
  const WH = ['whisky_bourbon', 'whisky_sherry', 'whisky_nyeg', 'whisky_portvin', 'whisky_roedvin', 'whisky_peat', 'whisky_blend'];
  const ONSKER = [
    { id: 'pils', ic: '🍺', ord: 'let og frisk øl', best: ['beer_pils'], halv: ['beer_ipa'], lav: 'maeskekar', lavTxt: 'pilsner', hvorfor: 'En IPA er humlet og bitter. En let, frisk øl er en pilsner: undergæret og koldt gæret.' },
    { id: 'ipa', ic: '🍻', ord: 'humlet og bitter øl', best: ['beer_ipa'], halv: ['beer_pils'], lav: 'maeskekar', lavTxt: 'IPA', hvorfor: 'En pilsner er let og ren. Bitterhed og humleduft kommer af en IPA med masser af humle.' },
    { id: 'gin', ic: '🍸', ord: 'frisk gin med enebær', best: ['gin'], halv: ['citrus_spirit'], lav: 'spiritstill', lavTxt: 'gin', hvorfor: 'Uden enebær som den dominerende smag må det ikke kaldes gin.' },
    { id: 'romlet', ic: '🥥', ord: 'let og ren rom', best: ['rum_let'], halv: ['rum_funky', 'rum_lagret'], lav: 'romkar', lavTxt: 'let rom', hvorfor: 'Tung og lagret rom har flere estere og fadsmag. Let rom kommer af kort gæring og kolonne.' },
    { id: 'romtung', ic: '🍌', ord: 'tung og frugtig rom', best: ['rum_funky', 'rum_lagret'], halv: ['rum_let'], lav: 'romkar', lavTxt: 'tung rom', hvorfor: 'Let rom er ren og neutral. Banan og tunge noter kommer af lang gæring og pot still.' },
    { id: 'whbl', ic: '🥃', ord: 'blød whisky med vanilje', best: ['whisky_bourbon', 'whisky_nyeg', 'whisky_blend'], halv: WH, lav: 'fadlager', lavTxt: 'whisky på bourbonfad', hvorfor: 'Vaniljen kommer fra amerikansk eg. Røg og tørret frugt kommer fra tørv og vinfade.' },
    { id: 'whroeg', ic: '🔥', ord: 'kraftig, røget whisky', best: ['whisky_peat'], halv: WH, lav: 'fadlager', lavTxt: 'røget whisky', hvorfor: 'Røgen kommer af malt, der er tørret over tørverøg. Fadet giver ikke røg.' },
    { id: 'whfrugt', ic: '🍷', ord: 'rund whisky med rosiner', best: ['whisky_sherry', 'whisky_portvin', 'whisky_roedvin'], halv: WH, lav: 'fadlager', lavTxt: 'whisky på sherryfad', hvorfor: 'Tørret frugt og rosiner kommer fra vinfade som sherry. Bourbonfade giver vanilje.' }
  ];
  const onskeById = Object.fromEntries(ONSKER.map(o => [o.id, o]));

  // ------------------------------------------------------------------ J2: pligter (plan J2.1)
  const PLIGTER = [
    { id: 'rens', paa: ['urtkedel', 'washstill', 'spiritstill'], efter: J_OEK.rensEfter, ic: '🫧', navn: 'Rens kedlen', ok: 'Kedlen er skinnende ren' },
    { id: 'fyld', paa: ['silo'], naar: J_OEK.fyldUnder, ic: '🌾', navn: 'Tjek siloen', ok: 'Siloen er tjekket. Køb malt i siloen, før den løber tør' },
    { id: 'fej', paa: ['gulv'], hver: J_OEK.fejHver, ic: '🧹', navn: 'Fej gulvet', ok: 'Gulvet i bryghuset er fejet' },
    { id: 'puds', fra: 'I5', ic: '🧽', navn: 'Puds kobberet' }   // ligger i game.js (2.2 I5); tæller med i loftet på 2 åbne pligter
  ];
  const pligtById = Object.fromEntries(PLIGTER.map(p => [p.id, p]));

  // ------------------------------------------------------------------ J3: dagens batch (plan J3.1). minStj vælges af kanNaas (det, spilleren har vist, at udstyret kan)
  const OPGAVER = [
    { id: 'pils', titel: 'En frisk pilsner', ic: '🍺', krav: { skus: ['beer_pils'] } },
    { id: 'ipa', titel: 'En humlet IPA', ic: '🍻', krav: { skus: ['beer_ipa'] } },
    { id: 'gin', titel: 'En London Dry Gin', ic: '🍸', krav: { skus: ['gin'] } },
    { id: 'romlet', titel: 'En let og ren hvid rom', ic: '🥥', krav: { skus: ['rum_let'] } },
    { id: 'romtung', titel: 'En tung og frugtig rom', ic: '🍌', krav: { skus: ['rum_funky'] } },
    { id: 'romlagret', titel: 'En lagret rom fra fad', ic: '🏝️', krav: { skus: ['rum_lagret'], fad: true } },
    { id: 'whlet', titel: 'En let og frugtig whisky', ic: '🥃', krav: { skus: ['whisky_bourbon', 'whisky_nyeg', 'whisky_blend'], fad: true } },
    { id: 'whroeg', titel: 'En røget whisky', ic: '🔥', krav: { skus: ['whisky_peat'], fad: true } },
    { id: 'whvin', titel: 'En rund whisky fra vinfad', ic: '🍷', krav: { skus: ['whisky_sherry', 'whisky_portvin', 'whisky_roedvin'], fad: true } }
  ];
  const opgById = Object.fromEntries(OPGAVER.map(o => [o.id, o]));

  // ------------------------------------------------------------------ fælles
  const G = () => J().G();
  const now = () => J().now();
  const starN = q => { const SQ = J().STAR_Q; return q >= SQ[5] ? 5 : q >= SQ[4] ? 4 : q >= SQ[3] ? 3 : q >= SQ[2] ? 2 : 1; };
  const STJ = n => '★'.repeat(n) + '<span class="j-off">' + '★'.repeat(Math.max(0, 5 - n)) + '</span>';
  const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const klar = () => { const g = G(); return !!(g && g.missions && g.missions.sell1); };   // ny spiller: intet før første salg
  const coin = '<i class=coin-ic></i>';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const labOpen = () => J().owns('lab') && !!G().missions.lab1;   // 2.2 SG: smagsmål låses op efter laboratoriet + mission lab1
  const on3d = () => DA.tab === 'build' && !!document.querySelector('.iso3d') && window.Scene3D;

  // ================================================================== J1: gæster med ønsker
  const jg = () => { const g = G(); return g.jg = g.jg || { n: 0, list: [], next: 0, served: 0 }; };
  const gaestAktiv = () => klar() && J().built('butikhus') && !DA.inLesson;
  const lots = () => G().stock.filter(l => l.rel !== false && l.qty > 0);
  function matchOf(w, l) { return w.best.includes(l.sku) ? 2 : w.halv.includes(l.sku) ? 1 : 0; }
  function kandidater(w) { return lots().map(l => ({ l, m: matchOf(w, l) })).filter(x => x.m > 0).sort((a, b) => b.m - a.m || b.l.q - a.l.q); }
  // 2.2 N10b (ejeren 25/11): gæster med ønsker kommer først, når baren er bygget. Før baren køber gæsterne bare i butikken (uden bobler)
  const barOk = () => !!(window.Bar && Bar.bygget());
  const erProfil = d => !!(d && (d.mal || d.prof));
  const ordreOk = d => !erProfil(d) || (labOpen() && barOk());   // profilordrer (smagsmål) vises ikke som gæster, før de er låst op, og de går gennem baren
  function prisOf(l, m) {
    const x = J(), base = Math.max(1, x.unitValue(l) * x.CH.butik * J_OEK.gaestPris - x.dutyOf(l.sku));   // ØK
    const tip = m === 2 ? Math.max(1, Math.round(base * J_OEK.drikkeGod)) : Math.floor(base * J_OEK.drikkeHalv);   // ØK: godt match giver altid mindst 1 i drikkepenge
    return { base: Math.round(base), tip, sum: Math.round(base) + tip };
  }
  function nyGaest() {
    const x = J(), s = jg(), g = G();
    const mulige = ONSKER.filter(w => w.best.some(k => x.canProduce(k)) || lots().some(l => w.best.includes(l.sku)));
    if (!mulige.length) return;
    const passer = mulige.filter(w => lots().some(l => w.best.includes(l.sku)));
    const brugt = s.list.map(q => q.w);
    const pool = (passer.length && Math.random() < 0.65 ? passer : mulige).filter(w => !brugt.includes(w.id));
    const w = (pool.length ? pool : mulige)[Math.floor(Math.random() * (pool.length || mulige.length))];
    s.list.push({ id: ++s.n, w: w.id, born: now() });
    void g;
  }
  function gaestTick() {
    const s = jg(), g = G(), x = J();
    if (!gaestAktiv()) { if (window.Scene3D && Scene3D.gaester) Scene3D.gaester([]); return; }
    // gæster, der henter en bestilling (ny visning af en ordre): højst én ad gangen, kun når varerne er klar
    s.list = s.list.filter(q => {
      if (q.oid) { const o = g.orders.find(z => z.id === q.oid); if (!o || x.orderHave(x.orderById[o.oid]) < x.orderById[o.oid].qty) { const lev = (g.stats.orders || 0) > (q.ord0 || 0); if (lev && q.tilBar && window.Bar && Bar.ordreGaest && Bar.ordreGaest(q.id)) return false; if (lev && window.Scene3D && Scene3D.gaestGlad) Scene3D.gaestGlad(q.id, '😄'); return false; } return true; }   // 2.2 N10b: en kunde med smagsordre går i baren efter leveringen
      if (!barOk()) return false;   // 2.2 N10b: uden bar ingen ønsker
      return now() - q.born < J_OEK.gaestTaal * SEC;   // ØK: gæsten går videre i stilhed (ingen straf)
    });
    let plads = J_OEK.gaestMax;
    if (!s.list.some(q => q.oid)) {
      const o = g.orders.find(z => { const d = x.orderById[z.oid]; return d && ordreOk(d) && x.orderHave(d) >= d.qty; });
      if (o && s.list.length < J_OEK.gaestMax) s.list.push({ id: ++s.n, oid: o.id, born: now(), ord0: g.stats.orders || 0 });
      else if (o) plads--;   // en bestilling er klar: den næste ledige plads går til kunden, der henter den
    }
    if (!s.next) s.next = now() + J_OEK.gaestFoerst * SEC;
    if (now() >= s.next && s.list.length < plads && barOk()) { nyGaest(); s.next = now() + J_OEK.gaestHver * SEC * (0.8 + Math.random() * 0.4); }
    else if (s.list.length >= J_OEK.gaestMax && now() >= s.next) s.next = now() + 20 * SEC;
    if (window.Scene3D && Scene3D.gaester) Scene3D.gaester(s.list.map(q => ({ id: q.id })));
  }
  function gaestInfo(q) {
    const x = J();
    if (q.oid) { const o = G().orders.find(z => z.id === q.oid), d = o && x.orderById[o.oid]; if (!d) return null; return { ic: (x.SKU[d.sku] || {}).icon || '📬', ord: 'henter bestilling', d, o }; }
    const w = onskeById[q.w]; return w ? { ic: w.ic, ord: w.ord, w } : null;
  }
  function visGaest(id) {
    const q = jg().list.find(z => z.id === id); if (!q) return;
    const inf = gaestInfo(q); if (!inf) return;
    const x = J(); DA.sound('tap');
    if (inf.d) {
      const d = inf.d;
      const m = DA.modal(`<div class="st-head"><span class="st-icon">${inf.ic}</span><div><h3>${esc(d.customer)}</h3><small>står i butikken og henter sin bestilling</small></div></div>
        <p class="j-onske">“Vi kommer efter ${esc(d.text)}.”</p><p class="muted small">Varerne er klar på lageret. Kunden betaler som en almindelig bestilling (og stiller måske et spørgsmål).</p>
        ${erProfil(d) ? `<p class="muted small">🍸 Kunden vil smage på sin bestilling i baren. Send kunden i baren, så leverer du bestillingen der.</p>${Bar.kan() ? '' : `<p class="warn small">🍸 ${esc(Bar.hvorfor())}</p>`}
        <button class="btn ${Bar.kan() ? 'green' : 'ghost'} wide" id="jBarO">🍸 I BAREN</button>` : '<button class="btn green wide" id="jSrv">SERVÉR</button>'}<button class="btn ghost wide" id="jLuk">VENT LIDT</button>`, { cls: 'station j-kort' });
      m.querySelector('#jLuk').onclick = DA.closeModal;
      const srv = m.querySelector('#jSrv'); if (srv) srv.onclick = () => { DA.closeModal(); x.deliver(q.oid); };
      const bo = m.querySelector('#jBarO'); if (bo) bo.onclick = () => { if (!Bar.kan()) { DA.closeModal(); DA.toast('🍸 ' + Bar.hvorfor()); x.openStation('bardisk'); return; } DA.closeModal(); q.tilBar = true; x.deliver(q.oid); };   // 2.2 N10b
      return;
    }
    const w = inf.w, list = kandidater(w).slice(0, 5), barKan = !!(window.Bar && Bar.kan());
    const row = (k, i) => { const p = prisOf(k.l, k.m), sk = x.SKU[k.l.sku];
      return `<div class="j-lot ${k.m === 2 ? 'god' : 'halv'}"><span class="j-lic">${sk.icon}</span><div><b>${esc(k.l.name ? '“' + k.l.name + '”' : sk.name)}</b><small>${STJ(starN(k.l.q))} · ${k.l.qty} fl. · ${k.m === 2 ? '<b class="j-ok">Passer</b>' : '<b class="j-halv">Passer delvist</b>'}</small>${k.m === 1 ? `<small class="muted">${esc(w.hvorfor)}</small>` : ''}</div>
        <span class="j-btns"><button class="btn small ${i === 0 && barKan ? 'green' : 'ghost'}${i === 0 && barKan && window.Bar.mis() === 'bar4' ? ' coach-hl' : ''}" data-jbar="${k.l.id}" data-m="${k.m}">🍸 I BAREN<br><small>+${window.Bar.glasPris(k.l, k.m).sum} ${coin}/glas</small></button></span></div>`; };   // 2.2 BAR · N10b: ønsker serveres kun i baren
    void prisOf;
    const st = x.objsOf(w.lav)[0];
    const m = DA.modal(`<div class="st-head"><span class="st-icon">${w.ic}</span><div><h3>Gæst i butikken</h3><small>ønsker sig noget bestemt</small></div></div>
      <p class="j-onske">“Har I en ${esc(w.ord)}?”</p>
      ${list.length ? `<div class="j-lots">${list.map(row).join('')}</div><p class="muted small">Send gæsten i baren med en flaske, der passer. Bedste match øverst. Godt match giver drikkepenge (+${Math.round(J_OEK.drikkeGod * 100)} %), et dårligt match næsten ingen.</p>`
        : `<p class="muted">Du har ikke noget på lageret, der passer.</p>${st || x.objsOf('maeskekar')[0] ? `<button class="btn blue wide" id="jLav">Bryg en ${esc(w.lavTxt)} (se hvordan)</button>` : ''}`}
      <button class="btn ghost wide" id="jLuk">LAD GÆSTEN KIGGE VIDERE</button>`, { cls: 'station j-kort' });
    m.querySelector('#jLuk').onclick = DA.closeModal;
    const lav = m.querySelector('#jLav'); if (lav) lav.onclick = () => { DA.closeModal(); const o = st || x.objsOf('maeskekar')[0]; if (o) x.openStation(o.type, o.uid); };
    m.querySelectorAll('[data-jbar]').forEach(b => b.onclick = () => { DA.closeModal(); if (!Bar.kan()) { DA.toast('🍸 ' + Bar.hvorfor()); x.openStation('bardisk'); return; } window.Bar.send(id, +b.dataset.jbar, +b.dataset.m); });   // 2.2 BAR · N10b
    if (!barKan && list.length) { const ls = m.querySelector('.j-lots'); if (ls) ls.insertAdjacentHTML('afterend', `<p class="warn small">🍸 ${esc(Bar.hvorfor())}</p><button class="btn blue wide" id="jAabn">🍸 ÅBN BAREN</button>`); const ab = m.querySelector('#jAabn'); if (ab) ab.onclick = () => { DA.closeModal(); x.openStation('bardisk'); }; }
  }
  // 2.2 N10b: det direkte salg til en gæst med ønske (SERVÉR) er fjernet. Ønsker serveres i baren (bar.js send)

  // ------------------------------------------------------------------ overlay: talebobler over gæsterne + kobberbrik på portskiltet
  let lag = null, raf = 0;
  const J_BOBLER = 3;   // 2.2 N11a (punkt 5): højst 3 ønskebobler ad gangen
  function layerOf() {
    const b3 = document.querySelector('.iso3d .b3-layer'); if (!b3) return null;
    const host = b3.parentElement;
    if (!lag || lag.parentElement !== host) {
      if (lag) lag.remove();
      lag = document.createElement('div'); lag.className = 'j-layer'; host.appendChild(lag);
      lag.addEventListener('pointerdown', e => { if (e.target.closest('.j-gb, .j-skilt')) e.stopPropagation(); });
      lag.addEventListener('click', e => { const b = e.target.closest('.j-gb'), sk = e.target.closest('.j-skilt'); if (b) { e.stopPropagation(); visGaest(+b.dataset.g); } else if (sk) { e.stopPropagation(); visPort(); } });
    }
    return lag;
  }
  function tegn(force) {
    if (!on3d() || !gaestAktiv()) { if (lag) lag.innerHTML = ''; return; }
    const L = layerOf(); if (!L) return;
    const s = jg(), want = s.list.map(q => q.id).join() + '|' + (dagInfo() ? 1 : 0);
    if (force || L.dataset.k !== want) {
      L.dataset.k = want;
      L.innerHTML = s.list.map(q => { const inf = gaestInfo(q); if (!inf) return ''; return `<button class="j-gb${q.oid ? ' ordre' : ''}" data-g="${q.id}" aria-label="Gæst: ${esc(inf.ord)}" title="Gæst: ${esc(inf.ord)}" style="display:none"><span>${inf.ic}</span></button>`; }).join('')
        + `<button class="j-skilt" aria-label="Ventende gæster" style="display:none"><b></b></button>`;
    }
    if (!raf) raf = requestAnimationFrame(place);
  }
  function place() {
    raf = 0;
    if (!lag || !document.body.contains(lag) || !on3d()) return;
    const pos = Scene3D.gaestPos ? Scene3D.gaestPos() : [], zoom = Scene3D.zoomNu || 1, far = zoom < 0.5;
    const W = lag.clientWidth, H = lag.clientHeight, s = Math.max(0.7, Math.min(1, zoom / 0.9));
    const vis = [];
    lag.querySelectorAll('.j-gb').forEach(b => {
      const p = pos.find(z => z.id === +b.dataset.g);
      // 2.2 N11a (punkt 5): boblen vises kun, når gæsten står stille på sin plads, og højst ${J_BOBLER} ad gangen. Skiltet viser, hvor mange der venter
      if (!p || !p.at || far || vis.length >= J_BOBLER || p.x < -40 || p.x > W + 40 || p.y < 20 || p.y > H + 40) { if (b.style.display !== 'none') b.style.display = 'none'; b._p = null; return; }
      b.style.display = ''; b.classList.toggle('vent', !!p.at);
      vis.push({ b, x: p.x, y: p.y, w: (b.offsetWidth || 120) * s, h: (b.offsetHeight || 30) * s });
    });
    // gæster står tæt: boblerne stables, så de ikke dækker hinanden
    // 2.2 FX4 (F22-TST fund 6): boblerne fulgte gæsten hver frame og sad oven på Byg/Mål/Tips og Styring. Nu flytter en boble sig
    // først, når gæsten er gået et stykke (blød overgang i CSS), og en boble, der ville dække en knap, skjules, til gæsten er forbi.
    const lr = lag.getBoundingClientRect();
    const fri = [...document.querySelectorAll('.dock, .hs-fab, .top-guide, .zoom-ctl')].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return { l: r.left - lr.left - 6, r: r.right - lr.left + 6, t: r.top - lr.top - 6, b: r.bottom - lr.top + 6 }; });
    vis.sort((a, b) => b.y - a.y).forEach((v, i) => {
      for (let k = 0; k < 4; k++) { const hit = vis.slice(0, i).some(u => Math.abs(u.x - v.x) < (u.w + v.w) / 2 && Math.abs(u.y - v.y) < (u.h + v.h) / 2 + 2); if (!hit) break; v.y -= v.h * 0.8; }
      const bx = { l: v.x - v.w / 2, r: v.x + v.w / 2, t: v.y - v.h - 8, b: v.y };
      if (fri.some(f => bx.l < f.r && bx.r > f.l && bx.t < f.b && bx.b > f.t)) { v.b.style.display = 'none'; v.b._p = null; return; }
      const o = v.b._p;
      if (o && o.s === s && Math.abs(o.x - v.x) < 18 && Math.abs(o.y - v.y) < 18) return;   // rolig: små skridt flytter ikke boblen
      v.b._p = { x: v.x, y: v.y, s };
      v.b.style.transform = `translate(${Math.round(v.x)}px, ${Math.round(v.y)}px) translate(-50%, -100%) scale(${s})`;
    });
    const sk = lag.querySelector('.j-skilt');
    if (sk) {
      const n = jg().list.length, sp = Scene3D.skiltPos ? Scene3D.skiltPos() : null;
      if (!n || !sp || sp[0] < 0 || sp[0] > W || sp[1] < 0 || sp[1] > H) { if (sk.style.display !== 'none') sk.style.display = 'none'; }
      else { sk.style.display = ''; const t = String(n); if (sk.firstChild.textContent !== t) sk.firstChild.textContent = t; sk.style.transform = `translate(${Math.round(sp[0])}px, ${Math.round(sp[1])}px) translate(-50%, -100%)`; sk.title = `${n} ${n === 1 ? 'gæst venter' : 'gæster venter'} i butikken`; }
    }
    if (jg().list.length) raf = requestAnimationFrame(place);
  }
  // portskiltet: hvem venter, og dagens batch
  function visPort() {
    const s = jg(); DA.sound('tap');
    const di = dagInfo();
    const m = DA.modal(`<div class="st-head"><span class="st-icon">🛎️</span><div><h3>Ved porten</h3><small>${s.list.length} ${s.list.length === 1 ? 'gæst venter' : 'gæster venter'} i butikken</small></div></div>
      <div class="j-lots">${s.list.map(q => { const inf = gaestInfo(q); return inf ? `<button class="j-lot j-pq" data-jg="${q.id}"><span class="j-lic">${inf.ic}</span><div><b>${q.oid ? esc(inf.d.customer) : 'Gæst'}</b><small>${esc(q.oid ? inf.d.text : 'ønsker ' + inf.ord)}</small></div><em>›</em></button>` : ''; }).join('')}</div>
      ${di ? dagKort(di) : ''}<button class="btn ghost wide" id="jLuk">LUK</button>`, { cls: 'station j-kort' });
    m.querySelector('#jLuk').onclick = DA.closeModal;
    m.querySelectorAll('[data-jg]').forEach(b => b.onclick = () => visGaest(+b.dataset.jg));
  }

  // ================================================================== J2: små pligter
  const jp = () => { const g = G(); return g.jp = g.jp || { open: [], cnt: {}, fej: 0, maltMax: 0 }; };
  const arbejder = new Set();
  const pligtAktiv = () => klar() && J().built('bryghus');
  function pligtTick(dt) {
    const p = jp(), g = G(), x = J();
    p.open = p.open.filter(o => g.objs.some(z => z.uid === o.uid));   // maskinen er solgt/flyttet væk
    if (!pligtAktiv()) return;
    const aktiv = !document.hidden && Date.now() - (DA.lastInput || 0) < 5 * 60 * SEC;
    if (aktiv && !p.open.some(o => o.id === 'fej')) p.fej = (p.fej || 0) + dt;
    const malt = (g.inv.malt || 0) + (g.inv.tmalt || 0); p.maltMax = Math.max(p.maltMax || 0, malt);
    if (malt >= p.maltMax * 0.5) p.fyldSet = false;
    const aaben = () => p.open.length + x.pudsAaben();
    const add = (id, uid) => { if (aaben() < J_OEK.pligtMax && !p.open.some(o => o.uid === uid)) { p.open.push({ id, uid, at: now() }); return true; } return false; };
    if (aaben() >= J_OEK.pligtMax) return;
    // rens: kedel/still efter 3 batches
    const r = g.objs.find(o => pligtById.rens.paa.includes(o.type) && (p.cnt[o.uid] || 0) >= J_OEK.rensEfter && !p.open.some(z => z.id === 'rens' && z.uid === o.uid));
    if (r) add('rens', r.uid);
    // fyld: siloen under 20 % af det højeste maltlager, du har haft (mindst 5 sække)
    const silo = x.objsOf('silo')[0];
    if (silo && !p.fyldSet && p.maltMax >= 5 && malt < p.maltMax * J_OEK.fyldUnder && !p.open.some(z => z.id === 'fyld')) { if (add('fyld', silo.uid)) p.fyldSet = true; }
    // fej: hver 10. min. aktiv spilletid; boblen står ved en maskine i bryghuset
    if ((p.fej || 0) >= J_OEK.fejHver && !p.open.some(z => z.id === 'fej')) {
      const bh = g.objs.filter(o => ['gaerkar', 'maeskekar', 'molle', 'urtkedel'].includes(o.type) && !p.open.some(z => z.uid === o.uid));
      if (bh.length) add('fej', bh[Math.floor(Math.random() * bh.length)].uid);
    }
  }
  function bobler(o, items) {
    if (!pligtAktiv()) return;
    const p = jp().open.find(z => z.uid === o.uid); if (!p) return;
    const P = pligtById[p.id];
    items.push({ kind: 'pligt', icon: P.ic, title: `${P.navn} (tryk)`, open: { t: '__pligt', uid: o.uid } });
  }
  function pligt(uid) {
    const p = jp(), o = p.open.find(z => z.uid === uid); if (!o || arbejder.has(uid)) return;
    const P = pligtById[o.id]; arbejder.add(uid); DA.sound('tap');
    const el = document.querySelector(`.b3-pligt[data-uid="${uid}"]`); if (el) el.classList.add('j-arb');
    if (window.Scene3D && Scene3D.puds) Scene3D.puds(uid, J_OEK.pligtMs);   // glimt på maskinen, mens man arbejder
    setTimeout(() => {
      arbejder.delete(uid);
      const pp = jp(); pp.open = pp.open.filter(z => z !== o);
      if (o.id === 'rens') pp.cnt[uid] = 0;
      if (o.id === 'fej') pp.fej = 0;
      const n = J_OEK.pligtMoent[o.id] || 1;   // ØK
      J().addCoins(n);
      DA.sound('kobber'); DA.toast(`${P.ic} ${P.ok} · +${n} ${coin}`);
      const e2 = document.querySelector(`.b3-pligt[data-uid="${uid}"]`), r = e2 && e2.getBoundingClientRect(); if (r && r.width) DA.floatText(`+${n} ${coin}`, r.left + r.width / 2, r.top);
      DA.save(); J().refreshAll(true);
    }, J_OEK.pligtMs);
  }

  // ================================================================== J3: dagens batch
  // Et "niveau" = det, spilleren kan lige nu: kan(sku) (udstyret findes), fad(sku) (et fad med den vare ligger og modner), bedst(sku) (flest stjerner, du har tappet)
  function nuNiv() {
    const x = J(), g = G();
    return { navn: 'dit spil', kan: k => x.canProduce(k), fad: k => g.casks.some(c => x.caskSku(c) === k), bedst: k => g.hof && g.hof[k] ? starN(g.hof[k].q) : 0 };
  }
  // kanNaas(opgave[, niveau]): kan kravene nås med spillerens udstyr? Stjernekravet er det, du allerede har vist, at du kan (2-4 ★)
  function kanNaas(opg, niv) {
    niv = niv || nuNiv();
    const k = opg.krav, skus = k.skus.filter(s => niv.kan(s) && (!k.fad || niv.fad(s)));
    if (!skus.length) return { ok: false, hvorfor: k.fad ? 'intet fad med den vare' : 'mangler udstyr' };
    const b = Math.max(...skus.map(s => niv.bedst(s) || 0));
    return { ok: true, skus, minStj: Math.max(2, Math.min(4, b || 2)) };
  }
  const jd = () => { const g = G(); return g.jd = g.jd || { day: '', id: null, minStj: 2, done: false, maerker: [] }; };
  function dagTick() {
    if (!klar()) return;
    const d = jd(), day = dayKey();
    if (d.day !== day) { d.day = day; d.id = null; d.done = false; d.vist = false; }
    if (!d.id && !d.done) {
      const ok = OPGAVER.map(o => [o, kanNaas(o)]).filter(z => z[1].ok);
      if (ok.length) { const [o, r] = ok[hash(day) % ok.length]; d.id = o.id; d.minStj = r.minStj; }
    }
    if (d.vis && !DA.inLesson && !document.querySelector('.modal-bg') && !(window.Samling && Samling.travl && Samling.travl())) { d.vis = false; belonning(); }   // 2.2 FX7 C12: vent, til smagsnoten er væk
  }
  function dagInfo() { if (!klar()) return null; const d = jd(); if (!d.id || d.day !== dayKey()) return null; const o = opgById[d.id]; return o ? { o, d } : null; }
  function dagKort({ o, d }) {
    const st = Math.min(J_OEK.dagStimeMax, (DA.S.streak || 0)), rew = J_OEK.dagMoent + J_OEK.dagStime * st;
    return `<div class="quest daily j-dag ${d.done ? 'done-j' : ''}"><span>🏅</span><div><b>Dagens batch: ${esc(o.titel)} · ${d.minStj} ★</b><small>${d.done ? '✅ Klaret i dag. Ny opgave i morgen.' : `Tap en batch med mindst ${d.minStj} ★. Belønning ${rew} ${coin} og ${J_OEK.dagXP} XP · 🔥 tæller med i dage i træk`}</small></div></div>`;
  }
  const maalHTML = () => { const di = dagInfo(); return di ? dagKort(di) : ''; };
  function bumpStime() {   // samme tæller som flammen i toplinjen (app.js bumpStreak): dagens batch tæller som en aktiv dag
    const S = DA.S, today = dayKey(); if (S.lastDay === today) return;
    const y = new Date(); y.setDate(y.getDate() - 1); const yk = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    S.streak = S.lastDay === yk ? (S.streak || 0) + 1 : 1; S.lastDay = today;
  }
  function belonning() {
    const di = dagInfo(); if (!di) return;
    const { o, d } = di, st = Math.min(J_OEK.dagStimeMax, DA.S.streak || 1), n = J_OEK.dagMoent + J_OEK.dagStime * st;   // ØK
    J().addCoins(n); DA.addXP(J_OEK.dagXP);
    DA.confetti(); DA.sound('fanfare');
    const mk = d.maerker[d.maerker.length - 1] || {};
    const m = DA.modal(`<div class="star-done j-stor"><div class="sd-stars"><span style="animation-delay:.1s">🏅</span></div><h2>Dagens batch!</h2>
      <p><b>${esc(o.titel)}</b><br>${mk.ic || o.ic} ${esc(mk.navn || '')} · ${STJ(mk.stj || d.minStj)}</p>
      <div class="j-rew"><span>+${n} ${coin}</span><span>+${J_OEK.dagXP} XP</span><span>🔥 ${DA.S.streak || 1} ${(DA.S.streak || 1) === 1 ? 'dag' : 'dage'} i træk</span></div>
      <p class="muted small">Batchen har fået mærket 🏅 i din samling. Ny opgave i morgen.</p><button class="btn green wide" id="jOk">SUPER!</button></div>`, { cls: 'station star-modal' });
    m.querySelector('#jOk').onclick = DA.closeModal;
    DA.save(); DA.renderTop();
  }
  // krog fra finishJob (game.js): pligter tæller batches; aftapning tjekker dagens batch
  function job(t, o, jb, quiet) {
    if (!G()) return;
    if (o && pligtById.rens.paa.includes(t)) { const p = jp(); p.cnt[o.uid] = (p.cnt[o.uid] || 0) + 1; }
    const lot = jb && jb.out && jb.out.stock; if (!lot) return;
    const di = dagInfo(); if (!di || di.d.done) return;
    const { o: opg, d } = di;
    if (!opg.krav.skus.includes(lot.sku) || starN(lot.q) < d.minStj) return;
    d.done = true; bumpStime();
    const sk = J().SKU[lot.sku];
    d.maerker.push({ day: d.day, id: opg.id, titel: opg.titel, sku: lot.sku, ic: sk.icon, navn: sk.name, stj: starN(lot.q), qty: lot.qty });   // mærket til samlingen (K1 kan læse G().jd.maerker)
    lot.dagens = d.day;
    d.vis = true;   // 2.2 FX7 C12: popuppen vises af dagTick, når smagsnoten (der vises lige efter) er væk
  }

  // ================================================================== test: alle opgaver mod alle niveauer (plan J3.4)
  // Kunstige niveauer, der følger kapitlerne (udstyr, fade og bedste stjerner). Testen kræver: hvert niveau efter første salg har mindst én opgave,
  // ingen opgave tilbydes uden udstyr/fad, og stjernekravet er aldrig over det, spilleren har tappet (dog mindst 2).
  const NIV = [
    { navn: 'kap 3: første øl', kan: ['beer_pils'], fad: [], bedst: { beer_pils: 2 } },
    { navn: 'kap 4: bedre øl', kan: ['beer_pils', 'beer_ipa'], fad: [], bedst: { beer_pils: 3, beer_ipa: 2 } },
    { navn: 'kap 8: whisky på fad', kan: ['beer_pils', 'beer_ipa', ...WH], fad: ['whisky_bourbon'], bedst: { beer_pils: 4, beer_ipa: 3 } },
    { navn: 'kap 10: første whisky', kan: ['beer_pils', 'beer_ipa', ...WH], fad: ['whisky_bourbon', 'whisky_sherry'], bedst: { beer_pils: 4, beer_ipa: 4, whisky_bourbon: 3 } },
    { navn: 'kap 11: rom', kan: ['beer_pils', 'beer_ipa', ...WH, 'rum_let', 'rum_funky', 'rum_lagret'], fad: ['whisky_bourbon', 'rum_lagret'], bedst: { beer_pils: 4, rum_let: 2 } },
    { navn: 'kap 12: gin', kan: ['beer_pils', 'beer_ipa', ...WH, 'rum_let', 'rum_funky', 'rum_lagret', 'gin'], fad: ['whisky_peat'], bedst: { gin: 3, whisky_peat: 3 } },
    { navn: 'kap 16: alt', kan: Object.keys({ beer_pils: 1, beer_ipa: 1, gin: 1, rum_let: 1, rum_funky: 1, rum_lagret: 1 }).concat(WH), fad: WH.concat(['rum_lagret']), bedst: { beer_pils: 5, beer_ipa: 5, gin: 5, whisky_sherry: 4 } }
  ].map(n => ({ navn: n.navn, kan: k => n.kan.includes(k), fad: k => n.fad.includes(k), bedst: k => n.bedst[k] || 0, _n: n }));
  function testAlle() {
    const rows = [], fejl = [];
    NIV.forEach(n => {
      const res = OPGAVER.map(o => ({ o, r: kanNaas(o, n) })), ok = res.filter(z => z.r.ok);
      if (!ok.length) fejl.push(`${n.navn}: ingen opgave kan nås`);
      res.forEach(({ o, r }) => {
        if (!r.ok) return;
        r.skus.forEach(s => { if (!n.kan(s)) fejl.push(`${n.navn}/${o.id}: ${s} kan ikke laves`); if (o.krav.fad && !n.fad(s)) fejl.push(`${n.navn}/${o.id}: intet fad med ${s}`); });
        const b = Math.max(2, ...r.skus.map(s => n.bedst(s)));
        if (r.minStj > b) fejl.push(`${n.navn}/${o.id}: kræver ${r.minStj} ★, bedste er ${b} ★`);
      });
      rows.push({ niveau: n.navn, ...Object.fromEntries(res.map(({ o, r }) => [o.id, r.ok ? r.minStj + '★' : '–'])) });
    });
    // det rigtige spil lige nu
    const live = OPGAVER.map(o => ({ o, r: kanNaas(o) }));
    live.forEach(({ o, r }) => { if (r.ok) r.skus.forEach(s => { if (!J().canProduce(s)) fejl.push(`dit spil/${o.id}: ${s} kan ikke laves`); }); });
    rows.push({ niveau: 'dit spil', ...Object.fromEntries(live.map(({ o, r }) => [o.id, r.ok ? r.minStj + '★' : '–'])) });
    return { ok: !fejl.length, fejl, rows, opgaver: OPGAVER.length, niveauer: NIV.length + 1 };
  }

  // ================================================================== løkke og stil
  let last = Date.now();
  function tick() {
    if (!window.__j || !window.DA || !G()) return;
    const dt = Math.min(5, (Date.now() - last) / 1000); last = Date.now();
    try { gaestTick(); pligtTick(dt); dagTick(); tegn(); } catch (e) { console.warn('2.2 J', e); }
  }
  setInterval(tick, 1000);
  const css = document.createElement('style');
  css.textContent = `
.j-layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 3; }
.j-gb { position: absolute; left: 0; top: 0; pointer-events: auto; display: flex; align-items: center; justify-content: center; gap: 5px; min-width: 32px; min-height: 32px; padding: 3px 6px; border-radius: 16px; transition: transform .45s ease-out; border: 2px solid #b87333; background: #fff7e6; color: #4a2c14; font: 800 12px/1.1 Nunito, system-ui, sans-serif; box-shadow: 0 3px 0 #8a4419, 0 6px 14px rgba(0,0,0,.2); cursor: pointer; transform-origin: 50% 100%; white-space: nowrap; }
.j-gb::after { content: ''; position: absolute; left: 50%; bottom: -8px; margin-left: -6px; border: 6px solid transparent; border-top-color: #b87333; border-bottom: 0; }
.j-gb::before { content: ''; position: absolute; inset: -8px; }   /* større trykflade end selve boblen */
.j-gb span { font-size: 16px; } .j-gb small { font-size: 11px; font-weight: 800; }
.j-gb.vent span { animation: jbob 3s ease-in-out infinite; } .j-gb.ordre { background: #eaf6e0; border-color: #58a832; } .j-gb.ordre::after { border-top-color: #58a832; }
@keyframes jbob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
.j-skilt { position: absolute; left: 0; top: 0; pointer-events: auto; min-width: 28px; height: 28px; padding: 0 7px; border-radius: 9px; border: 2px solid #f6e6c4; background: linear-gradient(#e59a5c, #b8672d 60%, #8a4419); color: #fff8ec; font: 900 15px/24px Nunito, system-ui, sans-serif; box-shadow: 0 3px 0 #5e2f12, 0 5px 12px rgba(0,0,0,.3); cursor: pointer; }
.j-skilt::before { content: '👥'; font-size: 12px; margin-right: 3px; }
.b3-pligt { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-size: 14px; background: #d9d6d0; border: 2px solid #fff; box-shadow: 0 2px 0 #a9a59d, 0 4px 10px rgba(0,0,0,.18); opacity: .92; }
@property --jp { syntax: '<percentage>'; inherits: false; initial-value: 0%; }
.b3-pligt.j-arb { background: conic-gradient(#b87333 var(--jp), #e9e6e0 0); animation: jarb 3s linear forwards; opacity: 1; }
@keyframes jarb { to { --jp: 100%; } }
.j-kort .j-onske { font-size: 18px; font-weight: 800; color: #4a2c14; background: #fff7e6; border: 2px solid #ecd2b0; border-radius: 14px; padding: 10px 14px; margin: 8px 0; }
.j-lots { display: grid; gap: 8px; margin: 8px 0; }
.j-lot { display: flex; align-items: center; gap: 10px; border: 2px solid var(--line, #e5e5e5); border-radius: 14px; padding: 8px 10px; background: #fff; text-align: left; width: 100%; font: inherit; color: inherit; }
.j-lot > div { flex: 1; min-width: 0; display: grid; gap: 2px; } .j-lot.god { border-color: #c9a24a; background: #fffaf0; }
.j-lot .btn small { font-weight: 800; } .j-btns { display: grid; gap: 4px; flex: none; } .j-btns .coach-hl { margin: 0; padding: 6px 8px; } .j-btns .coach-hl::before { right: auto; left: 0; top: auto; bottom: -27px; } .j-btns .coach-hl::after { top: auto; bottom: -46px; right: 0; rotate: 180deg; } .j-btns:has(> .coach-hl) { margin-bottom: 40px; } .j-lic { font-size: 26px; } .j-off { opacity: .25; } .j-ok { color: #3c8d1f; } .j-halv { color: #b8672d; }
button.j-lot { cursor: pointer; } .j-lot em { font-style: normal; font-size: 22px; color: #b87333; }
.j-dag { border-color: #b87333; background: #fff7ec; } .j-dag.done-j { opacity: .75; }
.j-stor .j-rew { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 10px 0; } .j-stor .j-rew span { background: #fff3df; border: 2px solid #ecd2b0; border-radius: 12px; padding: 6px 10px; font-weight: 900; }
@media (prefers-reduced-motion: reduce) { .j-gb.vent span { animation: none; } .j-gb { transition: none; } }`;
  document.head.appendChild(css);

  window.FaseJ = { J_OEK, ONSKER, PLIGTER, OPGAVER, NIV, kanNaas, testAlle, job, bobler, pligt, maalHTML, visGaest, visPort, tick, dagInfo, _gaester: () => jg().list.slice(),
    fjern(id) { const s = jg(); s.list = s.list.filter(z => z.id !== id); gaestTick(); tegn(true); },   // 2.2 BAR: gæsten er gået hen i baren
    matchOf: (wid, l) => { const w = onskeById[wid]; return w ? matchOf(w, l) : 0; }, J_OEK_drikke: () => [J_OEK.drikkeGod, J_OEK.drikkeHalv] };
})();
