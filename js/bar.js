// bar.js - 2.2 BAR (ejeren 24/11): en lille bar ved butikken.
// Gæsterne får dine produkter i glas til barpris. Én flaske giver N glas og trækkes fra lageret, når bartenderen åbner den.
// SERVÉR I BAREN på en gæst med ønske (fasej.js) sender gæsten hen i baren; med bartender og en ledig barstol kommer gæster også selv.
// Krogene i game.js er mærket "2.2 BAR" (window.__j, actionsHTML, openSection/openStation, missionerne bar1-bar5). 3D: Scene3D.barGaester/barPos/barSat.
(function () {
  'use strict';
  const J = () => window.__j;
  const SEC = 1000;
  const coin = '<i class=coin-ic></i>';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ------------------------------------------------------------------ ØK: alle barens tal samlet ét sted (balanceres i fase 8)
  const BAR_OEK = {
    glasSprit: 17,      // en 70 cl-flaske giver ca. 17 × 4 cl (godkendt fakta 24/11); ØK: glasstørrelse balanceres i fase 8
    glasOel: 1,         // ØK: en øl serveres som én flaske/ét glas
    faktorSprit: 6,     // ØK 2.2 F22-OK9: 3 -> 6. Med 3 kostede 4 cl hvid rom 2 mønter (en tredjedel af en pils). Med 6 koster den 4 (pils 6), whisky og lagret rom 5-6 fra start. Rigtige barer tager ca. 5-7 × butiksprisen pr. cl
    faktorOel: 2,       // ØK: en øl i baren koster 2 × butiksprisen
    selvFoerst: 20,     // ØK: sek., før den første gæst selv går i baren
    selvHver: 40,       // ØK: sek. mellem gæster, der selv går i baren (±20 %) ved 2 barstole
    selvStol: 2,        // ØK 2.2 F22-OK9: flere stole = flere gæster: ventetiden er selvHver × selvStol / antal stole (2 stole 40 s, 4 stole 20 s, 6 stole 13 s). Før kom der én gæst pr. 40 s uanset stole, så stol 3-6 gav næsten intet
    sidTid: 3,          // sek. fra gæsten sidder, til glasset står foran ham
    drikTid: 25,        // sek., gæsten bliver siddende med sit glas
    udenScene: 15,      // sek.: uden 3D-visning sætter gæsten sig efter denne tid
    maxGaa: 40,         // ØK 2.2 N10e: 90 -> 40 sek. Nødudvej: finder gæsten ingen vej til en stol, sætter han sig alligevel (fra porten tager turen ca. 12-15 sek.)
    xp: 2               // ØK: XP pr. glas
  };

  const G = () => J().G();
  const now = () => J().now();
  const st = () => { const g = G(); g.bar = g.bar || { n: 0, list: [], aaben: {}, glas: 0, sendt: 0, set: 0, oms: 0, next: 0, intro: false }; g.bar.aaben = g.bar.aaben || {}; g.bar.list = g.bar.list || []; if (!Number.isFinite(g.bar.n)) { g.bar.n = 0; g.bar.list.forEach(e => { if (!Number.isFinite(e.id)) e.id = ++g.bar.n; else g.bar.n = Math.max(g.bar.n, e.id); }); }   /* F22: testspil=alt manglede n → NaN-id'er, 3D lavede nye figurer hele tiden */ return g.bar; };
  const erOel = sku => String(sku).startsWith('beer');
  const glasPr = sku => erOel(sku) ? BAR_OEK.glasOel : BAR_OEK.glasSprit;
  const on3d = () => DA.tab === 'build' && !!document.querySelector('.iso3d') && window.Scene3D && Scene3D.barGaester;

  const bygget = () => J().built('bar') && J().owns('bardisk');
  const stole = () => J().count('d_barstol');
  const bartender = () => J().staffAt('bar')[0] || null;
  const aaben = () => bygget() && !!bartender() && !G().unpaid;
  const ledig = () => stole() - st().list.length;
  const kan = () => aaben() && ledig() > 0;
  const hvorfor = () => !bygget() ? 'Byg baren ved butikken.' : !stole() ? 'Baren har ingen barstole endnu.' : !bartender() ? 'Baren har ingen bartender, så den er lukket.' : G().unpaid ? 'Bartenderen arbejder ikke, fordi lønnen ikke er betalt.' : (st().list.some(e => e.fase === 'gaar') ? 'Alle barstole er optaget, eller en gæst er på vej hen til dem.' : 'Alle barstole er optaget lige nu.');   // 2.2 N10d
  const mis = () => { const m = J().curMission(); return m ? m.id : ''; };

  // Pris pr. glas: barprisen for hele flasken (butiksprisen × faktor) minus afgiften, delt ud på glassene. Drikkepenge som i butikken.
  function glasPris(l, m) {
    const x = J(), N = glasPr(l.sku), f = erOel(l.sku) ? BAR_OEK.faktorOel : BAR_OEK.faktorSprit;
    const base = Math.max(1, Math.round((x.unitValue(l) * x.CH.butik * f - x.dutyOf(l.sku)) / N));   // ØK
    const dk = window.FaseJ && FaseJ.J_OEK_drikke ? FaseJ.J_OEK_drikke() : [0.2, 0.05];
    const tip = m === 2 ? Math.max(1, Math.round(base * dk[0])) : m === 1 ? Math.floor(base * dk[1]) : 0;
    return { base, tip, sum: base + tip };
  }
  const flaskePris = l => Math.max(1, Math.round(J().unitValue(l) * J().CH.butik - J().dutyOf(l.sku)));
  const navn = l => l.name ? '“' + l.name + '”' : (J().SKU[l.sku] || {}).name || l.sku;
  const lots = () => G().stock.filter(l => l.rel !== false && l.qty > 0 && !(l.ord && G().orders.some(o => o.id === l.ord)));   // 2.2 N11b3: reserveret til en særlig bestilling

  // Åbne flasker: { [lotId]: { snap, left } }. Bartenderen åbner en ny flaske, når den gamle er tom (trækkes fra lageret).
  function skaenk(l) {
    const b = st(), k = String(l.id), ab = b.aaben[k];
    if (ab && ab.left > 0) { ab.left--; return ab.snap; }
    const lot = G().stock.find(z => z.id === l.id); if (!lot || lot.qty < 1) return null;
    J().consume(lot, 1, (lot.shop || 0) > 0 ? 'butik' : undefined); G().stock = G().stock.filter(z => z.qty > 0);
    G().stats.duty += J().dutyOf(lot.sku);
    const snap = Object.assign({}, lot); delete snap.qty;
    b.aaben[k] = { snap, left: glasPr(lot.sku) - 1 };
    if (!b.aaben[k].left) delete b.aaben[k];
    return snap;
  }
  // Hvad skænker baren af, når en gæst selv kommer? Først en åben flaske, så butikkens flasker, så resten af lageret
  function selvLot() {
    const b = st(), ab = Object.entries(b.aaben).find(([, v]) => v.left > 0);
    if (ab) return ab[1].snap.id != null ? Object.assign({ id: ab[1].snap.id }, ab[1].snap) : null;
    const ls = lots().sort((a, c) => (c.shop || 0) - (a.shop || 0) || flaskePris(c) - flaskePris(a));
    return ls[0] || null;
  }

  // ------------------------------------------------------------------ gæster i baren
  function syncScene() { if (window.Scene3D && Scene3D.barGaester) Scene3D.barGaester(st().list.map(e => ({ id: e.id, wish: e.wish || null, glas: e.fase === 'glas', sid: e.fase !== 'gaar' }))); }
  // SERVÉR I BAREN: gæsten med ønsket (fasej) går hen i baren
  function send(gid, lotId, m) {
    if (!kan()) { DA.toast('🍸 ' + hvorfor()); return; }
    const l = G().stock.find(z => z.id === lotId); if (!l || l.qty < 1) return;
    const b = st(), e = { id: ++b.n, src: 'wish', wish: gid, lot: l.id, sku: l.sku, m: m || 0, fase: 'gaar', t: now() };
    b.list.push(e); b.sendt = (b.sendt || 0) + 1;
    syncScene();   // først scenen (figuren skifter til bargæst), så fasej (ellers går figuren ud ad porten)
    if (window.FaseJ && FaseJ.fjern) FaseJ.fjern(gid);
    DA.sound('tap'); DA.toast(`🍸 Gæsten går hen i baren og får et glas ${esc(navn(l))}`);
    J().log(`🍸 Gæst sendt i baren (${(J().SKU[l.sku] || {}).name || l.sku})`);
    J().checkMissions(); DA.save(); tegn(true); J().refreshAll();
  }
  // 2.2 N10b: en kunde med en smagsordre har fået sin bestilling og går hen i baren, hvor huset giver et glas (ingen flaske fra lageret)
  function ordreGaest(gid) {
    if (!kan()) return false;
    const b = st(); b.list.push({ id: ++b.n, src: 'ordre', wish: gid, gratis: true, sku: '', m: 2, fase: 'gaar', t: now() });
    b.sendt = (b.sendt || 0) + 1;
    syncScene();   // fasej fjerner selv kunden fra sin liste (kaldes inde fra gaestTick)
    DA.toast('🍸 Kunden går hen i baren og smager på bestillingen.');
    J().log('🍸 Kunde med smagsordre sendt i baren');
    J().checkMissions(); DA.save(); tegn(true); return true;
  }
  function selvGaest() {
    const b = st(), l = selvLot(); if (!l) return false;
    b.list.push({ id: ++b.n, src: 'selv', lot: l.id, sku: l.sku, m: 0, fase: 'gaar', t: now() });
    syncScene(); return true;
  }
  function serverGlas(e) {
    if (e.gratis) { e.fase = 'glas'; e.t = now(); e.pris = { base: 0, tip: 0, sum: 0 }; e.snap = { sku: e.sku || 'beer_pils', q: 1, age: 0 }; st().glas = (st().glas || 0) + 1; syncScene(); return; }   // 2.2 N10b: smagsordrens glas er på huset
    const b = st(), l = G().stock.find(z => z.id === e.lot) || (b.aaben[String(e.lot)] && b.aaben[String(e.lot)].left > 0 ? { id: e.lot, sku: e.sku, qty: 0 } : null);
    const snap = l ? skaenk(l) : null;
    if (!snap) { e.fase = 'tom'; e.t = now(); DA.toast('🍸 Flasken var tom, så gæsten gik igen. Fordel flere flasker under Salg.'); return; }
    const p = glasPris(snap, e.m), g = G(), x = J();
    e.fase = 'glas'; e.t = now(); e.pris = p; e.snap = snap;
    b.glas = (b.glas || 0) + 1; b.oms = (b.oms || 0) + p.sum;
    g.stats.revenue += p.sum; g.stats.guests = (g.stats.guests || 0) + 1;
    x.addCoins(p.sum); DA.addXP(BAR_OEK.xp);
    x.log(`🍸 Bar: 1 glas ${(x.SKU[snap.sku] || {}).name || snap.sku} (+${p.sum} ${coin}${p.tip ? `, heraf ${p.tip} i drikkepenge` : ''})`);
    const el = lag && lag.querySelector(`.bar-gb[data-b="${e.id}"]`), r = el && el.getBoundingClientRect();
    if (r && r.width && !DA.inLesson) { DA.floatText(`+${p.sum} ${coin}`, r.left + r.width / 2, r.top - 10); DA.flyTo([r.left + r.width / 2, r.top + r.height / 2], '.stat.coins', coin, { sound: 'coins' }); }
    syncScene();
  }
  function barTick() {
    const b = st(), t = now();
    if (!bygget()) { if (b.list.length) { b.list = []; syncScene(); } return; }
    let ch = false;
    b.list.forEach(e => {
      const sek = (t - e.t) / SEC;
      if (e.fase === 'gaar' && ((window.Scene3D && Scene3D.barSat && Scene3D.barSat(e.id)) || (!on3d() && sek > BAR_OEK.udenScene) || sek > BAR_OEK.maxGaa)) { e.fase = 'sidder'; e.t = t; ch = true; }
      else if (e.fase === 'sidder' && sek > BAR_OEK.sidTid) { if (aaben()) serverGlas(e); else { e.fase = 'tom'; e.t = t; } ch = true; }
      else if (e.fase === 'glas' && sek > BAR_OEK.drikTid) { e.fase = 'gaaet'; ch = true; }
      else if (e.fase === 'tom' && sek > 2) { e.fase = 'gaaet'; ch = true; }
    });
    if (b.list.some(e => e.fase === 'gaaet')) { b.list = b.list.filter(e => e.fase !== 'gaaet'); ch = true; }
    // selvbetjening: gæsterne går selv i baren, når der er en bartender, en ledig barstol og noget at skænke
    if (!b.next) b.next = t + BAR_OEK.selvFoerst * SEC;
    if (t >= b.next) { b.next = t + BAR_OEK.selvHver * BAR_OEK.selvStol / Math.max(1, stole()) * SEC * (0.8 + Math.random() * 0.4);   // ØK 2.2 F22-OK9: skalerer med stolene
      if (kan() && !DA.inLesson && selvGaest()) ch = true; }
    if (ch) { syncScene(); DA.save(); }
    else if (on3d()) syncScene();
  }

  // ------------------------------------------------------------------ overlay: bobler over gæsterne i baren
  let lag = null, raf = 0, lastZ = 0;
  function layerOf() {
    const b3 = document.querySelector('.iso3d .b3-layer'); if (!b3) return null;
    const host = b3.parentElement;
    if (!lag || lag.parentElement !== host) {
      if (lag) lag.remove();
      lag = document.createElement('div'); lag.className = 'j-layer bar-layer'; host.appendChild(lag);
      lag.addEventListener('pointerdown', e => { if (e.target.closest('.bar-gb')) e.stopPropagation(); });
      lag.addEventListener('click', e => { const b = e.target.closest('.bar-gb'); if (b) { e.stopPropagation(); visGlas(+b.dataset.b); } });
    }
    return lag;
  }
  const TXT = { gaar: ['🍸', 'på vej til baren'], sidder: ['⏳', 'venter på glasset'], glas: ['🥃', 'se glasset'], tom: ['😕', 'flasken er tom'] };
  function tegn(force) {
    if (!on3d() || !bygget()) { if (lag) lag.innerHTML = ''; return; }
    const L = layerOf(); if (!L) return;
    const b = st(), hl = mis() === 'bar5', want = b.list.map(e => e.id + e.fase).join() + (hl ? 'h' : '');
    if (force || L.dataset.k !== want) {
      L.dataset.k = want;
      // 2.2 N11a (punkt 5): "på vej til baren" vises ikke længere som boble, og "venter på glasset" er kun et lille ikon. Kun 🥃 glasset og 😕 tom flaske har tekst
      L.innerHTML = b.list.filter(e => e.fase !== 'gaar').map(e => { const tx = TXT[e.fase] || TXT.gaar, kort = e.fase === 'sidder'; return `<button class="j-gb bar-gb ${e.fase === 'glas' ? 'glas' : ''}${e.fase === 'glas' && hl ? ' bar-hl' : ''}" data-b="${e.id}" aria-label="Gæst i baren: ${tx[1]}" title="Gæst i baren: ${tx[1]}" style="display:none">${e.fase === 'glas' && hl ? '<b class="bar-her">HER</b>' : ''}<span>${tx[0]}</span>${kort ? '' : `<small>${tx[1]}</small>`}</button>`; }).join('');
    }
    if (!raf && b.list.length) raf = requestAnimationFrame(place);
  }
  function place() {
    raf = 0;
    if (!lag || !document.body.contains(lag) || !on3d()) return;
    const pos = Scene3D.barPos ? Scene3D.barPos() : [], zoom = Scene3D.zoomNu || 1, far = zoom < 0.5;
    const W = lag.clientWidth, H = lag.clientHeight, s = Math.max(0.7, Math.min(1, zoom / 0.9));
    const lr = lag.getBoundingClientRect();
    const fri = [...document.querySelectorAll('.dock, .hs-fab, .top-guide, .zoom-ctl')].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return { l: r.left - lr.left - 6, r: r.right - lr.left + 6, t: r.top - lr.top - 6, b: r.bottom - lr.top + 6 }; });
    const vis = [];
    lag.querySelectorAll('.bar-gb').forEach(el => {
      const p = pos.find(z => z.id === +el.dataset.b);
      if (!p || far || p.x < -40 || p.x > W + 40 || p.y < 20 || p.y > H + 40) { if (el.style.display !== 'none') el.style.display = 'none'; el._p = null; return; }
      el.style.display = '';
      vis.push({ el, x: p.x, y: p.y, w: (el.offsetWidth || 110) * s, h: (el.offsetHeight || 30) * s });
    });
    vis.sort((a, c) => c.y - a.y).forEach((v, i) => {
      for (let k = 0; k < 4; k++) { const hit = vis.slice(0, i).some(u => Math.abs(u.x - v.x) < (u.w + v.w) / 2 && Math.abs(u.y - v.y) < (u.h + v.h) / 2 + 2); if (!hit) break; v.y -= v.h * 0.8; }
      const bx = { l: v.x - v.w / 2, r: v.x + v.w / 2, t: v.y - v.h - 8, b: v.y };
      if (fri.some(f => bx.l < f.r && bx.r > f.l && bx.t < f.b && bx.b > f.t)) { v.el.style.display = 'none'; v.el._p = null; return; }
      const o = v.el._p;
      if (o && o.s === s && Math.abs(o.x - v.x) < 18 && Math.abs(o.y - v.y) < 18 && zoom === lastZ) return;
      const hop = !o || zoom !== lastZ || Math.abs(o.x - v.x) > 60 || Math.abs(o.y - v.y) > 60;   // FX9 (NY2 C5): efter zoom eller et stort spring flytter boblen straks i stedet for at glide 0,45 s bagefter
      v.el.style.transition = hop ? 'none' : '';
      v.el._p = { x: v.x, y: v.y, s };
      v.el.style.transform = `translate(${Math.round(v.x)}px, ${Math.round(v.y)}px) translate(-50%, -100%) scale(${s})`;
    });
    lastZ = zoom;
    if (st().list.length) raf = requestAnimationFrame(place);
  }

  // ------------------------------------------------------------------ kortene: se glasset, barens panel og Kobbis forklaring
  const HVORFOR = 'Barprisen pr. cl er højere end butiksprisen, fordi den skal dække husleje, personale, glas, opvask og spild, og gæsten betaler for oplevelsen.';
  const BEVILLING = 'Udskænkning i glas til forbrug på stedet kræver alkoholbevilling fra kommunen (bevillingsnævnet). Salg af lukkede flasker i butik kræver ikke alkoholbevilling. I baren serveres der ikke alkohol for gæster under 18 år, og ikke for synligt berusede gæster.';
  function regnestykke(l) {
    const N = glasPr(l.sku), p = glasPris(l, 0), fl = flaskePris(l);
    return N > 1 ? `<p>Et almindeligt barmål for spiritus er 2 cl (enkel) eller 4 cl (dobbelt). En 70 cl-flaske giver ca. <b>${N} glas</b> à 4 cl. ${N} × ${p.base} ${coin} = <b>${N * p.base} ${coin}</b> for flasken i baren. I butikken giver den samme flaske ca. <b>${fl} ${coin}</b>.</p>`
      : `<p>Øl serveres som én flaske pr. gæst: <b>${p.base} ${coin}</b> i baren mod ca. <b>${fl} ${coin}</b> i butikken.</p>`;
  }
  function visGlas(id) {
    const b = st(), e = b.list.find(z => z.id === id); if (!e) return;
    DA.sound('tap');
    const snap = e.snap || G().stock.find(z => z.id === e.lot) || { sku: e.sku, q: 1, age: 0 }, sk = J().SKU[snap.sku] || {};
    if (e.fase === 'glas' && e.gratis) { b.set = (b.set || 0) + 1; DA.toast('🥃 Kunden smager på sin bestilling i baren. Glasset er på huset.'); J().checkMissions(); DA.save(); return; }   // 2.2 N10b
    if (e.fase !== 'glas') { DA.toast(e.fase === 'tom' ? '😕 Flasken var tom. Fordel flere flasker under Salg.' : `🍸 Gæsten ${e.fase === 'gaar' ? 'er på vej hen til en barstol' : 'har sat sig. Bartenderen skænker nu'}.`); return; }
    b.set = (b.set || 0) + 1;
    const p = e.pris || glasPris(snap, e.m);
    const ikon = /^beer_/.test(snap.sku || '') ? '🍺' : '🥃';   // 2.2 N10e (C4): ølglas til øl, whiskyglas til spiritus
    const m = DA.modal(`<div class="st-head"><span class="st-icon">${ikon}</span><div><h3>Et glas ${esc(navn(snap))}</h3><small>${e.src === 'wish' ? 'Gæsten, du sendte i baren' : 'En gæst, der selv gik i baren'} · ${esc(sk.name || '')}</small></div></div>
      <p class="j-onske">+${p.sum} ${coin} for glasset${p.tip ? ` (heraf ${p.tip} i drikkepenge)` : ''}</p>
      ${regnestykke(snap)}
      <div class="fact">💡 <b>Hvorfor er barprisen højere?</b> ${HVORFOR}</div>
      <p class="muted small">📜 ${BEVILLING}</p>
      <button class="btn green wide" id="barOk">SKÅL!</button>`, { cls: 'station j-kort' });
    m.querySelector('#barOk').onclick = DA.closeModal;
    J().checkMissions(); DA.save(); J().refreshAll();
  }
  function panelHTML() {
    const b = st(), bt = bartender(), ls = lots().slice().sort((a, c) => flaskePris(c) - flaskePris(a)).slice(0, 4);
    const ab = Object.values(b.aaben).filter(v => v.left > 0);
    return `<div class="bar-box"><p><b>🍸 Baren er ${aaben() ? 'åben' : 'lukket'}.</b> ${aaben() ? (stole() ? `${stole()} barstole, ${b.list.length} ${b.list.length === 1 ? 'gæst' : 'gæster'} i baren nu. Gæsterne kommer også selv, når der er en ledig stol.` : 'Opgradér baren nedenfor, så gæsterne kan sidde.') : esc(hvorfor())}</p>
      ${bt ? `<p class="muted small">Bartender: ${esc(bt.face || '')} ${esc(bt.name)}</p>` : ''}
      ${ls.length ? `<h4>Pris pr. glas</h4><div class="bar-pris">${ls.map(l => { const N = glasPr(l.sku), p = glasPris(l, 0); return `<span>${(J().SKU[l.sku] || {}).icon || '🍾'} ${esc(navn(l))}</span><b>${p.base} ${coin}/glas</b><small class="muted">${N} glas = ${N * p.base} ${coin} · butik ${flaskePris(l)} ${coin}</small>`; }).join('')}</div>` : '<p class="warn small">Lageret er tomt: baren har intet at skænke.</p>'}
      ${ab.length ? `<p class="muted small">Åbne flasker: ${ab.map(v => `${esc(navn(v.snap))} (${v.left} glas tilbage)`).join(', ')}</p>` : ''}
      <p class="muted small">Solgt i baren: ${b.glas || 0} glas · ${b.oms || 0} ${coin}</p>
      <details class="bar-why"><summary>💡 Hvorfor er barprisen højere?</summary><p class="small">${HVORFOR}</p><p class="small">📜 ${BEVILLING}</p></details></div>`;
  }
  // Første gang baren åbnes: Kobbi forklarer barpris, glas pr. flaske og selvbetjening. Returnerer true, hvis kortet vises (så venter kalderen)
  function intro(then) {
    const b = st(); if (b.intro || !J().built('bar')) return false;
    b.intro = true; DA.save();
    const ms = window.mascotSVG ? window.mascotSVG('happy') : '';
    // 2.2 FX7 (F22-SLUT C18): velkomsten vises i 3 korte trin i stedet for én tekstmur
    const TRIN = [
      `<p>🥃 <b>Barpris:</b> i baren betaler gæsten for et glas, ikke for en flaske.</p><p>Barprisen pr. cl er højere end butiksprisen, fordi den skal dække husleje, personale, glas, opvask og spild, og gæsten betaler for oplevelsen.</p>`,
      `<p>🍾 <b>Glas pr. flaske:</b> et almindeligt barmål for spiritus er 2 cl (enkel) eller 4 cl (dobbelt). En 70 cl-flaske giver 35 × 2 cl eller ca. ${BAR_OEK.glasSprit} × 4 cl.</p><p>I spillet skænker baren 4 cl. Bartenderen åbner en flaske fra lageret og skænker af den, til den er tom. En øl er ét glas.</p>`,
      `<p>🛎️ <b>Ønsker:</b> nu hvor du har en bar, ønsker gæsterne noget bestemt. Tryk på en gæst med en boble, og tryk 🍸 I BAREN ved en flaske, der passer.</p><p>🪑 Med en bartender og en ledig barstol går gæsterne også selv i baren. Opgradér baren for flere barstole.</p>`
    ];
    const m = DA.modal(`<div class="ch-done bar-intro">${ms}<h3>Velkommen i baren!</h3><small class="bi-n"></small><div class="bi-txt"></div>
      <button class="btn green wide" id="barIntro">VIDERE</button></div>`, { cls: 'station' });
    let i = 0;
    const vis = () => { m.querySelector('.bi-n').textContent = `${i + 1} / ${TRIN.length}`; m.querySelector('.bi-txt').innerHTML = TRIN[i]; m.querySelector('#barIntro').textContent = i < TRIN.length - 1 ? 'VIDERE' : 'TIL BAREN'; };
    vis();
    m.querySelector('#barIntro').onclick = () => { if (++i < TRIN.length) { vis(); return; } DA.closeModal(); if (then) setTimeout(then, 60); };
    return true;
  }
  // Missionens knap: find en gæst med et ønske (bar4) eller et glas at se (bar5)
  function peg(hvad) {
    const b = st();
    if (hvad === 'glas') {
      const e = b.list.find(z => z.fase === 'glas');
      if (e) { visGlas(e.id); return; }
      if (b.list.length) { DA.toast('🍸 Gæsten har ikke fået sit glas endnu. Vent et øjeblik, så står der 🥃 over gæsten.'); return; }
    }
    if (!kan()) { DA.toast('🍸 ' + hvorfor()); if (bygget()) J().openStation('bardisk'); return; }
    const q = window.FaseJ ? FaseJ._gaester().find(z => !z.oid) : null;
    if (q && hvad !== 'glas') { FaseJ.visGaest(q.id); return; }
    DA.toast(hvad === 'glas' ? '🍸 Send en gæst i baren først: tryk på en gæst med et ønske ved butikken.' : '🛎️ Der er ingen gæst med et ønske lige nu. Den næste kommer snart ved butikken.');
  }

  // ------------------------------------------------------------------ løkke og stil
  function tick() {
    if (!window.__j || !window.DA || !G()) return;
    try { barTick(); tegn(); } catch (e) { console.warn('2.2 BAR', e); }
  }
  setInterval(tick, 1000);
  const css = document.createElement('style');
  css.textContent = `
.bar-gb { background: #f6ecff; border-color: #7a4a8a; } .bar-gb::after { border-top-color: #7a4a8a; }
.bar-gb.glas { background: #fff3d6; border-color: #c9a24a; } .bar-gb.glas::after { border-top-color: #c9a24a; }
.bar-gb.glas span { animation: jbob 2s ease-in-out infinite; }
.bar-gb.bar-hl { box-shadow: 0 0 0 3px #e08a4a, 0 0 0 7px rgba(224,138,74,.28), 0 6px 14px rgba(0,0,0,.2); animation: coachHl 1.2s ease-in-out infinite; }
.bar-her { position: absolute; left: 50%; top: -24px; transform: translateX(-50%); background: linear-gradient(#eba66b, #b8692f); color: #fff; font-size: 11px; font-weight: 900; letter-spacing: .08em; padding: 2px 8px; border-radius: 7px; box-shadow: 0 2px 0 #7a3d14, 0 0 0 2px #fff; pointer-events: none; }
.bar-box h4 { margin: 10px 0 4px; }
.bar-pris { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; align-items: baseline; margin-bottom: 6px; }
.bar-pris small { grid-column: 1 / -1; margin-bottom: 4px; }
.bar-why summary { cursor: pointer; font-weight: 800; }
@media (prefers-reduced-motion: reduce) { .bar-gb.glas span, .bar-gb.bar-hl { animation: none; } }`;
  document.head.appendChild(css);

  window.Bar = { BAR_OEK, kan, bygget, aaben, hvorfor, mis, glasPris, send, ordreGaest, peg, intro, panelHTML, visGlas, tick, _st: () => st() };
})();
