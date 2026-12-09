// Kerne: tilstand, hjælpere, lektioner, genopfriskning (spaced repetition) og profil.
// Destilleriet (management-delen) ligger i game.js og bruger window.DA.
(() => {
  'use strict';
  const UNITS = window.UNITS, EQ = window.EQUIPMENT, mascot = window.mascotSVG;
  // v8: smagsprofiler (Fase 1 B3). Gamle gem (v1-v7) indlæses ikke.
  // ?slot=navn giver et separat gemt spil på samme adresse (til test med flere testere ad gangen). ?reset=1 nulstiller det
  const QS = new URLSearchParams(location.search), SLOT = (QS.get('slot') || '').replace(/[^a-z0-9_-]/gi, '');
  const KEY = 'destilleri-akademi-v8' + (SLOT ? '-' + SLOT : '');
  const KEEP_QS = (q => { const a = []; if (SLOT) a.push('slot=' + SLOT); if (q.get('tid') !== null) a.push('tid=' + encodeURIComponent(q.get('tid'))); return a.length ? '?' + a.join('&') : ''; })(new URLSearchParams(location.search));   // 2.2 I3: ?tid=21 overlever testspil
  if (QS.get('reset') === '1') { try { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-auto'); } catch (e) { /* intet lager */ } history.replaceState(null, '', location.pathname + KEEP_QS); }
  const MAX_HEARTS = 5, HEART_MS = 10 * 60 * 1000, HEART_PRICE = 30, DAILY_GOAL = 120, REVIEW_N = 8, REVIEW_COIN = 4;   // ØK REVIEW_COIN: mønter pr. forfaldent kort pr. niveau
  const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  // 2.2 GO (ejeren): et kort kommer tidligst igen næste dag, og derefter med lange mellemrum. Før: 3 min, 20 min, 3 t, 1, 3 og 8 dage
  const SRS_INT = [0, 0, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY, 60 * DAY]; // kasse 1-6 (kasse 1 = næste dag)   // ØK (påvirker frisk viden, XP og rutine)
  const SRS_NY_PR_SESSION = 5, SRS_SESSION_PAUSE = 30 * MIN;   // ØK: højst 5 nye forfaldne kort pr. session; resten venter (spredes over de næste dage)
  // Niveauer: XP til niveau n = 50·n·(n−1). Hvert nyt niveau giver et færdighedspoint (se game.js).
  const TITLES = [[1, 'Nysgerrig'], [2, 'Bryggerlærling'], [3, 'Brygger'], [4, 'Destillatørlærling'], [5, 'Destillatør'], [6, 'Mesterdestillatør'], [7, 'Mesterblender'], [8, 'Destillerichef'], [10, 'Legende']];   // 2.2 XP: titlerne følger den stejlere kurve
  const XP_TRIN = 300, XP_VAEKST = 100;   // ØK: balanceres i fase 8 (2.2 XP, ejeren 18/11: for hurtigt op i niveau). Niveau 2 = 300, 3 = 800, 4 = 1500, 5 = 2400 XP (før: 100/300/600/1000)
  const xpFor = n => n <= 1 ? 0 : XP_TRIN * (n - 1) + XP_VAEKST * (n - 1) * (n - 2);
  const PRAISE = ['Rigtigt!', 'Flot!', 'Sådan!', 'Perfekt!', 'Godt gået!', 'Præcis!'];

  const LESSONS = [];
  UNITS.forEach((u, ui) => u.lessons.forEach((l, li) => LESSONS.push(Object.assign({}, l, { unit: u, ui, li, idx: LESSONS.length }))));
  const lessonById = Object.fromEntries(LESSONS.map(l => [l.id, l]));
  const eqById = Object.fromEntries(EQ.map(e => [e.id, e]));

  // Hukommelseskort: alle spørgsmål fra lektionerne + spørgsmål om hvert stykke udstyr.
  const CARDS = {};
  // Hjælp: et spørgsmål kan have sin egen hjælpetekst (help), når det nærmeste kort ikke dækker det, spørgsmålet bygger på
  // K4: et langt læsekort kan være delt i to (anden del har fort: true). Hjælpen viser begge dele samlet, som før delingen.
  const ctxOf = (l, i) => { if (l.ex[i].help) return { icon: '💡', title: 'Hjælp til spørgsmålet', text: l.ex[i].help }; for (let k = i - 1; k >= 0; k--) if (l.ex[k].type === 'info') { let a = k; while (a > 0 && l.ex[a].fort && l.ex[a - 1].type === 'info') a--; return a === k ? l.ex[k] : Object.assign({}, l.ex[a], { text: l.ex.slice(a, k + 1).map(e => e.text).join('\n\n') }); } return null; };
  // K4: kort-id er `lektion:nummer`. Et kort med fast id (k: 'l3:6', fx flyttet fra en anden lektion) og anden del af et delt læsekort (fort) tæller ikke med i nummereringen, så de øvrige kort beholder deres id (gem og genopfriskning). Numre, der er brugt som fast id, springes over.
  const FIXED_IDS = new Set(); LESSONS.forEach(l => l.ex.forEach(e => { if (e.k) FIXED_IDS.add(e.k); }));
  LESSONS.forEach(l => { let n = 0; l._ids = l.ex.map(e => { if (e.k) return e.k; if (e.fort) return null; while (FIXED_IDS.has(`${l.id}:${n}`)) n++; return `${l.id}:${n++}`; }); });
  LESSONS.forEach(l => l.ex.forEach((e, i) => { const id = l._ids[i]; if (id && !['info', 'cut'].includes(e.type)) CARDS[id] = { id, ex: e, src: l.title, lesson: l.id, ctx: ctxOf(l, i) }; }));
  EQ.forEach(e => (e.quiz || []).forEach((q, i) => { CARDS[`eq:${e.id}:${i}`] = { id: `eq:${e.id}:${i}`, ex: Object.assign({ type: 'mc' }, q), src: e.name, eq: e.id, ctx: q.help ? { icon: e.icon, title: e.name, text: q.help } : { icon: e.icon, title: e.name, text: `${e.role || e.desc}\n\n💡 ${e.fact}` } }; }));

  // ------------------------------------------------------------------ state
  const defaults = () => ({
    xp: 0, coins: 450, hearts: MAX_HEARTS, heartTs: Date.now(), streak: 0, lastDay: null,
    daily: { day: null, xp: 0, done: false },
    done: {}, owned: [], srs: {},
    answered: 0, correct: 0, bestCombo: 0, cutBest: 0, reviews: 0, sound: true, altidDag: false, gm: null
  });
  let S, storeFull = false;
  const isFull = e => !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
  try { ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7'].forEach(v => { localStorage.removeItem('destilleri-akademi-' + v); localStorage.removeItem('destilleri-akademi-' + v + '-auto'); }); } catch (e) { /* ingen adgang til lager */ }
  try { S = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { S = defaults(); }
  // Testspil til brugeren: ?testspil=rom giver et spil, hvor øl- og whisky-lektionerne er taget, intet er bygget,
  // der er penge nok til at bygge det nødvendige, og missionerne er nået til rom. Linket virker kun én gang pr. åbning.
  try {
    if (new URLSearchParams(location.search).get('testspil') === 'rom') {
      const doneIds = ['l1', 'l2', 'l3', 'l3b', 'l4', 'l5', 'l6', 'm1', 'm2', 'm3', 'l7', 'l8', 'l9', 'l10', 'l11', 'l12', 'l13', 'l13b'];
      S = defaults(); S.xp = 1250; S.coins = 1600; S.streak = 1; S.answered = 150; S.correct = 138; { const d = new Date(); S.lastDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
      doneIds.forEach(id => { S.done[id] = { times: 1, best: 100 }; });
      Object.keys(CARDS).forEach((id, i) => { const c = CARDS[id]; if (c.lesson && doneIds.includes(c.lesson)) { const b = 2 + (i % 3); S.srs[id] = { b, due: Date.now() + SRS_INT[b] }; } });
      S.gm = { testRom: true, layout: 2 };
      localStorage.setItem(KEY, JSON.stringify(S));
      history.replaceState(null, '', location.pathname + KEEP_QS);
    }
    // ?testspil=kaelder var et v7-gem og virker ikke længere (spillet bruger smagsprofiler fra v8). Brug ?testspil=sandkasse i stedet.
    if (new URLSearchParams(location.search).get('testspil') === 'kaelder') {
      history.replaceState(null, '', location.pathname + KEEP_QS);
      setTimeout(() => { try { toast('Testspillet "kaelder" er udgået. Brug ?testspil=sandkasse.'); } catch (e) { /* ingen besked */ } }, 800);
    }
    // ?testspil=sandkasse: nyt v8-spil med 1.000.000 mønter, alle lektioner taget og alle haller og sektioner låst op (game.js bygger resten)
    if (new URLSearchParams(location.search).get('testspil') === 'sandkasse') {
      S = defaults(); S.testSkip = true; S.testSpil = 'sandkasse'; S.coins = 1000000; S.xp = 5000; S.streak = 1; S.answered = 200; S.correct = 190;
      { const d = new Date(); S.lastDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
      LESSONS.forEach(l => { S.done[l.id] = { times: 1, best: 100 }; });
      S.done.l25 = S.done.l25 || { times: 1, best: 100 }; S.done.l26 = S.done.l26 || { times: 1, best: 100 };   // F4-hook: lektion A og E (lektionerne findes først efter fletningen)
      S.done.l27 = S.done.l27 || { times: 1, best: 100 };   // F5-hook: lektion F (findes først efter fletningen)
      S.done.l28 = S.done.l28 || { times: 1, best: 100 };   // F5b-hook: lektion G (findes først efter fletningen)
      S.done.l21 = S.done.l21 || { times: 1, best: 100 };   // F2-hook: lektion I (Videnskabelig metode)
      Object.keys(CARDS).forEach((id, i) => { const b = 3 + (i % 3); S.srs[id] = { b, due: Date.now() + SRS_INT[b] }; });
      S.gm = { testSand: true, layout: 2 };
      S.introSeen = true;   // F22-NY3: sandkassen starter også uden Kobbis velkomst (som kapN-testspillene, N10e)
      localStorage.setItem(KEY, JSON.stringify(S));
      history.replaceState(null, '', location.pathname + KEEP_QS);
    }
    // ?testspil=kapN (fx kap9) og ?testspil=lab (alias for kap9, hvor laboratoriet introduceres): nyt v8-spil, hvor missionerne før kapitel N er klaret (game.js runKap)
    { const tk = new URLSearchParams(location.search).get('testspil') || '', mk = /^kap(\d{1,2})$/.exec(tk), ma = /^akt([1-5])$/.exec(tk), n = mk ? +mk[1] : ma ? [0, 1, 7, 9, 10, 11][+ma[1]] : (tk === 'lab' ? 9 : tk === 'korn' || tk === 'bar' ? 99 : tk === 'besog' ? 7 : tk === 'alt' ? 17 : 0);   // 2.1: ?testspil=besog = butikken (tidl. besøgscenteret) er bygget, og der er flasker til butikken   // F7: akt1-5 = første kapitel i akten
      if (n) {
        S = defaults(); S.testSpil = tk; S.testKap = n; S.coins = 100; S.streak = 1; S.testSkip = true;   // 2.1: ejeren kan springe lektioner og missioner over i alle testspil
        { const d = new Date(); S.lastDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
        S.gm = { layout: 2 };
        S.introSeen = true;   // 2.2 N10e (C2): testspil starter uden Kobbis velkomst
        if (tk === 'bar') S.testUntil = 'bar1';   // 2.2 BAR: ?testspil=bar = alle missioner klaret frem til barens kæde (som besog: flasker i butikken og alkoholbevilling)
        if (tk === 'alt') {   // F22-ALT: ?testspil=alt = alt er købt og kendt (alle missioner og lektioner, maks. haller, maskiner og investeringer; game.js runKap -> altMax)
          S.testAlt = true; S.xp = 5000; S.answered = 200; S.correct = 190;
          LESSONS.forEach(l => { S.done[l.id] = { times: 1, best: 100 }; });
          ['l21', 'l25', 'l26', 'l27', 'l28', 'l29', 'l30'].forEach(id => { S.done[id] = S.done[id] || { times: 1, best: 100 }; });
          Object.keys(CARDS).forEach((id, i) => { const b = 3 + (i % 3); S.srs[id] = { b, due: Date.now() + SRS_INT[b] }; });
        }
        if (tk === 'korn') { S.testUntil = 'korn1'; S.done.l13b = { times: 1, best: 100 }; }   // ?testspil=korn: alle missioner klaret frem til de tre nye valg (l22-l24 skal tages som en rigtig spiller)
        localStorage.setItem(KEY, JSON.stringify(S));
        history.replaceState(null, '', location.pathname + KEEP_QS);
      } }
    // ?testspil=hurtig: helt forfra, men hver mission og lektion har en ⏩ SPRING OVER-knap
    if (new URLSearchParams(location.search).get('testspil') === 'hurtig') {
      S = defaults(); S.testSkip = true;
      localStorage.setItem(KEY, JSON.stringify(S));
      history.replaceState(null, '', location.pathname + KEEP_QS);
    }
  } catch (e) { if (isFull(e)) storeFull = true; /* testspil er kun til test */ }
  // 2.2 N10a: kunne testspillet ikke gemmes, er browserens lager fuldt (mange gamle testspil). Sig det tydeligt
  if (storeFull) setTimeout(() => { try { toast('⚠️ Browserens lager er fuldt. Slet gamle testspil under Profil.'); } catch (e) { /* ingen besked */ } }, 900);
  // K4: lektion 3 (Kog, gær og flaske) er delt i l3 (Kog og gær) og l3b (Flaske og hygiejne). Har et gem taget l3, tæller begge dele som taget.
  if (S.done && S.done.l3 && !S.done.l3b) S.done.l3b = Object.assign({}, S.done.l3);
  // Gem: automatisk hvert 4. sekund (game.js), ved hver handling, og når appen lukkes eller skjules.
  let noSave = false, lastSaved = 0;
  const AUTO_KEY = KEY + '-auto';
  const save = () => {
    if (noSave) return;
    try { localStorage.setItem(KEY, JSON.stringify(S)); lastSaved = Date.now(); }
    catch (e) { if (!save.warned) { save.warned = true; const full = isFull(e); if (full) storeFull = true; setTimeout(() => toast(full ? '⚠️ Browserens lager er fuldt. Slet gamle testspil under Profil.' : '⚠️ Spillet kunne ikke gemmes. Hent en backup under Profil.'), 0); } }
  };
  // Skjult app: gem og læg lyden i dvale (sparer batteri)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { save(); try { if (actx && actx.state === 'running') actx.suspend(); } catch (e) { /* ingen lyd */ } } });
  window.addEventListener('pagehide', save);
  // Automatisk sikkerhedskopi hvert 5. minut (redder dig, hvis et gemt spil går i stykker)
  setInterval(() => { if (noSave) return; try { localStorage.setItem(AUTO_KEY, JSON.stringify({ t: Date.now(), s: S })); } catch (e) { /* fuld hukommelse */ } }, 5 * 60 * 1000);

  const now = () => Date.now() + ((S.gm && S.gm.offset) || 0);

  function regenHearts() {
    if (S.hearts >= MAX_HEARTS) { S.hearts = MAX_HEARTS; return; }
    const n = Math.floor((Date.now() - S.heartTs) / HEART_MS);
    if (n > 0) { S.hearts = Math.min(MAX_HEARTS, S.hearts + n); S.heartTs += n * HEART_MS; save(); }
  }
  function loseHeart() { if (S.hearts === MAX_HEARTS) S.heartTs = Date.now(); S.hearts = Math.max(0, S.hearts - 1); save(); }
  function gainHeart() { S.hearts = Math.min(MAX_HEARTS, S.hearts + 1); if (S.hearts === MAX_HEARTS) S.heartTs = Date.now(); }
  const minutesToHeart = () => Math.max(1, Math.ceil((HEART_MS - (Date.now() - S.heartTs)) / 60000));

  function level() {
    let n = 1;
    while (S.xp >= xpFor(n + 1)) n++;
    return { n, title: TITLES.filter(t => t[0] <= n).pop()[1], from: xpFor(n), to: xpFor(n + 1) };
  }

  const dayStr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function daily() { const t = dayStr(new Date()); if (!S.daily || S.daily.day !== t) S.daily = { day: t, xp: 0, done: false }; return S.daily; }
  let lvPend = null;
  function addXP(n) {
    const before = level().n;
    S.xp += n;
    // 2.2 N10d (C6): flere niveauer tæt efter hinanden giver én besked (ikke en toast pr. niveau med samme titel)
    if (level().n > before) { const b0 = lvPend ? lvPend.b : before; if (lvPend) clearTimeout(lvPend.t); lvPend = { b: b0, t: setTimeout(() => { lvPend = null; const before = b0, after = level().n, stille = !!(window.DA && DA.quiet); if (!stille) { confetti(); sound('fanfare'); } if (stille) { /* FX9 (N10t C5): testspillet gøres klar, ingen niveau-skærm */ } else if (!document.querySelector('.modal-bg') && !L) { const m0 = modal(`<div class="star-done"><div class="sd-stars"><span style="animation-delay:.2s">🎓</span></div><h2>Niveau ${after}</h2><p><b>${level().title}</b></p><p class="muted">+${after - before} færdighedspoint.</p><button class="btn green wide" id="lvOk">SUPER!</button><button class="btn ghost wide" id="lvSk">SE FÆRDIGHEDER</button></div>`, { cls: 'station star-modal' }); $('#lvOk', m0).onclick = closeModal; try { $('#lvOk', m0).focus({ preventScroll: true }); } catch (e) { /* kun fokus */ } $('#lvSk', m0).onclick = () => { closeModal(); if (DA.openSkills) DA.openSkills(); }; } else toast(`⭐ Niveau ${after}: ${level().title}! +${after - before} færdighedspoint`); if (window.DA && DA.onLevelUp) DA.onLevelUp(after); renderTop(); }, 600) }; }
    const d = daily(); d.xp += n;
    if (!d.done && d.xp >= DAILY_GOAL) { d.done = true; setTimeout(() => { toast('🎯 Dagens mål er nået!'); confetti(); }, 400); return true; }
    return false;
  }
  function bumpStreak() {
    const today = dayStr(new Date());
    if (S.lastDay === today) return;
    const y = new Date(); y.setDate(y.getDate() - 1);
    S.streak = S.lastDay === dayStr(y) ? S.streak + 1 : 1;
    S.lastDay = today;
  }
  function liveStreak() {
    if (!S.lastDay) return 0;
    const y = new Date(); y.setDate(y.getDate() - 1);
    return (S.lastDay === dayStr(new Date()) || S.lastDay === dayStr(y)) ? S.streak : 0;
  }

  const isDone = id => !!S.done[id];
  // Valgfri lektioner (opt) spærrer ikke: en lektion er åben, når den forrige obligatoriske er taget
  const isUnlocked = idx => { const prev = LESSONS.slice(0, idx).reverse().find(l => !l.opt); return !prev || isDone(prev.id); };
  // 2.2 FX4 (F22-TST fund 5): en mission må åbne sin egen lektion, når enhedens forrige obligatoriske lektioner er taget.
  // En ufærdig lektion i en tidligere enhed (fx "Reflux og hybrid-destillation" til kapitel 10) spærrer så ikke for fadlektionen i kapitel 8.
  const isUnlockedMission = idx => { const l = LESSONS[idx]; return isUnlocked(idx) || LESSONS.slice(0, idx).every(x => x.opt || x.ui !== l.ui || isDone(x.id)); };
  const owns = id => S.owned.includes(id);
  const currentIdx = () => { const i = LESSONS.findIndex(l => !isDone(l.id) && !l.opt); return i === -1 ? LESSONS.length : i; };
  // Startforløbet: når de første obligatoriske lektioner er taget, åbner destilleriet
  const STARTER = ['l1', 'l2', 'l3', 'l3b'];   // K4: lektion 3 er delt i to
  const starterDone = () => STARTER.every(isDone);
  // 2.2 H1 (flaget F22.tidligByg i game.js): destilleriet åbner efter lektion 1; Salg følger stadig de 3 første lektioner
  const tidligByg = () => !!(window.F22 && window.F22.tidligByg);
  const buildGate = () => tidligByg() ? ['l1'] : STARTER;
  const buildOpen = () => buildGate().every(isDone);
  const doneLessons = () => LESSONS.filter(l => isDone(l.id));

  // ------------------------------------------------------------------ spaced repetition
  // Næste dag: tidligst ved midnat og mindst 8 timer fremme (så et kort fra 23.55 ikke kommer igen kl. 00.00)
  const nextDay = () => { const t = now(), d = new Date(t); d.setHours(24, 0, 0, 0); return Math.max(d.getTime(), t + 8 * HOUR); };
  const dayStart = () => { const d = new Date(now()); d.setHours(0, 0, 0, 0); return d.getTime(); };
  // t = hvornår kortet sidst blev sat (bruges til at undgå, at samme kort dukker op igen samme dag)
  function srsSet(id, box, due) { if (!CARDS[id]) return; S.srs[id] = { b: box, due: due || Math.max(nextDay(), now() + SRS_INT[box]), t: now(), rel: 0 }; }
  // Højst SRS_NY_PR_SESSION kort må blive forfaldne pr. session. Resten flyttes frem og spredes (5 pr. dag), så man aldrig
  // møder en bunke på 20 kort, og så de tilbageholdte kort ikke tæller som glemt (de er slet ikke forfaldne endnu).
  // Kører også på gamle gem: kort, der er forfaldne nu, men aldrig er sluppet ud (intet rel), spredes ud på samme måde.
  function srsGate() {
    const t = now(), rn = Date.now(), ss = S.srsSess || (S.srsSess = { n: 0, last: 0 });
    const dag = new Date(now()).toDateString();
    if (rn - (ss.last || 0) > SRS_SESSION_PAUSE || ss.dag !== dag) { ss.n = 0; ss.dag = dag; }
    ss.last = rn;
    const nye = Object.entries(S.srs).filter(([id, v]) => v.due <= t && !v.rel && CARDS[id]).sort((a, b) => a[1].due - b[1].due);
    let k = 0;
    nye.forEach(([, v]) => {
      if (ss.n < SRS_NY_PR_SESSION) { v.rel = 1; ss.n++; delete v.dueActive; return; }   // glemsels-uret starter først nu (gamle gem)
      v.due = nextDay() + Math.floor(k / SRS_NY_PR_SESSION) * DAY + (k % SRS_NY_PR_SESSION) * MIN; k++;
      delete v.dueActive;   // tilbageholdt = ikke glemt
    });
  }
  function srsIntro(id, box = 1) { if (!S.srs[id]) srsSet(id, box); }
  // Et kort rykker kun op, når det er forfaldent (ellers kunne man "øve" sig til høje kasser på få minutter).
  // Har man brugt hjælp, bliver kortet i samme kasse. Et forkert svar sender det altid tilbage til start.
  function srsAnswer(id, ok, helped) {
    const c = S.srs[id] || { b: 1, due: 0 };
    if (!ok) return srsSet(id, 1);
    if (helped) return srsSet(id, c.b);
    if ((c.due || 0) > now()) return;
    srsSet(id, Math.min(6, c.b + 1));
  }
  const cardActive = id => { const c = CARDS[id]; return c && (!c.eq || owns(c.eq)); };
  function dueCards() {
    srsGate();
    const t = now();
    return Object.entries(S.srs).filter(([id, v]) => cardActive(id) && v.due <= t).sort((a, b) => a[1].due - b[1].due).map(([id]) => id);
  }
  // 2.2 ØK (ejeren 13j): en genopfriskning giver "frisk viden": +3 % på alle salgspriser pr. forfaldent kort, højst +15 %, i 15 min. aktiv spilletid. Før: ca. +1 % ekspertise i alt
  const FRESH_PER = 0.03, FRESH_CAP = 0.15, FRESH_TID = 15 * 60 * 1000;   // ØK
  const freshPct = () => { const f = S.fresh; return f && (S.activeMs || 0) < f.until ? f.pct : 0; };
  const freshMin = () => { const f = S.fresh; return f && (S.activeMs || 0) < f.until ? Math.ceil((f.until - (S.activeMs || 0)) / 60000) : 0; };
  function freshAdd(n) { S.fresh = { pct: Math.min(FRESH_CAP, freshPct() + n * FRESH_PER), until: (S.activeMs || 0) + FRESH_TID }; return Math.round(S.fresh.pct * 100); }
  const dueEq = eqId => dueCards().filter(id => CARDS[id].eq === eqId);
  function memoryScore() {
    const ids = Object.keys(S.srs).filter(cardActive);
    if (!ids.length) return 0;
    return Math.round(ids.reduce((s, id) => s + (S.srs[id].b - 1), 0) / (ids.length * 5) * 100);
  }
  function nextDueIn() {
    const t = now();
    return Object.entries(S.srs).filter(([id]) => cardActive(id)).map(([, v]) => v.due - t).filter(x => x > 0).sort((a, b) => a - b)[0];
  }
  const fmtDur = ms => ms < MIN ? `${Math.ceil(ms / 1000)} sek.` : ms < HOUR ? `${Math.ceil(ms / MIN)} min.` : ms < DAY ? `${Math.round(ms / HOUR)} timer` : `${Math.round(ms / DAY)} dage`;

  // ------------------------------------------------------------------ helpers
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const fmt = s => '<p>' + s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>') + '</p>';
  const num = (v, d = 1) => v.toLocaleString('da-DK', { minimumFractionDigits: d, maximumFractionDigits: d });
  const stars = n => '★'.repeat(n) + '<span class="off">' + '★'.repeat(Math.max(0, 3 - n)) + '</span>';

  let actx = null;
  // Sidste tryk: efter 5 minutter uden input holder løn og drift pause (fx hvis telefonen ligger med appen åben)
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(ev => window.addEventListener(ev, () => { if (window.DA) DA.lastInput = Date.now(); }, { passive: true, capture: true }));
  // 2.2 FX3: "første klik tæller ikke". Spillet tegner missionslinjen, panelerne og salgssiden om, når tal skifter (mønter, fremdrift, lager).
  // Sker det, mens fingeren er nede, er knappen fra pointerdown væk ved pointerup, og browseren sender slet intet klik.
  // Her huskes knappen ved pointerdown; er den væk ved pointerup, og står der en ens knap (samme data-felter og tekst) under fingeren, trykkes den.
  {
    const PRESS = 'button, a[href], summary, [role="button"], [data-act]';
    const sigOf = el => el.tagName + '|' + [...el.attributes].filter(a => a.name.startsWith('data-') || a.name === 'aria-label').map(a => a.name + '=' + a.value).sort().join('&') + '|' + (el.textContent || '').replace(/[\d.,]+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 60);
    let press = null, clicked = false;
    window.addEventListener('pointerdown', e => {
      const el = e.button === 0 && e.target.closest ? e.target.closest(PRESS) : null;
      press = el ? { el, sig: sigOf(el), id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null;
    }, { passive: true, capture: true });
    window.addEventListener('click', () => { clicked = true; }, { passive: true, capture: true });
    window.addEventListener('pointercancel', () => { press = null; }, { passive: true, capture: true });
    window.addEventListener('pointerup', e => {
      const p = press; press = null;
      if (!p || p.id !== e.pointerId || p.el.isConnected || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12 || performance.now() - p.t > 1500) return;
      const x = e.clientX, y = e.clientY; clicked = false;
      setTimeout(() => {
        if (clicked) return;   // browseren klarede det selv
        const hit = document.elementFromPoint(x, y), nb = hit && hit.closest ? hit.closest(PRESS) : null;
        if (nb && !nb.disabled && sigOf(nb) === p.sig) nb.click();
      }, 0);
    }, { passive: true, capture: true });
  }
  // 2.2 I1: højst 3 lyde på én gang, mindst 80 ms mellem den samme lyd, og tonehøjden varierer ±5 %, så gentagelser ikke bliver trælse
  const sndLive = [], sndLast = {};
  let noiseBuf = null;
  function sound(kind) {
    if (!S.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const t = actx.currentTime;
      if (t - (sndLast[kind] ?? -1) < 0.08) return;
      for (let i = sndLive.length - 1; i >= 0; i--) if (sndLive[i] <= t) sndLive.splice(i, 1);
      if (sndLive.length >= 3) return;
      sndLast[kind] = t;
      const pf = 1 + (Math.random() * 0.1 - 0.05);
      let endT = t + 0.2;
      // Lyde med karakter: prop, glasklink, møntregn, stempel og fanfare
      const tone = (f, t0, dur, type = 'sine', vol = 0.1, f2) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.setValueAtTime(f * pf, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2 * pf, t0 + dur * 0.8); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02); endT = Math.max(endT, t0 + dur); };
      // blød støj gennem et filter (damp og propstøj)
      const noise = (t0, dur, vol, freq, ftype = 'bandpass', att = 0.01, q = 0.8) => {
        if (!noiseBuf) { noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
        const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
        s.buffer = noiseBuf; f.type = ftype; f.frequency.value = freq * pf; f.Q.value = q;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + att); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        s.connect(f).connect(g).connect(actx.destination); s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.02); endT = Math.max(endT, t0 + dur);
      };
      playSnd(kind, t, tone, noise);
      sndLive.push(endT);
    } catch (e) { /* ingen lyd */ }
  }
  function playSnd(kind, t, tone, noise) {
    {
      if (kind === 'kobber') { tone(1046, t, 0.55, 'sine', 0.09); tone(2637, t, 0.22, 'sine', 0.04); return; }   // 2.2 I1: klokkeklang ved indsamling
      if (kind === 'boble') { const f = 150 + Math.random() * 90; tone(f, t, 0.13, 'sine', 0.2, f * 2.6); tone(f * 1.3, t + 0.11, 0.1, 'sine', 0.1, f * 3.2); return; }   // 2.2 I1: lavt blop (gærkar)
      if (kind === 'prop') { noise(t, 0.06, 0.12, 2600, 'highpass', 0.004); tone(620, t + 0.035, 0.09, 'sine', 0.18, 210); return; }   // 2.2 I1: kort støj + pop (aftapning)
      if (kind === 'damp') { noise(t, 1.1, 0.07, 1400, 'bandpass', 0.18, 0.6); noise(t + 0.05, 0.8, 0.03, 4200, 'highpass', 0.12); return; }   // 2.2 I1: blød damp (kedel færdig)
      if (kind === 'cork') { tone(900, t, 0.09, 'triangle', 0.14, 180); tone(2600, t + 0.01, 0.05, 'square', 0.02); return; }
      if (kind === 'clink') { tone(2350, t, 0.5, 'sine', 0.06); tone(3520, t, 0.35, 'sine', 0.035); tone(2350, t + 0.12, 0.45, 'sine', 0.045); tone(3700, t + 0.12, 0.3, 'sine', 0.025); return; }
      if (kind === 'coins') { [1400, 1750, 1550, 1900, 1650, 2100].forEach((f, i) => tone(f, t + i * 0.05, 0.12, 'sine', 0.06)); return; }
      if (kind === 'dunk') { tone(110, t, 0.38, 'sine', 0.3, 42); tone(70, t, 0.45, 'sine', 0.2, 38); tone(240, t, 0.05, 'triangle', 0.05, 120); if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(18); return; }   // 2.2 fase E: en maskine lander
      if (kind === 'stamp') { tone(140, t, 0.18, 'sine', 0.22, 60); tone(320, t, 0.06, 'square', 0.04); if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(25); return; }
      if (kind === 'fanfare') { [[523, 0], [659, 0.12], [784, 0.24], [1046, 0.4]].forEach(([f, d]) => { tone(f, t + d, d < 0.4 ? 0.16 : 0.6, 'triangle', 0.09); }); [659, 784].forEach(f => tone(f, t + 0.4, 0.6, 'triangle', 0.05)); if (navigator.vibrate) navigator.vibrate([30, 60, 30]); return; }
      const notes = { ok: [660, 880], bad: [220, 170], done: [523, 659, 784, 1046], buy: [880, 1320], cut: [440], combo: [660, 880, 1100], coin: [1200, 1600], ding: [988] }[kind] || [440];
      notes.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = kind === 'bad' ? 'sawtooth' : 'sine';
        o.frequency.value = f * (0.95 + Math.random() * 0.1);
        const t0 = t + i * 0.08;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(kind === 'bad' ? 0.06 : 0.1, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        o.connect(g).connect(actx.destination);
        o.start(t0); o.stop(t0 + 0.18);
      });
    }
  }

  // Korte bekræftelser: højst 2 ad gangen, ens beskeder erstatter hinanden
  // H1: på "Lektion fuldført" kommer beskederne én ad gangen øverst, så de ikke dækker oplåsningskortet
  const toastQ = []; let toastBusy = false;
  function toastNext() {
    const text = toastQ.shift(); if (!text) { toastBusy = false; return; }
    toastBusy = true;
    const t = h(`<div class="toast toast-q">${text}</div>`);
    t.style.top = 'calc(env(safe-area-inset-top, 0px) + 10px)'; t.style.bottom = 'auto';
    document.body.append(t);
    setTimeout(() => t.classList.add('out'), 2300);
    setTimeout(() => { t.remove(); toastNext(); }, 2700);
  }
  // 2.2 FX2: første lodrette plads (fra y0 og ned), hvor en boks på h x w px midt på skærmen ikke dækker en synlig knap. null = ingen plads
  function freeY(h, w, y0, x0) {   // 2.2 N11a: x0 = venstre kant (ellers midt på skærmen)
    const vh = innerHeight, l = x0 != null ? x0 : (innerWidth - w) / 2, r = l + w;
    const rs = $$('button, .btn, a[href], [role="button"], .mission, .gm-hint, .res-bar, .sm-card').map(b => {   // F22-RET (A nr. 9): smagsnote-kortet har sin egen plads, beskederne lægger sig uden om det   // 2.2 N10e (B3): chip-rækken er også en forhindring   // 2.2 FX5: missionskortet er også en forhindring (FX6: også guidekortet, når alle missioner er klaret)
      const q = b.getBoundingClientRect(); if (!q.width || !q.height || q.bottom <= 0 || q.top >= vh || q.right <= l || q.left >= r || (b.closest('.toast, .sm-card') && !b.matches('.sm-card'))) return null;
      const e = document.elementFromPoint(Math.min(Math.max(q.left + q.width / 2, 0), innerWidth - 1), Math.min(Math.max(q.top + q.height / 2, 0), vh - 1));
      if (b.matches('.mission, .gm-hint, .res-bar, .sm-card')) return q;   // FX6: missionskortet tæller også bag et vindue, ellers ligger beskeden oven på kortet, når vinduet lukkes
      return e && (e === b || b.contains(e) || e.closest('.toast, .sm-card')) ? q : null;   // kun knapper, der ikke ligger skjult bag et vindue
    }).filter(Boolean);
    for (let y = y0; y + h <= vh - 8; y += 8) if (!rs.some(q => q.top < y + h + 4 && q.bottom > y - 4)) return y;
    return null;
  }
  // 2.2 FX6 (F22-TST2 B1): pladsen regnes ud igen ved hver placering. Før blev y gemt pr. antal+højde, så en toast, der kom, mens
  // missionskortet var skjult (byggebanner eller åbent vindue), blev liggende oven på kortet, når det kom frem igen
  const toastPos = { y: 64 };
  // 2.2 FX7 (F22-SLUT B7): beskederne kører i kø, højst 2 ses ad gangen, og de lægger sig aldrig oven på et vindue eller introen.
  //   Kommer en besked, mens et vindue er åbent, og spilleren ikke lige har trykket (fx "Niveau 2" eller "Sidemål klaret"), venter den,
  //   til vinduet er lukket. Svar på spillerens eget tryk i vinduet vises straks, over eller under vinduet, hvis der er plads.
  const TOAST_MAX = 2, toastWait = []; let toastTap = 0, toastIv = null;
  document.addEventListener('pointerdown', () => { toastTap = Date.now(); }, true);
  document.addEventListener('keydown', () => { toastTap = Date.now(); }, true);
  const toastBlock = () => $('.intro-modal, .modal-bg .intro') ? 'intro' : $('.modal-bg') ? 'modal' : null;
  const modalBox = () => { const bg = $$('.modal-bg').pop(), md = bg && $('.modal', bg); return md ? md.getBoundingClientRect() : null; };
  function toastPump() {
    while (toastWait.length && $$('.toast:not(.out):not(.toast-q)').length < TOAST_MAX) {
      const b = toastBlock(), w = toastWait[0];
      if (b === 'intro' || (b === 'modal' && (!w.user || $$('.toast:not(.out):not(.toast-q)').length))) break;   // 2.2 N10e (B3): ved et åbent vindue ses højst én besked ad gangen
      toastWait.shift(); toastShow(w.text, w.key);
    }
    if (toastWait.length && !toastIv) toastIv = setInterval(() => { toastPump(); if (!toastWait.length) { clearInterval(toastIv); toastIv = null; } }, 400);
  }
  // 2.2 FX10 (NY3 B3): beskeder med samme emne (opt.key, fx 'dplan' eller 'rengor') afløser hinanden: den nyeste vises,
  //   og en ældre, der venter eller står fremme, forsvinder (ellers kunne "planen kører" og "planen er færdig" stå samtidig)
  function toast(text, opt) {
    if (window.DA && DA.quiet) return;   // 2.2 N10e (C2): testspillet klarer missioner i baggrunden uden beskeder
    const key = opt && opt.key || '';
    if (key) { for (let i = toastWait.length - 1; i >= 0; i--) if (toastWait[i].key === key && toastWait[i].text !== text) toastWait.splice(i, 1); $$('.toast').forEach(o => { if (o.dataset.k === key && o.dataset.t !== text) o.remove(); }); }
    if (tidligByg() && L && L.mode === 'done') { if (!toastQ.includes(text)) toastQ.push(text); if (!toastBusy) toastNext(); return; }
    const b = toastBlock(), user = Date.now() - toastTap < 1500;
    const same = $$('.toast').find(o => o.dataset.t === text && !o.classList.contains('out'));
    if (same) { same.remove(); toastShow(text, key); return; }   // samme besked igen: den viste fornyes
    if (toastWait.some(w => w.text === text)) return;
    toastWait.push({ text, user: user && b !== 'intro', key });
    if (toastWait.length > 6) toastWait.splice(0, toastWait.length - 6);   // kun de nyeste venter
    toastPump();
  }
  function toastShow(text, key) {
    const t = h(`<div class="toast">${text}</div>`);
    t.dataset.t = text; if (key) t.dataset.k = key;
    document.body.append(t);
    // Beskeden må aldrig dække knapper: den står øverst og rykkes ned forbi knapperne (2.2 FX2). Er et vindue åbent, står den over eller under vinduet
    const place = () => { const ts = $$('.toast:not(.toast-q)').slice().reverse(); if (!ts.length) return; const H = ts.reduce((s, x) => s + x.offsetHeight + 8, -8), W = Math.max(...ts.map(x => x.offsetWidth)), mb = modalBox();
      let y = null;
      if (mb) { if (mb.top - 8 >= H + 8) y = mb.top - 8 - H; else if (innerHeight - mb.bottom - 8 >= H + 8) y = mb.bottom + 8;
        else {   // 2.2 N10e (B3): ingen plads uden for vinduet. Beskeden lægger sig aldrig oven på vinduet: en ny venter, til vinduet er lukket, en ældre toner ud
          ts.forEach(x => { if (x.classList.contains('out')) return; if (!x.dataset.shown) { x.remove(); if (!toastWait.some(w => w.text === x.dataset.t)) toastWait.unshift({ text: x.dataset.t, user: false, key: x.dataset.k || '' }); } else x.remove(); });   // FX9 (FX7-rest B7): en vist besked fjernes straks i stedet for at tone ud oven på vinduets top
          toastPump(); return; } }
      else y = freeY(H, W, 64);
      toastPos.y = y == null ? (mb ? 8 : 64) : y;
      let off = 0; ts.forEach(x => { x.style.bottom = 'auto'; x.style.top = (toastPos.y + off) + 'px'; off += x.offsetHeight + 8; x.dataset.shown = 1; }); };
    place(); const iv = setInterval(place, 250); setTimeout(() => clearInterval(iv), 3300);
    setTimeout(() => { t.classList.add('out'); toastPump(); }, 2800);
    setTimeout(() => { t.remove(); place(); toastPump(); }, 3300);
  }
  function confetti() {
    if (toastBlock() === 'intro' || (window.DA && DA.quiet)) return;   // 2.2 FX7 (B7): ingen konfetti oven på Kobbis intro (N10e: eller mens testspillet gøres klar)
    const colors = ['#58cc02', '#ffc800', '#1cb0f6', '#ff4b4b', '#e0782f', '#8e5cf7'];
    const box = h('<div class="confetti"></div>');
    for (let i = 0; i < 70; i++) {
      const c = document.createElement('i');
      c.style.left = Math.random() * 100 + '%';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = Math.random() * 0.4 + 's';
      c.style.animationDuration = 1.6 + Math.random() * 1.2 + 's';
      box.append(c);
    }
    document.body.append(box);
    setTimeout(() => box.remove(), 3500);
  }
  let onModalClose = null;
  function modal(html, { cls = '', onClose = null, locked = false } = {}) {
    closeModal();
    // 2.2 fase C: åbnes et nyt vindue lige efter, at et andet blev lukket, skiftes der straks (ingen dobbelt udtoning)
    $$('.modal-ghost-host').forEach(x => { if (performance.now() - (x._t || 0) < 60) x.remove(); });
    const m = h(`<div class="modal-bg" role="dialog" aria-modal="true"><div class="modal ${cls}">${html}</div></div>`);
    if (locked) m.dataset.locked = '1';
    m.addEventListener('click', e => { if (e.target === m && !locked) closeModal(); });   // låste vinduer (kontrolbesøg) skal besvares
    // Når et svar dukker op nederst (kampagne, kontrolbesøg, bestilling, quiz, lancering), ruller vinduet selv derned
    new MutationObserver(() => {
      const fb = [...m.querySelectorAll('.qb-fb, .comp-res, .cut-after')].find(x => x.innerHTML.trim() && !x.dataset.seen);
      if (!fb) return;
      fb.dataset.seen = 1;
      const det = m.querySelector('details.ad-rules[open]'); if (det) det.open = false;
      setTimeout(() => fb.scrollIntoView({ behavior: 'smooth', block: 'end' }), 80);
    }).observe(m, { childList: true, subtree: true });
    document.body.append(m);
    onModalClose = onClose;
    void m.offsetWidth; m.classList.add('show');   // 2.2 N10d (C13): udtoningen starter straks og venter ikke på næste billede fra 3D-scenen (kunne tage ~2 sek. på mobil)
    return m;
  }
  // 2.2 fase C: vinduet fjernes straks fra siden (så kode, der leder efter .modal-bg, ikke narres), og en tegnet kopi
  // i et shadow-DOM glider ud på 200 ms. Kopien kan ikke findes med querySelector og kan ikke trykkes på.
  const reducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let ghostSheet = null;
  function ghostOut(m) {
    if (reducedMotion() || !m.classList.contains('show') || !document.body.attachShadow || !window.CSSStyleSheet) return;
    try {
      if (!ghostSheet) {
        ghostSheet = new CSSStyleSheet();
        ghostSheet.replaceSync([...document.styleSheets].map(s => { try { return [...s.cssRules].map(r => r.cssText).join('\n'); } catch (e) { return ''; } }).join('\n'));
      }
      const host = document.createElement('div'); host.className = 'modal-ghost-host'; host._t = performance.now();
      host.style.cssText = 'position:fixed;inset:0;z-index:59;pointer-events:none';
      const root = host.attachShadow({ mode: 'open' }); root.adoptedStyleSheets = [ghostSheet];
      const c = m.cloneNode(true);
      // 2.2: kopien må aldrig tage imod tryk (ellers sluges første tryk på fanebjælken efter SPRING OVER i 280 ms)
      const noHit = document.createElement('style'); noHit.textContent = '*{pointer-events:none!important}';
      root.append(noHit, c); document.body.append(host);
      // Kopien skal vise præcis det, man så: rulleposition i ALLE rullefelter (ikke kun .modal), skydernes/feltenes
      // aktuelle værdi og indholdet af lærreder (cloneNode tager hverken .value, scrollTop eller tegninger med)
      const src = [m, ...m.querySelectorAll('*')], dst = [c, ...c.querySelectorAll('*')];
      if (src.length === dst.length) src.forEach((s, i) => {
        const d = dst[i];
        if (s.tagName === 'INPUT' || s.tagName === 'SELECT' || s.tagName === 'TEXTAREA') { d.value = s.value; if ('checked' in s) d.checked = s.checked; }
        else if (s.tagName === 'CANVAS' && s.width && s.height) { try { d.getContext('2d').drawImage(s, 0, 0); } catch (e) { /* webgl o.l. */ } }
      });
      if (src.length === dst.length) src.forEach((s, i) => { if (s.scrollTop || s.scrollLeft) { dst[i].scrollTop = s.scrollTop; dst[i].scrollLeft = s.scrollLeft; } });
      void c.offsetWidth; c.classList.remove('show');
      setTimeout(() => host.remove(), 280);
    } catch (e) { /* ingen animation */ }
  }
  function closeModal() {
    const all = $$('.modal-bg'), had = all.length;
    all.forEach(m => { ghostOut(m); m.remove(); });
    if (had && onModalClose) { const f = onModalClose; onModalClose = null; f(); }
  }
  // 2.2 fase C: et ikon flyver fra et punkt på skærmen til en chip (fx flasker på lager), og chippen bumper
  function bumpEl(el) { if (!el) return; el.classList.remove('chip-bump'); void el.offsetWidth; el.classList.add('chip-bump'); }
  function flyTo(from, to, icon, opt = {}) {
    const find = () => typeof to === 'string' ? document.querySelector(to) : to;
    const arrive = () => { bumpEl(find()); if (opt.sound !== false) sound(opt.sound || 'clink'); try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(10); } catch (e) { /* ingen vibration */ } };
    const el = find(), r = el && el.getBoundingClientRect();
    if (!from || !r || !r.width || reducedMotion() || !document.body.animate) { arrive(); return; }
    const dx = r.left + r.width / 2 - from[0], dy = r.top + r.height / 2 - from[1];
    const f = h(`<div class="fly-ic">${icon}</div>`); f.style.left = from[0] + 'px'; f.style.top = from[1] + 'px'; document.body.append(f);
    const a = f.animate([
      { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * 0.1}px), calc(-50% + ${dy * 0.1 - 50}px)) scale(1.35)`, opacity: 1, offset: 0.3 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.6)`, opacity: 0.9 }
    ], { duration: 750, easing: 'ease-in' });
    a.onfinish = () => { f.remove(); arrive(); };
  }
  function floatText(text, x, y, cls = '') {
    const f = h(`<div class="float ${cls}">${text}</div>`);
    f.style.left = x + 'px'; f.style.top = y + 'px';
    document.body.append(f);
    setTimeout(() => f.remove(), / cost/.test(' ' + cls) ? 3500 : 1300);
  }

  // ------------------------------------------------------------------ shell
  let tab = 'learn';
  const views = {};

  function renderTop() {
    regenHearts();
    $('#top').innerHTML = `
      <div class="stat streak ${liveStreak() ? '' : 'off'}" title="Dage i træk">${window.IK ? IK('flamme') : '🔥'} <b>${liveStreak()}</b></div>
      <button class="stat lvl-chip ${window.DA && DA.skillPoints && DA.skillPoints() > 0 ? 'has-pts' : ''}" id="lvlChip" title="Niveau og færdigheder" aria-label="Niveau ${level().n}">${window.IK ? IK('stjerne') : '⭐'} <small class="lv-lbl">niv.</small><b>${level().n}</b>${window.DA && DA.skillPoints && DA.skillPoints() > 0 ? `<i>${DA.skillPoints()}</i>` : ''}</button>
      <div class="stat coins" title="Kobbermønter"><i class="coin-ic"></i> <b id="coinCount">${Math.floor(S.coins).toLocaleString('da-DK')}</b></div>
      <div class="stat hearts" title="Hjerter">${window.IK ? IK('hjerte') : '❤️'} <b>${S.hearts}</b>${S.hearts < MAX_HEARTS ? ' <small id="heartTimer"></small>' : ''}</div>`;
    const lc = $('#lvlChip'); if (lc) lc.onclick = () => window.DA && DA.openSkills && DA.openSkills();
    renderNavBadges();
  }
  const heartLeft = () => Math.max(0, HEART_MS - (Date.now() - S.heartTs));
  setInterval(() => { const el = $('#heartTimer'); if (!el) return; regenHearts(); if (S.hearts >= MAX_HEARTS) { renderTop(); return; } const ms = heartLeft(), m = Math.floor(ms / 60000), sec = Math.floor(ms / 1000) % 60; el.textContent = `+1 om ${m}:${String(sec).padStart(2, '0')}`; }, 1000);
  function bumpCoins() { const c = $('#coinCount'); if (!c) return; c.textContent = Math.floor(S.coins).toLocaleString('da-DK'); c.parentElement.classList.remove('bump'); void c.offsetWidth; c.parentElement.classList.add('bump'); }

  function renderNavBadges() {
    const due = dueCards().length;
    const ready = window.DA && DA.readyCount ? DA.readyCount() : 0;
    const salesN = window.DA && DA.salesAlerts ? DA.salesAlerts() : 0;
    const set = (tabId, n, cls) => {
      const b = $(`#nav [data-tab="${tabId}"]`); if (!b) return;
      let bd = $('.nbadge', b);
      if (!n) { if (bd) bd.remove(); return; }
      if (!bd) { bd = h(`<span class="nbadge ${cls}"></span>`); b.append(bd); }
      bd.textContent = n > 9 ? '9+' : n;
    };
    set('learn', due, 'purple'); set('build', ready, 'green'); set('sales', salesN, 'orange');
  }

  function go(t) {
    if ((t === 'build' && !buildOpen()) || (t === 'sales' && !starterDone())) return lockedView(t);
    tab = t;
    if (['learn', 'build', 'sales', 'profile'].includes(t)) S.lastTab = t;   // 2.2 FX2: genindlæsning åbner den sidste fane
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    renderTop();
    const v = $('#view');
    v.className = 'view view-' + t;
    if (t === 'learn') renderLearn(v);
    else if (t === 'profile') renderProfile(v);
    else if (views[t]) views[t](v);
    window.scrollTo(0, 0);
  }
  $('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); });
  function lockedView(t) {
    tab = t;
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    renderTop();
    const GATE = t === 'build' ? buildGate() : STARTER, v = $('#view'), n = GATE.filter(isDone).length;
    v.className = 'view view-locked';
    v.innerHTML = `<div class="locked-card">${mascot('happy')}<h2>🔒 ${t === 'build' ? 'Destilleriet' : 'Salget'} åbner snart</h2>
      <p>${GATE.length === 1 ? `Tag den første lektion i <b>Din første øl</b>. Så kan du bygge dit eget bryghus.` : `Tag de ${GATE.length} første lektioner i <b>Din første øl</b>. Så kender du hele processen fra korn til flaske og kan brygge og sælge din første øl.`}</p>
      <div class="lk-steps">${GATE.map(id => `<div class="lk ${isDone(id) ? 'done' : ''}">${isDone(id) ? '✅' : '⬜'} ${lessonById[id] ? lessonById[id].title : id}</div>`).join('')}</div>
      <div class="xpbar"><div style="width:${n / GATE.length * 100}%"></div></div><small class="muted">${n}/${GATE.length} ${GATE.length === 1 ? 'lektion' : 'lektioner'}</small>
      <button class="btn green wide" id="lkGo">GÅ TIL LEKTIONERNE</button></div>`;
    $('#lkGo', v).onclick = () => go('learn');
  }

  // ------------------------------------------------------------------ learn

  function renderLearn(v) {
    const cur = currentIdx();
    const nDone = doneLessons().length;
    const d = daily();
    const due = dueCards().length;
    const introduced = Object.keys(S.srs).filter(cardActive).length;
    const next = nextDueIn();
    const hello = tidligByg() && nDone === 0
      ? 'Hej, jeg er <b>Kobbi</b>! Jeg lærer dig at brygge. Tag den første lektion om din første øl. Så åbner dit eget destilleri, og du kan bygge dit bryghus. Tryk på den første lektion.'
      : tidligByg() && !starterDone() && cur < LESSONS.length ? `Dit destilleri er åbent! Næste lektion: <b>${LESSONS[cur].title}</b>. Den låser nye maskiner op til bryghuset.`
      : nDone === 0
      ? 'Hej, jeg er <b>Kobbi</b>! Jeg lærer dig at brygge. Tag de 3 første lektioner om din første øl. Så åbner dit eget destilleri, og du kan brygge og sælge øllen. Tryk på den første lektion.'
      : !starterDone() ? `Godt gået! ${STARTER.filter(isDone).length}/3 lektioner. Når du har taget <b>${lessonById[STARTER.find(id => !isDone(id))].title}</b>${STARTER.filter(id => !isDone(id)).length > 1 ? ' og den næste' : ''}, åbner dit destilleri.`
      : cur >= LESSONS.length ? (n => n ? `Du har gennemført alle de faste lektioner! ${n} ekstra ${n === 1 ? 'lektion venter' : 'lektioner venter'}, hvis du vil vide mere. 🎓` : 'Du har gennemført alle lektioner! Hold hukommelsen frisk, og byg dit destilleri færdigt. 🎓')(LESSONS.filter(l => l.opt && !isDone(l.id)).length)   // 2.2 N10e (C9): ekstra lektioner tæller med på profilen
        : `Næste lektion: <b>${LESSONS[cur].title}</b>. Den giver mønter til destilleriet.`;
    v.innerHTML = `
      <div class="hello">${mascot('happy')}<div class="bubble-txt">${hello}${nDone && cur < LESSONS.length ? '<button class="btn small green cont-btn" id="contLesson">FORTSÆT ▸</button>' : ''}</div></div>
      <div class="learn-cards">
        <div class="daily-card">
          <div class="ring" style="--p:${Math.min(100, d.xp / DAILY_GOAL * 100)}"><span>${d.done ? '✓' : '🎯'}</span></div>
          <div class="dc-body"><b>Dagens mål</b><small>${Math.min(d.xp, DAILY_GOAL)} / ${DAILY_GOAL} XP${d.done ? ' · Nået! 🎉' : ''}</small></div>
        </div>
        <div class="review-card ${due ? 'due' : ''}">
          <div class="rc-icon">🧠</div>
          <div class="dc-body"><b>Genopfriskning</b><small>${due ? `${due} kort er klar · giver <strong>+${Math.round(Math.min(FRESH_CAP, freshPct() + Math.min(due, REVIEW_N) * FRESH_PER) * 100)} %</strong> på salgspriser i ${FRESH_TID / 60000} min. og <span style="white-space:nowrap">${2 + Math.min(due, REVIEW_N) * REVIEW_COIN * level().n} <i class=coin-ic></i></span>` : freshPct() ? `🧠 Frisk viden +${Math.round(freshPct() * 100)} % (${freshMin()} min. tilbage)` : introduced ? `Ingen kort skal øves nu · næste om ${fmtDur(next || 0)}` : 'Kort dukker op efter din første lektion'}</small>
          <div class="memline"><div style="width:${memoryScore()}%"></div></div><small>Indlært: ${memoryScore()} %</small></div>
          <button class="btn ${due ? 'purple' : 'ghost'} small" id="reviewBtn" ${introduced ? '' : 'disabled'}>${due ? 'START' : 'ØV'}</button>
        </div>
      </div>`;
    $('#reviewBtn', v).onclick = () => startReview();
    UNITS.forEach((u, ui) => {
      const dn = u.lessons.filter(l => isDone(l.id)).length;
      const sec = h(`<section class="unit" style="--c:${u.color};--cd:${u.dark}">
        <div class="unit-head"><div><small>FORLØB ${ui + 1} · ${dn}/${u.lessons.length}</small><h2>${u.title}</h2><p>${u.desc}</p></div><div class="unit-icon">${u.icon}</div></div>
        <div class="path"></div></section>`);
      // Lektionerne vises som bryggeriets udstyr, forbundet af et rør i procesrækkefølge (slangegang: → så ←)
      const path = $('.path', sec), ls = u.lessons.map(l0 => lessonById[l0.id]);
      const cell = l => {
        const state = isDone(l.id) ? 'done' : l.idx === cur ? 'current' : isUnlocked(l.idx) ? 'open' : 'locked';
        const unlocks = EQ.filter(e => e.req === l.id && !e.decor).map(e => e.icon).concat((window.SECTIONS || []).filter(s => s.req === l.id).map(s => s.icon));
        const art = window.NODE_ART && window.NODE_ART[l.id] ? window.NODE_ART[l.id] : `<span class="stn-emoji">${l.icon}</span>`;
        return `<button class="stn ${state} ${l.opt ? 'opt' : ''}" data-l="${l.id}" aria-label="${l.title}">
          ${state === 'current' ? '<span class="stn-start">START</span>' : ''}
          <span class="stn-art">${art}</span>
          <span class="stn-badge">${state === 'done' ? '✓' : state === 'locked' ? '🔒' : l.li + 1}</span>
          <b class="stn-t">${l.title}</b>${unlocks.length && state !== 'done' ? `<small class="stn-unl">${unlocks.join('')}</small>` : ''}</button>`;
      };
      let rows = '';
      for (let i = 0; i < ls.length; i += 2) {
        const pair = ls.slice(i, i + 2), rev = (i / 2) % 2 === 1;
        rows += `<div class="stn-row ${rev ? 'rev' : ''} ${pair.length === 1 ? 'single' : ''}">${cell(pair[0])}${pair[1] ? `<i class="pipe-h"></i>${cell(pair[1])}` : ''}</div>`;
        if (i + 2 < ls.length) rows += `<div class="pipe-v ${rev ? 'left' : 'right'}"><i></i></div>`;
      }
      path.className = 'path floor'; path.innerHTML = rows;
      $$('.stn', path).forEach(b => b.onclick = () => openLessonSheet(lessonById[b.dataset.l]));
      // Fortsæt: hop ned til den næste lektion på stien og åbn den
      // 2.2 N10e (B4): lektionen åbnes straks og kun én gang. Før åbnede den efter 350 ms (to gange), mens siden rullede, så et ekstra tryk ramte en gammel lektion
      const cont = $('#contLesson', v); if (cont) cont.onclick = () => { const c = $('.stn.current', v); if (c) c.scrollIntoView({ block: 'center' }); openLessonSheet(LESSONS[cur]); };
      v.append(sec);
    });
    const node = $('.stn.current', v);
    if (node && !(tidligByg() && !S.introSeen)) setTimeout(() => node.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);   // H1: introen må ikke tone ind over en rullet side
  }

  function openLessonSheet(l, o) {
    if (!(o && o.mission ? isUnlockedMission(l.idx) : isUnlocked(l.idx))) { toast('🔒 Gennemfør den forrige lektion først'); return; }
    const again = isDone(l.id);
    const q = l.ex.filter(e => e.type !== 'info').length;
    const decoN = EQ.filter(e => e.req === l.id && e.decor).length;
    const unlocks = EQ.filter(e => e.req === l.id && !e.decor).map(e => e.icon + ' ' + e.name).concat((window.SECTIONS || []).filter(s => s.req === l.id).map(s => s.icon + ' ' + s.name + ' (ny bygning)')).concat(decoN ? [`🌳 ${decoN} ting til pynt`] : []);
    const m = modal(`<button class="st-x" data-sheet-x aria-label="Luk">✕</button>
      <div class="sheet-head" style="--c:${l.unit.color}"><span class="big-icon ${window.NODE_ART && window.NODE_ART[l.id] ? 'art' : ''}">${window.NODE_ART && window.NODE_ART[l.id] ? window.NODE_ART[l.id] : l.icon}</span><div><small>${l.unit.title}</small><h3>${l.title}</h3></div></div>
      ${(() => { const f = l.ex.find(e => e.type === 'info' && e.illo && window.ILLOS && window.ILLOS[e.illo]); return f ? `<div class="illo sheet-illo">${window.ILLOS[f.illo]}</div>` : ''; })()}
      <p class="muted">${q} opgaver · ${again ? 'Øv igen for XP og +2 <i class=coin-ic></i>' : 'Belønning: XP og op til 12 <i class=coin-ic></i>'}</p>
      ${unlocks.length ? `<p class="unlock-note">🔓 Låser op for: ${unlocks.join(', ')}</p>` : ''}
      <button class="btn green wide" id="goLesson">${again ? 'ØV IGEN' : 'START LEKTION'}</button>${S.testSkip && !again ? '<button class="btn ghost wide" id="skipLesson">⏩ SPRING OVER (TESTSPIL)</button>' : ''}`);
    $('#goLesson', m).onclick = () => { closeModal(); startLesson(l, o); };
    $('[data-sheet-x]', m).onclick = () => closeModal();   // 2.2 FX7 (F22-SLUT C1): arket kan lukkes med ✕
    const sk = $('#skipLesson', m); if (sk) sk.onclick = () => { closeModal(); testDone(l.id); toast(`⏩ Sprang over: ${l.title}`); go(starterDone() || (o && o.sheet && tab !== 'learn') ? tab : 'learn'); };
  }

  // ------------------------------------------------------------------ session engine
  let L = null;

  function startLesson(l, o) {
    regenHearts();
    if (S.hearts <= 0) return outOfHearts();
    const ex = l.ex.map((e, i) => Object.assign({ _card: CARDS[l._ids[i]] ? l._ids[i] : null, _ctx: ctxOf(l, i) }, e));
    // To gamle kort fra tidligere lektioner til sidst (forfaldne først, ellers de svageste), så man husker på tværs
    const old0 = Object.keys(S.srs).filter(id => cardActive(id) && CARDS[id].lesson && CARDS[id].lesson !== l.id && CARDS[id].ex.type !== 'info');
    // F7 (LR): blandet først, så lige gode kort ikke altid er lektion 1's; forfaldne og svageste først, højst ét kort pr. lektion
    // 2.2 GO: kun forfaldne kort eller kort, der ikke er vist i dag (et kort, man lige har haft, må ikke komme igen samme dag)
    const dueSet = new Set(dueCards()), d0 = dayStart();
    const seenL = {}, old = shuffle(old0.filter(id => dueSet.has(id) || !(S.srs[id].t >= d0))).sort((a, b) => dueSet.has(b) - dueSet.has(a) || S.srs[a].b - S.srs[b].b)
      .filter(id => !seenL[CARDS[id].lesson] && (seenL[CARDS[id].lesson] = true)).slice(0, 2);
    old.forEach(id => ex.push(Object.assign({ _card: id, _old: true, _src: CARDS[id].src, _ctx: CARDS[id].ctx }, CARDS[id].ex)));
    startSession({ lesson: l, ex, review: false, sheet: !!(o && o.sheet) && tab !== 'learn' });
  }

  function startReview(onlyIds) {
    let ids = onlyIds || dueCards().slice(0, REVIEW_N);
    let label = 'Genopfriskning';
    if (!ids.length) {
      ids = shuffle(Object.keys(S.srs).filter(cardActive)).sort((a, b) => S.srs[a].b - S.srs[b].b).slice(0, 6);   // F7 (LR): tilfældig blandt lige svage
      label = 'Øv de svageste kort';
    }
    if (!ids.length) { toast('Gennemfør en lektion først'); return; }
    closeModal();
    startSession({ lesson: null, ex: shuffle(ids).map(id => Object.assign({ _card: id, _src: CARDS[id].src, _ctx: CARDS[id].ctx }, CARDS[id].ex)), review: true, label });
  }

  function startSession({ lesson, ex, review, label, sheet }) {
    L = {
      lesson, review, label, sheet,
      queue: ex.map((e, i) => Object.assign({ _k: i }, e)),
      pos: 0, total: ex.filter(e => e.type !== 'info').length,
      solved: new Set(), closed: new Set(), wrong: new Set(), helped: new Set(), mistakes: 0, combo: 0, maxCombo: 0, bonus: 0, cur: null, mode: 'check', dead: false,
      dueN: review ? (d => ex.filter(e => e._card && d.has(e._card)).length)(new Set(dueCards())) : 0
    };
    const scr = h(`<div id="lesson" class="lesson">
      <div class="lesson-top"><button class="x" aria-label="Luk">✕</button><div class="progress"><div class="bar"></div></div>
      <div class="lhearts">${review ? '🧠' : `❤️ <b>${S.hearts}</b>`}</div></div>
      <div class="ex-area"></div>
      <div class="lesson-foot"><div class="fb"></div><button class="btn green wide" id="mainBtn">TJEK</button></div>
    </div>`);
    // 2.2 UI2 (ejeren 23/11): fra en mission åbner lektionen som et ark oven på destilleriet; spilleren bliver i fanen og vender tilbage dertil
    if (sheet) { scr.classList.add('lesson-sheet'); scr.setAttribute('role', 'dialog'); scr.setAttribute('aria-modal', 'true'); document.body.append(h('<div class="lesson-dim" aria-hidden="true"></div>')); }
    document.body.append(scr);
    document.body.classList.add(sheet ? 'in-lesson-sheet' : 'in-lesson');
    $('.x', scr).onclick = () => {
      const m = modal(`${mascot('sad')}<h3>Vil du stoppe?</h3><p class="muted">Du mister fremskridtet i denne ${review ? 'genopfriskning' : 'lektion'}.</p>
        <button class="btn green wide" id="stay">FORTSÆT</button><button class="btn ghost wide" id="quit">STOP</button>`);
      $('#stay', m).onclick = closeModal;
      $('#quit', m).onclick = () => { closeModal(); endSession(); };
    };
    $('#mainBtn', scr).onclick = mainAction;
    showExercise();
  }

  function endSession(goTo) {
    if (L) L.dead = true;
    L = null;
    const s = $('#lesson'); if (s) s.remove();
    $$('.lesson-dim').forEach(x => x.remove());
    document.body.classList.remove('in-lesson', 'in-lesson-sheet');
    go(goTo || tab);
  }

  function setProgress() {
    // 2.2 FX5: står du ved et spørgsmål, tæller det halvt med, så linjen ikke står på 0 ved første spørgsmål
    const d = L.solved.size + L.closed.size, ex = L.queue[L.pos], cur = ex && ex.type !== 'info' && !L.solved.has(ex._k) && !L.closed.has(ex._k) ? 0.5 : 0;
    $('#lesson .bar').style.width = Math.max(4, Math.min(100, (d + cur) / Math.max(1, L.total) * 100)) + '%';
    if (!L.review) $('#lesson .lhearts b').textContent = S.hearts;
    $('#lesson .progress').classList.toggle('hot', L.combo >= 3);
  }
  function setBtn(text, enabled, cls = 'green') {
    const b = $('#mainBtn');
    b.textContent = text; b.disabled = !enabled; b.className = `btn ${cls} wide`; b.style.display = '';
  }

  function showExercise() {
    const ex = L.queue[L.pos];
    const area = $('#lesson .ex-area');
    const fb = $('#lesson .fb');
    fb.className = 'fb'; fb.innerHTML = '';
    area.innerHTML = ''; area.scrollTop = 0;
    area.classList.remove('slide'); void area.offsetWidth; area.classList.add('slide');
    setProgress();
    const render = { info: rInfo, mc: rMC, tf: rTF, multi: rMulti, order: rOrder, pairs: rPairs, slider: rSlider, cut: rCut }[ex.type];
    L.cur = render(ex, area);
    if ((L.review || ex._old) && ex._src) area.insertAdjacentHTML('afterbegin', `<div class="src-tag">🧠 ${ex._old ? 'Fra tidligere' : 'Fra'}: ${ex._src}</div>`);
    // I genopfriskningen koster hjælp noget: kortet rykker ikke op
    const recall = L.review || ex._old;
    if (ex.type !== 'info' && ex._ctx) { area.insertAdjacentHTML('afterbegin', `<button class="help-btn">💡 Hjælp${recall ? ' <small>(kortet rykker ikke op)</small>' : ''}</button>`); $('.help-btn', area).onclick = () => { if (recall) L.helped.add(ex._k); showHelp(ex._ctx); }; }
    if (ex.type === 'info') { L.mode = 'info'; setBtn('FORTSÆT', true); }
    else { L.mode = 'check'; setBtn('TJEK', false); }
    if (ex.type === 'cut' || ex.type === 'pairs') $('#mainBtn').style.display = 'none';
  }
  function ready(on) { if (L && L.mode === 'check') setBtn('TJEK', on); }
  function mainAction() { if (!L) return; if (L.mode === 'info' || L.mode === 'continue') return next(); if (L.mode === 'check') return check(); }

  function check(forced) {
    const ex = L.queue[L.pos];
    const ok = forced !== undefined ? forced : L.cur.check();
    L.cur.lock && L.cur.lock(ok);
    S.answered++;
    const firstAttempt = !L.wrong.has(ex._k) && !L.solved.has(ex._k);
    if ((L.review || ex._old) && ex._card && firstAttempt) srsAnswer(ex._card, ok, L.helped.has(ex._k));
    const fb = $('#lesson .fb');
    const why = L.cur.why ? L.cur.why() : ex.why;
    if (ok) {
      S.correct++; L.solved.add(ex._k); L.combo++; L.maxCombo = Math.max(L.maxCombo, L.combo);
      if (L.combo >= 3) L.bonus += 2;
      sound(L.combo >= 3 && L.combo % 3 === 0 ? 'combo' : 'ok');
      const title = L.combo >= 3 ? `🔥 ${L.combo} i træk! <span class="bonus">+2 XP</span>` : `✅ ${PRAISE[Math.floor(Math.random() * PRAISE.length)]}`;
      fb.className = 'fb show ok';
      fb.innerHTML = `<div class="fb-mascot">${mascot(L.combo >= 3 ? 'wow' : 'happy')}</div><div class="fb-body"><div class="fb-title">${title}</div>${why ? `<div class="fb-why">${why}</div>` : ''}</div>`;
      setBtn('FORTSÆT', true, 'green');
    } else {
      L.mistakes++; L.combo = 0; L.wrong.add(ex._k);
      // Første forsøg på et spørgsmål koster ikke et hjerte (man lærer svaret). Fejler man igen, koster det.
      const costs = !L.review && !firstAttempt;
      if (costs) loseHeart();
      sound('bad');
      // 2.2 GO: samme spørgsmål højst 2 gange i én lektion. Andet forkerte svar: vis svaret, og gå videre
      const tries = L.queue.slice(0, L.pos + 1).filter(e => e._k === ex._k).length;
      if (tries < 2) L.queue.push(Object.assign({}, ex)); else L.closed.add(ex._k);
      const sol = L.cur.solution ? L.cur.solution() : '';
      fb.className = 'fb show bad';
      fb.innerHTML = `<div class="fb-mascot">${mascot('dizzy')}</div><div class="fb-body"><div class="fb-title">❌ Ikke helt${L.review ? '' : costs ? ' <small class="heart-cost">−1 ❤️</small>' : ' <small class="heart-free">Første forsøg: intet hjerte tabt</small>'}</div>${sol ? `<div class="fb-sol">Rigtigt svar: <b>${sol}</b></div>` : ''}${why ? `<div class="fb-why">${why}</div>` : ''}<div class="fb-again">${L.closed.has(ex._k) ? 'Kortet kommer igen i genopfriskningen i morgen.' : `Du får spørgsmålet igen senere${L.review ? ', og kortet kommer i genopfriskningen i morgen' : ''}.`}</div></div>`;
      setBtn('FORTSÆT', true, 'red');
    }
    L.mode = 'continue';
    setProgress();
    save();
  }

  function next() {
    if (!L.review && S.hearts <= 0 && L.solved.size + L.closed.size < L.total) { endSession(); outOfHearts(); return; }
    L.pos++;
    if (L.pos >= L.queue.length) return finishSession();
    showExercise();
  }

  function finishSession() {
    const l = L.lesson;
    const acc = Math.round(L.total / (L.total + L.mistakes) * 100);
    let xp, coins, first = false, extra = '';
    if (L.review) {
      // Kun forfaldne kort giver fuld XP og mønter. Ekstra øvelse er godt for hukommelsen, men giver ikke penge.
      const dueN = Math.min(L.dueN, L.total);
      if (!dueN) L.bonus = 0;
      xp = dueN * 10 + (L.total - dueN) + L.bonus; coins = dueN ? 2 + dueN * REVIEW_COIN * level().n : 0;   // ØK 2.2 (ejeren 23/11: genopfriskning skal belønnes godt): før 5 XP/kort og 2 + kort/2 mønter. Nu 10 XP/kort og 4 mønter pr. kort pr. niveau (5 kort: niv. 1 = 22, niv. 4 = 82, niv. 7 = 142)
      const had = S.hearts; gainHeart(); S.reviews++;
      const fr = dueN ? freshAdd(dueN) : 0;   // ØK
      extra = (fr ? `<div class="unlock-box">🧠 <b>Frisk viden: +${fr} % på alle salgspriser</b> de næste ${FRESH_TID / 60000} min., du spiller (+${Math.round(FRESH_PER * 100)} % pr. forfaldent kort, højst +${Math.round(FRESH_CAP * 100)} %). Kortene er heller ikke glemt, så ekspertisen holder.</div>` : '') + (had < MAX_HEARTS ? '<div class="unlock-box">❤️ Du har optjent et hjerte!</div>' : '') + (!dueN ? '<div class="unlock-box">💡 Ekstra øvelse: kortene rykker først op, når de er forfaldne. Mønter får du for de forfaldne kort.</div>' : '');
    } else {
      first = !isDone(l.id);
      xp = first ? L.total * 10 + (L.mistakes === 0 ? 10 : 0) + L.bonus : L.total * 2;   // F8 (BR): en gentaget lektion er øvelse, ikke fuld XP
      coins = first ? 8 + (L.mistakes === 0 ? 4 : 0) : 2;
      const prev = S.done[l.id] || { times: 0, best: 0 };
      S.done[l.id] = { times: prev.times + 1, best: Math.max(prev.best, acc) };
      L.queue.forEach(e => { if (e._card && !e._old) { if (first) srsSet(e._card, L.wrong.has(e._k) ? 1 : 2, nextDay()); else if (!S.srs[e._card]) srsSet(e._card, 2, nextDay()); } });
    }
    S.coins += coins;
    S.bestCombo = Math.max(S.bestCombo, L.maxCombo);
    addXP(xp);
    bumpStreak();
    save();
    const decoN = first ? EQ.filter(e => e.req === l.id && e.decor).length : 0;
    const unlocks = first ? EQ.filter(e => e.req === l.id && !e.decor).map(e => `${e.icon} ${e.name} · ${e.cost} <i class=coin-ic></i>`).concat((window.SECTIONS || []).filter(s => s.req === l.id).map(s => `${s.icon} Ny bygning: ${s.name} · ${s.cost} <i class=coin-ic></i>`)).concat(decoN ? [`🌳 ${decoN} ting til pynt (🔨 Byg → Pynt)`] : []) : [];
    const area = $('#lesson .ex-area');
    $('#lesson .bar').style.width = '100%';
    $('#lesson .fb').className = 'fb';
    area.innerHTML = `<div class="finish">
      ${mascot('happy')}
      <h2>${L.review ? 'Genopfrisket!' : 'Lektion fuldført!'}</h2>
      <p class="muted">${L.review ? `${L.dueN ? 'Kortene kommer igen med længere mellemrum. ' : ''}Hukommelse: ${memoryScore()} %` : l.title}</p>
      <div class="finish-stats">
        <div class="fs xp"><small>XP</small><b>+${xp}</b></div>
        <div class="fs coin"><small>MØNTER</small><b>+${coins}</b></div>
        <div class="fs acc"><small>PRÆCISION</small><b>${acc}%</b></div>
      </div>
      ${L.maxCombo >= 3 && L.bonus ? `<p class="combo-line">🔥 Bedste combo: ${L.maxCombo} i træk (+${L.bonus} XP)</p>` : ''}
      ${unlocks.length ? `<div class="unlock-box">🔓 ${buildOpen() ? 'Nyt i <b>Destilleriet</b>' : `Klar i <b>Destilleriet</b>, når du har taget de ${STARTER.length} første lektioner (${STARTER.filter(isDone).length}/${STARTER.length})`}:<br>${unlocks.join('<br>')}</div>` : ''}
      ${(() => { const seen = new Set(), miss = L.queue.filter(e => L.wrong.has(e._k) && !seen.has(e._k) && seen.add(e._k)); return miss.length ? `<div class="unlock-box practice">🔁 <b>Det skal du øve</b> (kommer igen i genopfriskningen):<ul>${miss.slice(0, 5).map(e => `<li>${e.q}</li>`).join('')}</ul></div>` : ''; })()}
      ${extra}
      ${first && !unlocks.length ? '<div class="unlock-box">💡 Brug dine mønter i Destilleriet</div>' : ''}
    </div>`;
    L.mode = 'done';
    { const x = $('#lesson .x'); if (x) x.style.visibility = 'hidden'; }
    if (first && L.mistakes) area.querySelector('.finish-stats').insertAdjacentHTML('afterend', '<p class="muted small">En fejlfri lektion giver 4 mønter ekstra første gang.</p>');
    const exitLbl = !L.review && first && DA.lessonExit ? DA.lessonExit.label(l.id) : null;   // H1: BYG DIT BRYGHUS / BYG DE NYE MASKINER
    const toBuild = !!exitLbl || (first && starterDone());
    setBtn(exitLbl || (toBuild ? 'GÅ TIL DESTILLERIET' : 'FORTSÆT'), true);
    $('#mainBtn').onclick = () => { $('#mainBtn').onclick = mainAction; endSession(toBuild ? 'build' : null); if (exitLbl) DA.lessonExit.go(l.id); };
    sound('done'); confetti();
  }

  function outOfHearts() {
    regenHearts();
    const canReview = Object.keys(S.srs).length > 0;
    const m = modal(`${mascot('sad')}<h3>Du er løbet tør for hjerter</h3>
      <p class="muted">Du får et nyt hjerte om ca. ${minutesToHeart()} min.${canReview ? ' Eller genopfrisk og tjen et hjerte med det samme.' : ''}</p>
      ${canReview ? '<button class="btn purple wide" id="reviewH">🧠 GENOPFRISK OG FÅ ET HJERTE</button>' : ''}
      <button class="btn blue wide" id="buyH" ${S.coins < HEART_PRICE ? 'disabled' : ''}>FYLD OP FOR ${HEART_PRICE} <i class=coin-ic></i></button>
      <button class="btn ghost wide" id="waitH">VENT (PASS PÅ DESTILLERIET IMENS)</button>`);
    const p = $('#reviewH', m); if (p) p.onclick = () => startReview();
    $('#buyH', m).onclick = () => { S.coins -= HEART_PRICE; S.hearts = MAX_HEARTS; S.heartTs = Date.now(); save(); closeModal(); sound('buy'); toast('❤️ Hjerterne er fyldt op'); go(tab); };
    $('#waitH', m).onclick = () => { closeModal(); go('build'); };
  }

  // ------------------------------------------------------------------ opgavetyper
  const illoHTML = ex => ex && ex.illo && window.ILLOS && window.ILLOS[ex.illo] ? `<div class="illo">${window.ILLOS[ex.illo]}</div>` : '';
  // Hjælp: vis det kort, spørgsmålet bygger på (koster ikke et hjerte)
  function showHelp(ctx) {
    const m = modal(`<div class="help-card">${illoHTML(ctx) || `<div class="info-icon">${ctx.icon || '💡'}</div>`}<h3>${ctx.title}</h3><div class="info-text">${fmt(ctx.text)}</div></div><button class="btn blue wide" id="helpOk">TILBAGE TIL SPØRGSMÅLET</button>`, { cls: 'help' });
    $('#helpOk', m).onclick = closeModal;
  }
  function rInfo(ex, area) {
    area.innerHTML = `<div class="info-card">${illoHTML(ex) || `<div class="info-icon">${ex.icon || '💡'}</div>`}<div class="new-tag">LÆR</div><h2>${ex.title}</h2><div class="info-text">${fmt(ex.text)}</div></div>`;
    return {};
  }

  function choiceUI(box, options, correct, cls, onPick) {
    let sel = null;
    const order = cls === 'tf' ? options.map((_, i) => i) : shuffle(options.map((_, i) => i));
    box.innerHTML = '';
    box.classList.add("opts", cls);
    order.forEach((i, n) => {
      const b = h(`<button class="opt"><span class="k">${n + 1}</span><span>${options[i]}</span></button>`);
      b.dataset.i = i;
      b.onclick = () => { if (b.disabled) return; $$('.opt', box).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); sel = i; onPick && onPick(i); };
      box.append(b);
    });
    return {
      sel: () => sel,
      lock: () => $$('.opt', box).forEach(b => { b.disabled = true; if (+b.dataset.i === correct) b.classList.add('right'); else if (+b.dataset.i === sel) b.classList.add('wrong'); }),
      key: n => { const b = $$('.opt', box)[n]; b && b.click(); }
    };
  }
  function choice(ex, area, options, correct, cls) {
    area.innerHTML = `<div class="q-type">${cls === 'tf' ? 'Sandt eller falsk?' : 'Vælg det rigtige svar'}</div><h2 class="q">${ex.q}</h2><div class="opts"></div>`;
    const ui = choiceUI($('.opts', area), options, correct, cls, () => { if (L.mode === 'check') ready(true); });
    return { check: () => ui.sel() === correct, solution: () => options[correct].replace(/^👍 |^👎 /, ''), lock: ui.lock, key: ui.key };
  }
  const rMC = (ex, area) => choice(ex, area, ex.options, ex.a, 'mc');
  const rTF = (ex, area) => choice(ex, area, ['👍 Sandt', '👎 Falsk'], ex.a ? 0 : 1, 'tf');

  // Vælg flere: fx "Vælg de 2, der ikke hører til" (a er en liste med de rigtige svar)
  function rMulti(ex, area) {
    const need = ex.a.length, order = shuffle(ex.options.map((_, i) => i)), sel = new Set();
    area.innerHTML = `<div class="q-type">Vælg ${need} svar</div><h2 class="q">${ex.q}</h2><div class="opts mc multi"></div>`;
    const box = $('.opts', area);
    order.forEach((i, n) => {
      const b = h(`<button class="opt"><span class="k">${n + 1}</span><span>${ex.options[i]}</span></button>`);
      b.dataset.i = i;
      b.onclick = () => {
        if (b.disabled || L.mode !== 'check') return;
        if (sel.has(i)) sel.delete(i); else { if (sel.size >= need) return; sel.add(i); }
        b.classList.toggle('sel', sel.has(i));
        ready(sel.size === need);
      };
      box.append(b);
    });
    return {
      check: () => sel.size === need && ex.a.every(i => sel.has(i)),
      solution: () => ex.a.map(i => ex.options[i]).join(' og '),
      lock: () => $$('.opt', box).forEach(b => { const i = +b.dataset.i; b.disabled = true; if (ex.a.includes(i)) b.classList.add('right'); else if (sel.has(i)) b.classList.add('wrong'); }),
      key: n => { const b = $$('.opt', box)[n]; b && b.click(); }
    };
  }

  // 2.2 LEKT: rækkefølge som billedkort. Kortene ligger i et gitter, og svaret har nummererede pladser 1..N.
  // Tryk på et kort: det lægges på den første ledige plads. Tryk på et lagt kort: det går tilbage.
  // ex.pics (valgfri) har ét billede (emoji eller SVG-streng) pr. punkt i samme rækkefølge som ex.items.
  function rOrder(ex, area) {
    const n = ex.items.length, pics = ex.pics || [];
    const card = (i, cls) => `<button class="ord-card ${cls}">${pics[i] ? `<span class="ord-pic" aria-hidden="true">${pics[i]}</span>` : ''}<span class="ord-txt">${ex.items[i]}</span></button>`;
    area.innerHTML = `<div class="q-type">Sæt i rækkefølge</div><h2 class="q">${ex.q}</h2>
      <ol class="ord-slots">${ex.items.map((_, i) => `<li class="ord-slot"><span class="ord-num">${i + 1}</span><span class="ord-empty">Tryk på et kort</span></li>`).join('')}</ol>
      <div class="ord-bank${pics.length ? '' : ' no-pics'}"></div>`;
    const slots = $$('.ord-slot', area), bank = $('.ord-bank', area);
    let order = shuffle(ex.items.map((_, i) => i));
    if (order.every((x, i) => x === i)) order = order.reverse();
    const placed = new Array(n).fill(-1);   // placed[plads] = punktets indeks
    const cells = order.map(i => {
      const cell = h(`<div class="ord-cell">${card(i, '')}</div>`);
      $('.ord-card', cell).onclick = () => {
        if (L.mode !== 'check' || placed.includes(i)) return;
        const p = placed.indexOf(-1);
        if (p < 0) return;
        placed[p] = i; draw();
        slots[p].classList.remove('pop'); void slots[p].offsetWidth; slots[p].classList.add('pop');
      };
      bank.append(cell);
      return { i, cell };
    });
    function draw() {
      slots.forEach((s, p) => {
        const i = placed[p], old = $('.ord-card', s);
        if (old) old.replaceWith('');
        s.classList.toggle('filled', i >= 0);
        if (i >= 0) {
          const c = h(card(i, 'in-slot'));
          c.onclick = () => { if (L.mode !== 'check') return; placed[p] = -1; draw(); };
          s.append(c);
        }
      });
      const nx = placed.indexOf(-1);
      slots.forEach((s, p) => s.classList.toggle('next', p === nx));
      cells.forEach(({ i, cell }) => cell.classList.toggle('used', placed.includes(i)));
      ready(nx < 0);
    }
    draw();
    const nRight = () => placed.filter((i, p) => i === p).length;
    return {
      check: () => placed.every((i, p) => i === p),
      solution: () => ex.items.map((t, i) => `${i + 1}. ${t}`).join(' → '),
      why: () => (nRight() === n ? '' : `Du havde <b>${nRight()} af ${n}</b> på rette plads. `) + (ex.why || ''),
      lock: () => {
        $$('.ord-card', area).forEach(b => b.disabled = true);
        bank.classList.add('done');
        slots.forEach((s, p) => {
          s.classList.remove('next');
          const ok = placed[p] === p;
          s.classList.add(ok ? 'right' : 'wrong');
          if (!ok && placed[p] >= 0) s.append(h(`<span class="ord-should">Hører til som nr. ${placed[p] + 1}</span>`));
        });
      },
      key: k => { const c = cells[k]; c && $('.ord-card', c.cell).click(); }
    };
  }

  function rPairs(ex, area) {
    area.innerHTML = `<div class="q-type">Find parrene</div><h2 class="q">${ex.q}</h2><div class="pairs"><div class="col left"></div><div class="col right"></div></div><p class="muted small pair-note">Tryk på et felt til venstre og dets makker til højre.</p>`;
    const left = $('.left', area), right = $('.right', area);
    let selL = null, selR = null, matched = 0, errors = 0;
    const mk = (text, key, side) => {
      const b = h(`<button class="pair">${text}</button>`);
      b.dataset.key = key;
      b.onclick = () => {
        if (b.classList.contains('matched') || L.mode !== 'check') return;
        $$('.pair', side === 'l' ? left : right).forEach(x => x.classList.remove('sel'));
        b.classList.add('sel');
        if (side === 'l') selL = b; else selR = b;
        if (selL && selR) {
          if (selL.dataset.key === selR.dataset.key) {
            [selL, selR].forEach(x => { x.classList.remove('sel'); x.classList.add('matched'); });
            matched++; sound('cut');
            if (matched === ex.pairs.length) setTimeout(() => { if (L && L.mode === 'check') check(errors <= Math.max(1, Math.floor(ex.pairs.length / 3))); }, 350);
          } else {
            errors++;
            const a = selL, c = selR;
            [a, c].forEach(x => { x.classList.remove('sel'); x.classList.add('shake'); });
            setTimeout(() => [a, c].forEach(x => x.classList.remove('shake')), 450);
          }
          selL = selR = null;
        }
      };
      return b;
    };
    shuffle(ex.pairs.map((p, i) => [p[0], i])).forEach(([t, i]) => left.append(mk(t, i, 'l')));
    shuffle(ex.pairs.map((p, i) => [p[1], i])).forEach(([t, i]) => right.append(mk(t, i, 'r')));
    return { check: () => matched === ex.pairs.length, why: () => (errors ? `Alle par fundet med ${errors} fejl undervejs. ` : 'Alle par fundet uden fejl! ') + (ex.why || '') };
  }

  // 2.2 N10a (N1): den blå udfyldning følger knappen på ALLE skydere. --p sættes ud fra værdien, når man trækker,
  // når skyderen tegnes, og når koden selv ændrer værdien. data-rec="19" tegner et lille grønt mærke ved den anbefalede værdi.
  const rangeP = r => {
    const lo = r.min === '' ? 0 : +r.min, hi = r.max === '' ? 100 : +r.max, f = v => hi > lo ? clamp((v - lo) / (hi - lo), 0, 1) : 0;
    r.style.setProperty('--p', (f(+r.value) * 100).toFixed(2) + '%');
    if (r.dataset.rec != null && r.dataset.rec !== '') r.style.setProperty('--r', f(+r.dataset.rec).toFixed(4));
  };
  const rangeAll = root => { if (!root || root.nodeType !== 1) return; if (root.matches('input[type=range]')) rangeP(root); else if (root.firstElementChild) root.querySelectorAll('input[type=range]').forEach(rangeP); };
  document.addEventListener('input', e => { const r = e.target; if (r && r.type === 'range') rangeP(r); }, true);
  try {   // værdier, som koden sætter (r.value = …), opdaterer også udfyldningen
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    Object.defineProperty(HTMLInputElement.prototype, 'value', { configurable: true, enumerable: d.enumerable, get() { return d.get.call(this); }, set(v) { d.set.call(this, v); if (this.type === 'range') rangeP(this); } });
  } catch (e) { /* gammel browser: udfyldningen følger stadig ved træk */ }
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) rangeAll(n); }).observe(document.documentElement, { childList: true, subtree: true });

  // Skyder-komponent, der også bruges i destilleriet.
  function sliderUI(box, o, onChange) {
    const pct = v => (v - o.min) / (o.max - o.min) * 100;
    const visual = o.visual === 'thermo'
      ? `<div class="thermo"><div class="tube"><div class="fill"></div></div><div class="bulb"></div></div>`
      : `<div class="glass"><div class="liquid"></div><div class="glass-shine"></div></div>`;
    box.innerHTML = `<div class="slider-box ${o.compact ? 'compact' : ''}">${visual}<div class="readout"><b class="val"></b><span>${o.unit}</span></div></div>
      <div class="range-row"><button class="step" data-d="-1" aria-label="Mindre">−</button>
      <div class="range-wrap">${o.target ? `<div class="target-zone ${o.showZone ? 'show' : ''}" style="left:${pct(o.target[0])}%;width:${Math.max(1.5, pct(o.target[1]) - pct(o.target[0]))}%"></div>` : ''}
      <input type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${o.start}"></div>
      <button class="step" data-d="1" aria-label="Mere">+</button></div>
      <div class="range-ends"><span>${o.min} ${o.unit}</span><span>Træk, eller brug − og +</span><span>${o.max} ${o.unit}</span></div>`;
    const input = $('input', box), val = $('.val', box);
    let done = null;   // efter TJEK: grønt termometer ved rigtigt svar, rødt ved forkert
    const upd = () => {
      const v = +input.value, p = pct(v);
      val.textContent = o.step < 1 ? num(v, 1) : v;
      input.style.setProperty('--p', p + '%');
      if (o.visual === 'thermo') {
        // 2.2 FX5: farven går fra blå over violet til rød, så den ikke bliver grøn i midten og afslører svaret før TJEK
        const col = done != null ? (done ? '#58a700' : '#e03b3b') : `hsl(${(220 + p / 100 * 140) % 360}, 72%, 52%)`;
        $('.fill', box).style.height = p + '%'; $('.fill', box).style.background = col; $('.bulb', box).style.background = col;
      } else { $('.liquid', box).style.height = Math.max(4, p) + '%'; $('.liquid', box).style.opacity = 0.35 + p / 160; }
    };
    input.addEventListener('input', () => { upd(); onChange && onChange(+input.value); });
    // 2.2 LEKT (C4): o.tap = større trin på − og + (lektionsskydere), så man når målet med få tryk
    $$('.step', box).forEach(b => b.onclick = () => { if (input.disabled) return; input.value = clamp(+input.value + (+b.dataset.d) * (o.tap || o.step), o.min, o.max); upd(); onChange && onChange(+input.value); });
    upd();
    return { value: () => +input.value, set: v => { input.value = clamp(v, o.min, o.max); upd(); onChange && onChange(+input.value); }, lock: ok => { input.disabled = true; $$('.step', box).forEach(b => b.disabled = true); const z = $('.target-zone', box); if (z) z.classList.add('show'); if (typeof ok === 'boolean') { done = ok; upd(); } } };
  }

  function rSlider(ex, area) {
    const [lo, hi] = ex.target;
    area.innerHTML = `<div class="q-type">Indstil værdien</div><h2 class="q">${ex.q}</h2><div class="sl"></div>`;
    // C4: − og + springer ca. 1/12 af skalaen, men aldrig mere end målzonens bredde, så zonen ikke kan springes over
    const tap = ex.step * Math.max(1, Math.min(Math.round((ex.max - ex.min) / ex.step / 12), Math.round((hi - lo) / ex.step) + 1));
    const ui = sliderUI($('.sl', area), Object.assign({}, ex, { tap }), () => ready(true));
    return {
      check: () => ui.value() >= lo && ui.value() <= hi,
      solution: () => lo === hi ? `${lo} ${ex.unit}` : `${num(lo, lo % 1 ? 1 : 0)}-${num(hi, hi % 1 ? 1 : 0)} ${ex.unit}`,
      lock: ui.lock
    };
  }

  // Minispil: lav snittet. Bruges både i lektionen og i destilleriets spirit still.
  function cutGame(box, onDone) {
    const tH = 0.09 + Math.random() * 0.07, tT = 0.48 + Math.random() * 0.12;
    const a0 = 84 + Math.random() * 4, aH = 76 + Math.random() * 4, aT = 60 + Math.random() * 5;
    const abv = t => t < tH ? a0 - (a0 - aH) * (t / tH) : t < tT ? aH - (aH - aT) * ((t - tH) / (tT - tH)) : aT - (aT - 20) * ((t - tT) / (1 - tT));
    const aroma = t => {
      const hd = clamp((tH + 0.03 - t) / 0.06), tl = clamp((t - (tT - 0.03)) / 0.06);
      if (hd > 0.66) return ['😖', 'Kraftig neglelak og opløsningsmiddel'];
      if (hd > 0.2) return ['🤔', 'Svag neglelak. Frugten er på vej'];
      if (tl > 0.66) return ['🤢', 'Olie, vådt pap og kogte grøntsager'];
      if (tl > 0.2) return ['🤔', 'Lidt tung og kornet. Frugten svinder'];
      return ['😍', 'Frugt, pære, blomster og sødme'];
    };
    box.innerHTML = `<div class="cut">
        <div class="cut-brief">
          <b>Sådan laver du snittet</b>
          <ol><li><b>Heads</b> løber først: over 80 % og skarp duft af neglelak.</li>
            <li>Tryk <b>SKIFT TIL HEARTS</b>, når duften bliver frugtig (ca. 75-80 %).</li>
            <li>Tryk <b>SKIFT TIL TAILS</b>, når det bliver tungt og olieret (ca. 60-65 %).</li></ol>
          <small>Hold øje med duften og procenten. Du kan fortryde et skifte i det første sekund.</small>
          <button class="btn green wide cut-ready">KLAR</button>
        </div>
        <div class="cut-top">
          <div class="cut-gauge"><small>ALKOHOL</small><b class="abv">– %</b></div>
          <div class="cut-aroma"><span class="face">👃</span><div><small>DUFT</small><b class="aroma-t">Tryk KLAR</b></div></div>
        </div>
        <div class="cut-status">Læs vejledningen, og tryk KLAR</div>
        <div class="safe"><div class="stream"></div><div class="jars">
          <div class="jar j0"><div class="lvl"></div><span>Heads</span></div>
          <div class="jar j1"><div class="lvl"></div><span>Hearts</span></div>
          <div class="jar j2"><div class="lvl"></div><span>Tails</span></div></div></div>
        <div class="timeline"><div class="tl-fill"></div></div>
        <button class="btn orange wide cut-btn" style="display:none">✂️ SKIFT TIL HEARTS</button>
        <button class="btn ghost small cut-undo" style="display:none">↩ FORTRYD</button>
        <div class="cut-help">Point for <b>kvalitet</b> (ingen heads eller tails i hearts) og <b>udbytte</b> (så meget hearts som muligt).</div>
      </div>`;
    const DUR = 25000;
    const btn = $('.cut-btn', box), undo = $('.cut-undo', box), status = $('.cut-status', box), abvEl = $('.abv', box), aromaEl = $('.aroma-t', box), face = $('.face', box);
    const lv = [0, 0, 0];
    let stage = -1, t = 0, last = 0, t1 = null, t2 = null, dead = false, undoUntil = 0, prev = null;
    const alive = () => !dead && document.body.contains(box);
    const STATUS = ['Nu: HEADS · tryk "Skift til hearts", når duften bliver frugtig', 'Nu: HEARTS · tryk "Skift til tails", når det bliver tungt og olieret', 'Nu: TAILS · samles op til næste destillation'];
    function frame(nowT) {
      if (!alive()) return;
      const dt = Math.min(0.05, (nowT - last) / DUR) * (stage === 2 ? 2 : 1);
      last = nowT;
      t = Math.min(1, t + dt);
      const [f, txt] = aroma(t);
      abvEl.textContent = num(abv(t), 1) + ' %';
      aromaEl.textContent = txt; face.textContent = f;
      $('.tl-fill', box).style.width = t * 100 + '%';
      lv[stage] += dt * 170;
      $$('.jar .lvl', box).forEach((el, i) => el.style.height = Math.min(92, lv[i]) + '%');
      $('.stream', box).style.background = t < tH ? '#e7e19a' : t < tT ? '#cfefff' : '#c9b37a';
      if (undoUntil && performance.now() > undoUntil) { undoUntil = 0; undo.style.display = 'none'; }
      if (t < 1) requestAnimationFrame(frame); else finish();
    }
    function finish() {
      dead = true;
      btn.style.display = 'none'; undo.style.display = 'none'; status.textContent = 'Færdig';
      const c1 = t1 === null ? 1 : t1, c2 = t2 === null ? 1 : t2;
      const quality = Math.round(clamp(100 - 700 * Math.max(0, tH - c1) - 450 * Math.max(0, c2 - tT), 0, 100));
      const yld = Math.round(clamp((Math.min(c2, tT) - Math.max(c1, tH)) / (tT - tH)) * 100);
      const score = t1 === null ? 0 : Math.round(0.65 * quality + 0.35 * yld);
      const st = score >= 90 ? 3 : score >= 75 ? 2 : score >= 60 ? 1 : 0;
      S.cutBest = Math.max(S.cutBest || 0, score);
      const r = x => x === null ? 'intet snit' : num(abv(x), 1) + ' %';
      const text = `Kvalitet <b>${quality}</b>/100 · Udbytte <b>${yld} %</b><br>Du skar ved ${r(t1)} og ${r(t2)}. På dette anlæg startede hearts ved ${num(aH, 1)} % og tails ved ${num(aT, 1)} %.`;
      const mk = (x, cls, lbl) => x === null ? '' : `<i class="${cls}" style="left:${x * 100}%"><span>${lbl}</span></i>`;
      $('.cut', box).insertAdjacentHTML('beforeend', `<div class="cut-result"><div class="cr-stars">${stars(st)}</div><b>${score} point</b>
        <div class="cr-graph"><div class="g-h" style="width:${tH * 100}%"></div><div class="g-m" style="left:${tH * 100}%;width:${(tT - tH) * 100}%"></div><div class="g-t" style="left:${tT * 100}%;right:0"></div>${mk(t1, 'g-cut', 'dit skift')}${mk(t2, 'g-cut', 'dit skift')}</div>
        <small class="cr-legend"><span class="lh">heads</span> <span class="lm">hearts</span> <span class="lt">tails</span> · stregerne er dine skift</small>
        <div class="cr-bars"><div><small>Kvalitet</small><div class="crb"><i style="width:${quality}%"></i></div></div><div><small>Udbytte</small><div class="crb"><i style="width:${yld}%"></i></div></div></div></div>`);
      save();
      onDone({ pass: st > 0, score, quality, yld, stars: st, text, s1: clamp(72 + (abv(t1 === null ? 1 : t1) - aH), 68, 78), s2: clamp(63 + (abv(t2 === null ? 1 : t2) - aT), 55, 70) });
    }
    // KLAR → nedtælling 3-2-1 → destillationen starter
    $('.cut-ready', box).onclick = () => {
      $('.cut-brief', box).remove();
      let n = 3; status.textContent = 'Destillationen starter om 3 …'; abvEl.textContent = '3';
      const tick = setInterval(() => {
        if (!document.body.contains(box)) { clearInterval(tick); return; }
        n--;
        if (n > 0) { abvEl.textContent = String(n); status.textContent = `Destillationen starter om ${n} …`; return; }
        clearInterval(tick);
        stage = 0; last = performance.now(); status.textContent = STATUS[0]; btn.style.display = ''; requestAnimationFrame(frame);
      }, 800);
    };
    btn.onclick = () => {
      if (stage === 0) { prev = { stage, t1, t2 }; stage = 1; t1 = t; sound('cut'); btn.textContent = '✂️ SKIFT TIL TAILS'; }
      else if (stage === 1) { prev = { stage, t1, t2 }; stage = 2; t2 = t; sound('cut'); btn.textContent = 'Samler tails …'; btn.disabled = true; }
      else return;
      status.textContent = STATUS[stage];
      undoUntil = performance.now() + 1000; undo.style.display = '';
    };
    undo.onclick = () => {
      if (!prev || !undoUntil) return;
      stage = prev.stage; t1 = prev.t1; t2 = prev.t2; prev = null; undoUntil = 0; undo.style.display = 'none';
      btn.disabled = false; btn.textContent = stage === 0 ? '✂️ SKIFT TIL HEARTS' : '✂️ SKIFT TIL TAILS'; status.textContent = STATUS[stage];
    };
  }

  function rCut(ex, area) {
    area.innerHTML = `<div class="q-type">Minispil</div><h2 class="q">${ex.q}</h2><div class="cutbox"></div>`;
    let result = null;
    cutGame($('.cutbox', area), r => { result = r; if (L && L.mode === 'check') check(r.pass); });
    return { solution: () => '1-3 stjerner (60+ point)', why: () => result ? result.text + '<br>Heads og tails destilleres igen med næste portion.' : '' };
  }

  document.addEventListener('keydown', e => {
    if (!L || $('.modal-bg')) return;
    if (e.key === 'Enter') { const b = $('#mainBtn'); if (b && !b.disabled && b.style.display !== 'none') b.click(); }
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= 9 && L.cur && L.cur.key && L.mode === 'check') L.cur.key(n - 1);
  });

  // ------------------------------------------------------------------ backup: download, indlæs og gendan
  const lvlOf = xp => { let n = 1; while (xp >= xpFor(n + 1)) n++; return n; };
  const agoText = t => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `${s} sek. siden` : s < 3600 ? `${Math.round(s / 60)} min. siden` : new Date(t).toLocaleString('da-DK'); };
  function replaceSave(state) { noSave = true; localStorage.setItem(KEY, JSON.stringify(state)); location.reload(); }
  function exportBackup() {
    save();
    const blob = new Blob([JSON.stringify({ app: 'destilleri-akademiet', v: 1, t: new Date().toISOString(), s: S })], { type: 'application/json' });
    const name = ((S.gm && S.gm.brand && S.gm.brand.name) || 'destilleri').toLowerCase().replace(/[^a-z0-9æøå]+/g, '-').replace(/^-|-$/g, '') || 'destilleri';
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}-backup-${dayStr(new Date())}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('⬇️ Backup er hentet. Gem filen et sikkert sted.');
  }
  function confirmReplace(title, st, when) {
    const m = modal(`${mascot('wow')}<h3>${title}</h3><p class="muted">Fra ${when}: niveau ${lvlOf(st.xp || 0)}, ${Object.keys(st.done || {}).length} lektioner og ${Math.floor(st.coins || 0)} <i class=coin-ic></i>.<br><b>Dit nuværende spil bliver erstattet.</b> Hent evt. en backup af det først.</p>
      <button class="btn green wide" id="yesRep">INDLÆS</button><button class="btn ghost wide" id="noRep">ANNULLER</button>`);
    $('#yesRep', m).onclick = () => replaceSave(st);
    $('#noRep', m).onclick = closeModal;
  }
  function importBackup(file) {
    const r = new FileReader();
    r.onload = () => {
      let d = null; try { d = JSON.parse(r.result); } catch (e) { /* ugyldig */ }
      const st = d && d.s;
      if (!st || typeof st !== 'object' || !('xp' in st) || !('done' in st)) { toast('⚠️ Filen er ikke en backup fra Destilleri-akademiet'); return; }
      confirmReplace('Indlæs backup?', st, d.t ? new Date(d.t).toLocaleString('da-DK') : 'en ukendt dato');
    };
    r.readAsText(file);
  }
  // 2.2 N10a: gamle sikkerhedskopier (-auto) fra andre testspil fylder browserens lager op
  const oldAutos = () => { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('destilleri-akademi-') && k.endsWith('-auto') && k !== AUTO_KEY) out.push(k); } } catch (e) { /* intet lager */ } return out; };
  function clearOldAutos(v) {
    const ks = oldAutos(); if (!ks.length) return;
    const m = modal(`${mascot('wow')}<h3>Slet gamle testspil?</h3><p class="muted">${ks.length} ${ks.length === 1 ? 'gammel sikkerhedskopi' : 'gamle sikkerhedskopier'} fra andre testspil fylder i browseren. Dit nuværende spil bliver ikke slettet.</p>
      <button class="btn red wide" id="yesOld">SLET ${ks.length}</button><button class="btn ghost wide" id="noOld">ANNULLER</button>`);
    $('#yesOld', m).onclick = () => { ks.forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* intet lager */ } }); storeFull = false; save.warned = false; save(); closeModal(); toast(`🧹 ${ks.length} gamle sikkerhedskopier er slettet`); renderProfile(v); };
    $('#noOld', m).onclick = closeModal;
  }
  function autoBackup() { try { const d = JSON.parse(localStorage.getItem(AUTO_KEY) || 'null'); return d && d.s ? d : null; } catch (e) { return null; } }

  // ------------------------------------------------------------------ profil
  function renderProfile(v) {
    const lv = level();
    const nDone = doneLessons().length;
    const acc = S.answered ? Math.round(S.correct / S.answered * 100) : 0;
    const p = lv.to ? (S.xp - lv.from) / (lv.to - lv.from) * 100 : 100;
    const gs = window.DA && DA.gameStats ? DA.gameStats() : {};
    const boxes = [1, 2, 3, 4, 5, 6].map(b => Object.values(S.srs).filter(x => x.b === b).length);
    const maxBox = Math.max(1, ...boxes);
    const allDone = nDone === LESSONS.length;
    v.innerHTML = `
      <div class="profile-head">${mascot('happy')}<div><small>NIVEAU ${lv.n}</small><h2>${lv.title}</h2>
        <div class="xpbar"><div style="width:${p}%"></div></div><small class="muted">${S.xp - lv.from} / ${lv.to - lv.from} XP til niveau ${lv.n + 1}</small>
        <button class="btn small purple" id="skillsBtn" style="margin-top:8px">⭐ FÆRDIGHEDER${window.DA && DA.skillPoints && DA.skillPoints() ? ` (${DA.skillPoints()} point)` : ''}</button> <button class="btn small ghost" id="brandBtn" style="margin-top:8px">🏷️ DIT BRAND</button></div></div>
      ${allDone ? `<div class="diploma"><div class="dip-seal">🎓</div><small>DIPLOM</small><h3>Destilleri-akademiet</h3><p>Du har gennemført alle ${LESSONS.length} lektioner om øl, whisky, rom og salg.<br>Næste skridt: praktik på et rigtigt destilleri.</p></div>` : ''}
      <h3 class="sec-title">Læring</h3>
      <div class="stats-grid">
        <div class="sg"><span>🔥</span><b>${liveStreak()}</b><small>dage i træk</small></div>
        <div class="sg"><span>📚</span><b>${nDone}/${LESSONS.length}</b><small>lektioner</small></div>
        <div class="sg"><span>🎯</span><b>${acc}%</b><small>præcision</small></div>
        <div class="sg"><span>🧠</span><b>${memoryScore()}%</b><small>hukommelse</small></div>
        <div class="sg"><span>✂️</span><b>${S.cutBest || 0}</b><small>bedste snit</small></div>
        <div class="sg"><span>💪</span><b>${S.reviews || 0}</b><small>genopfriskninger</small></div>
      </div>
      <div class="boxes"><small class="muted">Hukommelseskort pr. niveau (1 = nyt, 6 = sidder fast)</small>
        <div class="box-row">${boxes.map((n, i) => `<div class="bx"><div class="bxwrap"><div class="bxbar" style="height:${n / maxBox * 100}%"></div></div><small>${i + 1}</small><b>${n}</b></div>`).join('')}</div></div>
      <h3 class="sec-title">Destilleriet</h3>
      <div class="stats-grid">
        <div class="sg"><span>🏭</span><b>${gs.built || 0}</b><small>bygninger og udstyr</small></div>
        <div class="sg"><span>🍾</span><b>${gs.sold || 0}</b><small>flasker solgt</small></div>
        <div class="sg"><span>💰</span><b>${(gs.revenue || 0).toLocaleString('da-DK')}</b><small>omsætning <i class=coin-ic></i></small></div>
        <div class="sg"><span>🛢️</span><b>${gs.casks || 0}</b><small>fade fyldt</small></div>
        <div class="sg"><span>📣</span><b>${gs.campaigns || 0}</b><small>kampagner</small></div>
        <div class="sg"><span>⭐</span><b>${gs.rep || 0}</b><small>omdømme</small></div>
      </div>
      <button class="btn ghost wide" id="introBtn">👋 SE KOBBIS INTRO IGEN</button>
      <h3 class="sec-title">🧑‍🍳 Din brygmester</h3>
      <div class="hero-pick">${[['a', '👨', 'Anders'], ['b', '👩', 'Sofie'], ['c', '🧔', 'Bjørn'], ['d', '👩‍🦱', 'Maja']].map(([k, ic, nm]) => `<button class="hp ${((S.hero || {}).model || 'a') === k ? 'sel' : ''}" data-hero="${k}"><span>${ic}</span><small>${nm}</small></button>`).join('')}</div>
      <label class="muted small">Navn på brygmesteren</label><input class="name-in hero-name" maxlength="20" placeholder="Fx Kim" value="${((S.hero || {}).name || '').replace(/"/g, '')}">
      ${window.DA && DA.hofHTML ? DA.hofHTML() : ''}
      <h3 class="sec-title">Kursusforløb</h3>
      <div class="unit-progress">${UNITS.map(u => { const d = u.lessons.filter(l => isDone(l.id)).length; return `<div class="up"><span>${u.icon} ${u.title}</span><div class="upbar" style="--c:${u.color}"><div style="width:${d / u.lessons.length * 100}%"></div></div><small>${d}/${u.lessons.length}</small></div>`; }).join('')}</div>
      <h3 class="sec-title">💾 Gem og backup</h3>
      <div class="save-box">
        <p class="muted small">Spillet gemmer automatisk hvert 4. sekund og når du lukker appen. <b class="saved-ago">${lastSaved ? `Sidst gemt ${agoText(lastSaved)}.` : ''}</b></p>
        <div class="save-btns"><button class="btn green small" id="saveNow">💾 GEM NU</button><button class="btn blue small" id="expBk">⬇️ HENT BACKUP</button><label class="btn ghost small" for="impBk">⬆️ INDLÆS BACKUP</label><input type="file" id="impBk" accept=".json,application/json" hidden></div>
        <p class="muted small">Dit spil ligger i denne browser. Download en backup en gang imellem, og brug filen, hvis du vil flytte spillet til en anden computer eller telefon.${autoBackup() ? ` Automatisk sikkerhedskopi: ${agoText(autoBackup().t)} <button class="linkbtn" id="restAuto">Gendan den</button>` : ''}</p>
        ${storeFull ? '<p class="warn small">⚠️ Browserens lager er fuldt, så spillet kan ikke gemmes. Slet gamle testspil herunder.</p>' : ''}${oldAutos().length ? `<button class="btn ghost small" id="oldAutos">🧹 SLET GAMLE TESTSPIL (${oldAutos().length})</button>` : ''}
      </div>
      <h3 class="sec-title">Indstillinger</h3>
      <div class="settings">
        <label class="toggle"><input type="checkbox" id="snd" ${S.sound ? 'checked' : ''}> Lydeffekter</label>
        <label class="toggle"><input type="checkbox" id="altidDag" ${S.altidDag ? 'checked' : ''}> Altid dag (ingen døgnrytme)</label>
        <button class="btn ghost small" id="reset">NULSTIL FREMSKRIDT</button>
      </div>
      <div class="disclaimer">⚖️ Appen er til læring. I Danmark må du gerne brygge øl til eget forbrug, men spiritus må kun destilleres af godkendte oplagshavere (virksomheder med tilladelse fra Skattestyrelsen). Tal, tider og priser i spillet er forenklede. Ét spilår varer 6 minutter.</div>`;
    $('#snd', v).onchange = e => { S.sound = e.target.checked; save(); };
    $('#altidDag', v).onchange = e => { S.altidDag = e.target.checked; save(); if (window.Scene3D && Scene3D.dagslys) Scene3D.dagslys(); };   // 2.2 I3
    $('#saveNow', v).onclick = () => { save(); sound('ok'); toast('💾 Gemt!'); const a = $('.saved-ago', v); if (a) a.textContent = 'Sidst gemt lige nu.'; };
    $('#expBk', v).onclick = exportBackup;
    $('#impBk', v).onchange = e => { const f = e.target.files && e.target.files[0]; if (f) importBackup(f); e.target.value = ''; };
    const oa = $('#oldAutos', v); if (oa) oa.onclick = () => clearOldAutos(v);
    const ra = $('#restAuto', v); if (ra) ra.onclick = () => { const d = autoBackup(); if (d) confirmReplace('Gendan sikkerhedskopi?', d.s, new Date(d.t).toLocaleString('da-DK')); };
    const sb = $('#skillsBtn', v); if (sb) sb.onclick = () => DA.openSkills && DA.openSkills();
    const bb = $('#brandBtn', v); if (bb) bb.onclick = () => DA.openBrand && DA.openBrand();
    const ib = $('#introBtn', v); if (ib) ib.onclick = showIntro;
    $$('[data-hero]', v).forEach(b => b.onclick = () => { S.hero = Object.assign({}, S.hero, { model: b.dataset.hero }); save(); sound('ok'); toast('🧑‍🍳 Din brygmester er skiftet'); renderProfile(v); });
    const hn = $('.hero-name', v); if (hn) hn.onchange = () => { S.hero = Object.assign({}, S.hero, { name: hn.value.replace(/[<>&"'`]/g, '').trim().slice(0, 20) }); save(); toast('🧑‍🍳 Navnet er gemt'); };
    $('#reset', v).onclick = () => {
      const m = modal(`${mascot('sad')}<h3>Nulstil alt?</h3><p class="muted">XP, mønter, lektioner, hukommelse og dit destilleri slettes.</p>
        <button class="btn red wide" id="yesReset">NULSTIL</button><button class="btn ghost wide" id="noReset">ANNULLER</button>`);
      $('#yesReset', m).onclick = () => { S = defaults(); save(); closeModal(); if (DA.reset) DA.reset(); go('learn'); };
      $('#noReset', m).onclick = closeModal;
    };
  }

  // til test: gennemfør den åbne lektion (alle svar rigtige, eller med fejl på de første n spørgsmål)
  window.__solve = (wrongFirst = 0) => { let w = wrongFirst, guard = 0; while (L && L.mode !== 'done' && guard++ < 400) { if (L.mode === 'check') { const bad = w > 0 && !L.wrong.has(L.queue[L.pos]._k); if (bad) w--; check(!bad); } else next(); } return L ? L.mode : 'closed'; };
  window.__L = () => L;

  // ------------------------------------------------------------------ fælles API til game.js
  // Testspil: markér en lektion som taget (med rigtige svar), som hvis man havde gennemført den
  function testDone(id) {
    const l = lessonById[id]; if (!l || isDone(id)) return;
    S.done[id] = { times: 1, best: 100 };
    l._ids.forEach(cid => { if (cid && CARDS[cid]) srsSet(cid, 2); });
    S.coins += 12; addXP(l.ex.length * 10); save();
  }
  // Introskærm: Kobbi præsenterer sig og spillet første gang (kan ses igen fra Profil)
  const INTRO = [
    { m: 'happy', t: 'Hej, jeg er Kobbi!', x: 'Jeg er en lille kobberkedel, og jeg skal lære dig at brygge øl og destillere whisky, rom og gin. Helt fra bunden, og med rigtig viden fra branchen.' },
    { m: 'wow', t: 'Lær og byg', x: 'Hver lektion åbner nye maskiner og bygninger i dit eget destilleri. Jo bedre du husker det, du har lært, jo bedre bliver dine produkter.' },
    { m: 'happy', t: 'Driv dit destilleri', x: 'Du brygger, lagrer på fad, sælger, laver marketing og ansætter folk. Kunderne stiller spørgsmål, og myndighederne kommer på kontrolbesøg. Så her tæller det, du ved.' },
    { m: 'wow', t: 'Målet', x: 'Fra et lille bryghus til et destilleri i verdensklasse med fem stjerner. Lad os starte med din første øl!' }
  ];
  function showIntro() {
    let i = 0;
    window.scrollTo(0, 0);   // H1: rul til top først
    const draw = () => {
      const p = INTRO[i];
      const m = modal(`<div class="intro">${mascot(p.m)}<small>${i + 1}/${INTRO.length}</small><h2>${p.t}</h2><p>${p.x}</p>
        <div class="intro-dots">${INTRO.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
        <button class="btn green wide" id="inNext">${i < INTRO.length - 1 ? 'FORTSÆT' : 'LAD OS STARTE'}</button>${i < INTRO.length - 1 ? '<button class="btn ghost wide" id="inSkip">SPRING OVER</button>' : ''}</div>`, { cls: 'intro-modal', locked: true });
      { const bg = m.classList.contains('modal-bg') ? m : m.closest('.modal-bg'); if (bg && tidligByg()) { bg.style.transition = 'none'; bg.classList.add('show'); } }   // H1: introen står straks fast, ingen gennemsigtig fase
      const t0 = performance.now(), early = () => performance.now() - t0 < 400;   // F22-RET (C fund 9): et tryk, der var på vej, før siden kom frem, springer den ikke over
      $('#inNext', m).onclick = () => { if (early()) return; if (i < INTRO.length - 1) { i++; draw(); } else done(); };
      const sk = $('#inSkip', m); if (sk) sk.onclick = () => { if (!early()) done(); };
    };
    const done = () => { S.introSeen = true; save(); closeModal(); go('learn'); };
    draw();
  }
  // Telefonens tilbage-knap (og Escape) lukker vinduet eller lektionen i stedet for hele spillet
  function backKey() {
    const m = $$('.modal-bg').pop();
    if (m) { if (!m.dataset.locked) closeModal(); return true; }
    const x = $('#lesson .x'); if (x) { x.click(); return true; }
    return false;
  }
  let popAt = 0;
  try { history.pushState({ da: 1 }, ''); } catch (e) { /* ingen historik */ }
  window.addEventListener('popstate', () => {
    if (backKey()) { history.pushState({ da: 1 }, ''); return; }
    if (Date.now() - popAt < 2500) { history.back(); return; }
    popAt = Date.now(); history.pushState({ da: 1 }, ''); toast('Tryk tilbage igen for at lukke spillet');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') backKey(); });
  window.DA = {
    lastInput: Date.now(),   // en fane, ingen har rørt, tæller også som inaktiv efter 5 min.
    get S() { return S; }, save, now, $, $$, h, shuffle, clamp, num, stars, fmt, fmtDur, sound, toast, confetti, modal, closeModal, floatText,
    mascot, addXP, level, isDone, starterDone, owns, lessonById, eqById, CARDS, srsAnswer, srsIntro, srsGate, dueEq, dueCards, freshPct, freshMin, FRESH_PER, FRESH_CAP, FRESH_TID, choiceUI, sliderUI, cutGame,
    renderTop, bumpCoins, renderNavBadges, freeY, flyTo, bumpEl, reducedMotion, go, views,
    testDone, lessonsDone: () => `${LESSONS.filter(l => isDone(l.id)).length}/${LESSONS.length}`,
    openLesson: (id, o) => { if (lessonById[id]) openLessonSheet(lessonById[id], o); }, isUnlockedId: (id, mission) => !!lessonById[id] && (mission ? isUnlockedMission : isUnlocked)(lessonById[id].idx), get tab() { return tab; }, get inLesson() { return !!L; },
    start() {
      // 2.2 FX2 (NY2 fund 8): er spilleren allerede i gang i 3D-verdenen, åbner spillet på den sidste fane (gamle gem: DESTILLERI). Nye spillere starter i LÆR
      const t0 = !S.introSeen ? 'learn' : S.lastTab || (buildOpen() ? 'build' : 'learn');
      const t1 = (t0 === 'build' && !buildOpen()) || (t0 === 'sales' && !starterDone()) ? 'learn' : t0;
      // en anden fane end LÆR tegnes først, når alle scripts er indlæst (hurtig.js m.fl. hænger knapper på destilleriet, når det tegnes)
      if (t1 !== 'learn' && document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', () => go(t1), { once: true }); } else go(t1);
      setInterval(() => { if (!L) renderNavBadges(); }, 5000); if (!S.introSeen) setTimeout(showIntro, 300); }
  };
})();
