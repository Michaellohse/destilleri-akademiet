// afvig.js - Fase 2 B6: afvigelser (korrigerende handlinger). Bruger Profile, Wheel, DA (app.js) og window.__game (game.js).
// API: Afvig.onBatch(batch, trin, opt), Afvig.force(typeId), Afvig.trigger(batch, typeId). (2.2 LAB3: designarket er fjernet.)
// Mapping afvigelse -> kort-id (lektion:opgave, kun teori der er undervist): se TYPER[].kort og .lek nedenfor.
var Afvig = (function () {
  'use strict';
  var STEP = { maeskekar: 'maesk', urtkedel: 'maesk', gaerkar: 'gaer', romkar: 'gaer', washstill: 'dest', spiritstill: 'dest', kolonne: 'dest' };
  // Hver type: lek = lektionen, der skal være gennemført; kort = genopfriskningskort ved forkert svar; flt = fejlen (+1,5 ved forkert valg)
  var TYPER = [
    { id: 'gaerVarm', trin: 'gaer', lek: 'l5', kort: 'l5:5', flt: 'FU', ikon: '🌡️', titel: 'Gærkarret er for varmt (+3 °C)',
      tekst: 'Termometret på gærkarret viser 3 °C over det normale, og det dufter skarpt af opløsningsmiddel.',
      valg: ['Køl karret ned, så gæren kommer tilbage i sit gode temperaturområde', 'Hæld mere gær i, så den bliver hurtigere færdig', 'Lad det køre. Varme giver færre estere og fuselalkoholer', 'Luk låget helt, så der ikke slipper CO₂ ud'],
      hint: 'Varme giver flere estere og fuselalkoholer, så karret skal køles.' },
    { id: 'langsom', trin: 'gaer', lek: 'l5', kort: 'l5:8', flt: 'SU', ikon: '🐌', titel: 'Langsom gæring',
      tekst: 'Boblerne i gærkarret er næsten stoppet efter et døgn. Karret står i et koldt hjørne ved ca. 9 °C.',
      valg: ['Varm karret lidt op, så gæren arbejder i sit område', 'Køl karret endnu mere ned', 'Tilsæt humle, så gæren får mere at spise', 'Stands gæringen, og destillér alligevel'],
      hint: 'Kold gær arbejder langsomt. Står den for længe uden at gære færdig, kan den blive sur.' },
    { id: 'maeskVarm', trin: 'maesk', lek: 'l2', kort: 'l2:5', flt: 'BR', ikon: '🥵', titel: 'Mæsken er for varm',
      tekst: 'Mæskekarret viser 80 °C. Enzymerne skal lave stivelse om til sukker.',
      valg: ['Tilsæt koldt vand, til den er nede omkring 63-65 °C', 'Lad den stå. Varmere mæsk giver mere sukker', 'Varm den yderligere op, så det går hurtigere', 'Tilsæt mere malt og rør kraftigt, mens den er 80 °C'],
      hint: 'Enzymerne arbejder bedst omkring 62-68 °C. For varmt, og de går i stykker.' },
    { id: 'udbytteMaesk', trin: 'maesk', lek: 'l2', kort: 'l2:7', flt: 'UK', yld: 0.92, ikon: '📉', titel: 'Lavt udbytte',
      tekst: 'Urten løber langsomt fra mæskekarret, og der kommer kun lidt sukker ud. Du ser, at malten er malet til fint mel.',
      valg: ['Indstil møllen til groft knust malt, så skallerne danner et filter', 'Hæv mæsketemperaturen til 80 °C', 'Skyl med kold urt fra forrige batch', 'Tilsæt mere gær ved start'],
      hint: 'Hele skaller danner et filter for urten, så sukkeret kan skylles ud.' },
    { id: 'svovl', trin: 'dest', lek: 'l8', kort: 'l8:7', flt: 'SV', ikon: '🥚', titel: 'Svovl i new make',
      tekst: 'Den nye sprit lugter af svovl og rådne æg. Kobberet i kedlen er blevet mat og mørkt.',
      valg: ['Rens kobberet, så kobberet kan binde svovlstofferne', 'Tilsæt farvestof, så det ikke lugter', 'Gør halsen kortere, så der kommer mindre reflux', 'Skær hearts bredere'],
      hint: 'Kobber fjerner ildelugtende svovlstoffer, men kun når det er rent.' },
    { id: 'udbytteSnit', trin: 'dest', lek: 'l9', kort: 'l9:5', flt: 'SK', yld: 0.92, ikon: '✂️', titel: 'Lavt udbytte',
      tekst: 'Der kommer få liter hearts ud af kedlen. Snittet har været meget smalt for at være på den sikre side.',
      valg: ['Skær lidt bredere. Du får flere liter og en lidt tungere smag', 'Skær endnu smallere, så får du mere ud', 'Tilsæt vand til hearts bagefter', 'Drop snittet og tap det hele'],
      hint: 'Et bredt snit giver mere sprit, men en tungere smag. Et smalt snit giver mindre.' }
  ];
  var tvang = null, kø = [], timer = null;

  function G() { return window.__game && window.__game.G ? window.__game.G() : null; }
  function done(id) { return window.DA && DA.isDone(id); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  // 2.2 LAB3: kender spilleren batchens vigtigste valg (mæsketemperatur, gæringstid, snit eller dunder) mindst på ★★, sker der færre afvigelser
  function kender(b) {
    var r = (b && b.rec) || {}, ks = r.rum ? ['dunder'] : ['mashT', 'ferH', 's2'], n = 0, ok = 0;
    if (!window.Lab || !Lab.vidLvl) return false;
    ks.forEach(function (k) { if (r[k] == null) return; n++; if (Lab.vidLvl(k) >= 2) ok++; });
    return n > 0 && ok === n;
  }
  function rate(b) { return kender(b) ? 0.04 : 0.12; }   // ØK: 4 % / 12 % pr. trin

  function pastWheel(b, flt, d) {   // fejl i batchens profil (og dens modningsgrundlag) + ny q
    var p = b.prof; if (!p || !p.flt) return;
    p.flt[flt] = Math.max(0, Math.min(10, (p.flt[flt] || 0) + d));
    if (p.base && p.base.flt) p.base.flt[flt] = Math.max(0, Math.min(10, (p.base.flt[flt] || 0) + d));
    var gm = window.__game; if (gm && gm.batchQ) gm.batchQ(b);
  }
  function anvend(b, t, d) {
    if (b.prof) pastWheel(b, t.flt, d);
    else { b.rec = b.rec || {}; b.rec.afv = b.rec.afv || {}; b.rec.afv[t.flt] = (b.rec.afv[t.flt] || 0) + d; }   // makeProf (game.js) lægger den på profilen
    if (t.yld && d >= 1) b.yld = (b.yld || 1) * t.yld;
  }
  function logAfv(g, t, ok, auto) {
    var a = g.afv = g.afv || { ok: 0, bad: 0, hist: [] };
    if (ok) { a.ok++; if (!auto) { g.flags = g.flags || {}; g.flags.afvigKlaret = true; } } else a.bad++;   // mission lab3
    a.hist.push({ t: t.id, ok: !!ok, auto: !!auto, d: Date.now() });
    while (a.hist.length > 50) a.hist.shift();
    if (window.Lab && Lab.afvigelseLoest) try { Lab.afvigelseLoest(t.id, ok); } catch (e) { /* valgfri */ }
    if (window.DA) DA.save();
  }
  function auto(b, t, g, hvem) {   // spilleren er ikke til stede: lille tab (+0,4), ingen genopfriskning, ingen modal
    anvend(b, t, 0.4); logAfv(g, t, false, true);
    if (window.DA && !DA.inLesson) DA.toast('⚠️ ' + t.titel + (hvem ? ': ' + hvem + ' klarede den med et lille tab' : ': klaret med et lille tab'));
  }

  function vis(b, t, g) {
    var rig = t.valg[0], ord = DA.shuffle(t.valg.map(function (v, i) { return i; }));
    var h = '<div class="st-head"><span class="st-icon">' + t.ikon + '</span><div><h3>Afvigelse: ' + esc(t.titel) + '</h3><small>' + esc(batchNavn(b)) + '</small></div></div><p>' + esc(t.tekst) + '</p><p class="muted"><b>Hvad gør du?</b></p><div class="opts afv-opts">' +
      ord.map(function (i) { return '<button class="opt" data-i="' + i + '"><span>' + esc(t.valg[i]) + '</span></button>'; }).join('') + '</div><div class="afv-fb"></div>';
    var m = DA.modal(h, { cls: 'station', locked: true });
    Array.prototype.forEach.call(m.querySelectorAll('.opt'), function (btn) {
      btn.onclick = function () {
        var ok = +btn.dataset.i === 0;
        Array.prototype.forEach.call(m.querySelectorAll('.opt'), function (x) { x.disabled = true; if (+x.dataset.i === 0) x.classList.add('right'); });
        if (!ok) btn.classList.add('wrong');
        if (ok) { DA.sound && DA.sound('ding'); logAfv(g, t, true); }
        else { anvend(b, t, 1.5); logAfv(g, t, false); if (DA.CARDS[t.kort]) DA.srsAnswer(t.kort, false); }
        m.querySelector('.afv-fb').innerHTML = '<p class="muted"><b>' + (ok ? '✓ Batchen er reddet. ' : 'Det gik ikke helt. ') + '</b>' + esc(t.hint) + (ok ? '' : ' Spørgsmålet er sat i genopfriskning.') + '</p><button class="btn green wide afv-ok">OK</button>';
        m.querySelector('.afv-ok').onclick = function () { DA.closeModal(); };
      };
    });
  }
  function batchNavn(b) { return (b.t === 'rum' || b.src === 'rum' || b.t === 'romwash' ? 'Rom' : 'Whisky') + (b.batch ? ' · batch #' + b.batch : ''); }

  function pump() {
    var g = G(); if (!g || !kø.length || !window.DA) return;
    if (document.querySelector('.modal-bg') || DA.inLesson || DA.tab !== 'build') return;
    var x = kø.shift(); vis(x.b, x.t, g);
  }

  function vaelg(b, trin) {
    var s = STEP[trin], mulige = TYPER.filter(function (t) { return t.trin === s && done(t.lek) && DA.CARDS[t.kort]; });
    return mulige.length ? mulige[Math.floor(Math.random() * mulige.length)] : null;
  }
  function loes(b, t, opt) {
    var g = G(); if (!g) return;
    var weg = (opt && opt.staff) || !window.DA || DA.inLesson || DA.tab !== 'build';
    if (weg) { auto(b, t, g, opt && opt.staff); return; }   // enklest: ingen kø, intet irriterende. Kun et lille tab
    if (kø.length >= 2) { auto(b, t, g); return; }
    kø.push({ b: b, t: t }); pump();
    if (!timer) timer = setInterval(pump, 2500);
  }

  // Kaldes af game.js (// F2-hook) når et trin er færdigt. batch = buf-posten. opt.staff = navn, hvis en ansat kørte trinnet.
  function onBatch(batch, trin, opt) {
    if (!batch || !batch.rec || !window.DA) return null;
    var url = /[?&]afvig=1/.test(location.search) && !!(DA.S && (DA.S.testSkip || DA.S.testSpil));   // kun i testspil
    var t = null;
    batch.afvD = batch.afvD || {}; var s = STEP[trin]; if (!s || batch.afvD[s]) return null;
    if (tvang) { t = TYPER.filter(function (x) { return x.id === tvang; })[0]; tvang = null; }
    else if (url || Math.random() < rate(batch)) t = vaelg(batch, trin);
    if (!t) return null;
    batch.afvD[s] = 1; loes(batch, t, opt); return t.id;
  }
  function trigger(batch, typeId, opt) { var t = TYPER.filter(function (x) { return x.id === typeId; })[0]; if (t) { loes(batch, t, opt); return true; } return false; }
  // game.js kender ikke længere afvig.js: den udsender 'batchDone', og her lytter vi (kun trin med opskrift, ikke i lektioner)
  if (window.Hooks) Hooks.on('batchDone', function (d) { if (!d.quiet && d.out && d.out.rec) setTimeout(function () { onBatch(d.batch, d.station, { staff: d.staff }); }, 0); });
  return { onBatch: onBatch, trigger: trigger, force: function (id) { tvang = id || null; }, TYPER: TYPER, rate: rate, queue: kø, pump: pump };
})();

