// illos-c.js – fase 7: hybridanlæg (l26), forsøgsgraf (l21) og temperaturcyklus i fadet (l28). Samme format som illos-b.js (viewBox 320x180).
window.ILLOS = Object.assign(window.ILLOS || {}, {
  'sa-volume': `<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Overflade og volumen: et lille fad på 50 L har ca. 1,6 gange så meget træ pr. liter som et 200 L-fad, et 700 L-fad kun ca. 0,66 gange. Derfor modner små fade hurtigere og store langsommere">
<rect x="4" y="4" width="312" height="172" rx="18" fill="#eef7ff" stroke="#cfe3f5" stroke-width="2"/>
<g font-family="sans-serif"><g><rect x="46" y="98" width="33" height="42" rx="8" fill="#c98a4b" stroke="#3c3c3c" stroke-width="2.5"/><path d="M46 108H78M46 130H78" stroke="#3c3c3c" stroke-width="2"/><text x="62" y="158" text-anchor="middle" font-size="12" font-weight="800" fill="#4b4b4b">50 L</text><text x="62" y="90" text-anchor="middle" font-size="13" font-weight="800" fill="#d33131">×1,6</text></g><g><rect x="125" y="76" width="51" height="64" rx="12" fill="#c98a4b" stroke="#3c3c3c" stroke-width="2.5"/><path d="M125 92H175M125 124H175" stroke="#3c3c3c" stroke-width="2"/><text x="150" y="158" text-anchor="middle" font-size="12" font-weight="800" fill="#4b4b4b">200 L</text><text x="150" y="68" text-anchor="middle" font-size="13" font-weight="800" fill="#d33131">×1</text></g><g><rect x="220" y="53" width="68" height="87" rx="16" fill="#c98a4b" stroke="#3c3c3c" stroke-width="2.5"/><path d="M220 75H288M220 118H288" stroke="#3c3c3c" stroke-width="2"/><text x="254" y="158" text-anchor="middle" font-size="12" font-weight="800" fill="#4b4b4b">700 L</text><text x="254" y="45" text-anchor="middle" font-size="13" font-weight="800" fill="#d33131">×0,66</text></g></g>
<text x="160" y="22" text-anchor="middle" font-size="12" font-weight="700" fill="#4b4b4b" font-family="sans-serif">træ pr. liter sprit</text>
</svg>`,
  'wood-chem': `<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Træets kemi: lignin giver vanilje, hemicellulose giver karamel og ristede noter, tanniner giver tør, sammentrækkende smag, og eg-lactoner giver kokos">
<rect x="4" y="4" width="312" height="172" rx="18" fill="#eef7ff" stroke="#cfe3f5" stroke-width="2"/>
<rect x="22" y="22" width="80" height="136" rx="10" fill="#d9a066" stroke="#3c3c3c" stroke-width="2.5"/>
<g fill="none" stroke="#9a5224" stroke-width="2"><path d="M34 30Q44 90 34 150M52 30Q62 90 52 150M70 30Q80 90 70 150M88 30Q96 90 88 150"/></g>
<rect x="22" y="22" width="80" height="12" rx="6" fill="#3c2a1e"/>
<text x="62" y="172" text-anchor="middle" font-size="11" font-weight="700" fill="#4b4b4b" font-family="sans-serif">fadstav</text>
<g font-family="sans-serif" font-size="12" font-weight="700">
<g transform="translate(0 0)"><path d="M104 40H150" stroke="#3c3c3c" stroke-width="2"/><path d="M150 40l-6-4v8z" fill="#3c3c3c"/><rect x="154" y="28" width="152" height="24" rx="12" fill="#fff6d6" stroke="#ffc800" stroke-width="2"/><text x="230" y="44" text-anchor="middle" fill="#4b4b4b">lignin → vanilje</text></g>
<g transform="translate(0 34)"><path d="M104 40H150" stroke="#3c3c3c" stroke-width="2"/><path d="M150 40l-6-4v8z" fill="#3c3c3c"/><rect x="154" y="28" width="152" height="24" rx="12" fill="#ffe7d1" stroke="#e07b39" stroke-width="2"/><text x="230" y="44" text-anchor="middle" fill="#4b4b4b">hemicellulose → karamel</text></g>
<g transform="translate(0 68)"><path d="M104 40H150" stroke="#3c3c3c" stroke-width="2"/><path d="M150 40l-6-4v8z" fill="#3c3c3c"/><rect x="154" y="28" width="152" height="24" rx="12" fill="#f4dede" stroke="#a5523a" stroke-width="2"/><text x="230" y="44" text-anchor="middle" fill="#4b4b4b">tanniner → tørhed</text></g>
<g transform="translate(0 102)"><path d="M104 40H150" stroke="#3c3c3c" stroke-width="2"/><path d="M150 40l-6-4v8z" fill="#3c3c3c"/><rect x="154" y="28" width="152" height="24" rx="12" fill="#eef7e6" stroke="#58a700" stroke-width="2"/><text x="230" y="44" text-anchor="middle" fill="#4b4b4b">eg-lactoner → kokos</text></g>
</g>
</svg>`,
  'hybrid': `<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Hybridanlæg: kedlen i bunden, kolonnen med plader over, dephlegmatoren øverst køler noget af dampen, så det tunge løber tilbage (reflux), og kun den lette damp går videre til køleren">
<rect x="4" y="4" width="312" height="172" rx="18" fill="#eef7ff" stroke="#cfe3f5" stroke-width="2"/>
<path d="M40 112Q40 92 70 92H110Q140 92 140 112V146Q140 160 126 160H54Q40 160 40 146Z" fill="#e07b39" stroke="#3c3c3c" stroke-width="2.5"/>
<text x="90" y="134" text-anchor="middle" font-size="12" font-weight="800" fill="#fff" font-family="sans-serif">kedel</text>
<rect x="78" y="36" width="24" height="58" fill="#f3c08f" stroke="#3c3c3c" stroke-width="2.5"/>
<g stroke="#9a5224" stroke-width="2.5"><path d="M78 50H102M78 64H102M78 78H102"/></g>
<rect x="72" y="16" width="36" height="22" rx="5" fill="#bfe6ff" stroke="#3c3c3c" stroke-width="2.5"/>
<path d="M66 22H72M108 32H114" stroke="#1899d6" stroke-width="3" stroke-linecap="round"/>
<path d="M108 22H160Q170 22 170 32V44" fill="none" stroke="#9a5224" stroke-width="6" stroke-linecap="round"/>
<rect x="158" y="44" width="26" height="70" rx="6" fill="#bfe6ff" stroke="#3c3c3c" stroke-width="2.5"/>
<path d="M171 114V130" stroke="#3c3c3c" stroke-width="2.5"/>
<path d="M163 130H179L177 150H165Z" fill="#fff" stroke="#3c3c3c" stroke-width="2"/>
<path d="M90 40V88" stroke="#1cb0f6" stroke-width="2" stroke-dasharray="3 5"><animate attributeName="stroke-dashoffset" values="0;16" dur="1.2s" repeatCount="indefinite"/></path>
<g font-family="sans-serif" font-size="12" font-weight="700" fill="#4b4b4b">
<text x="198" y="28">dephlegmator:</text><text x="198" y="42">køler, det tunge</text><text x="198" y="56">løber tilbage</text>
<text x="198" y="82">plader: flere</text><text x="198" y="96">trin = lettere</text><text x="198" y="110">og renere sprit</text>
<text x="198" y="146">køler → new make</text>
</g>
</svg>`,
  'experience': `<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Oplevelsestrappen: råvare, vare, service og oplevelse. For hvert trin stiger værdien for kunden.">
<rect x="4" y="4" width="312" height="172" rx="18" fill="#fff4f8" stroke="#f6cfe0" stroke-width="2"/>
<g stroke="#3c3c3c" stroke-width="2.2">
<rect x="18" y="128" width="70" height="34" rx="6" fill="#e9dccb"/>
<rect x="88" y="104" width="70" height="58" rx="6" fill="#f2c27b"/>
<rect x="158" y="80" width="70" height="82" rx="6" fill="#ffb020"/>
<rect x="228" y="56" width="74" height="106" rx="6" fill="#ff4b8b"/>
</g>
<g font-family="sans-serif" font-weight="800" font-size="12" text-anchor="middle" fill="#3c3c3c">
<text x="53" y="150">råvare</text><text x="123" y="138">vare</text><text x="193" y="126">service</text><text x="265" y="114" fill="#fff">oplevelse</text>
</g>
<g font-size="20" text-anchor="middle">
<text x="53" y="122">🌾</text><text x="123" y="98">🍾</text><text x="193" y="74">🥃</text><text x="265" y="50">🎭</text>
</g>
<path d="M30 40Q120 14 214 30" fill="none" stroke="#d62f6f" stroke-width="3" stroke-linecap="round" stroke-dasharray="6 5"/><path d="M214 30l-9-6 1 11z" fill="#d62f6f"/>
<text x="96" y="22" font-family="sans-serif" font-size="12" font-weight="800" fill="#d62f6f">mere værdi</text>
</svg>`,
  'trial': `<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Forsøgsgraf: målinger ved fem niveauer af én variabel. Målingerne spreder sig (støj), og det grønne bånd er operationsvinduet, hvor resultatet er godt og stabilt">
<rect x="4" y="4" width="312" height="172" rx="18" fill="#eef7ff" stroke="#cfe3f5" stroke-width="2"/>
<rect x="128" y="26" width="92" height="118" rx="6" fill="#d7f5c8" stroke="#58a700" stroke-width="2" stroke-dasharray="5 4"/>
<text x="174" y="40" text-anchor="middle" font-size="12" font-weight="800" fill="#3f7d00" font-family="sans-serif">vindue</text>
<path d="M40 22V144H300" fill="none" stroke="#3c3c3c" stroke-width="2.5" stroke-linecap="round"/>
<path d="M60 124Q110 60 160 58T290 120" fill="none" stroke="#1cb0f6" stroke-width="3" stroke-linecap="round" opacity=".55"/>
<g fill="#ffc800" stroke="#3c3c3c" stroke-width="1.6">
<circle cx="60" cy="118" r="5"/><circle cx="60" cy="132" r="5"/><circle cx="60" cy="110" r="5"/>
<circle cx="105" cy="80" r="5"/><circle cx="105" cy="96" r="5"/><circle cx="105" cy="72" r="5"/>
<circle cx="150" cy="58" r="5"/><circle cx="150" cy="64" r="5"/><circle cx="150" cy="54" r="5"/>
<circle cx="195" cy="62" r="5"/><circle cx="195" cy="56" r="5"/><circle cx="195" cy="68" r="5"/>
<circle cx="245" cy="92" r="5"/><circle cx="245" cy="78" r="5"/><circle cx="245" cy="104" r="5"/>
<circle cx="290" cy="118" r="5"/><circle cx="290" cy="130" r="5"/><circle cx="290" cy="106" r="5"/>
</g>
<text x="170" y="164" text-anchor="middle" font-size="12" font-weight="700" fill="#4b4b4b" font-family="sans-serif">én variabel, fx gæringstid →</text>
<text x="22" y="86" text-anchor="middle" font-size="12" font-weight="700" fill="#4b4b4b" font-family="sans-serif" transform="rotate(-90 22 86)">måling</text>
</svg>`,
  'temp-cycle': `<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Temperaturcyklus: nogle mener, at spritten presses ind i træet, når det er varmt, og trækker smag med ud, når det er koldt. Varmen giver hurtigere udtræk, men større tab">
<rect x="4" y="4" width="312" height="172" rx="18" fill="#eef7ff" stroke="#cfe3f5" stroke-width="2"/>
<path d="M18 44Q58 14 98 44T178 44T258 44T298 44" fill="none" stroke="#ff4b4b" stroke-width="3" stroke-linecap="round"/>
<text x="58" y="20" text-anchor="middle" font-size="12" font-weight="800" fill="#d33131" font-family="sans-serif">varmt</text>
<text x="138" y="76" text-anchor="middle" font-size="12" font-weight="800" fill="#1899d6" font-family="sans-serif">koldt</text>
<g transform="translate(70 92)">
<rect x="-46" y="0" width="92" height="66" rx="14" fill="#c98a4b" stroke="#3c3c3c" stroke-width="2.5"/>
<rect x="-46" y="0" width="16" height="66" fill="#9a5b2a"/><rect x="30" y="0" width="16" height="66" fill="#9a5b2a"/>
<rect x="-30" y="10" width="60" height="46" rx="6" fill="#f2b84b" opacity=".9"/>
<path d="M-26 33H-40M26 33H40" stroke="#d33131" stroke-width="3" stroke-linecap="round"/>
<path d="M-40 33l6-5v10zM40 33l-6-5v10z" fill="#d33131"/>
<text x="0" y="82" text-anchor="middle" font-size="12" font-weight="700" fill="#4b4b4b" font-family="sans-serif">ind i træet</text>
</g>
<g transform="translate(240 92)">
<rect x="-46" y="0" width="92" height="66" rx="14" fill="#c98a4b" stroke="#3c3c3c" stroke-width="2.5"/>
<rect x="-46" y="0" width="16" height="66" fill="#9a5b2a"/><rect x="30" y="0" width="16" height="66" fill="#9a5b2a"/>
<rect x="-30" y="10" width="60" height="46" rx="6" fill="#d9952f" opacity=".9"/>
<path d="M-40 33H-26M40 33H26" stroke="#1899d6" stroke-width="3" stroke-linecap="round"/>
<path d="M-26 33l-6-5v10zM26 33l6-5v10z" fill="#1899d6"/>
<text x="0" y="82" text-anchor="middle" font-size="12" font-weight="700" fill="#4b4b4b" font-family="sans-serif">ud med smag</text>
</g>
<path d="M126 125H184" stroke="#3c3c3c" stroke-width="2.5" stroke-dasharray="4 4"/><path d="M184 125l-7-5v10z" fill="#3c3c3c"/>
</svg>`,
  // 2.2 LEKT (C17): ølbillede til "Pilsner mod IPA" i stedet for whiskyens aromahjul
  'beer-styles': `<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="To øl: en lys, klar pilsner med lidt blød humle og en ravfarvet IPA med masser af humle">
<rect x="4" y="4" width="312" height="172" rx="18" fill="#fff8e1" stroke="#f0dfae" stroke-width="2"/>
<g stroke="#3c3c3c" stroke-width="2.5" stroke-linejoin="round">
<path d="M58 40H102L96 140H64Z" fill="#ffe98a"/><path d="M58 40H102L101 56H59Z" fill="#fff"/>
<path d="M64 140H96V148H64Z" fill="#e9e9e9"/>
<path d="M198 46H252L246 140H204Z" fill="#e8952f"/><path d="M198 46H252L251 62H199Z" fill="#fff"/>
<path d="M204 140H246V148H204Z" fill="#e9e9e9"/>
</g>
<g fill="#fff" opacity=".7"><circle cx="72" cy="110" r="2.5"/><circle cx="84" cy="90" r="2"/><circle cx="78" cy="125" r="2"/><circle cx="216" cy="112" r="2.5"/><circle cx="230" cy="94" r="2"/></g>
<g stroke="#3c3c3c" stroke-width="2" fill="#a8d96a" stroke-linejoin="round"><g transform="translate(128 80)"><path d="M0 -14C-3 -14-5-12-5-10L-9-4C-11 2-9 9-4 12L0 16 4 12C9 9 11 2 9 -4L5 -10C5 -12 3 -14 0 -14Z"/><path d="M-7 -2L0 3 7 -2M-7 6L0 11 7 6M-4 -8L0 -5 4 -8" fill="none"/><path d="M0 -14V-19" fill="none"/></g></g>
<g stroke="#3c3c3c" stroke-width="2" fill="#7cc242" stroke-linejoin="round"><g transform="translate(274 62)"><path d="M0 -14C-3 -14-5-12-5-10L-9-4C-11 2-9 9-4 12L0 16 4 12C9 9 11 2 9 -4L5 -10C5 -12 3 -14 0 -14Z"/><path d="M-7 -2L0 3 7 -2M-7 6L0 11 7 6M-4 -8L0 -5 4 -8" fill="none"/><path d="M0 -14V-19" fill="none"/></g><g transform="translate(288 96)"><path d="M0 -14C-3 -14-5-12-5-10L-9-4C-11 2-9 9-4 12L0 16 4 12C9 9 11 2 9 -4L5 -10C5 -12 3 -14 0 -14Z"/><path d="M-7 -2L0 3 7 -2M-7 6L0 11 7 6M-4 -8L0 -5 4 -8" fill="none"/><path d="M0 -14V-19" fill="none"/></g><g transform="translate(270 126)"><path d="M0 -14C-3 -14-5-12-5-10L-9-4C-11 2-9 9-4 12L0 16 4 12C9 9 11 2 9 -4L5 -10C5 -12 3 -14 0 -14Z"/><path d="M-7 -2L0 3 7 -2M-7 6L0 11 7 6M-4 -8L0 -5 4 -8" fill="none"/><path d="M0 -14V-19" fill="none"/></g></g>
<g font-family="Nunito, Arial, sans-serif" font-weight="800" fill="#3c3c3c" text-anchor="middle">
<text x="80" y="30" font-size="15">Pilsner</text><text x="225" y="36" font-size="15">IPA</text>
<text x="80" y="166" font-size="11">Lys, ren, let bitter</text><text x="225" y="166" font-size="11">Masser af humle og duft</text></g>
</svg>`
});
