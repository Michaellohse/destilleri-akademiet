// hooks.js - lille hændelsesbus, så filer kan reagere på spillet uden at game.js kender dem. Loades før game.js.
// API: Hooks.on(navn, fn) -> afmeldingsfunktion, Hooks.off(navn, fn), Hooks.emit(navn, data).
// Hændelser fra game.js: batchDone {station, out, batch, quiet, staff}, caskFilled {cask}, caskTapped {cask, n, single, sku},
//   stationPanel {id, uid, html: []} (skub HTML-tekst ind i data.html, den kommer i stationens panel), tick {t}.
// En fejl i en lytter logges, men stopper hverken spillet eller de andre lyttere.
var Hooks = (function () {
  'use strict';
  var L = {};
  function on(navn, fn) { (L[navn] = L[navn] || []).push(fn); return function () { off(navn, fn); }; }
  function off(navn, fn) { if (L[navn]) L[navn] = L[navn].filter(function (f) { return f !== fn; }); }
  function emit(navn, data) {
    (L[navn] || []).slice().forEach(function (f) { try { f(data); } catch (e) { if (window.console) console.error('Hooks ' + navn, e); } });
    return data;
  }
  return { on: on, off: off, emit: emit };
})();
