// v1.5 (fase 4 retterunde: plader F+0,35/K-0,25/M-0,15, hel grød M+1,5, hybrid-røg 72; se Smagsmodel 10f). v1.4 (fase 3 retterunde): se Smagsmodel.md 10e (sur gæring mildere, kølekappe, dampkappe +2 % udbytte).
// profile.js - smagsmodel v1.2 (Smagsmodel.md) som modul uden DOM. Porteret fra projekt-2.0/vaerktoej/sim.js (facit).
// API: Profile.newMake, mature, matureSegments, bottle, quality, match, note, label, noise.
var Profile = (function () {
  'use strict';

  var AX = ['F', 'K', 'KR', 'S', 'R', 'M'];
  var AX5 = ['F', 'K', 'KR', 'S', 'R'];
  var FLT = ['SV', 'FU', 'SK', 'SU', 'TR', 'BR', 'UK'];

  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  function k10(x) { return clamp(x, 0, 10); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  // D-parametre og v1.2-kalibrering (Smagsmodel afsnit 3.5, 5, 10b). nyt = de strukturelle v1.2-ændringer.
  var PAR = { qK: 1.01, tauE: 9, tauSV: 2, tauSK: 2.6, ampM: 3.9, tauM: 9, ampF: 0.8, tauF: 8, ampK: 0.3, tauK: 8, ampFU: 0.3, tauFU: 6, ampR: 0.25, tauR: 10,
              wF: 1, wK: 1, wKR: 1, wS: 1, wM: 0.5, harK: 0.04, harT: 6, fylA: 0.9, fylB: 0.023, intA: 0.7, intB: 0.025,
              iB0: 0.92, iBs: 0.08, iBr: 6, renK: 0.075, cut: 3, fuS2: 0.6, trF: 0.5, overS: 13 / 18, overK: 0.2, nyt: true, suA: 0.10, suP: 1.3, koeleF: 1.0, koeleS: 0.5,
              rok: 0.0, hybCut: 3, hybFU: 0.6, tauTan: 20 };
  function deepMerge(a, b) {
    var r = clone(a), k;
    for (k in b) {
      if (isObj(b[k]) && isObj(r[k])) r[k] = deepMerge(r[k], b[k]);
      else r[k] = clone(b[k]);
    }
    return r;
  }

  // ---------- Data (Smagsmodel afsnit 2-3) ----------
  var BASE_WHISKY = { F: 4.0, K: 3.0, KR: 0.5, S: 1.0, R: 0, M: 3.0, SV: 3.0, FU: 1.0, SK: 4.0, SU: 0, TR: 0, BR: 0, UK: 0 };
  var BASE_ROM    = { F: 5.0, K: 0.5, KR: 0.5, S: 2.0, R: 0, M: 3.0, SV: 2.0, FU: 1.5, SK: 4.0, SU: 0, TR: 0, BR: 0, UK: 0 };

  // Fadtyper: W_F, W_S, W_KR, E_over, farve (afsnit 3.2)
  var FADE = {
    bourbon: { F: 0.5, S: 4.0, KR: 1.5, over: 18, farve: 0.5 },
    oloroso: { F: 2.0, S: 2.5, KR: 2.5, over: 18, farve: 1.0 },
    px:      { F: 2.0, S: 4.0, KR: 1.5, over: 16, farve: 1.0 },
    portvin: { F: 2.5, S: 2.5, KR: 1.5, over: 16, farve: 0.9 },
    roedvin: { F: 2.0, S: 1.0, KR: 3.0, over: 15, farve: 0.8 },
    nyAmEg:  { F: 0.5, S: 5.0, KR: 3.0, over: 9,  farve: 0.9 },
    nyEuEg:  { F: 0.5, S: 4.5, KR: 4.0, over: 9,  farve: 0.8 },
    bjergeg: { F: 0.5, S: 3.5, KR: 4.5, over: 11, farve: 0.7 }
  };
  var OVER12 = { nyAmEg: 14, nyEuEg: 12, bjergeg: 12 }; // ændring 7: E_over (v1.2); v1.1 havde 9 / 9 / 11
  var CAP = [1.0, 0.5, 0.25, 0.1]; // kapacitet efter 0, 1, 2, 3+ genbrug
  var SAES = { // egen sæsonering: accenter (afsnit 3.3)
    gin: { F: 1.0, KR: 0.5 }, akvavit: { KR: 1.0, F: 0.3 }, rom: { F: 1.0, S: 0.5 },
    sherry: { F: 1.0, S: 1.0 }, negroni: { KR: 0.7, F: 0.5, S: 0.5 }
  };

  // ---------- Lagre (afsnit 3.6) ----------
  function lager(type, T, svinger) {
    if (type === 'kaelder') return { type: type, T: 9, drift: -0.4, oF: 1.35, svinger: !!svinger };   // v1.3: T 11 -> 9, iltning x1,35 (D)
    if (type === 'normalt') return { type: type, T: 14, drift: -0.2, svinger: !!svinger };
    T = (T == null) ? 25 : T; // varmt lager 15-35 grader
    return { type: 'varmt', T: T, drift: 0.1 * (T - 15), svinger: !!svinger };
  }

  // ---------- Afsnit 2: new make ----------
  var NM_STD = {
    type: 'whisky',
    malt: 'destillerimalt', gamle: 0, toerv: 0, roeg: null,
    urt: 'klar', skivemoelle: false, dampkappe: false, omroerer: false, maeskT: 64,
    gaer: { t: 60, start: 19, top: null, stamme: 'destilleri', koele: null, lab: null },
    anlaeg: 'pot', hast: 'normal', s1: null, s2: null, k: 1,
    hybrid: { plader: 0, spiral: false, deph: 'mellem' },
    rom: { dunder: 0, lang: false },
    b0: 63.5
  };

  function Lfun(t) { return 1 - Math.exp(-Math.max(0, t - 40) / 40); }

  function newMake(opskrift) {
    var o = deepMerge(NM_STD, opskrift || {});
    var rom = o.type === 'rom';
    var b = rom ? BASE_ROM : BASE_WHISKY;
    var p = { type: o.type, ax: {}, flt: {}, src: {}, fsrc: {}, farve: 0, styrke: o.b0, liter: null, V0: null,
              alder: 0, yld: 1, E: 0, O: 0, iB: 1, sweet: 1, tappet: false, log: [], adv: [] };
    var yld = 1;
    AX.forEach(function (a) {
      p.ax[a] = b[a]; p.src[a] = {};
      p.src[a][a === 'F' ? (rom ? 'melasse' : 'gaer') : (a === 'K' ? 'malt' : 'base')] = b[a];
    });
    FLT.forEach(function (f) { p.flt[f] = b[f]; });

    function add(a, v, key) {
      if (p.ax.hasOwnProperty(a)) { p.ax[a] += v; p.src[a][key] = (p.src[a][key] || 0) + v; }
      else { p.flt[a] += v; if (v > 0) { var fs = p.fsrc[a] || (p.fsrc[a] = {}); fs[key] = (fs[key] || 0) + v; } }   // F7: fejlnotens kilder (kun tilskud) til hvorfor-visningen
    }
    function cl() { AX.forEach(function (a) { p.ax[a] = k10(p.ax[a]); }); FLT.forEach(function (f) { p.flt[f] = k10(p.flt[f]); }); }
    function mul(f, x) { p.flt[f] *= x; }

    // 2.2 Korn og malt
    if (o.malt === 'pilsner') { add('K', 0.5, 'malt'); yld *= 0.99; }
    else if (o.malt === 'oekologisk') { add('K', 0.3, 'malt'); yld *= 0.98; }
    if (o.gamle > 0) { add('K', 1.5 * o.gamle, 'gamle'); add('KR', 0.75 * o.gamle, 'gamle'); yld *= 1 - 0.12 * o.gamle; }
    cl();

    // 2.3 Røgeri (bøg)
    if (o.roeg) {
      var rb = 3 * (1 - Math.exp(-o.roeg.h / 24));
      if (o.roeg.fugtig) rb *= 1.3;
      if (PAR.nyt) { // ændring 12: bøgrøg ganges med snittets overlevelse s (som tørv); enzymtab kun for fugtig malt over 50 °C
        var sB = clamp(0.3 + 0.04 * (68 - (o.s2 != null ? o.s2 : 63)), 0.3, 0.7);
        if (o.anlaeg === 'hybrid') sB = clamp(0.3 + 0.04 * (72 - (o.s2 != null ? o.s2 : 70)), 0.3, 0.7);
        rb *= sB;
        if (o.roeg.fugtig && o.roeg.temp > 50) yld *= 1 - 0.01 * (o.roeg.temp - 50);
      } else if (o.roeg.temp > 30) yld *= 1 - 0.01 * (o.roeg.temp - 30);
      add('R', rb, 'boeg');
    }
    cl();

    // 2.4 Formaling og mæskning
    if (o.urt === 'uklar') {
      add('F', -1.5, 'urt'); add('K', 1.5, 'hel'); add('M', 1.0, 'urt'); add('KR', 0.3, 'urt'); yld *= PAR.nyt ? 0.98 : 1.01;
      if (PAR.nyt) add('FU', 0.15, 'urt');
    } else if (o.urt === 'hel') {
      add('F', -2.0, 'urt'); add('K', 2.0, 'hel'); add('M', 1.5, 'urt'); add('KR', 0.5, 'urt'); yld *= 1.04;
      if (PAR.nyt) add('FU', 0.3, 'urt');
      if (!o.skivemoelle || !o.dampkappe) p.adv.push('Hele grøden kræver skivemølle og dampkappe');
      if (!(o.anlaeg === 'hybrid' && o.omroerer)) { add('BR', 3.5, 'hel'); p.adv.push('Hel grød uden hybridanlæg med omrører: BR +3,5'); }
    }
    if (o.dampkappe) yld *= 1.02;   // v1.4: præcis temperatur giver +2 % udbytte
    if (o.maeskT > 66) yld *= 1 - Math.min(0.15, 0.025 * (o.maeskT - 66));
    else if (o.maeskT < 62) yld *= 1 - 0.01 * (62 - o.maeskT);
    // FX9 (ejeren 30/11, dekstrin-myten): dextriner fra en varm mæsk er ikke flygtige og bliver i kedlen. Mæsketemperaturen
    // styrer derfor kun udbyttet (ovenfor) og ikke sødme eller fylde i spritten. Før: S +0,3 og M +0,15 pr. grad over 64 °C.
    cl();

    // 2.5 Gæring
    var g = o.gaer;
    var lab = (o.malt === 'oekologisk') ? 1.3 : 1.0;
    var dL = Lfun(g.t) - Lfun(60);
    var fLab = 2.0 * dL * lab, sLab = 0.5 * dL * lab;
    var kk = g.koele != null ? 0.5 : 1;   // v1.4: kølekappe halverer SU og SV fra lang gæring
    var suLab = PAR.suA * Math.pow(Math.max(0, (g.t - 120) / 24), PAR.suP) * lab * kk;
    var fPl = 0;
    if (g.lab === 'brevis') { sLab *= 1.6; if (PAR.nyt) add('SV', 0.4 * Lfun(g.t), 'lab'); }
    if (g.lab === 'plantarum') {
      if (PAR.nyt) { fPl = fLab * 0.25; fLab *= 1; suLab *= 1.5; }      // ændring 11: grøn/græs på F og SU i stedet for K +0,5
      else { fLab *= 1.25; suLab *= 1.5; add('K', 0.5, 'lab'); }
    }
    add('F', fLab, 'lab'); if (fPl) add('F', fPl, 'plantarum'); add('S', sLab, 'lab'); add('SU', suLab, 'lab');
    if (PAR.nyt) add('K', -0.8 * dL, 'gaertid');   // ændring 11: kort gæring = korn/nød, lang = frugt
    add('SV', 0.05 * Math.max(0, g.t - 144) / 24 * kk, 'lab');
    if (g.koele != null) {   // v1.4: kold, lang gæring bevarer estere og giver fylde; fordelen topper ved 7 døgn og aftager lidt derefter (D)
      var dK = Math.max(0, dL - 0.02 * Math.max(0, (g.t - 168) / 24));
      add('F', PAR.koeleF * dK, 'gaer'); add('S', PAR.koeleS * dK, 'gaer');
    }
    // starttemperatur: effekten målt i forhold til standardstarten 19 grader (grundprofilen er kalibreret dér)
    add('F', -0.05 * (Math.pow(g.start - 20, 2) - 1), 'gaer');
    var top = g.start + 13;
    if (g.koele != null) top = Math.min(top, g.koele);
    if (g.top != null) top = g.top;
    if (top > 35) { add('FU', 0.5 * (top - 35), 'gaer'); add('SV', 0.3 * (top - 35), 'gaer'); yld *= 1 - 0.02 * (top - 35); }
    if (g.stamme === 'frugtig') { add('F', 1.0, 'gaer'); yld *= 0.98; }
    else if (g.stamme === 'ren') { add('F', -0.5, 'gaer'); add('FU', -0.3, 'gaer'); }
    cl();

    // 2.6 Destillation
    var hyb = o.anlaeg === 'hybrid';
    var s1 = o.s1 != null ? o.s1 : (hyb ? 92 : 72);
    var s2 = o.s2 != null ? o.s2 : (hyb ? 70 : 63);
    var surv = hyb ? clamp(0.3 + 0.04 * (72 - s2), 0.3, 0.7) : clamp(0.3 + 0.04 * (68 - s2), 0.3, 0.7);
    var tid = 1;
    if (!hyb) { // pot still (og kolonne = pot still + delta, afsnit 2.6)
      if (o.hast === 'langsom') { add('F', 0.7, 'hast'); add('SV', -0.7, 'hast'); tid = 1.3; }
      else if (o.hast === 'hurtig') { add('F', -0.7, 'hast'); add('SV', 0.7, 'hast'); add('M', 0.3, 'hast'); tid = 0.75; }
      if (s1 > 73) { add('SK', 0.8 * (s1 - 73), 'forloeb'); add('SV', 0.4 * (s1 - 73), 'forloeb'); }
      if (s1 < 71) add('F', -0.4 * (71 - s1), 'forloeb');
      var ds = Math.min(63 - s2, PAR.cut); // bonus højst PAR.cut procentpoint under 63 (v1.1: 3); straf over 63 er ubegrænset
      add('M', 0.15 * ds, 'efterloeb'); add('K', 0.10 * ds, 'efterloeb');
      if (s2 < 61) add('FU', PAR.fuS2 * (61 - s2), 'efterloeb');
      // Model 19/11: smallere snit (højere s2) = renere frugt/ester; bredere snit = mindre frugt og mere tunge, svovlede toner (i forhold til 63)
      add('F', 0.25 * clamp(s2 - 63, -5, 5), 'snit');
      if (s2 < 63) add('SV', 0.06 * Math.min(5, 63 - s2), 'efterloeb');
      if (PAR.nyt) { yld *= 1 + 0.002 * ((s1 - s2) - 9); tid *= 1 - 0.01 * ((s1 - s2) - 9); } // ændring 6: feints genbruges: +0,2 % udbytte og -1 % tid pr. %
      else yld *= 1 + 0.012 * ((s1 - s2) - 9);
    } else {
      add('F', 0.3, 'hybrid'); add('K', -0.3, 'hybrid'); add('M', -0.5, 'hybrid'); add('SV', -0.5, 'hybrid');
      var n = o.hybrid.plader;
      add('F', 0.35 * n, 'plader'); add('K', -0.25 * n, 'plader'); add('M', -0.15 * n, 'plader'); add('SV', -0.25 * n, 'plader');
      if (o.hybrid.spiral) { add('SV', -1.5, 'spiral'); add('F', 0.4, 'spiral'); }
      if (o.hybrid.deph === 'kold') { add('F', 0.6, 'deph'); add('K', -0.5, 'deph'); add('M', -0.6, 'deph'); }
      else if (o.hybrid.deph === 'varm') { add('F', -0.3, 'deph'); add('K', 0.4, 'deph'); add('M', 0.6, 'deph'); }
      add('M', 0.10 * Math.min(70 - s2, PAR.hybCut), 'efterloeb');
      if (s2 < 67) add('FU', PAR.hybFU * (67 - s2), 'efterloeb');
      add('F', 0.2 * clamp(s2 - 70, -5, 5), 'snit');   // Model 19/11: samme retning som pot still, lidt svagere (i forhold til 70)
      if (s1 >= 94.8) p.adv.push('Snit-start over lovgrænsen 94,8 %');
      if (PAR.nyt) { yld *= 1 + 0.002 * ((s1 - s2) - 22); tid *= 1 - 0.01 * ((s1 - s2) - 22); }
      else yld *= 1 + 0.012 * ((s1 - s2) - 22);
    }
    if (o.anlaeg === 'kolonne') { add('F', -1.5, 'kolonne'); add('M', -2.0, 'kolonne'); add('SV', -1.0, 'kolonne'); add('FU', -0.5, 'kolonne'); }
    add('SV', 1.5 * (1 - o.k), 'kobber');
    if (o.toerv > 0) add('R', 10 * (1 - Math.exp(-o.toerv * surv / 28)), 'toerv');
    cl();

    // 2.7 Rom
    if (rom || o.rom.dunder > 0 || o.rom.lang) {
      add('F', 0.5 * o.rom.dunder, 'dunder'); add('FU', 0.15 * o.rom.dunder, 'dunder');
      if (o.rom.lang) { add('F', 1.0, 'dunder'); add('FU', 0.3, 'dunder'); }
    }
    cl();

    p.yld = yld; p.lpt = 405 * yld; p.tidFaktor = tid; p.smoegOverlevelse = surv;
    p.log.push({ trin: 'newMake', opskrift: o });
    p.base = clone({ ax: p.ax, flt: p.flt, src: p.src, fsrc: p.fsrc });
    return p;
  }

  // ---------- Afsnit 3: modning ----------
  function fadVaerdier(fad) {
    var t = FADE[fad.type];
    if (!t) throw new Error('ukendt fadtype ' + fad.type);
    var key = 'fad_' + fad.type;
    var C = fad.C != null ? fad.C : CAP[Math.min(fad.genbrug || 0, 3)];
    var c = fad.char || 0;
    // v1.2: E_over skaleres med V^(1/3), så 50 L-fade stadig overlagres hårdt (valg 3)
    var f = { type: fad.type, V: fad.V || 200, C: C, over: (PAR.nyt ? ((OVER12[fad.type] || t.over) * Math.pow((fad.V || 200) / 200, PAR.overK) * PAR.overS) : t.over) * (fad.overF || 1), b0: fad.b0 != null ? fad.b0 : 63.5,
              tau: null, BR: 0, char: c, parts: { F: {}, S: {}, KR: {} }, farve: t.farve, saes: null };
    f.parts.F[key] = t.F;
    f.parts.S[key] = t.S;
    f.parts.KR[key] = t.KR;
    if (fad.ristning) { // 3.3 ristning
      var tau = Math.max(0, (fad.ristning.T - 175) / 10 * Math.sqrt(fad.ristning.t / 35));
      f.tau = tau;
      f.parts.S[key] = t.S * (1 + 0.15 * Math.min(tau, 3) - 0.10 * Math.max(0, tau - 3.5));
      f.parts.KR[key] = t.KR * (1 - 0.08 * tau);
      f.parts.KR.ristning = 0.3 * tau;
      f.BR = 1.0 * Math.max(0, tau - 4);
    }
    if (c > 0) { // 3.3 brænding
      if (PAR.nyt) { // ændring 9: kokos-lacton falder, karamel-laget lægges oven på: W_S·(1-0,04c)·(1+0,05c); kun eugenol (fadets KR) falder, ikke guaiacol fra ristning
        f.parts.S[key] *= (1 - 0.04 * c);
        f.parts.S.char = f.parts.S[key] * 0.05 * c;
        f.parts.KR[key] *= (1 - 0.06 * c);
      } else {
        f.parts.S.char = f.parts.S[key] * 0.05 * c;
        Object.keys(f.parts.KR).forEach(function (k) { f.parts.KR[k] *= (1 - 0.06 * c); });
      }
      f.farve += 0.1 * c;
    }
    if (fad.saesonering && SAES[fad.saesonering.type]) {
      f.saes = { type: fad.saesonering.type, sigma: 1 - Math.exp(-fad.saesonering.m / 6) };
    }
    return f;
  }

  // Profil som funktion af kumulerede ure E og O (afsnit 3.2 + 3.5), regnet fra new make-basen.
  function derive(base, E, O, f) {
    var p = { ax: clone(base.ax), flt: clone(base.flt), src: clone(base.src), fsrc: clone(base.fsrc || {}), farve: 0 };
    var C = f.C, frac = 1 - Math.exp(-E / PAR.tauE);
    function add(a, v, key) {
      if (p.ax.hasOwnProperty(a)) { p.ax[a] += v; p.src[a][key] = (p.src[a][key] || 0) + v; }
      else { p.flt[a] += v; if (v > 0) { var fs = p.fsrc[a] || (p.fsrc[a] = {}); fs[key] = (fs[key] || 0) + v; } }   // F7: fejlnotens kilder (kun tilskud) til hvorfor-visningen
    }
    function cl() { AX.forEach(function (a) { p.ax[a] = k10(p.ax[a]); }); FLT.forEach(function (x) { p.flt[x] = k10(p.flt[x]); }); }
    // Træets bidrag
    ['F', 'S', 'KR'].forEach(function (a) { Object.keys(f.parts[a]).forEach(function (k) { add(a, f.parts[a][k] * C * frac, k); }); });
    add('KR', 0.04 * C * PAR.tauTan * (1 - Math.exp(-E / PAR.tauTan)), 'tannin');   // 2.2 N11b1 (faktatjek): tanninen mættes, når træets ekstrakt er brugt (før lineær i E og uden loft). Lille E: samme som før (0,04 * E * C)
    add('S', 0.04 * (63.5 - f.b0) * frac, 'b0'); add('KR', 0.03 * (63.5 - f.b0) * frac, 'b0');
    p.farve = 10 * f.farve * C * frac;
    add('TR', PAR.trF * Math.max(0, E - f.over / Math.sqrt(C)), 'fad');
    add('BR', f.BR * frac, 'ristning');
    if (f.saes) {
      var ac = SAES[f.saes.type];
      Object.keys(ac).forEach(function (a) { add(a, ac[a] * f.saes.sigma * frac, 'saes_' + f.saes.type); });
    }
    cl();
    // Iltning og samspil (O-uret)
    var tauS = PAR.tauSV / (1 + 0.25 * f.char);
    p.flt.SV *= Math.exp(-O / tauS);
    p.flt.SK *= Math.exp(-O / PAR.tauSK);
    add('M', PAR.ampM * (1 - Math.exp(-O / PAR.tauM)), 'iltning');
    add('F', PAR.ampF * (1 - Math.exp(-O / PAR.tauF)), 'iltning');
    function scale(a, x) { p.ax[a] *= x; Object.keys(p.src[a]).forEach(function (k) { p.src[a][k] *= x; }); }
    scale('K', 1 - PAR.ampK * (1 - Math.exp(-O / PAR.tauK)));
    p.flt.FU *= 1 - PAR.ampFU * (1 - Math.exp(-O / PAR.tauFU));
    scale('R', 1 - PAR.ampR * (1 - Math.exp(-O / PAR.tauR)));
    cl();
    return p;
  }

  function mature(profil, fad, lag, aar, dt) {
    dt = dt || 0.25;
    var q = clone(profil);
    if (q.tappet) throw new Error('kan ikke modne en aftappet profil');
    if (!q.base) q.base = clone({ ax: q.ax, flt: q.flt, src: q.src, fsrc: q.fsrc || {} });
    var f = fadVaerdier(fad);
    var V = f.V;
    if (q.V0 == null) { q.V0 = V; q.liter = V; }
    var t = 0;
    while (t < aar - 1e-9) {
      var h = Math.min(dt, aar - t);
      var T = lag.T;
      var kE = Math.pow(2, (T - 12) / 10) * Math.pow(200 / V, 1 / 3) * (lag.svinger ? 1.1 : 1) * (1 - 0.012 * (f.b0 - 63.5));   // v1.6: høj b0 bremser udtrækket
      var kO = Math.pow(1.3, (T - 12) / 10) * Math.pow(200 / V, 1 / 6) * (lag.oF || 1);
      var a = 0.015 * Math.exp(0.0965 * (T - 12)) * Math.pow(200 / V, 1 / 3);
      q.E += h * kE; q.O += h * kO;
      q.liter *= Math.pow(1 - a, h); // a = årlig andel, så et helt år giver præcis a
      q.styrke = clamp(q.styrke + lag.drift * h, 20, 80);
      q.alder += h; t += h;
    }
    var d = derive(q.base, q.E, q.O, f);
    q.ax = d.ax; q.flt = d.flt; q.src = d.src; q.fsrc = d.fsrc; q.farve = clamp(d.farve, 0, 10);
    q.engle = 1 - q.liter / q.V0;
    q.fad = f;
    q.log.push({ trin: 'mature', fad: fad, lager: lag, aar: aar });
    return q;
  }

  // ---------- Afsnit 4: aftapning ----------
  function bottle(profil, o) {
    o = o || {};
    var q = clone(profil);
    var cask = q.styrke;
    var b = clamp(o.styrke != null ? o.styrke : cask, 40, Math.max(40, cask));
    var M0 = q.ax.M, F0 = q.ax.F;
    var dSK = 0.12 * Math.max(0, b - 46) * (1 - M0 / 12);
    q.flt.SK = k10(q.flt.SK + dSK);
    q.fsrc = q.fsrc || {}; if (dSK > 0) { q.fsrc.SK = q.fsrc.SK || {}; q.fsrc.SK.styrke = (q.fsrc.SK.styrke || 0) + dSK; }
    q.iB = PAR.iB0 + PAR.iBs * Math.min(1, (b - 40) / PAR.iBr);
    var dmin = 99;
    (o.sweetSpots || []).forEach(function (s) { dmin = Math.min(dmin, Math.abs(b - s)); });
    q.sweet = 1;
    if (dmin <= 0.3 + 1e-9) { q.sweet = 1.04; q.ax.M = k10(q.ax.M + 0.4); }
    else if (dmin <= 1 + 1e-9) q.sweet = 1.02;
    if (o.kulfilter) { q.flt.SV = k10(q.flt.SV * 0.4); q.flt.SK = k10(q.flt.SK * 0.5); q.ax.M = k10(q.ax.M + 2.0); }   // v1.3: hvilet og kulfiltreret (hvid rom): SV x0,4, SK x0,5, M +2,0 (hvile giver rundhed) (D)
    if (o.koelefilter) { q.ax.M = k10(q.ax.M - 0.4); q.flt.UK = 0; }
    else if (o.kulfilter) q.flt.UK = 0;   // kulfilter fjerner også uklarhed
    else q.flt.UK = k10(0.5 * Math.max(0, 46 - b) * (F0 + M0) / 10);
    q.fsrc.UK = q.flt.UK > 0 ? { ukoelefiltreret: q.flt.UK } : {};
    q.fadstyrke = cask; q.liter *= cask / b; q.styrke = b; q.tappet = true;
    q.log.push({ trin: 'bottle', styrke: b, koelefilter: !!o.koelefilter, kulfilter: !!o.kulfilter, sweet: q.sweet });
    return q;
  }

  // ---------- Afsnit 5: kvalitet og match ----------
  function quality(profil, opt) {
    opt = opt || {};
    var qCap = opt.qCap != null ? opt.qCap : 1.3;
    var fl = profil.flt, ax = profil.ax;
    function fp(x) { return Math.max(0, x - 1); }
    var D = 1.0 * fp(fl.SV) + 1.2 * fp(fl.FU) + 0.8 * fp(fl.SK) + 1.2 * fp(fl.SU) + 1.0 * fp(fl.TR) + 1.5 * fp(fl.BR) + 0.6 * fp(fl.UK);
    var renhed = Math.exp(-PAR.renK * D);
    var s = AX5.map(function (a) { return ax[a]; }).sort(function (x, y) { return y - x; });
    var dom = s[0] - s[1];
    var harmoni = Math.max(0.6, 1 - PAR.harK * Math.pow(Math.max(0, dom - PAR.harT), 1.5));
    var fylde = PAR.fylA + PAR.fylB * ax.M;
    var sweet = profil.sweet != null ? profil.sweet : 1;
    var balance = harmoni * fylde * sweet;
    var itot = PAR.wF * ax.F + PAR.wK * ax.K + PAR.wKR * ax.KR + PAR.wS * ax.S + PAR.rok * ax.R + PAR.wM * ax.M;
    var iB = profil.iB != null ? profil.iB : 1;
    var intensitet = clamp(PAR.intA + PAR.intB * itot, 0.75, 1.25) * iB;
    var qRaw = PAR.qK * renhed * balance * intensitet;
    return { q: clamp(qRaw, 0.4, qCap), qRaw: qRaw, renhed: renhed, balance: balance, intensitet: intensitet,
             Dmark: D, harmoni: harmoni, fylde: fylde, dom: dom, itot: itot };
  }
  function label(q) { return q < 0.8 ? 'Svag' : (q < 0.95 ? 'OK' : (q < 1.15 ? 'God' : 'Fremragende')); }
  function match(profil, maal) {
    var sum = 0;
    AX.forEach(function (a) { var d = profil.ax[a] - (maal[a] || 0); sum += d * d; });
    return clamp(1 - 0.012 * sum, 0, 1);
  }

  // ---------- Afsnit 4: blending ----------
  function blend(liste) { // [{ profil, liter }]
    var tot = 0, r = clone(liste[0].profil);
    liste.forEach(function (x) { tot += x.liter; });
    AX.forEach(function (a) { r.ax[a] = 0; });
    FLT.forEach(function (f) { r.flt[f] = 0; });
    r.farve = 0;
    liste.forEach(function (x) {
      var w = x.liter / tot;
      AX.forEach(function (a) { r.ax[a] += w * x.profil.ax[a]; });
      FLT.forEach(function (f) { r.flt[f] += w * x.profil.flt[f]; });
      r.farve += w * x.profil.farve;
    });
    r.liter = tot; r.blendN = liste.length; r.src = clone(liste[0].profil.src); r.fsrc = clone(liste[0].profil.fsrc || {});
    return r;
  }

  // ---------- Afsnit 6: støj (kun med seed; slået fra som standard) ----------
  function rng(seed) { // mulberry32
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { var u = r() || 1e-12, v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function measure(profil, seed, stjerner) { // laboratoriemåling
    var r = rng(seed), k = 1 - 0.15 * (stjerner || 0), m = clone(profil);
    AX.forEach(function (a) { m.ax[a] = k10(m.ax[a] + gauss(r) * 0.3 * k); });
    FLT.forEach(function (f) { m.flt[f] = k10(m.flt[f] + gauss(r) * 0.2 * k); });
    m.yld = profil.yld * (1 + gauss(r) * 0.015 * k);
    return m;
  }
  function batch(profil, seed, iVindue) { // produktionsspredning: 0,15 pr. akse i vinduet, ellers 0,5
    var r = rng(seed), s = iVindue === false ? 0.5 : 0.15, m = clone(profil);
    AX.forEach(function (a) { m.ax[a] = k10(m.ax[a] + gauss(r) * s); });
    return m;
  }
  function sweetSpots(seed) { // 2 skjulte styrker mellem 45 og 59 % (afsnit 4)
    var r = rng(seed), a = 45 + 14 * r(), b = 45 + 14 * r();
    return [a, b];
  }

  // ---------- Afsnit 7: smagsnoter ----------
  var ORD = {
    F: { melasse: ['banan', 'ananas'], gaer: ['pære', 'grønt æble'], dest: ['pære', 'grønt æble'], lab: ['citrusskal', 'æble'], plantarum: ['grønt græs'], dunder: ['banan', 'ananas'],
         fad_oloroso: ['rosin', 'tørret figen'], fad_px: ['rosin', 'tørret figen'],
         fad_portvin: ['røde bær', 'blomme'], fad_roedvin: ['røde bær', 'bær'],
         iltning: ['moden frugt'], saes_gin: ['citrusskal'], saes_rom: ['tropisk frugt'], saes_akvavit: ['frisk frugt'],
         saes_sherry: ['rosin'], saes_negroni: ['appelsinskal'], fad: ['tørret frugt'], _: ['frugt'] },
    K: { malt: ['kiks', 'brød'], hel: ['nødder', 'havre'], urt: ['nødder', 'havre'], gamle: ['rugbrød', 'krydret korn'],
         lab: ['grønt korn'], gaertid: ['nødder', 'korn'], dest: ['kiks'], _: ['kiks', 'brød'] },
    KR: { tannin: ['tør eg'], fad_nyEuEg: ['kanel', 'nellike'], fad_bjergeg: ['peber', 'nellike'], ristning: ['ristet', 'peber'],
          saes_akvavit: ['kommen'], saes_gin: ['enebær'], saes_negroni: ['bitre urter'], gamle: ['krydret korn'],
          fad: ['tør eg'], _: ['tør eg'] },
    S: { fad_bourbon: ['vanilje', 'honning'], fad_nyAmEg: ['vanilje', 'kokos'], fad_nyEuEg: ['vanilje'], char: ['karamel', 'toffee'],
         fad_px: ['sirup', 'dadler'], fad_oloroso: ['rosin', 'nød'], fad_portvin: ['blomme'], fad_roedvin: ['bær'],
         fad_bjergeg: ['tør vanilje'], saes_rom: ['rørsukker'], saes_sherry: ['rosin'], saes_negroni: ['bitter appelsin'],
         lab: ['fløde'], _: ['mild sødme'] },
    R: { toerv: ['tørverøg', 'tjære', 'medicinsk'], boeg: ['bål', 'mild røg'], _: ['røg'] }
  };
  var FNOTE = { SV: 'gummi', FU: 'vådt pap, sved', SK: 'alkoholbid, neglelak', SU: 'eddike', TR: 'bitter eg', BR: 'brændt', UK: 'uklar' };

  // Smagsnote (ændring 4-5): ordene vælges efter AFVIGELSE fra standard, ikke efter absolut størrelse.
  // score(kilde) = bidrag - standardbidrag. Standard = standardopskriften (ex-bourbon 200 L, normalt lager, 3 år, standard new make).
  // Basens kilder (gær, malt, melasse, base) dæmpes med e^(-O/6) (new make-karakteren aftager med iltning), både for profilen og for standarden.
  var BASEKEYS = { gaer: 1, melasse: 1, malt: 1, base: 1 };
  var STDREF = {};
  function stdRef(typ) {
    var ver = JSON.stringify([PAR.nyt, PAR.tauE, typ]);
    if (!STDREF[ver]) {
      var p = mature(newMake(typ === 'rom' ? { type: 'rom' } : {}), { type: 'bourbon', V: 200 }, lager('normalt'), 3);
      STDREF[ver] = p;
    }
    return STDREF[ver];
  }
  function bestKey(profil, a, ref) {
    var O = profil.O || 0, best = null, bs = -1e9, srcA = profil.src[a] || {}, damp = Math.exp(-O / 6), dampS = Math.exp(-(ref.O || 0) / 6);
    Object.keys(srcA).forEach(function (k) {
      var eff = srcA[k] * (BASEKEYS[k] ? damp : 1);
      var std = ((ref.src[a] || {})[k] || 0) * (BASEKEYS[k] ? dampS : 1);
      var sc = (eff - std) + 1e-3 * eff;
      if (sc > bs) { bs = sc; best = k; }
    });
    return best;
  }
  function ord(a, key) {
    var t = ORD[a];
    return t[key] || t._;
  }
  // Særlige kilder: ikke-standard bidrag, der skal nævnes selv under tærsklen (v1.2-præcisering: >= 0,8 til aksen)
  var SPECIAL = { lab: 1, plantarum: 1, boeg: 1, toerv: 1, hel: 1, urt: 1, gamle: 1, dunder: 1, gaertid: 1, char: 1, ristning: 1, saes_gin: 1, saes_rom: 1, saes_akvavit: 1, saes_sherry: 1, saes_negroni: 1 };
  function specialKey(profil, a, ref) {
    var srcA = profil.src[a] || {}, best = null, bs = 0.25 - 1e-9;
    Object.keys(srcA).forEach(function (k) {
      if (BASEKEYS[k] || k === 'dest' || k === 'iltning' || k === 'tannin' || k === 'b0') return;
      var eff = srcA[k], dev = eff - ((ref.src[a] || {})[k] || 0);
      if (eff < (k === 'ristning' ? 0.25 : 0.8) - 1e-9) return;   // v1.6: ristning nævnes fra 0,25
      if (!SPECIAL[k] && dev < 0.8 - 1e-9) return;
      var sc = SPECIAL[k] ? eff : dev;
      if (sc > bs) { bs = sc; best = k; }
    });
    return best;
  }
  function note(profil) {
    var ax = profil.ax, ref = stdRef(profil.type === 'rom' ? 'rom' : 'whisky'), O = profil.O || 0;
    var spec = {}, valgt = [];
    AX5.forEach(function (a) { var k = specialKey(profil, a, ref); if (k) spec[a] = k; });
    var byAx = function (x, y) { return ax[y] - ax[x]; };
    var sp = AX5.filter(function (a) { return spec[a]; }).sort(byAx);
    var rest = AX5.filter(function (a) { return !spec[a] && ax[a] >= (a === 'R' ? 1.0 : 2.5); }).sort(byAx);
    valgt = sp.concat(rest).slice(0, 4).sort(byAx);   // særlige først ved beskæring, vist i styrkerækkefølge
    var brugt = {}, dele = [];
    valgt.forEach(function (a, i) {
      var key = spec[a] || bestKey(profil, a, ref), w = ord(a, key);
      if (a === 'F' && O >= 4 && !spec[a] && (key === 'gaer' || key === 'dest' || key === 'lab' || key === 'iltning')) w = ['moden frugt'];
      w = w.filter(function (x) { return !brugt[x]; }).slice(0, (i === 0 || spec[a]) ? 2 : 1);   // samme ord nævnes kun én gang
      if (a === 'S' && ((profil.src.S || {}).char || 0) >= 0.3 && !brugt.karamel && w.indexOf('karamel') < 0) w = w.concat(['karamel']);   // v1.6: char >= 2 giver karamel efter fadets ord
      w.forEach(function (x) { brugt[x] = 1; });
      if (w.length) dele.push(w.length > 2 ? w.slice(0, -1).join(', ') + ' og ' + w[w.length - 1] : w.join(' og '));
    });
    var s = dele.length ? dele.join(', ') : 'svag aroma';
    s = s.charAt(0).toUpperCase() + s.slice(1) + '. ';
    s += ax.M >= 6 ? 'Oliet og cremet, lang eftersmag.' : (ax.M >= 3 ? 'Middelfyldig.' : 'Let og tør.');
    var fe = FLT.filter(function (f) { return profil.flt[f] >= 1.5; }).sort(function (x, y) { return profil.flt[y] - profil.flt[x]; });
    if (fe.length) s += ' Fejl: ' + fe.map(function (f) { return FNOTE[f]; }).join(', ') + '.';
    return s;
  }

  // Støj: deterministisk (seed) normalfordelt støj på akser og fejl, klemt til 0-10.
  function noise(profil, sigma, seed) {
    var r = rng(seed == null ? 1 : seed), m = clone(profil);
    sigma = sigma == null ? 0.3 : sigma;
    AX.forEach(function (a) { m.ax[a] = k10(m.ax[a] + gauss(r) * sigma); });
    FLT.forEach(function (f) { m.flt[f] = k10(m.flt[f] + gauss(r) * sigma * 0.67); });
    return m;
  }

  // Modning i flere segmenter: [{lager:'normal'|'kaelder', aar}], kørt i rækkefølge på samme fad.
  function matureSegments(profil, fad, segmenter) {
    var q = profil;
    (segmenter || []).forEach(function (sg) {
      if (!(sg.aar > 0)) return;
      var lag = sg.lager === 'kaelder' ? lager('kaelder') : (sg.lager === 'varmt' ? lager('varmt', sg.T, sg.svinger) : (sg.lager === 'etage' ? Object.assign(lager('normalt'), { T: sg.T }) : lager('normalt')));   // F7b: reollagerets etager (T = 14 + etagetillæg)
      q = mature(q, fad, lag, sg.aar);
    });
    return q;
  }

  // Lovens betegnelse (afsnit 3.6)
  function art(profil) { return (profil.type === 'whisky' && profil.alder < 3) ? 'maltsprit' : profil.type; }

  return {
    par: function () { return PAR; }, set: function (o) { Object.keys(o).forEach(function (k) { PAR[k] = o[k]; }); }, AX: AX, FLT: FLT, FADE: FADE, NM_STD: NM_STD, lager: lager, newMake: newMake, mature: mature, bottle: bottle,
    quality: quality, label: label, match: match, note: note, noise: noise, matureSegments: matureSegments, art: art, blend: blend,
    rng: rng, measure: measure, batch: batch, sweetSpots: sweetSpots, clone: clone, deepMerge: deepMerge
  };
})();
