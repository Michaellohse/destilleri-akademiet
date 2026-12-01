// 2.2 fase F (fund 10): spillets egne ikoner i stedet for emoji i HUD, faner, værktøjsknapper og chips.
// Én stil: tyk mørkebrun streg, kobber- og cremefyld (samme familie som Kobbi og kobberkedlerne).
// Brug: IK('byg') giver en <svg>-streng. Emoji i lektionstekst og bobler bliver, hvor de er.
(function () {
  const S = '#4a2814', K = '#d9804a', K2 = '#a9552a', C = '#f7e8c9', R = '#cf5a3c';
  const f = c => ` fill="${c}"`;
  const P = {
    // knaprækken
    byg: `<path d="M4.6 19.4 12.6 11.4" stroke-width="5.6"/><path d="M4.6 19.4 12.6 11.4" stroke="${C}" stroke-width="1.8"/><path d="M11.8 3.4 19.6 11.2 16.2 14.6 8.4 6.8z"${f(K)}/>`,
    maal: `<circle cx="12" cy="12" r="9"${f(C)}/><circle cx="12" cy="12" r="5.4"${f(K)}/><circle cx="12" cy="12" r="1.8"${f(S)}/>`,
    processer: `<path d="M7.5 3.5h9c0 4-4.5 6-4.5 8.5s4.5 4.5 4.5 8.5h-9c0-4 4.5-6 4.5-8.5S7.5 7.5 7.5 3.5z"${f(C)}/><path d="M9.6 19.4h4.8c-.5-1.8-2.4-2.8-2.4-4.2 0 1.4-1.9 2.4-2.4 4.2z" stroke-width="1.2"${f(K)}/><path d="M5.5 3.5h13M5.5 20.5h13"/>`,
    lager: `<rect x="3.5" y="9" width="17" height="11.5" rx="1.4"${f(K)}/><rect x="2.8" y="4.5" width="18.4" height="5" rx="1.3"${f(C)}/><path d="M9 9.5v11M15 9.5v11"/>`,
    tips: `<path d="M12 2.8a6.7 6.7 0 0 0-4 12.1c.8.6 1.2 1.4 1.2 2.3h5.6c0-.9.4-1.7 1.2-2.3A6.7 6.7 0 0 0 12 2.8z"${f(C)}/><rect x="9" y="17.2" width="6" height="4" rx="1.2"${f(K)}/><path d="M10 10.5l2 2.3 2-2.3" stroke="${K2}" stroke-width="1.8"/>`,
    ansatte: `<circle cx="16.2" cy="7.2" r="3"${f(K)}/><path d="M11.4 19.5a4.8 4.8 0 0 1 9.6 0z"${f(K)}/><circle cx="8.8" cy="8.6" r="3.4"${f(C)}/><path d="M2.8 20.8a6 6 0 0 1 12 0z"${f(C)}/>`,
    // fanerne
    laer: `<path d="M6.5 11.2v4.6c0 1.7 2.5 3.2 5.5 3.2s5.5-1.5 5.5-3.2v-4.6L12 13.8z"${f(C)}/><path d="M2.5 9.3 12 4.8l9.5 4.5-9.5 4.5z"${f(K)}/><path d="M20.2 10v5.6"/><circle cx="20.2" cy="16.8" r="1.3"${f(S)}/>`,
    destilleri: `<path d="M11.5 9V5.8A2.8 2.8 0 0 1 14.3 3h2.9l3.6 4.4"/><path d="M4.5 19.5v-5.6a6 6 0 0 1 12 0v5.6z"${f(K)}/><path d="M7.4 13.4a3 3 0 0 1 2.6-2.4" stroke="${C}" stroke-width="1.8"/><rect x="2.8" y="19" width="15.4" height="2.8" rx=".9"${f(C)}/>`,
    salg: `<path d="M8.5 7.5h7l-1.2-3.4c-.3-.9-1.3-1.6-2.3-1.6s-2 .7-2.3 1.6z"${f(K)}/><path d="M8.5 7.5C4.6 10 3.6 14 3.9 17.2 4.1 19.5 6 21 8.5 21h7c2.5 0 4.4-1.5 4.6-3.8.3-3.2-.7-7.2-4.6-9.7z"${f(C)}/><circle cx="12" cy="14.6" r="3.3"${f(K)}/>`,
    profil: `<path d="M4 21a8 8 0 0 1 16 0z"${f(K)}/><circle cx="12" cy="8" r="4.4"${f(C)}/>`,
    // værktøjsknapper
    indret: `<path d="M15 3a5 5 0 0 0-4.6 6.9l-6.6 6.6a2.1 2.1 0 0 0 3 3l6.6-6.6A5 5 0 0 0 20.8 8l-3 3-3.2-.8-.8-3.2 3-3A5 5 0 0 0 15 3z"${f(K)}/><circle cx="5.9" cy="18.1" r=".6"${f(S)}/>`,
    zoomind: `<path d="M12 5v14M5 12h14" stroke-width="3"/>`,
    zoomud: `<path d="M5 12h14" stroke-width="3"/>`,
    drejh: `<circle cx="12" cy="12" r="2.6"${f(K)}/><path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M17.6 2.8v4.6H13"/>`,
    drejv: `<circle cx="12" cy="12" r="2.6"${f(K)}/><path d="M5 12a7 7 0 1 0 2.05-4.95"/><path d="M6.4 2.8v4.6H11"/>`,
    visalt: `<rect x="7.5" y="7.5" width="9" height="9" rx="1.6"${f(K)}/><path d="M3.5 8.2V3.5h4.7M15.8 3.5h4.7v4.7M20.5 15.8v4.7h-4.7M8.2 20.5H3.5v-4.7"/>`,
    // chips
    flaske: `<path d="M10 2.5h4v4.6c2 1 3 2.6 3 4.6V20a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 20v-8.3c0-2 1-3.6 3-4.6z"${f(K)}/><rect x="7" y="12.5" width="10" height="5"${f(C)}/>`,
    fad: `<path d="M6 3.5h12c1.5 2.5 2 5.5 2 8.5s-.5 6-2 8.5H6C4.5 18 4 15 4 12s.5-6 2-8.5z"${f(K)}/><path d="M4.4 8h15.2M4.4 16h15.2"/><path d="M12 4v16" stroke="${C}" stroke-width="1.6"/>`,
    kendskab: `<path d="M3.5 9.3h3.8l9.2-5v15.4l-9.2-5H3.5z"${f(K)}/><path d="M7.3 14.7l1.4 5h2.7l-1-4.2"${f(C)}/><path d="M19.6 9.2a3.6 3.6 0 0 1 0 5.6"/>`,
    stjerne: `<path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z"${f(K)}/><path d="M12 7.6l1.2 2.6" stroke="${C}" stroke-width="1.6"/>`,
    hjerte: `<path d="M12 20.5S3 15 3 9.2A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 9 2.2c0 5.8-9 11.3-9 11.3z"${f(R)}/><path d="M7.2 9.4a2 2 0 0 1 1.6-1.6" stroke="${C}" stroke-width="1.6"/>`,
    flamme: `<path d="M12 2.5c1 3.4 6.5 6 6.5 11.4A6.5 6.5 0 0 1 5.5 13.9c0-3 1.7-4.6 3-6 .3 2 1.3 3 2.2 3.4C10.4 8 11 5 12 2.5z"${f(K)}/><path d="M12 20.4a2.8 2.8 0 0 1-2.8-2.8c0-2 1.8-3.1 2.8-4.8 1 1.7 2.8 2.8 2.8 4.8a2.8 2.8 0 0 1-2.8 2.8z"${f(C)}/>`
  };
  // Nøgle -> svg-streng. Ukendt nøgle giver en tom streng (så en tastefejl aldrig vælter brugerfladen).
  function IK(name) {
    const p = P[name]; if (!p) return '';
    return `<svg class="ik-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="${S}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  }
  IK.names = Object.keys(P);
  // Fyld faste pladser i index.html (fanerne): <span data-ik="laer"></span>
  IK.fill = (root) => (root || document).querySelectorAll('[data-ik]').forEach(el => { if (!el.firstChild) el.innerHTML = IK(el.dataset.ik); });
  window.IK = IK;
  if (document.readyState !== 'loading') IK.fill(); else document.addEventListener('DOMContentLoaded', () => IK.fill());
})();
