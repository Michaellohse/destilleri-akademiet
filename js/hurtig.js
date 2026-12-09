// hurtig.js - 2.2 HS: hurtigstyring (ejerens note 7, plan 2.2 afsnit 7).
// Ét overblik over alle maskiner: START/SAMME IGEN, SAML IND og ÅBN uden at lede i 3D-verdenen.
// Al spillogik er spillets egen (window.__hs fra game.js): SAMME IGEN bygger panelet usynligt med de gemte valg
// og trykker på dets startknap (hurtigkortets qcProbe/qcStart), så kvalitet og læringsvalg er præcis som i panelet.
// Læring først: første gang, når Kobbi guider, når et nyt valg er låst op, ved spørgsmål og når valget ikke er det samme
// som sidst, åbnes det fulde panel i stedet. Låses op, når spilleren har 3 produktionsmaskiner (det komplette bryghus).
var Hurtig = (function () {
  'use strict';
  const UNLOCK = 3;   // 1/12 (ejeren): Styring fra det komplette bryghus (mæskekar, urtkedel, gærkar), ikke først ved destillation i kap7
  // Produktionslinjer i rækkefølgen mæsk → gær → destillation → fad
  const LINES = [
    { id: 'ol', name: 'Øl og whisky-urt', ic: '🍺', types: ['maeskekar', 'urtkedel', 'gaerkar'] },
    { id: 'wh', name: 'Whisky og gin', ic: '🥃', types: ['washstill', 'spiritstill', 'hybrid'] },
    { id: 'rom', name: 'Rom', ic: '🍯', types: ['romkar', 'kolonne'] },
    { id: 'fad', name: 'Fad, blend og flasker', ic: '🛢️', types: ['fadlager', 'blendetank', 'aftapning'] }
  ];
  const ALL = LINES.reduce((a, l) => a.concat(l.types), []);
  const AGAIN = ['maeskekar', 'urtkedel', 'gaerkar', 'romkar', 'washstill', 'spiritstill', 'kolonne', 'hybrid', 'aftapning'];
  const H = () => window.__hs, G = () => window.__game.G();
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp01 = x => Math.max(0, Math.min(1, x || 0));
  const thumbs = {};
  let sheet = null, tick = null, back = null;

  // ------------------------------------------------------------------ hvilke maskiner (kort) findes
  function machines() {
    const h = H(), out = [];
    ALL.forEach(t => {
      const L = h.objsOf(t); if (!L.length) return;
      const n = h.MULTI(t) ? L.length : 1;   // maskiner uden flere kar har ét job, selv om der står to
      for (let i = 0; i < n; i++) out.push({ t, i, uid: L[i].uid, o: L[i], key: t + ':' + L[i].uid, name: h.eqById[t].name + (n > 1 ? ' ' + (i + 1) : '') });
    });
    return out;
  }
  const prodCount = () => { try { return machines().length; } catch (e) { return 0; } };
  const unlocked = () => prodCount() >= UNLOCK;

  // ------------------------------------------------------------------ billig status (tegnes om hvert sekund)
  function cheap(c) {
    const h = H(), g = G(), t = c.t, js = h.jobs(t), j = js[h.MULTI(t) ? c.i : 0];
    const s = { cls: 'free', p: 0, big: 'Ledig', small: '', line: '', icon: '', job: null };
    if (t === 'fadlager') {
      const used = h.usedSlots(), cap = h.caskCap(), rd = g.casks.filter(h.atTarget);
      s.rd = rd; s.p = cap ? used / cap : 0; s.big = `${used}/${cap}`; s.small = 'pladser';
      if (rd.length) { s.cls = 'done'; s.small = `🔔 ${rd.length} klar`; s.line = `${rd.length} ${rd.length === 1 ? 'fad' : 'fade'} har nået målet og kan tappes`; }   // 2.2 F22-MOBIL: ental/flertal
      else if (used) { s.cls = 'busy'; const nx = g.casks.slice().sort((a, b) => ((a.target || 3) - h.ageYears(a)) - ((b.target || 3) - h.ageYears(b)))[0]; s.line = nx ? `Lagrer · næste fad: ${h.fmtAge(h.ageYears(nx))} af ${nx.target || 3} år` : 'Lagrer'; }
      else s.line = 'Tomt lager';
      if (h.stationReady(t) && !rd.length) { s.cls = 'ready'; s.line = 'Klar til at fylde et fad'; }
      return s;
    }
    const ob = g.buf.find(b => b.at === c.uid && !b.plan), cr = g.crates.find(x => x.at === c.uid);
    if (ob && h.BUF[ob.t]) { s.buf = ob; s.next = h.nextOf(ob); s.icon = h.BUF[ob.t].icon; }
    if (j && j.pending) { s.cls = 'busy'; s.big = '🚶'; s.small = 'på vej'; s.line = 'Brygmesteren er på vej'; s.job = j; return s; }
    if (j) { const p = clamp01((Date.now() - j.start) / (j.end - j.start)); s.cls = 'busy'; s.p = p; s.big = Math.round(p * 100) + ' %'; s.small = h.fmtSec(j.end - Date.now()); s.line = (j.label || 'I gang') + (s.buf ? ` · ${s.icon} venter` : ''); s.job = j; return s; }
    if (ob && h.BUF[ob.t]) {
      const nx = h.nextOf(ob), fi = h.MULTI(t) ? js.slice(0, h.slots(t)).findIndex(x => !x) : 0; s.self = h.stationReady(t) && fi === c.i; s.cls = 'done'; s.p = 1; s.icon = h.BUF[ob.t].icon; s.big = s.icon; s.small = 'KLAR'; s.buf = ob; s.next = nx;
      s.line = `${h.BUF[ob.t].name} er klar` + (nx ? ` → ${h.eqById[nx.t].name}` : ' · næste maskine mangler'); return s;
    }
    if (cr) { const k = h.SKU[cr.lot.sku] || { icon: '🍾', name: 'flasker' }; s.cls = 'done'; s.p = 1; s.icon = k.icon; s.big = k.icon; s.small = 'KLAR'; s.crate = cr; s.line = h.lagerFree() > 0 ? `${cr.lot.qty} × ${k.name} bæres på lager` : 'Lageret er fuldt: sælg flasker eller byg en reol'; return s; }
    const first = h.MULTI(t) ? js.slice(0, h.slots(t)).findIndex(x => !x) : 0;   // som boblerne i 3D: kun det første ledige kar viser KLAR
    if (h.stationReady(t) && first === c.i) { s.cls = 'ready'; s.p = 1; s.big = 'KLAR'; s.small = 'til start'; s.line = 'Klar til start'; return s; }
    const wi = h.waitIcon(t); s.line = wi ? `Venter på ${wi}` : 'Intet at lave lige nu';
    // 2.2 FX7 (F22-SLUT B3): sig, hvad der mangler, og hvor man køber det, i stedet for "Intet at lave"
    // 2.2 N10a (N5): urtkedlen med urt, men uden humle, viste kun "Venter på …" og ingen knap. Nu tjekkes råvaren først
    const ms = missing(t); if (ms) { s.line = ms.line; s.buy = ms; if (ms.pick) { s.pick = true; s.big = '🌿'; s.small = 'mangler'; } }
    return s;
  }
  // 2.2 FX7 (B3): maskinen står stille, fordi en råvare mangler: hvad mangler, og hvilken maskine sælger den
  function missing(t) {
    const h = H(), g = G(), inv = g.inv || {};
    // 2.2 N10a (N7): k = råvaren, der kan købes direkte her (samme pris som i siloen/melassetanken)
    if (t === 'maeskekar' && !((inv.malt || 0) + (inv.tmalt || 0))) return { line: 'Ingen malt: køb malt her eller i 🌾 kornsiloen', at: 'silo', k: 'malt', btn: '🌾 KØB MALT', sub: 'i kornsiloen' };
    if (t === 'urtkedel' && !(inv.humle || 0) && h.bufOf('urt_beer').length) return { line: 'Urten er klar, men der mangler humle', at: 'silo', k: 'humle', pick: true, btn: '🌿 KØB HUMLE', sub: 'i kornsiloen' };
    if (t === 'romkar' && !(inv.melasse || 0) && h.owns('melassetank')) return { line: 'Ingen melasse: køb melasse her eller i 🍯 melassetanken', at: 'melassetank', k: 'melasse', btn: '🍯 KØB MELASSE', sub: 'i melassetanken' };
    return null;
  }
  // ------------------------------------------------------------------ dyr status: kan maskinen starte med SAMME IGEN?
  // Samme regler som hurtigkortet (tapStation), og desuden: SAMME IGEN kun når valget er præcis det, spilleren startede med sidst.
  function gate(t, uid) {
    const h = H(), g = G();
    if (!AGAIN.includes(t)) return { mode: 'open' };
    if (h.placing || DA.inLesson) return { mode: 'open' };
    if (h.kgWants(t)) return { mode: 'open', why: '🫖 Kobbi viser vej første gang' };
    if (!((g.uses || {})[t] > 0)) return { mode: 'open', why: 'Første gang: vælg i panelet' };
    if ((g.quizDue || {})[t]) return { mode: 'open', why: '🧠 Et spørgsmål venter i panelet' };
    if (!h.stationReady(t)) return { mode: 'wait' };
    const P = h.qcProbe(t, uid);
    if (!P || !P.btn || P.warn) return { mode: 'open', why: P && P.warn ? '⚠️ Se advarslen i panelet' : 'Vælg i panelet' };
    const was = (g.qcLock || {})[t];
    if (was != null && P.locks < was) return { mode: 'open', why: '✨ Nyt valg låst op', locks: P.locks };
    const last = (g.qcLast || {})[t];
    if (!P.sum || last !== P.sum) return { mode: 'open', why: last ? 'Andre valg end sidst: vælg i panelet' : 'Vælg i panelet første gang' };
    return { mode: 'again', P };
  }

  // ------------------------------------------------------------------ handlinger
  const tapFree = () => H().owns('aftapning') && !H().jobs('aftapning').some(Boolean);
  const busyN = t => H().jobs(t).filter(Boolean).length;
  function again(t, uid) {
    const g0 = gate(t, uid); if (g0.mode !== 'again') { openSt(t, uid, g0); return false; }
    // 2.2 HS-rettelse: qcStart springer over, når panelet har et "valg" (fx whisky-mæsk, wash i gærkarret), og åbner ikke panelet,
    // mens overblikket står åbent. Derfor skete der intet. Nu trykker vi selv på panelets startknap (samme kode og samme pris som i panelet).
    const n0 = busyN(t); let why = '';
    H().qcProbe(t, uid, r => { if (!r.btn) { why = 'startknappen er ikke klar'; return; } if (r.warn) { why = 'panelet viser en advarsel'; return; } r.btn.onclick(); });
    const ok = busyN(t) > n0;
    if (!ok) {
      const nm = H().eqById[t].name;
      DA.toast(`${H().eqById[t].icon} ${nm} startede ikke${why ? ': ' + why : ''}. Panelet åbnes, så du kan se hvorfor.`);
      openSt(t, uid);
    }
    return ok;
  }
  function openSt(t, uid, g0) {
    const g = G();
    if (g0 && g0.locks != null) { g.qcLock = g.qcLock || {}; g.qcLock[t] = g0.locks; }
    back = { at: Date.now() };
    DA.closeModal(); H().openStation(t, uid);
    watchBack();
  }
  // Når maskinpanelet lukkes (fx efter START), kommer overblikket igen
  function watchBack() {
    clearInterval(watchBack.iv);
    watchBack.iv = setInterval(() => {
      if (!back) { clearInterval(watchBack.iv); return; }
      if (Date.now() - back.at > 10 * 60 * 1000 || DA.tab !== 'build' || !$('.iso3d')) { back = null; return; }
      if ($('.modal-bg') || $('.lesson, .l-sheet')) return;
      back = null; clearInterval(watchBack.iv); open();
    }, 350);
  }
  // 2.2 N10a (N7): køb råvarer uden at åbne siloen
  function buyHere(k, n) {
    const h = H(); if (!h.buyRaw || !k || !n) return;
    if (!h.buyRaw(k, n)) { DA.toast(`Du har ikke råd til ${n} × ${((h.INV_NAME || {})[k] || k).toLowerCase()}`); return; }
    const u = UNIT[k] || ['stk.', 'stk.'], hv = G().inv[k] || 0;   // 2.2 F22-MOBIL: enhed på tallene
    DA.toast(`${((h.INV_NAME || {})[k] || k)}: +${n} ${n === 1 ? u[0] : u[1]} · du har nu ${hv.toLocaleString('da-DK')} ${hv === 1 ? u[0] : u[1]}`);
    if (sheet) render(true);
  }
  // 2.2 N10a (N8): åbn produktionsplanen (eller destillationsplanen); overblikket kommer igen, når planvinduet lukkes
  function openPlanHere(kind) {
    const h = H(); back = { at: Date.now() };
    DA.closeModal(); if (kind === 'dplan') h.openDPlan(); else h.openPlan();
    watchBack();
  }
  function collect(c, s) {
    const h = H();
    if (c.t === 'fadlager') {   // som TAP NU i fadreolen: ét fad ad gangen, med spillerens sidste aftapningsvalg
      const ck = s.rd && s.rd[0]; if (!ck) return false;
      const n0 = busyN('aftapning'); h.tapCask(ck.id, 'normal');
      if (busyN('aftapning') > n0) return true;
      return false;
    }
    if (s.buf && s.next) return again(s.next.t, s.next.uid);
    return false;
  }
  function collectAll() {
    let ok = 0, need = 0;
    for (let k = 0; k < 20; k++) {
      const list = machines().map(c => ({ c, s: cheap(c) })).filter(x => (x.s.buf && x.s.buf.t !== 'rum' && x.s.next) || (x.c.t === 'fadlager' && x.s.rd && x.s.rd.length));
      let did = false; need = 0;
      for (const x of list) {
        if (x.c.t === 'fadlager') { if (tapFree() && collect(x.c, x.s)) { ok++; did = true; break; } need++; continue; }
        const g0 = gate(x.s.next.t, x.s.next.uid);
        if (g0.mode === 'again') { if (again(x.s.next.t, x.s.next.uid)) { ok++; did = true; break; } }
        need++;
      }
      if (!did || !sheet) break;
    }
    DA.sound && DA.sound(ok ? 'ok' : 'tap');
    DA.toast(ok ? `✅ ${ok} ${ok === 1 ? 'vare sendt videre' : 'varer sendt videre'}${need ? ` · ${need} venter på dit valg eller en ledig maskine` : ''}` : need ? `${need} ${need === 1 ? 'vare venter' : 'varer venter'} på dit valg: tryk ÅBN på kortet` : 'Intet at samle ind lige nu');
    if (sheet) render(true);
  }

  // ------------------------------------------------------------------ tegning
  const ringHTML = s => `<div class="pn-ring hs-ring ${s.cls}" style="--p:${Math.round(clamp01(s.p) * 100)}"><div class="pn-ri"><b>${s.big}</b><small>${s.small}</small></div></div>`;
  // 2.2 N10a (N7): køb-knap med pris. 5 ad gangen, hvis der er råd, ellers 1
  const UNIT = { malt: ['sæk', 'sække'], tmalt: ['sæk', 'sække'], humle: ['pose', 'poser'], melasse: ['portion', 'portioner'] };
  const coins = () => Math.floor(DA.S.coins || 0);
  const priceOf = k => (H().PRICE || {})[k] || 0;
  function buyN(k) { const p = priceOf(k); if (!p) return 0; return coins() >= p * 5 && k !== 'humle' ? 5 : coins() >= p ? 1 : 0; }
  function buyBtnHTML(k, n, cls) {
    const p = priceOf(k), u = UNIT[k] || ['stk.', 'stk.'], nm = ((H().INV_NAME || {})[k] || k).replace(/^\S+\s/, '').toUpperCase(), ic = ((H().INV_NAME || {})[k] || '').split(' ')[0];
    if (!n) return `<button class="btn hs-b ${cls}" disabled>${ic} KØB ${nm}<small>mangler ${p - coins()} mønter</small></button>`;
    return `<button class="btn hs-b ${cls}" data-hs="buy" data-k="${k}" data-n="${n}">${ic} KØB ${nm}<small>${n} ${n === 1 ? u[0] : u[1]} · ${n * p} mønter</small></button>`;   // ØK: prisen er siloens/melassetankens (PRICE), ingen nye tal
  }
  const PLAN_T = ['maeskekar', 'urtkedel', 'gaerkar'];   // 2.2 N10a (N9): maskiner, som produktionsplanen (øl) bruger
  const planInfo = () => { try { return H().planInfo ? H().planInfo() : null; } catch (e) { return null; } };
  const planned = (c, s) => { const pi = planInfo(); return !!(pi && pi.run && PLAN_T.includes(c.t)) || !!(s && s.job && s.job.plan); };
  function btnsHTML(c, s, gt) {
    const h = H(), b = [], pi = planInfo();
    // 2.2 N10a (N9): mens produktionsplanen kører, starter man ikke øl i hånden. Knappen viser planen i stedet
    if (pi && pi.run && PLAN_T.includes(c.t) && !s.buf && (s.cls === 'ready' || s.buy)) {
      b.push(`<button class="btn hs-b planc" data-hs="plan">📋 PLANEN STYRER<small>se planen</small></button>`);
      b.push(`<button class="btn hs-b open" data-hs="open" aria-label="Åbn ${esc(c.name)}">ÅBN</button>`);
      return b.join('');
    }
    if (s.buf && s.buf.t === 'rum') {   // 2.2 HS (plan 7.14a): rom er et valg, fad eller flaske. Den sendes aldrig automatisk videre
      if (h.owns('fadlager')) b.push(`<button class="btn hs-b gold" data-hs="rumfad">🛢️ PÅ FAD<small>fadreolen</small></button>`);
      if (h.owns('aftapning')) b.push(`<button class="btn hs-b ghostc" data-hs="rumflaske">🍾 PÅ FLASKE<small>hvid rom</small></button>`);
    } else if (s.buf && s.next) {   // varen sendes videre til næste maskine (med SAMME IGEN dér, ellers åbnes dens panel)
      const g1 = gt.next || {}, nn = esc(h.eqById[s.next.t].name), wait = g1.mode === 'wait', mn = wait && missing(s.next.t);   // 2.2 N10a: sig "mangler humle" i stedet for "optaget"
      b.push(`<button class="btn hs-b gold" data-hs="collect" ${wait ? 'disabled' : ''}>${s.icon} SAML IND<small>${mn ? nn + ' mangler ' + esc(((h.INV_NAME || {})[mn.k] || '').replace(/^\S+\s/, '').toLowerCase()) : wait ? nn + ' er optaget' : g1.mode === 'again' ? '→ ' + nn + ' starter' : '→ ' + nn}</small></button>`);
      if (s.cls === 'done' && gt.mode === 'again') b.push(`<button class="btn hs-b green" data-hs="again">↻ SAMME IGEN</button>`);
    } else if (s.cls === 'done' && c.t === 'fadlager') {
      b.push(`<button class="btn hs-b gold" data-hs="collect" ${tapFree() ? '' : 'disabled'}>🍾 SAML IND<small>${tapFree() ? 'tap ét fad' : 'aftapningen er optaget'}</small></button>`);
    } else if (s.cls === 'ready' && gt.mode === 'again') b.push(`<button class="btn hs-b green" data-hs="again">↻ SAMME IGEN</button>`);
    else if (s.cls === 'ready') b.push(`<button class="btn hs-b ghostc" data-hs="open">▶ VÆLG OG START</button>`);
    else if (s.buy && s.pick && h.owns(s.buy.at)) {   // 2.2 N10a (N5): urten er klar, men humlen mangler: VÆLG OG START + KØB HUMLE
      b.push(`<button class="btn hs-b ghostc" data-hs="open">▶ VÆLG OG START</button>`);
      b.push(buyBtnHTML(s.buy.k, buyN(s.buy.k), 'gold'));
    }
    else if (s.buy && h.owns(s.buy.at)) b.push(s.buy.k && h.buyRaw ? buyBtnHTML(s.buy.k, buyN(s.buy.k), 'gold') : `<button class="btn hs-b gold" data-hs="buygo">${s.buy.btn}<small>${s.buy.sub}</small></button>`);
    b.push(`<button class="btn hs-b open" data-hs="open" aria-label="Åbn ${esc(c.name)}">ÅBN</button>`);
    return b.join('');
  }
  // 2.2 N10d: en ansat i bryghuset gør gærkarret rent, så spilleren ikke skal tænke på det
  const renNavn = () => { try { const p = H().renser ? H().renser() : null; return p ? p.name : ''; } catch (e) { return ''; } };
  function noteHTML(c, s, gt) {
    const n = c.t === 'gaerkar' ? renNavn() : '';
    return noteHTML0(c, s, gt) + (n ? `<p class="hs-set ren">👤 ${esc(n)} sørger for rengøringen</p>` : '') + hopHTML(c, s);
  }
  // 2.2 N11a (punkt 4): urtkedlen kan skifte mellem pilsner-urt og IPA-urt direkte i hurtigstyringen (samme gemte valg som i panelet)
  const hopNow = () => ((G().set || {}).hop === 'ipa' ? 'ipa' : 'pils');
  function hopHTML(c, s) {
    if (c.t !== 'urtkedel' || planned(c, s)) return '';
    const v = hopNow(), b = (k, t) => `<button type="button" class="${v === k ? 'sel' : ''}" data-hshop="${k}" aria-pressed="${v === k}">${t}</button>`;
    return `<div class="hs-hop" role="group" aria-label="Næste kogning"><span>Næste kogning:</span>${b('pils', '🍺 Pilsner-urt')}${b('ipa', '🍻 IPA-urt')}</div>`;
  }
  function setHop(k) {
    const g = G(); if (hopNow() === k) return;
    g.set = g.set || {}; g.set.hop = k; g.set.fermWhat = k;   // gærkarret tager samme urt bagefter
    g.qcLast = g.qcLast || {};
    if (g.qcLast.urtkedel) g.qcLast.urtkedel = k === 'ipa' ? 'IPA' : 'Pilsner';   // spilleren har selv valgt: SAMME IGEN bruger det nye valg
    if (g.qcLast.gaerkar) g.qcLast.gaerkar = g.qcLast.gaerkar.replace(k === 'ipa' ? '🍺 Pilsner-urt' : '🍻 IPA-urt', k === 'ipa' ? '🍻 IPA-urt' : '🍺 Pilsner-urt');
    DA.save(); DA.toast(k === 'ipa' ? '🍻 Urtkedlen koger IPA-urt næste gang' : '🍺 Urtkedlen koger pilsner-urt næste gang');
    update(true);
  }
  function noteHTML0(c, s, gt) {
    if ((s.cls === 'ready' || s.cls === 'done') && gt.mode === 'again' && gt.P) return `<p class="hs-set">⚙️ ${esc(gt.P.sum)}${gt.P.stars ? ` · <span class="stars">${gt.P.stars}</span>` : ''}${gt.P.down ? ' <em>dine valg trækker ned</em>' : ''}</p>`;
    if (s.cls === 'ready' && gt.why) return `<p class="hs-set why">${esc(gt.why)}</p>`;
    if (s.buf && gt.next && gt.next.why) return `<p class="hs-set why">${esc(gt.next.why)}</p>`;
    return '';
  }
  function cardHTML(c) {
    const h = H(), s = cheap(c), url = thumbs[c.t];
    return `<article class="hs-card ${s.cls}${planned(c, s) ? ' hs-planned' : ''}" data-key="${c.key}">
      <div class="hs-pic${url ? ' has' : ''}"><span class="hs-plinth"></span><span class="hs-ic">${h.eqById[c.t].icon}</span><img alt="" ${url ? `src="${url}"` : ''}></div>
      <div class="hs-mid"><h4>${esc(c.name)}</h4><p class="hs-line">${esc(s.line)}</p><div class="hs-note"></div></div>
      ${ringHTML(s)}
      <div class="hs-btns"></div></article>`;
  }
  // Kortets knapper og note (dyrt: prøver panelet) tegnes kun, når kortets tilstand skifter
  function fillCard(el, c, s) {
    const h = H();
    let gt = { mode: 'none' };
    try {
      if (s.cls === 'ready') gt = gate(c.t, c.uid);
      else if (s.cls === 'busy' && s.buf && s.next) gt = { next: gate(s.next.t, s.next.uid) };
      else if (s.cls === 'done') { gt = s.next ? { next: gate(s.next.t, s.next.uid) } : {}; if (s.self) { const g2 = gate(c.t, c.uid); if (g2.mode === 'again') { gt.mode = 'again'; gt.P = g2.P; } } }
    } catch (e) { console.warn('hurtigstyring', e); }
    if (s.cls === 'ready' && gt.mode === 'wait') gt = { mode: 'open' };
    $('.hs-btns', el).innerHTML = btnsHTML(c, s, gt);
    $('.hs-note', el).innerHTML = noteHTML(c, s, gt);
    $$('[data-hshop]', el).forEach(b => b.onclick = e => { e.stopPropagation(); setHop(b.dataset.hshop); });   // 2.2 N11a (punkt 4)
    $$('[data-hs]', el).forEach(b => b.onclick = e => {
      e.stopPropagation(); const k = b.dataset.hs, s2 = cheap(c);
      if (b.dataset.busy) return; b.dataset.busy = 1; setTimeout(() => { delete b.dataset.busy; }, 700);
      if (k === 'open') { const g0 = s2.cls === 'ready' ? gate(c.t, c.uid) : null; return openSt(c.t, c.uid, g0); }
      if (k === 'rumfad') return openSt('fadlager');
      if (k === 'buygo' && s2.buy) return openSt(s2.buy.at);
      if (k === 'buy') return buyHere(b.dataset.k, +b.dataset.n);
      if (k === 'plan') return openPlanHere('plan');
      if (k === 'rumflaske') return openSt('aftapning');
      if (k === 'again') { if (again(c.t, c.uid)) pulse(c.key); return; }
      if (k === 'collect') {
        if (s2.cls !== 'done' && !(s2.buf && s2.next)) return update(true);
        if (c.t === 'fadlager' && !tapFree()) { DA.toast('🍾 Aftapningen er i gang. Vent, til den er færdig.'); return; }
        if (collect(c, s2)) pulse(c.key); else if (sheet && c.t === 'fadlager') openSt('fadlager', c.uid);
      }
    });
    el._auto = c.t === 'fadlager' ? s.cls === 'done' && tapFree() : !!(s.buf && s.buf.t !== 'rum' && s.next && gt.next && gt.next.mode === 'again');
    el.dataset.sig = sigOf(c, s);
  }
  const sigOf = (c, s) => { const g = G(); return [c.t === 'gaerkar' ? renNavn() : '', s.cls, s.buf ? s.buf.id : '', s.job ? (s.job.pending ? 'p' : 'j') : '', s.icon, s.next ? s.next.t + s.next.uid : '', s.rd ? s.rd.length : '', H().stationReady(c.t), (g.qcLast || {})[c.t], (g.uses || {})[c.t] > 0, (g.quizDue || {})[c.t], s.next && H().stationReady(s.next.t), s.next && (g.qcLast || {})[s.next.t], H().kgWants(c.t), s.self, s.buy ? s.buy.at + buyN(s.buy.k) : '', c.t === 'fadlager' && tapFree(), planned(c, s), c.t === 'urtkedel' ? hopNow() : ''].join('|'); };
  function pulse(key) { if (!sheet) return; const el = $(`.hs-card[data-key="${key}"]`, sheet); if (!el) return; el.classList.remove('hs-pop'); void el.offsetWidth; el.classList.add('hs-pop'); }
  const listSig = () => machines().map(c => c.key).join(',');
  // 2.2 N10a (N7): råvarer på lager med KØB-knapper øverst i hurtigstyringen
  const RAWS = ['malt', 'humle', 'tmalt', 'melasse'];
  function rawList() {
    const h = H(), g = G(); if (!h.buyRaw) return [];
    return RAWS.filter(k => h.owns(h.RAW_AT[k]) && (k !== 'tmalt' || (DA.isDone('l11') && h.owns('washstill')) || (g.inv.tmalt || 0) > 0));
  }
  const rawSig = () => { const g = G(); return rawList().map(k => k + (g.inv[k] || 0)).join(',') + '|' + coins(); };
  // 2.2 F22-MOBIL: råvarerne er foldet sammen til én linje (beholdning), og købeknapperne har enhed og mønt
  const fmtN = n => Math.floor(n || 0).toLocaleString('da-DK');
  let rawOpen = false;
  function rawHTML() {
    const ks = rawList(), g = G(); if (!ks.length) return '';
    const unit = (k, n) => { const u = UNIT[k] || ['stk.', 'stk.']; return n === 1 ? u[0] : u[1]; };
    const row = k => { const nm = (H().INV_NAME || {})[k] || k, p = priceOf(k), hv = g.inv[k] || 0;
      return `<div class="hs-raw-r"><span class="hs-raw-n">${nm} <b>${fmtN(hv)}</b> <small>${unit(k, hv)}</small></span><span class="hs-raw-b">${[1, 5, 10].map(n => `<button class="btn small hs-rb" data-rawk="${k}" data-rawn="${n}" ${coins() >= p * n ? '' : 'disabled'} aria-label="Køb ${n} ${unit(k, n)} ${esc(nm)} for ${p * n} mønter">+${n} ${unit(k, n)}<small>${fmtN(p * n)} <i class=coin-ic></i></small></button>`).join('')}</span></div>`; };
    const sum = ks.map(k => { const nm = (H().INV_NAME || {})[k] || k, hv = g.inv[k] || 0; return `<span class="${hv < 3 ? 'low' : ''}" title="${esc(nm)}">${nm.split(' ')[0]} ${fmtN(hv)}</span>`; }).join('');
    return `<details class="hs-raw" data-rawsig="${rawSig()}" ${rawOpen ? 'open' : ''}><summary><b>🧺 Råvarer</b><span class="hs-raw-sum">${sum}</span><span class="hs-raw-more" aria-hidden="true">KØB ▾</span></summary><div class="hs-raw-l">${ks.map(row).join('')}</div><p class="hs-raw-h muted">Du har ${fmtN(coins())} <i class=coin-ic></i>. Samme pris som i 🌾 kornsiloen. 1 sæk malt = 1 batch.</p></details>`;
  }
  function wireRaw(root) {
    $$('[data-rawk]', root).forEach(b => b.onclick = e => { e.stopPropagation(); buyHere(b.dataset.rawk, +b.dataset.rawn); });
    const d = $('.hs-raw', root); if (d) d.ontoggle = () => { rawOpen = d.open; };
  }
  // 2.2 N10a (N8, N9): produktionsplanen kan ses og startes herfra, og et banner siger, når planen styrer maskinerne
  // 2.2 F22-MOBIL: planen vises som en lille knap (chip) i linjens række i stedet for en hel boks
  function planRowHTML(kind) {
    const pi = planInfo(); if (!pi) return '';
    if (kind === 'plan' ? !pi.line : !pi.dline) return '';
    const P = kind === 'plan' ? pi.P : pi.D, lbl = kind === 'plan' ? 'Produktionsplan' : 'Destillationsplan';
    const sub = !P ? 'Ingen · tryk for ny plan' : P.wait ? '⏸ ' + esc(P.wait) : P.queued ? `I kø: ${esc(P.name)} · ${P.total} batches` : P.left ? `Kører: ${esc(P.name)} ${P.done}/${P.total}` : 'Gør de sidste batches færdige';
    return `<button type="button" class="hs-chip plan${P ? ' on' : ''}" data-hs-plan="${kind}" aria-label="${lbl}: ${P ? 'se planen' : 'lav en ny plan'}"><span class="hs-chip-ic" aria-hidden="true">📋</span><span class="hs-chip-tx"><b>${lbl}</b><small class="${P && P.wait ? 'warn' : ''}">${sub}</small></span></button>`;
  }
  function bannerHTML() {
    const pi = planInfo(); if (!pi || !pi.run) return '';
    return `<div class="hs-banner" role="status"><span aria-hidden="true">📋</span><div><b>Produktionsplanen styrer mæskekar, urtkedel og gærkar.</b><small>Du behøver ikke gøre noget. Maskiner med 📋 arbejder for planen.</small></div><button class="btn small blue" data-hs-plan="plan">SE PLAN</button></div>`;
  }
  const planSig = () => { const pi = planInfo(); if (!pi) return ''; const P = pi.P, D = pi.D; return [pi.line, pi.dline, pi.run, P ? [P.done, P.total, P.left, P.queued, P.wait].join(':') : '', D ? [D.done, D.total, D.left, D.wait].join(':') : ''].join('|'); };
  // 2.2 F22-MOBIL (A-audit nr. 11): det, der venter på spilleren, står øverst som store kort. Resten (i gang og ledige)
  // foldes til små knapper pr. maskintype, så ens maskiner fylder én linje ("Gærkar ×2 · ledige")
  const isAct = (c, s) => s.cls === 'done' || !!s.buf || ((s.cls === 'ready' || !!s.buy) && !planned(c, s));
  const actSig = () => machines().map(c => isAct(c, cheap(c)) ? c.key : '').join(',');
  function chipInfo(cs) {
    const ss = cs.map(c => cheap(c)), n = cs.length, nb = ss.filter(s => s.cls === 'busy').length, s0 = ss[0], c0 = cs[0];
    const p = Math.max(0, ...ss.filter(s => s.cls === 'busy').map(s => clamp01(s.p)));
    let sub;
    if (c0.t === 'fadlager') sub = s0.line;
    else if (cs.some((c, i) => ss[i].cls === 'ready' && planned(c, ss[i]))) sub = '📋 Planen styrer';
    else if (n === 1) sub = s0.cls === 'busy' ? (s0.job && s0.job.pending ? '🚶 På vej' : `${s0.big} · ${s0.small}`) : /^Venter/.test(s0.line) ? s0.line : 'Ledig';
    else sub = nb ? `${nb} i gang${n - nb ? ` · ${n - nb} ledig${n - nb === 1 ? '' : 'e'}` : ''}` : 'Alle ledige';
    const k = cs.find((c, i) => ss[i].cls === 'busy') || c0;
    return { cls: nb ? 'busy' : 'free', p, sub, uid: k.uid };
  }
  function chipHTML(cs) {
    const h = H(), t = cs[0].t, ci = chipInfo(cs), nm = h.eqById[t].name + (cs.length > 1 ? ` ×${cs.length}` : (h.MULTI(t) && cs[0].name !== h.eqById[t].name ? cs[0].name.slice(h.eqById[t].name.length) : ''));
    return `<button type="button" class="hs-chip ${ci.cls}" data-chip="${t}" data-keys="${cs.map(c => c.key).join(',')}" style="--p:${Math.round(ci.p * 100)}" aria-label="Åbn ${esc(nm)}"><span class="hs-chip-ic" aria-hidden="true">${h.eqById[t].icon}</span><span class="hs-chip-tx"><b>${esc(nm).replace(/(brændings|gærings)/i, "$1&shy;")}</b><small>${esc(ci.sub)}</small></span></button>`;
  }
  function render(force) {
    if (!sheet) return; const body = $('.hs-body', sheet), h = H(), L = machines();
    body.dataset.sig = listSig(); body.dataset.psig = planSig(); body.dataset.asig = actSig();
    const act = L.filter(c => isAct(c, cheap(c))), rest = L.filter(c => !act.includes(c));
    let dDone = false;
    const top = l => { if (l.id === 'ol') return planRowHTML('plan'); if ((l.id === 'wh' || l.id === 'rom') && !dDone) { dDone = true; return planRowHTML('dplan'); } return ''; };
    const actHTML = act.length ? `<section class="hs-line-grp hs-act"><h4 class="hs-gh"><span>🔔</span>Venter på dig <small>${act.length}</small></h4><div class="hs-grid">${act.map(cardHTML).join('')}</div></section>`
      : (L.length ? '<p class="hs-calm">✓ Ingen maskiner venter på dig lige nu.</p>' : '');
    const lineHTML = l => {
      const cs = rest.filter(c => l.types.includes(c.t)), pr = top(l);
      const types = l.types.filter(t => cs.some(c => c.t === t));
      const uk = l.id === 'ol' ? rest.find(c => c.t === 'urtkedel') : null, hop = uk ? hopHTML(uk, cheap(uk)) : '';
      if (!types.length && !pr) return '';
      return `<section class="hs-line-grp hs-rest" data-line="${l.id}"><h4 class="hs-gh"><span>${l.ic}</span>${l.name}</h4><div class="hs-chips">${pr}${types.map(t => chipHTML(cs.filter(c => c.t === t))).join('')}</div>${hop}</section>`;
    };
    body.innerHTML = bannerHTML() + actHTML + rawHTML() + (LINES.map(lineHTML).join('') || (L.length ? '' : '<p class="muted">Ingen maskiner endnu.</p>'));
    wireRaw(body);
    $$('[data-hs-plan]', body).forEach(b => b.onclick = e => { e.stopPropagation(); openPlanHere(b.dataset.hsPlan); });
    $$('.hs-rest [data-hshop]', body).forEach(b => b.onclick = e => { e.stopPropagation(); setHop(b.dataset.hshop); render(true); });
    $$('[data-chip]', body).forEach(b => b.onclick = e => {
      e.stopPropagation(); if (b.dataset.busy) return; b.dataset.busy = 1; setTimeout(() => { delete b.dataset.busy; }, 700);
      const cs = b.dataset.keys.split(',').map(k => machines().find(c => c.key === k)).filter(Boolean); if (!cs.length) return;
      openSt(cs[0].t, chipInfo(cs).uid);
    });
    body.insertAdjacentHTML('beforeend', toolsHTML());   // 2.2 LABFX B9: laboratoriet kan findes herfra
    const hl = $('[data-hs-lab]', body); if (hl) hl.onclick = () => { DA.closeModal(); if (window.Lab) Lab.open(); };
    act.forEach(c => { const el = $(`.hs-card[data-key="${c.key}"]`, body); if (el) fillCard(el, c, cheap(c)); });
    act.forEach(c => {
      if (thumbs[c.t] || !window.Scene3D || !Scene3D.thumb) return;
      Scene3D.thumb(c.t, c.o).then(u => { if (!u) return; thumbs[c.t] = u; if (!sheet) return; $$(`.hs-card[data-key^="${c.t}:"] .hs-pic`, sheet).forEach(p => { $('img', p).src = u; p.classList.add('has'); }); }).catch(() => { /* ikonet bliver stående */ });
    });
    update(force);
  }
  function toolsHTML() {
    let has = false; try { has = H().objsOf('lab').length > 0; } catch (e) { has = false; }
    if (!has || !window.Lab || !Lab.hsStatus) return '';
    return `<section class="hs-line-grp hs-tools"><h4 class="hs-gh"><span>🔬</span>Værktøjer</h4><div class="hs-tool"><span class="hs-tool-ic" aria-hidden="true">🔬</span><div class="hs-tool-tx"><b>Laboratorium</b><small class="hs-lab-st">${esc(Lab.hsStatus())}</small><small class="muted">Små forsøg: ændr én ting, og se, hvad det gør ved smagen.</small></div><button class="btn hs-b open" data-hs-lab aria-label="Åbn laboratoriet">ÅBN</button></div></section>`;
  }
  // Hvert sekund: kun ringe og tekster; et kort tegnes kun om, når dets tilstand skifter
  function update() {
    if (!sheet || !document.body.contains(sheet)) { stop(); return; }
    const body = $('.hs-body', sheet);
    if (body.dataset.sig !== listSig() || body.dataset.psig !== planSig() || body.dataset.asig !== actSig()) return render();
    $$('[data-chip]', body).forEach(b => { const cs = b.dataset.keys.split(',').map(k => machines().find(c => c.key === k)).filter(Boolean); if (!cs.length) return; const ci = chipInfo(cs), sm = $('small', b);   // 2.2 F22-MOBIL
      b.classList.toggle('busy', ci.cls === 'busy'); b.classList.toggle('free', ci.cls !== 'busy'); b.style.setProperty('--p', Math.round(ci.p * 100)); if (sm.textContent !== ci.sub) sm.textContent = ci.sub; });
    const rw = $('.hs-raw', body); if (rw && rw.dataset.rawsig !== rawSig()) { rw.outerHTML = rawHTML(); wireRaw(body); }
    let nDone = 0;
    machines().forEach(c => {
      const el = $(`.hs-card[data-key="${c.key}"]`, body); if (!el) return;
      const s = cheap(c);
      if (!el.classList.contains(s.cls)) { el.classList.remove('busy', 'ready', 'done', 'free'); el.classList.add(s.cls); }
      const r = $('.hs-ring', el);
      if (!r.classList.contains(s.cls)) { r.classList.remove('busy', 'ready', 'done', 'free'); r.classList.add(s.cls); }
      r.style.setProperty('--p', Math.round(clamp01(s.p) * 100));
      const b = $('b', r), sm = $('small', r), ln = $('.hs-line', el);
      if (b.textContent !== s.big) b.textContent = s.big;
      if (sm.textContent !== s.small) sm.textContent = s.small;
      if (ln.textContent !== s.line) ln.textContent = s.line;
      if (el.dataset.sig !== sigOf(c, s)) fillCard(el, c, s);
      el.classList.toggle('hs-planned', planned(c, s));   // 2.2 N10a (N9): 📋-mærke på maskiner, som planen bruger
      if (el._auto) nDone++;
    });
    const ls = $('.hs-lab-st', sheet); if (ls && window.Lab && Lab.hsStatus) { const tx = Lab.hsStatus(); if (ls.textContent !== tx) ls.textContent = tx; }
    const all = $('.hs-all', sheet);
    if (all) { all.hidden = !nDone; $('em', all).textContent = nDone; }
  }
  function stop() { clearInterval(tick); tick = null; sheet = null; }

  function open() {
    if (!window.__hs || !unlocked()) return;
    const g = G(); g.flags = g.flags || {}; if (!g.flags.hsSeen) { g.flags.hsSeen = true; DA.save && DA.save(); }
    const m = DA.modal(`<div class="hs-head"><div><h3>🎛️ Hurtigstyring</h3><p>Det, der venter på dig, står øverst.</p></div><button class="btn small ghost" data-hs-close>LUK</button></div>
      <button class="btn hs-all gold" hidden>🧺 SAML ALT IND <em>0</em></button>
      <div class="hs-body"></div>`, { cls: 'station hs22', onClose: stop });
    sheet = m;
    $('[data-hs-close]', m).onclick = () => DA.closeModal();
    $('.hs-all', m).onclick = collectAll;
    render(true);
    clearInterval(tick); tick = setInterval(update, 1000);
    DA.sound && DA.sound('tap');
  }

  // ------------------------------------------------------------------ knappen i destilleriet
  function mount(v) {
    css();
    const wrap = $('.scene-wrap', v); if (!wrap || $('.hs-fab', wrap)) return;
    const b = document.createElement('button');
    b.className = 'hs-fab'; b.type = 'button'; b.hidden = true; b.setAttribute('aria-label', 'Hurtigstyring: alle maskiner');
    b.innerHTML = '<span class="hs-fab-ic" aria-hidden="true">🎛️</span><b>Styring</b><i class="hs-fab-n"></i>';
    b.onclick = open;
    wrap.appendChild(b);
    fab();
  }
  function fab() {
    const b = $('.hs-fab'); if (!b || !window.__hs) return;
    let on = false; try { on = unlocked(); } catch (e) { on = false; }
    b.hidden = !on; if (!on) return;
    const g = G();
    if (!(g.flags || {}).hsSeen) b.classList.add('new');
    else b.classList.remove('new');
    let n = 0;
    try { machines().forEach(c => { const s = cheap(c); if ((s.cls === 'done' || s.cls === 'ready') && !(s.cls === 'ready' && planned(c, s))) n++; }); } catch (e) { n = 0; }
    const pi = planInfo(); b.classList.toggle('plan', !!(pi && pi.run));   // 2.2 N10a (N9): 📋 på knappen, mens planen kører
    const el = $('.hs-fab-n', b), txt = n ? String(n) : '';
    if (el.textContent !== txt) { el.textContent = txt; el.classList.toggle('on', !!n); }
  }
  setInterval(fab, 1500);

  let cssDone = false;
  function css() {
    if (cssDone) return; cssDone = true;
    const st = document.createElement('style'); st.id = 'hs22-css';
    st.textContent = `
/* 2.2 HS: fadreolens flyt-knapper (.btn.small er nowrap) gik ud over kortets kant på 375 px. Nu brydes teksten inden for kortet */
.cask-row .cr-body .btn.small, .btn.small[data-fvarm], .btn.small[data-tvarm] { white-space: normal; max-width: 100%; text-align: center; line-height: 1.2; }
.hs-fab { position: absolute; z-index: 4; right: calc(8px + env(safe-area-inset-right)); bottom: 74px; display: flex; align-items: center; gap: 6px; height: 48px; padding: 0 14px 0 8px; border-radius: 999px; border: 1px solid #b8692f;
  background: linear-gradient(180deg, #f3b47a 0%, #d47f3c 50%, #a5552a 100%); color: #fff; box-shadow: 0 4px 0 #7a3d14, 0 8px 18px rgba(80,40,10,.35), inset 0 1px 0 rgba(255,255,255,.5); }
.hs-fab b { font-size: 13px; font-weight: 900; letter-spacing: .3px; text-shadow: 0 1px 0 rgba(0,0,0,.25); }
.hs-fab[hidden] { display: none; }   /* 2.2 N10d (B1): skjult, til hurtigstyringen er låst op */
.hs-fab-ic { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fffaf1, #f1dcbc); font-size: 19px; box-shadow: inset 0 -2px 3px rgba(120,70,30,.3); }
.hs-fab:active { transform: translateY(2px); box-shadow: 0 2px 0 #7a3d14, 0 4px 10px rgba(80,40,10,.3); }
.hs-fab-n { position: absolute; top: -6px; right: -4px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 999px; background: #58cc02; color: #fff; font-style: normal; font-size: 12px; font-weight: 900; line-height: 22px; text-align: center; box-shadow: 0 2px 0 #46a302; display: none; }
.hs-fab-n.on { display: block; }
.hs-fab.new { animation: hsFab 1.6s ease-in-out infinite; }
@keyframes hsFab { 0%, 100% { box-shadow: 0 4px 0 #7a3d14, 0 8px 18px rgba(80,40,10,.35); } 50% { box-shadow: 0 4px 0 #7a3d14, 0 0 0 6px rgba(232,150,80,.35), 0 0 22px rgba(232,150,80,.6); } }
.placing .hs-fab, .editing .hs-fab { display: none; }
.modal.station.hs22 { background: linear-gradient(180deg, #f8ecd9 0, #fffaf3 200px, #fffaf3 100%); padding: 14px 12px 18px; max-width: 760px; overflow-x: hidden; }
.hs22 .hs-head { display: flex; gap: 10px; align-items: flex-start; justify-content: space-between; margin: 0 0 10px; padding: 12px 12px 16px; border-radius: 18px; border: 1px solid #e3c9a3; position: relative; overflow: hidden;
  background: linear-gradient(160deg, #fffaf1 0%, #f5e6cd 55%, #ecd3ad 100%); box-shadow: 0 5px 0 #d4b083, 0 12px 20px rgba(120,70,30,.18), inset 0 1px 0 #fff; }
.hs22 .hs-head::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 6px; background: repeating-linear-gradient(90deg, #a5503a 0 22px, #e8d6bd 22px 24px), #a5503a; }
.hs22 .hs-head h3 { font-size: 20px; color: #4a2a14; }
.hs22 .hs-head p { margin: 3px 0 0; font-size: 12.5px; color: #7a5a3a; font-weight: 700; line-height: 1.3; }
.hs22 .hs-all { display: flex; width: 100%; align-items: center; justify-content: center; gap: 8px; margin: 4px 0 12px; min-height: 52px; }
.hs22 .hs-all[hidden] { display: none; }
.hs22 .hs-all em { font-style: normal; background: #fff; color: #8a4a1f; border-radius: 999px; padding: 0 8px; font-size: 14px; }
.hs22 .btn.gold { background: linear-gradient(180deg, #ffd65a, #f3a712); color: #4a2a14; box-shadow: 0 4px 0 #c27c00; }
.hs22 .hs-gh { display: flex; align-items: center; gap: 8px; margin: 14px 2px 8px; font-size: 14px; color: #6b3a18; text-transform: uppercase; letter-spacing: .6px; }
.hs22 .hs-gh::after { content: ''; flex: 1; height: 3px; border-radius: 3px; background: linear-gradient(90deg, #c9773a, rgba(201,119,58,0)); }
.hs22 .hs-gh span { font-size: 18px; }
.hs22 .hs-grid { display: grid; grid-template-columns: 1fr; gap: 10px; }
@media (min-width: 640px) { .hs22 .hs-grid { grid-template-columns: 1fr 1fr; } }
.hs22 .hs-card { position: relative; display: grid; grid-template-columns: 64px minmax(0, 1fr) auto; grid-template-areas: 'pic mid ring' 'btn btn btn'; gap: 8px 10px; align-items: center; padding: 10px; border-radius: 18px; border: 1px solid #e6cfaa;
  background: linear-gradient(165deg, #fffdf8 0%, #f8ecd8 100%); box-shadow: 0 4px 0 #dcc19a, 0 8px 16px rgba(120,70,30,.14), inset 0 1px 0 #fff; transition: box-shadow .3s, border-color .3s; }
.hs22 .hs-card.ready { border-color: #9bd66a; box-shadow: 0 4px 0 #8cc65a, 0 0 0 3px rgba(88,204,2,.14), 0 8px 16px rgba(60,120,10,.16), inset 0 1px 0 #fff; }
.hs22 .hs-card.done { border-color: #f0c040; background: linear-gradient(165deg, #fffbea 0%, #fbe7b2 100%); box-shadow: 0 4px 0 #e0b040, 0 0 0 3px rgba(255,200,0,.22), 0 0 22px rgba(255,190,40,.35), inset 0 1px 0 #fff; }
.hs22 .hs-card.hs-pop { animation: hsPop .45s ease-out; }
@keyframes hsPop { 0% { transform: scale(1); } 40% { transform: scale(1.03); } 100% { transform: scale(1); } }
.hs22 .hs-pic { grid-area: pic; position: relative; width: 64px; height: 64px; display: grid; place-items: center; }
.hs22 .hs-plinth { position: absolute; left: 4px; right: 4px; bottom: 1px; height: 14px; border-radius: 50%; background: radial-gradient(closest-side, rgba(90,50,20,.45), rgba(90,50,20,0)); }
.hs22 .hs-pic img { position: relative; width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 5px 4px rgba(80,40,10,.32)); }
.hs22 .hs-pic:not(.has) img { display: none; } .hs22 .hs-pic.has .hs-ic { display: none; }
.hs22 .hs-ic { position: relative; font-size: 34px; }
.hs22 .hs-mid { grid-area: mid; min-width: 0; }
.hs22 .hs-mid h4 { margin: 0; font-size: 16px; color: #4a2a14; line-height: 1.15; }
.hs22 .hs-line { margin: 2px 0 0; font-size: 12.5px; color: #7a5a3a; font-weight: 700; line-height: 1.25; overflow-wrap: anywhere; }
.hs22 .hs-set { margin: 4px 0 0; font-size: 11.5px; color: #5a3a1c; font-weight: 700; line-height: 1.25; overflow-wrap: anywhere; }
.hs22 .hs-set.ren { color: #2f6b1f; }
.hs22 .hs-hop { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 5px 0 0; font-size: 11.5px; font-weight: 700; color: #5a3a1c; }
.hs22 .hs-hop button { font: inherit; padding: 4px 8px; min-height: 30px; border-radius: 10px; border: 2px solid #d9b98a; background: #fff8ec; color: #5a3a1c; cursor: pointer; }
.hs22 .hs-hop button.sel { background: #3f8f3a; border-color: #2f6b1f; color: #fff; }
.hs22 .hs-set.why { color: #8a4a1f; }
.hs22 .hs-set em { color: #c05a00; font-style: normal; }
.hs22 .hs-ring { grid-area: ring; width: 64px; height: 64px; }
.hs22 .hs-ring .pn-ri { width: 50px; height: 50px; }
.hs22 .hs-ring b { font-size: 13px; } .hs22 .hs-ring small { font-size: 9.5px; color: #7a5a3a; line-height: 1.1; }
.hs22 .pn-ring.done { --c: #f3b512; animation: hsGlow 1.8s ease-in-out infinite; }
.hs22 .pn-ring.done b { font-size: 22px; }
.hs22 .pn-ring.free b { color: #8a7a66; font-size: 12px; }
@keyframes hsGlow { 0%, 100% { box-shadow: 0 4px 10px rgba(120,70,30,.25), 0 0 0 3px rgba(255,200,0,.2); } 50% { box-shadow: 0 4px 10px rgba(120,70,30,.25), 0 0 0 5px rgba(255,200,0,.4), 0 0 18px rgba(255,190,40,.6); } }
.hs22 .hs-btns { grid-area: btn; display: flex; gap: 8px; }
.hs22 .hs-b { flex: 1 1 auto; min-height: 46px; padding: 8px 10px; font-size: 14px; border-radius: 14px; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.1; }
.hs22 .hs-b small { font-size: 10.5px; font-weight: 800; text-transform: none; letter-spacing: 0; opacity: .85; margin-top: 2px; }
.hs22 .hs-b:disabled { filter: grayscale(.6); opacity: .6; box-shadow: 0 2px 0 rgba(0,0,0,.12); }
.hs22 .hs-tool { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: #fffaf2; border: 1px solid #efdfc6; box-shadow: 0 2px 0 #efdfc6; }
.hs22 .hs-tool-ic { font-size: 28px; }
.hs22 .hs-tool-tx { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.hs22 .hs-tool-tx small { font-size: 11.5px; }
.hs22 .hs-b.open { flex: 0 0 auto; min-width: 74px; background: #fff; color: #8a4a1f; box-shadow: 0 4px 0 #d8c2a2; border: 1px solid #e3c9a3; }
.hs22 .hs-b.ghostc { background: #fff6e8; color: #6b3a18; box-shadow: 0 4px 0 #d8b88a; border: 1px solid #e3c9a3; }
/* 2.2 N10a: råvarer, planlinje, banner og 📋-mærke */
.hs22 .hs-banner { display: flex; align-items: center; gap: 10px; margin: 2px 0 10px; padding: 10px 12px; border-radius: 14px; background: #e8f4ff; border: 2px solid #8cc4f0; box-shadow: 0 3px 0 #b5d8f3; }
.hs22 .hs-banner > span { font-size: 26px; }
.hs22 .hs-banner div { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.hs22 .hs-banner b { font-size: 14px; color: #154a72; line-height: 1.25; } .hs22 .hs-banner small { font-size: 12px; color: #2d5f86; font-weight: 700; line-height: 1.3; }
.hs22 .hs-plan { display: flex; align-items: center; gap: 10px; margin: 0 0 10px; padding: 8px 10px; border-radius: 14px; background: #fffaf2; border: 1px dashed #d8b88a; }
.hs22 .hs-plan.on { background: #eef7ff; border: 1px solid #8cc4f0; }
.hs22 .hs-plan-ic { font-size: 22px; }
.hs22 .hs-plan-tx { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.hs22 .hs-plan-tx b { font-size: 13.5px; color: #4a2a14; line-height: 1.25; } .hs22 .hs-plan-tx small { font-size: 11.5px; color: #7a5a3a; font-weight: 700; line-height: 1.25; }
.hs22 .hs-plan .btn, .hs22 .hs-banner .btn { flex: 0 0 auto; min-height: 40px; }
.hs22 .hs-card.hs-planned { border-color: #8cc4f0; }
.hs22 .hs-card.hs-planned .hs-mid h4::after { content: '📋 Plan'; display: inline-block; margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: #e1f0fc; color: #1d5e8f; font-size: 11px; font-weight: 900; vertical-align: 2px; }
.hs22 .hs-b.planc { background: #e8f4ff; color: #154a72; box-shadow: 0 4px 0 #9cc9ec; border: 1px solid #8cc4f0; }
.hs22 .hs-raw-l { display: flex; flex-direction: column; gap: 6px; }
.hs22 .hs-raw-r { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 8px; padding: 6px 10px; border-radius: 12px; background: #fffaf2; border: 1px solid #efdfc6; }
.hs22 .hs-raw-n { font-weight: 800; font-size: 14px; color: #4a2a14; } .hs22 .hs-raw-n b { font-size: 16px; margin-left: 2px; }
.hs22 .hs-raw-b { display: flex; gap: 6px; }
@media (max-width: 520px) { .hs22 .hs-raw-n { flex: 1 0 100%; } .hs22 .hs-raw-b { flex: 1 0 100%; justify-content: flex-end; } }   /* 2.2 N10d (C13): alle råvarerækker brydes ens på mobil */
.hs22 .hs-rb { min-height: 40px; min-width: 64px; padding: 6px 8px; background: #fff; color: #8a4a1f; box-shadow: 0 3px 0 #d8c2a2; border: 1px solid #e3c9a3; }
.hs22 .hs-rb:disabled { opacity: .5; }
.hs22 .hs-raw-c { margin-left: auto; font-size: 12px; text-transform: none; letter-spacing: 0; color: #7a5a3a; font-weight: 800; }
.hs22 .hs-raw-h { margin: 6px 2px 0; font-size: 11.5px; }
.hs-fab.plan::before { content: '📋'; position: absolute; top: -8px; left: -6px; width: 24px; height: 24px; border-radius: 50%; background: #e8f4ff; border: 2px solid #8cc4f0; font-size: 13px; line-height: 20px; text-align: center; }
/* 2.2 F22-MOBIL: "Venter på dig" øverst, resten som små knapper pr. maskintype, råvarer foldet sammen, trykflader på mindst 44 px */
.hs22 .hs-head { padding: 10px 12px 14px; align-items: center; }
.hs22 .hs-head .btn { min-height: 44px; }
.hs22 .hs-gh small { font-size: 12px; background: #f3a712; color: #fff; border-radius: 999px; padding: 0 8px; letter-spacing: 0; }
.hs22 .hs-calm { margin: 4px 2px 10px; padding: 10px 12px; border-radius: 14px; background: #eef8e6; border: 1px solid #b9df9a; color: #2f6b1f; font-weight: 800; font-size: 13.5px; }
.hs22 .hs-chips { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
@media (min-width: 640px) { .hs22 .hs-chips { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.hs22 .hs-chip { position: relative; overflow: hidden; display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 6px 10px; border-radius: 14px; border: 1px solid #e6cfaa; background: #fffdf8; box-shadow: 0 2px 0 #e3cfae; text-align: left; font: inherit; color: #4a2a14; cursor: pointer; }
.hs22 .hs-chip::after { content: ''; position: absolute; left: 0; bottom: 0; height: 4px; width: calc(var(--p, 0) * 1%); background: #58cc02; border-radius: 0 4px 0 0; }
.hs22 .hs-chip.free::after { display: none; }
.hs22 .hs-chip.busy { border-color: #b9df9a; }
.hs22 .hs-chip.plan { border-style: dashed; border-color: #d8b88a; background: #fffaf2; }
.hs22 .hs-chip.plan.on { border-style: solid; border-color: #8cc4f0; background: #eef7ff; }
.hs22 .hs-chip:active { transform: translateY(1px); box-shadow: none; }
.hs22 .hs-chip-ic { flex: none; font-size: 22px; }
.hs22 .hs-chip-tx { min-width: 0; display: flex; flex-direction: column; line-height: 1.15; }
.hs22 .hs-chip-tx b { font-size: 13px; overflow-wrap: anywhere; }
.hs22 .hs-chip-tx small { font-size: 11px; font-weight: 700; color: #7a5a3a; overflow-wrap: anywhere; }
.hs22 .hs-chip-tx small.warn { color: #b0400a; }
.hs22 .hs-rest .hs-gh { margin: 12px 2px 6px; font-size: 12.5px; }
.hs22 .hs-rest .hs-hop { margin-top: 8px; }
.hs22 .hs-hop button { min-height: 44px; padding: 6px 12px; }
.hs22 .hs-raw { margin: 10px 0 0; border-radius: 14px; background: #fffaf2; border: 1px solid #efdfc6; }
.hs22 .hs-raw > summary { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; min-height: 48px; padding: 6px 12px; cursor: pointer; list-style: none; color: #4a2a14; }
.hs22 .hs-raw > summary::-webkit-details-marker { display: none; }
.hs22 .hs-raw-sum { display: flex; flex-wrap: wrap; gap: 2px 10px; font-weight: 800; font-size: 13px; color: #6b4a2a; flex: 1 1 auto; }
.hs22 .hs-raw-sum .low { color: #c0400a; }
.hs22 .hs-raw-more { font-size: 12px; font-weight: 900; color: #8a4a1f; }
.hs22 .hs-raw[open] .hs-raw-more { visibility: hidden; }
.hs22 .hs-raw .hs-raw-l { padding: 0 8px; }
.hs22 .hs-raw .hs-raw-h { padding: 0 10px 8px; }
.hs22 .hs-rb { min-height: 44px; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.1; font-size: 12px; }
.hs22 .hs-rb small { font-size: 10.5px; font-weight: 800; text-transform: none; }
.hs22 .hs-tools .hs-tool { padding: 6px 10px; }
.hs22 .hs-tools .hs-tool .muted { display: none; }
@media (max-width: 520px) {
  .hs22 .hs-card { grid-template-columns: 46px minmax(0, 1fr) auto; padding: 8px; gap: 6px 8px; }
  .hs22 .hs-pic { width: 46px; height: 46px; } .hs22 .hs-ic { font-size: 26px; }
  .hs22 .hs-ring { width: 54px; height: 54px; } .hs22 .hs-ring .pn-ri { width: 42px; height: 42px; }
  .hs22 .hs-mid h4 { font-size: 15px; }
  .hs22 .hs-b { min-height: 44px; padding: 6px 8px; }
}
@media (prefers-reduced-motion: reduce) { .hs-fab.new, .hs22 .pn-ring.done, .hs22 .hs-card.hs-pop { animation: none; } }
`;
    document.head.appendChild(st);
  }
  return { mount, open, unlocked, _gate: gate, _machines: machines, _cheap: cheap, _again: again, _collect: collect, _tapFree: tapFree };   // 2.2 K2: SAML ALT i "Mens du var væk" bruger samme handlinger
})();
