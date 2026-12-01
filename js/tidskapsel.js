// tidskapsel.js - 2.2 K2: fadlageret som tidskapsel (plan 2.2, afsnit K2).
// Bygger videre på ØK-rundens "Mens du var væk"-kort i game.js (awaySummary). Efter mere end 30 minutters fravær viser kortet:
// hvad der blev færdigt og venter på næste trin, hvordan fadene er modnet (og hvilke der nu har nået deres mål),
// englenes andel (de liter, økonomien allerede trækker fra, intet nyt tab) og én knap SAML ALT, der kører indsamlingerne
// efter hinanden med flyTo. Handlingerne er hurtigstyringens egne (Hurtig._again/_collect), så valg og priser er som i panelet.
// Når kortet lukkes, stiger en lille dampsky op over fadlageret.
var Tidskapsel = (function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const G = () => window.__game.G(), H = () => window.__hs;
  const dk = x => Math.round(x).toLocaleString('da-DK');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const reduced = () => (DA.reducedMotion && DA.reducedMotion()) || !document.body.animate;
  let running = false;
  (function css() {   // lille, lokal stil til kortets fadliste (ingen ændring i app.css)
    const st = document.createElement('style');
    st.textContent = '.k2-ages{display:block;margin-top:6px;padding:6px 10px;border-radius:10px;background:#fbf3e4;border:1px dashed #d9b98a}.k2-age{display:block;font-size:13px;line-height:1.5}.k2-all em{font-style:normal;background:rgba(255,255,255,.3);border-radius:9px;padding:0 7px;margin-left:6px}';
    document.head.append(st);
  })();

  // Det, SAML ALT kan tage nu (samme udvalg som hurtigstyringens SAML ALT IND), og det, der venter på et valg
  function scan() {
    const out = { go: [], need: [], casksWait: 0 };
    if (!window.Hurtig || !Hurtig._machines) return out;
    let list = [];
    try { list = Hurtig._machines().map(c => ({ c, s: Hurtig._cheap(c) })); } catch (e) { return out; }
    list.forEach(x => {
      if (x.c.t === 'fadlager') { if (x.s.rd && x.s.rd.length) { if (Hurtig._tapFree()) out.go.push(x); else out.casksWait += x.s.rd.length; } return; }
      if (x.s.buf && x.s.buf.t !== 'rum' && x.s.next) { const g0 = Hurtig._gate(x.s.next.t, x.s.next.uid); (g0.mode === 'again' ? out.go : out.need).push(x); }
      else if (x.s.cls === 'done') out.need.push(x);
    });
    return out;
  }
  const doneTxt = x => `${x.s.icon || '📦'} ${H().eqById[x.c.t] ? H().eqById[x.c.t].name : x.c.name}`;

  function extra(aw, X) {
    const g = G(), ages = aw.ages || {}, running0 = Object.keys(g.jobs).reduce((a, st) => a + (g.jobs[st] || []).filter(Boolean).length, 0);
    const done = Math.max(0, aw.jobs - running0), sc = scan(), rows = [];
    // ⚙️ færdigt
    const ready = sc.go.filter(x => x.c.t !== 'fadlager').concat(sc.need);
    rows.push(`⚙️ <b>Færdigt:</b> ${done ? `${done} trin i gang blev ${done === 1 ? 'færdigt' : 'færdige'}` : 'intet var i gang'}. ${ready.length ? `Klar til næste trin: ${ready.slice(0, 4).map(doneTxt).join(', ')}${ready.length > 4 ? ` og ${ready.length - 4} mere` : ''}.` : 'Planer og medarbejdere starter intet nyt, mens du er væk.'}`);
    // 🛢️ modnet
    let liters = 0; const mat = [], goal = [];
    g.casks.forEach(c => {
      const a1 = X.ageYears(c), a0 = ages[c.id] != null ? ages[c.id] : 0, tg = c.target || (c.content === 'whisky' ? 3 : 1);
      if (a1 - a0 > 0.02) mat.push({ c, a0, a1 });
      if (a0 < tg && X.atTarget(c)) goal.push(c);
      try { const r = X.resYears(c), l1 = X.caskCalc(c, a1, r).mat.liter, l0 = X.caskCalc(c, a0, r).mat.liter; if (l0 > l1) liters += l0 - l1; } catch (e) { /* ældre fad uden smagsmodel */ }
    });
    if (g.casks.length) {
      const lst = mat.slice(0, 4).map(x => `<span class="k2-age">Nr. ${x.c.no || x.c.id}: ${X.fmtAge(x.a0)} → <b>${X.fmtAge(x.a1)}</b>${goal.includes(x.c) ? ' 🔔' : ''}</span>`).join('');
      rows.push(`${X.CASK_ICON} <b>Fadlageret:</b> ${mat.length ? `${mat.length} ${mat.length === 1 ? 'fad er' : 'fade er'} modnet` : 'fadene stod stille'}${goal.length ? `, og <b>${goal.length} ${goal.length === 1 ? 'har' : 'har'} nået ${goal.length === 1 ? 'sit' : 'deres'} mål</b> (${goal.slice(0, 3).map(c => 'nr. ' + (c.no || c.id)).join(', ')})` : ''}. ${aw.capped.length ? `${aw.capped.length} stod stille ved målet, så intet blev for gammelt.` : 'Ingen fade ældes forbi det mål, du satte.'}${lst ? `<span class="k2-ages">${lst}</span>` : ''}`);
      if (liters >= 0.1) rows.push(`👼 <b>Englenes andel:</b> ca. ${liters >= 10 ? dk(liters) : liters.toFixed(1).replace('.', ',')} L sprit fordampede gennem træet. Det er den del, der altid forsvinder, når fade modner.`);
    } else if (X.fadOk) rows.push(`${X.CASK_ICON} <b>Fadlageret:</b> ingen fade på lager endnu.`);   // 2.2 FX5: kun når fadlageret er låst op
    if (sc.casksWait) rows.push(`🍾 ${sc.casksWait} ${sc.casksWait === 1 ? 'fad venter' : 'fade venter'} på, at aftapningen bliver ledig.`);
    const n = sc.go.length;
    return {
      rows,
      btn: n ? `<button class="btn orange wide k2-all" id="awAll">🧺 SAML ALT <em>${n}</em></button>` : '',
      bind(m) { const b = $('#awAll', m); if (b) b.onclick = () => { if (running) return; collectAll(); }; },
      onClose: () => { if (g.casks.length) setTimeout(puff, 250); }
    };
  }

  // ------------------------------------------------------------------ SAML ALT: én indsamling ad gangen med flyTo
  const objOf = uid => G().objs.find(o => o.uid === uid);
  const scr = uid => (window.Scene3D && Scene3D.screenOf ? Scene3D.screenOf(uid) : null);
  function flyBetween(a, b, icon) {
    if (!a || !b) return;
    const t = document.createElement('div'); t.style.cssText = `position:fixed;left:${b[0] - 6}px;top:${b[1] - 6}px;width:12px;height:12px;pointer-events:none`; document.body.append(t);
    DA.flyTo(a, t, icon, { sound: 'clink' }); setTimeout(() => t.remove(), 1200);
  }
  async function collectAll() {
    running = true; DA.closeModal();
    if (DA.tab !== 'build') { DA.go('build'); await wait(700); }
    await wait(500);
    let ok = 0;
    for (let k = 0; k < 20; k++) {
      const x = scan().go[0]; if (!x) break;
      const src = objOf(x.c.uid);
      if (src && window.Scene3D && Scene3D.focus) { Scene3D.focus(src.c, src.r); await wait(reduced() ? 80 : 520); }
      const a = scr(x.c.uid);
      let dest = null, icon = x.s.icon || '📦', did = false;
      if (x.c.t === 'fadlager') { const ta = H().objsOf('aftapning')[0]; dest = ta && ta.uid; icon = '🛢️'; did = Hurtig._collect(x.c, x.s); }
      else { dest = x.s.next.uid; did = Hurtig._again(x.s.next.t, x.s.next.uid); }
      if (!did) break;   // maskinen startede ikke: hurtigstyringen har åbnet panelet og sagt hvorfor
      ok++;
      const b = dest != null ? scr(dest) : null;
      if (a) DA.floatText && DA.floatText(`${icon} ✓`, a[0], a[1] - 24);
      flyBetween(a, b, icon);
      await wait(reduced() ? 150 : 1000);
      if (document.querySelector('.modal-bg')) break;   // et panel eller et spørgsmål kom frem: stop her
    }
    running = false;
    const rest = scan(), nn = rest.need.length + rest.go.length;
    DA.toast(ok ? `🧺 ${ok} ${ok === 1 ? 'ting samlet ind og sendt videre' : 'ting samlet ind og sendt videre'}${nn ? ` · ${nn} venter på dit valg: tryk på maskinen` : ''}${rest.casksWait ? ` · ${rest.casksWait} fad venter på aftapningen` : ''}` : 'Intet kunne samles ind uden dit valg. Tryk på maskinen.');
    DA.save && DA.save();
  }

  // ------------------------------------------------------------------ englenes andel som fortælling: en lille dampsky over fadlageret
  function puff(tries) {
    // spillet åbner ofte på LÆR efter en pause: så venter skyen (højst et minut), til fadlageret er i billedet
    if (DA.tab !== 'build' || !$('.iso3d') || document.hidden) { tries = tries || 0; if (tries < 120) setTimeout(() => puff(tries + 1), 500); return; }
    if (tries) { setTimeout(() => puff(0), 900); return; }   // lige skiftet til byggevisningen: lad 3D-scenen komme på plads først
    const fl = H().objsOf('fadlager')[0], p = fl && scr(fl.uid); if (!p) return;
    if (DA.floatText) DA.floatText('👼 englenes andel', p[0], p[1] - 46, 'k2-angel');
    if (reduced()) return;
    for (let i = 0; i < 6; i++) {
      const d = document.createElement('div'), s = 18 + Math.random() * 16, dx = (Math.random() - 0.5) * 50;
      d.style.cssText = `position:fixed;left:${p[0] - s / 2 + dx}px;top:${p[1] - s / 2 - 10}px;width:${s}px;height:${s}px;border-radius:50%;pointer-events:none;z-index:60;background:radial-gradient(circle,rgba(255,250,240,.85),rgba(255,250,240,0) 70%);filter:blur(1px)`;
      document.body.append(d);
      const an = d.animate([{ transform: 'translate(0,0) scale(.6)', opacity: 0 }, { opacity: 0.9, offset: 0.25 }, { transform: `translate(${dx * 0.6}px,-${60 + Math.random() * 40}px) scale(1.8)`, opacity: 0 }], { duration: 1600 + i * 180, delay: i * 120, easing: 'ease-out' });
      an.onfinish = () => d.remove();
    }
  }

  return { extra, collectAll, puff, _scan: scan };
})();
