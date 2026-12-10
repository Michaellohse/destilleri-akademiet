// 3D-visning af destilleriet med three.js i en varm, mættet "farm-spil"-stil:
// ø med græs, brostensstier og vej, bygninger med bindingsværk, mursten og gavle,
// maskiner med malet skygge, bløde skygger, liv (arbejdere, høns, ænder, sommerfugle,
// lastbil, vindmølle, bygmark i vinden). game.js styrer spillet og giver data via en "bridge".
// Falder tilbage til SVG uden WebGL.
(() => {
  'use strict';
  const T = window.THREE;
  if (!T) return;
  try { const c = document.createElement('canvas'); if (!(c.getContext('webgl2') || c.getContext('webgl'))) return; } catch (e) { return; }

  // ------------------------------------------------------------------ grundlag
  let renderer, scene, camera, bridge = null, container = null, overlay = null, raf = 0, running = false;
  let COLS = 22, ROWS = 15;
  const clock = new T.Clock();
  const view = { tx: -8.5, tz: -4.5, zoom: 1.3, rot: 0 };
  const TM_EXP = 0.6;   // 2.2 fase F: hovedscenens ACES-eksponering (ejerens valg 16/11)
  const groups = {};              // statisk, zoner, objekter, rør, placering, folk, dyr
  const objById = new Map();      // uid -> THREE.Group
  const zoneById = new Map();
  const known = new Set();        // uids set før (til pop-animation)
  let busySet = new Set(), busyZones = new Set();
  let glide = null, sunL = null;   // kamera (3D-grafikeren): glid efter et svirp
  // 2.2 fase B: blødt kamera. camGoal = {tx, tz, zoom, anchor?} trækkes mod i loop(); anchor = jordpunkt, der holdes under et skærmpunkt (musehjul).
  // Drejning: rotQ er den flydende vinkel i kvarte omgange (uden 0-3-ombrydning), rotGoalQ målet; view.rot er stadig heltallet 0-3.
  let camGoal = null, rotQ = 0, rotGoalQ = 0, rotTw = null, wallRot = 0, held = false;
  const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const EDGE = 1.5;   // blød kant: så mange felter ud over grænsen under træk
  const badgeEls = new Map();
  let ghost = null, ghostKey = '', SHARED_TILE = null, SHARED_BEAM = null;
  const people = [], critters = [], animators = [];
  let occGrid = null;
  const uTime = { value: 0 };
  const FLOOR = 0.1, WALL_H = 1.35, WALL_T = 0.14;
  const BAR_DYB = 0.56, BAR_BAG = -0.2, BAR_TRIN = 0.28;   // F22-BARFX: diskens dybde (forkanten ved feltets kant), bartenderens plads bag disken (lokal z) og trinnet, hun står på (ellers skjuler disken hende)

  const rand = (() => { let s = 1234567; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
  const pick = a => a[Math.floor(rand() * a.length)];
  const V3 = (x, y, z) => new T.Vector3(x, y, z);
  const V2 = (x, y) => new T.Vector2(x, y);
  const wx = c => c - COLS / 2, wz = r => r - ROWS / 2;

  // ------------------------------------------------------------------ malede teksturer (canvas)
  function canvasTex(w, h, draw) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    const t = new T.CanvasTexture(cv);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }
  const TEX = {};
  const tex = (key, w, h, draw) => TEX[key] || (TEX[key] = canvasTex(w, h, draw));
  function repTex(base, rx, ry) { const t = base.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); return t; }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function wrapDraw(w, h, x, y, r, f) { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) if (x + dx + r > 0 && x + dx - r < w && y + dy + r > 0 && y + dy - r < h) f(x + dx, y + dy); }
  function softBlob(g, x, y, r, rgb, a) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  function grain(g, x, y, w, h, n, col) { g.strokeStyle = col; g.lineWidth = 1; for (let i = 0; i < n; i++) { const yy = y + rand() * h, xx = x + rand() * w, l = 8 + rand() * 30; g.beginPath(); g.moveTo(xx, yy); g.quadraticCurveTo(xx + l / 2, yy + (rand() - .5) * 3, xx + l, yy); g.stroke(); } }

  const grassTex = () => tex('grass', 512, 512, (g, w, h) => {
    // Varm, naturlig græsgrøn (3D-grafikeren): mindre limegrøn, mere dybde og gyldne strå
    g.fillStyle = '#6aa53c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 54; i++) { const x = rand() * w, y = rand() * h, r = 30 + rand() * 80, k = rand(); wrapDraw(w, h, x, y, r, (X, Y) => softBlob(g, X, Y, r, k < 0.4 ? '134,184,74' : k < 0.8 ? '74,132,48' : '168,176,84', 0.45)); }
    for (let i = 0; i < 4200; i++) { const x = rand() * w, y = rand() * h, l = 3 + rand() * 6, k = rand(); g.strokeStyle = k < 0.45 ? 'rgba(52,104,34,.42)' : k < 0.9 ? 'rgba(160,206,98,.4)' : 'rgba(214,206,120,.45)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - .5) * 2.5, y - l); g.stroke(); }
    for (let i = 0; i < 30; i++) { const x = rand() * w, y = rand() * h; g.fillStyle = 'rgba(58,118,40,.55)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x + Math.cos(k * 2.1) * 3, y + Math.sin(k * 2.1) * 3, 3, 0, Math.PI * 2); g.fill(); } }
  });
  const dirtTex = () => tex('dirt', 256, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#b07a45'); gr.addColorStop(1, '#8a5a30'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 110; i++) { g.fillStyle = rand() < .5 ? 'rgba(90,55,25,.45)' : 'rgba(225,185,125,.35)'; g.beginPath(); g.ellipse(rand() * w, 10 + rand() * (h - 12), 2 + rand() * 5, 1.5 + rand() * 2.5, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#5fae38'; g.fillRect(0, 0, w, 6);
    for (let x = 0; x < w; x += 6) { g.beginPath(); g.moveTo(x, 5); g.lineTo(x + 3, 10 + rand() * 5); g.lineTo(x + 6, 5); g.fill(); }
  });
  const cobbleTex = () => tex('cobble', 256, 256, (g, w, h) => {
    g.fillStyle = '#b39873'; g.fillRect(0, 0, w, h);
    const cols = ['#eadbb8', '#e3d0a8', '#dcc79c', '#f0e3c6', '#d8c093', '#e7d4ae'];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const sw = 52 + rand() * 8, sh = 48 + rand() * 8, x = i * 64 + (j % 2) * 32 + (rand() - .5) * 6, y = j * 64 + (rand() - .5) * 6 + 32;
      wrapDraw(w, h, x, y, 40, (X, Y) => {
        rr(g, X - sw / 2, Y - sh / 2, sw, sh, 16); g.fillStyle = pick(cols); g.fill();
        g.lineWidth = 3; g.strokeStyle = 'rgba(110,85,50,.35)'; g.stroke();
        rr(g, X - sw / 2 + 6, Y - sh / 2 + 5, sw - 20, sh * 0.35, 10); g.fillStyle = 'rgba(255,255,255,.22)'; g.fill();
      });
    }
  });
  const roadTex = () => tex('road', 256, 128, (g, w, h) => {
    g.fillStyle = '#d2ab77'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = rand() < .5 ? 'rgba(150,110,65,.35)' : 'rgba(245,220,175,.45)'; g.beginPath(); g.arc(rand() * w, rand() * h, 1 + rand() * 2.5, 0, Math.PI * 2); g.fill(); }
    [0.3, 0.7].forEach(p => { const gr = g.createLinearGradient(0, h * p - 14, 0, h * p + 14); gr.addColorStop(0, 'rgba(150,105,60,0)'); gr.addColorStop(0.5, 'rgba(150,105,60,.35)'); gr.addColorStop(1, 'rgba(150,105,60,0)'); g.fillStyle = gr; g.fillRect(0, h * p - 14, w, 28); });
    g.fillStyle = 'rgba(120,170,60,.8)'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
  });
  const soilTex = () => tex('soil', 256, 256, (g, w, h) => {
    g.fillStyle = '#9b6a3c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(70,40,18,.35)'; g.fillRect(0, y + 22, w, 8); g.fillStyle = 'rgba(200,150,95,.25)'; g.fillRect(0, y + 4, w, 6); }
    for (let i = 0; i < 180; i++) { g.fillStyle = rand() < .5 ? 'rgba(70,40,18,.45)' : 'rgba(210,165,110,.4)'; g.beginPath(); g.ellipse(rand() * w, rand() * h, 2 + rand() * 4, 1.5 + rand() * 2, 0, 0, Math.PI * 2); g.fill(); }
  });
  const fieldTex = () => tex('field', 128, 128, (g, w, h) => {
    g.fillStyle = '#b9913f'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { g.fillStyle = 'rgba(120,85,30,.45)'; g.fillRect(0, y, w, 5); }
  });
  // gulve (1 tekstur = 1 felt)
  const plankTex = () => tex('plank', 256, 256, (g, w, h) => {
    const cols = ['#dca766', '#d19a58', '#e3b271', '#cc9350'];
    for (let i = 0; i < 4; i++) {
      const y = i * 64, j = 40 + rand() * 170;
      [[0, j], [j, w - j]].forEach(([x, ww], k) => { g.fillStyle = cols[(i + k * 2) % 4]; g.fillRect(x, y, ww, 64); });
      grain(g, 0, y + 6, w, 52, 14, 'rgba(120,70,30,.22)');
      g.fillStyle = 'rgba(90,50,20,.55)'; g.fillRect(0, y, w, 3); g.fillRect(j, y, 3, 64);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, y + 3, w, 4);
      g.fillStyle = 'rgba(80,45,20,.6)'; [[j - 8, y + 14], [j - 8, y + 50], [j + 11, y + 14], [j + 11, y + 50]].forEach(([x, yy]) => { g.beginPath(); g.arc(x, yy, 2.5, 0, 7); g.fill(); });
    }
  });
  const terraTex = () => tex('terra', 256, 256, (g, w, h) => {
    g.fillStyle = '#b89c84'; g.fillRect(0, 0, w, h);
    const cols = ['#d9774a', '#cf6c40', '#e0845a', '#d47148'];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      rr(g, i * 128 + 5, j * 128 + 5, 118, 118, 10); g.fillStyle = cols[(i + j * 2) % 4]; g.fill();
      rr(g, i * 128 + 14, j * 128 + 12, 90, 30, 10); g.fillStyle = 'rgba(255,255,255,.14)'; g.fill();
      for (let k = 0; k < 20; k++) { g.fillStyle = 'rgba(120,50,25,.18)'; g.beginPath(); g.arc(i * 128 + 10 + rand() * 108, j * 128 + 10 + rand() * 108, 1 + rand() * 3, 0, 7); g.fill(); }
    }
  });
  const aquaTex = () => tex('aqua', 256, 256, (g, w, h) => {
    g.fillStyle = '#d6e8e6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { rr(g, i * 128 + 4, j * 128 + 4, 120, 120, 8); g.fillStyle = (i + j) % 2 ? '#f4fbfa' : '#5fc4c6'; g.fill(); rr(g, i * 128 + 12, j * 128 + 10, 92, 26, 8); g.fillStyle = 'rgba(255,255,255,.25)'; g.fill(); }
  });
  const flagTex = () => tex('flag', 256, 256, (g, w, h) => {
    g.fillStyle = '#6f6254'; g.fillRect(0, 0, w, h);
    const cols = ['#a39580', '#9a8b76', '#ad9f8a', '#948570', '#a89a84'];
    [[0, 0, 150, 110], [150, 0, 106, 110], [0, 110, 90, 146], [90, 110, 166, 70], [90, 180, 80, 76], [170, 180, 86, 76]].forEach(([x, y, ww, hh]) => {
      rr(g, x + 4, y + 4, ww - 8, hh - 8, 14); g.fillStyle = pick(cols); g.fill();
      rr(g, x + 10, y + 9, ww - 26, (hh - 8) * 0.3, 10); g.fillStyle = 'rgba(255,255,255,.12)'; g.fill();
    });
  });
  const basketTex = () => tex('basket', 256, 256, (g, w, h) => {
    const cols = ['#7a4f2e', '#6b4428', '#855733', '#5e3b22'];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 3; k++) {
      const horiz = (i + j) % 2 === 0, x = i * 128, y = j * 128;
      g.fillStyle = cols[(i + j + k) % 4];
      if (horiz) g.fillRect(x, y + k * 42.6, 128, 42.6); else g.fillRect(x + k * 42.6, y, 42.6, 128);
      g.fillStyle = 'rgba(30,15,5,.45)';
      if (horiz) g.fillRect(x, y + k * 42.6, 128, 2); else g.fillRect(x + k * 42.6, y, 2, 128);
    }
    grain(g, 0, 0, w, h, 60, 'rgba(40,20,5,.18)');
  });
  // vægge (1 tekstur = 2 enheder bred × hele væghøjden)
  const timberTex = () => tex('timber', 256, 172, (g, w, h) => {
    g.fillStyle = '#f6ead0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 12; i++) softBlob(g, rand() * w, rand() * h, 20 + rand() * 30, '215,195,160', 0.35);
    const pb = h * 0.84; g.fillStyle = '#e8d8c4'; g.fillRect(0, pb, w, h - pb);
    for (let r = 0; r < 3; r++) for (let c = -1; c < 9; c++) { g.fillStyle = ['#b5563c', '#a94d35', '#c0613f'][(r + c + 3) % 3]; g.fillRect(c * 32 + (r % 2) * 16 + 1.5, pb + r * 9.3 + 1.5, 29, 6.5); }
    g.fillStyle = '#5b3a22';
    g.fillRect(0, 0, w, 11); g.fillRect(0, pb - 11, w, 12); g.fillRect(0, h * 0.44, w, 9);
    [0, 128, 256].forEach(x => g.fillRect(x - 6, 0, 12, pb));
    g.lineWidth = 10; g.strokeStyle = '#5b3a22'; g.beginPath(); g.moveTo(8, pb - 10); g.lineTo(120, h * 0.44 + 6); g.moveTo(248, pb - 10); g.lineTo(136, h * 0.44 + 6); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(0, 2, w, 3);
  });
  const brickWallTex = () => tex('brickwall', 256, 172, (g, w, h) => {
    g.fillStyle = '#e7d6c0'; g.fillRect(0, 0, w, h);
    const rows = 10, rh = (h * 0.86) / rows;
    for (let r = 0; r < rows; r++) for (let c = -1; c < 7; c++) { g.fillStyle = ['#b8563b', '#a84d33', '#c2613f', '#9e472f'][(r * 3 + c + 8) % 4]; g.fillRect(c * 42 + (r % 2) * 21 + 1.5, r * rh + 1.5, 39, rh - 3); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(c * 42 + (r % 2) * 21 + 2, r * rh + 2, 38, 3); }
    g.fillStyle = '#9d948a'; g.fillRect(0, h * 0.86, w, h * 0.14); g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(0, h * 0.86, w, 3);
  });
  const brickTex = () => tex('brick', 128, 64, (g, w, h) => {
    g.fillStyle = '#e2d2bd'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) for (let c = -1; c < 5; c++) { const x = c * 32 + (r % 2 ? 16 : 0); g.fillStyle = ['#b8563b', '#c2613f', '#a84d33'][(r + c + 3) % 3]; g.fillRect(x + 1.5, r * 16 + 1.5, 29, 13); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x + 2, r * 16 + 2, 28, 3); }
  });
  const tealTex = () => tex('teal', 256, 172, (g, w, h) => {
    const cols = ['#58b9bd', '#4fb0b4', '#62c2c4', '#53b4b8'];
    for (let i = 0; i < 8; i++) { g.fillStyle = cols[i % 4]; g.fillRect(i * 32, 0, 32, h); g.fillStyle = 'rgba(20,70,80,.5)'; g.fillRect(i * 32, 0, 2.5, h); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(i * 32 + 3, 0, 4, h); }
    g.fillStyle = '#f4f1e8'; g.fillRect(0, h * 0.88, w, h * 0.12); g.fillRect(0, 0, w, 9);
  });
  const tarTex = () => tex('tar', 256, 172, (g, w, h) => {
    const cols = ['#4a3426', '#3f2c20', '#523a2a', '#45301f'];
    for (let i = 0; i < 10; i++) { g.fillStyle = cols[i % 4]; g.fillRect(i * 25.6, 0, 25.6, h); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(i * 25.6, 0, 2, h); g.fillStyle = 'rgba(255,220,180,.08)'; g.fillRect(i * 25.6 + 3, 0, 3, h); }
    grain(g, 0, 0, w, h * 0.8, 40, 'rgba(0,0,0,.2)');
    g.fillStyle = '#8c8174'; g.fillRect(0, h * 0.82, w, h * 0.18);
    for (let c = 0; c < 8; c++) { g.fillStyle = ['#9a8f82', '#857a6d', '#a3988a'][c % 3]; rr(g, c * 32 + 2, h * 0.84, 28, h * 0.14, 5); g.fill(); }
  });
  const navyTex = () => tex('navy', 256, 172, (g, w, h) => {
    const rail = h * 0.58;
    g.fillStyle = '#22314f'; g.fillRect(0, 0, w, rail);
    g.fillStyle = 'rgba(212,175,90,.6)'; for (let x = 10; x < w; x += 21.33) g.fillRect(x, 0, 1.6, rail);
    g.fillStyle = '#6b4428'; g.fillRect(0, rail, w, h - rail);
    for (let i = 0; i < 4; i++) { g.strokeStyle = 'rgba(255,220,170,.22)'; g.lineWidth = 3; g.strokeRect(i * 64 + 8, rail + 12, 48, h - rail - 28); }
    g.fillStyle = '#c9a24a'; g.fillRect(0, rail - 3, w, 7);
    g.fillStyle = '#3d2616'; g.fillRect(0, h - 10, w, 10);
  });
  function roofTex(hex, thatch) {
    return tex('roof' + hex + thatch, 128, 64, (g, w, h) => {
      const c = new T.Color(hex), d = c.clone().multiplyScalar(0.7), l = c.clone().lerp(new T.Color(0xffffff), 0.2);
      g.fillStyle = '#' + c.getHexString(); g.fillRect(0, 0, w, h);
      if (thatch) { for (let i = 0; i < 260; i++) { g.strokeStyle = rand() < .5 ? '#' + d.getHexString() : '#' + l.getHexString(); g.lineWidth = 1.5; const x = rand() * w, y = rand() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - .5) * 3, y + 10); g.stroke(); } return; }
      for (let r = 0; r < 4; r++) for (let k = -1; k < 5; k++) { const x = k * 32 + (r % 2) * 16, y = r * 16; g.fillStyle = '#' + (k % 2 ? c : l).getHexString(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 32, y); g.lineTo(x + 32, y + 10); g.quadraticCurveTo(x + 16, y + 20, x, y + 10); g.fill(); g.strokeStyle = '#' + d.getHexString(); g.lineWidth = 2; g.stroke(); }
    });
  }
  const epoxyTex = () => tex('epoxy', 256, 256, (g, w, h) => {
    g.fillStyle = '#b9c0c4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) softBlob(g, rand() * w, rand() * h, 30 + rand() * 50, rand() < .5 ? '210,216,220' : '160,168,174', 0.35);
    for (let i = 0; i < 500; i++) { g.fillStyle = rand() < .5 ? 'rgba(90,100,108,.35)' : 'rgba(255,255,255,.4)'; g.fillRect(rand() * w, rand() * h, 1.5, 1.5); }
    g.strokeStyle = 'rgba(80,90,98,.35)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
  });
  // Gulve (3D-grafikeren 2): slebet beton med tilslag, glittebuer og savsnit (destilleriet)
  const concreteTex = () => tex('concrete2', 256, 256, (g, w, h) => {
    g.fillStyle = '#8f8a82'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 34; i++) { const x = rand() * w, y = rand() * h, r = 20 + rand() * 60, c = rand() < .5 ? '168,162,152' : '112,107,100'; wrapDraw(w, h, x, y, r, (X, Y) => softBlob(g, X, Y, r, c, 0.38)); }
    for (let i = 0; i < 1100; i++) { g.fillStyle = pick(['rgba(58,54,50,.38)', 'rgba(214,208,198,.34)', 'rgba(150,126,100,.3)']); g.fillRect(rand() * w, rand() * h, 1 + rand() * 1.5, 1 + rand() * 1.5); }
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 9; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(rand() * w, rand() * h, 40 + rand() * 70, rand() * 6, rand() * 6 + 1.2); g.stroke(); }
    g.fillStyle = 'rgba(38,36,33,.6)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
    g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(0, 2, w, 1); g.fillRect(2, 0, 1, h);
  });
  // Klinker (bryghuset): 2 × 2 varmgrå fliser pr. felt med mørke fuger og let fas
  const tileFloorTex = () => tex('tilefloor', 256, 256, (g, w, h) => {
    g.fillStyle = '#6b645a'; g.fillRect(0, 0, w, h);
    const cols = ['#a89d8e', '#9f9485', '#ada294', '#a3988a'];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const x = i * 128 + 3, y = j * 128 + 3, sz = 122;
      rr(g, x, y, sz, sz, 7); g.fillStyle = cols[(i + j * 2 + (i * j)) % 4]; g.fill();
      g.save(); g.clip();
      for (let k = 0; k < 6; k++) softBlob(g, x + rand() * sz, y + rand() * sz, 18 + rand() * 40, rand() < .5 ? '196,188,174' : '122,113,102', 0.28);
      for (let k = 0; k < 160; k++) { g.fillStyle = rand() < .5 ? 'rgba(80,72,64,.26)' : 'rgba(255,250,240,.2)'; g.fillRect(x + rand() * sz, y + rand() * sz, 1.5, 1.5); }
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 5, y + 3, sz - 10, 3); g.fillRect(x + 3, y + 5, 3, sz - 10);
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x + 5, y + sz - 5, sz - 10, 3); g.fillRect(x + sz - 5, y + 5, 3, sz - 10);
      g.restore();
    }
  });
  // Sildebensparket i røget eg (besøgscentret): beregnet pr. pixel, så mønstret er helt sømløst (periode 8 × plankebredden)
  const herringTex = () => tex('herring', 256, 256, (g, w, h) => {
    const W = 32, L = 4, P = 2 * L, id = g.createImageData(w, h), d = id.data;
    const tH = [...Array(8)].map(() => 0.8 + rand() * 0.34), tV = [...Array(8)].map(() => 0.8 + rand() * 0.34), ph = [...Array(16)].map(() => rand() * 6);
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const x = px / W, y = py / W, mrow = Math.floor(y), dd = ((x - mrow + L) % P + P) % P - L;
      let key, along, across, tone;
      if (dd >= 0) { key = mrow % 8; along = dd / L; across = y - mrow; tone = tH[key]; }
      else { const kb = mrow + Math.floor(dd); key = ((kb % 8) + 8) % 8; along = (y - (kb + 1)) / L; across = dd - Math.floor(dd); tone = tV[key]; key += 8; }
      const grain = 0.93 + 0.07 * Math.sin(across * 38 + Math.sin(along * 7 + ph[key]) * 2.2 + ph[key]) + 0.03 * Math.sin(along * 90 + across * 9);
      const edge = (across < 0.045 || across > 0.955 || along < 0.012 || along > 0.988) ? 0.5 : 1;
      const k = tone * grain * edge;
      const o = (py * w + px) * 4; d[o] = Math.min(255, 150 * k); d[o + 1] = Math.min(255, 99 * k); d[o + 2] = Math.min(255, 57 * k); d[o + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  });
  const earthTex = () => tex('earth', 256, 256, (g, w, h) => {
    // Stampet jord (3D-grafikeren 2): pletterne tegnes sømløst, så felterne ikke danner et skakbræt
    g.fillStyle = '#7d5d40'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { const x = rand() * w, y = rand() * h, r = 16 + rand() * 40, c = rand() < .5 ? '146,112,80' : '98,72,48'; wrapDraw(w, h, x, y, r, (X, Y) => softBlob(g, X, Y, r, c, 0.3)); }
    for (let i = 0; i < 320; i++) { g.fillStyle = pick(['rgba(170,160,145,.75)', 'rgba(120,112,100,.75)', 'rgba(60,40,25,.45)']); g.beginPath(); g.ellipse(rand() * w, rand() * h, 1.2 + rand() * 2.6, 0.9 + rand() * 1.8, rand() * 3, 0, 7); g.fill(); }
  });
  const charcoalTex = () => tex('charcoal', 256, 172, (g, w, h) => {
    const cols = ['#2b2d31', '#26282c', '#303338', '#292b2f'];
    for (let i = 0; i < 12; i++) { g.fillStyle = cols[i % 4]; g.fillRect(i * 21.33, 0, 21.33, h); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(i * 21.33, 0, 1.6, h); g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(i * 21.33 + 3, 0, 3, h); }
    for (let i = 0; i < 70; i++) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; const x = rand() * w, y = rand() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - .5) * 4, y + 8 + rand() * 18); g.stroke(); }
    g.fillStyle = '#b8672d'; g.fillRect(0, h * 0.9, w, 4); g.fillStyle = '#3a3c40'; g.fillRect(0, h * 0.92, w, h * 0.08);
  });
  const corrTex = hex => tex('corr' + hex, 128, 64, (g, w, h) => {
    const c = new T.Color(hex), l = c.clone().lerp(new T.Color(0xffffff), 0.22), d = c.clone().multiplyScalar(0.7);
    for (let x = 0; x < w; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, '#' + d.getHexString()); gr.addColorStop(0.5, '#' + l.getHexString()); gr.addColorStop(1, '#' + d.getHexString()); g.fillStyle = gr; g.fillRect(x, 0, 16, h); }
  });
  const glassTex = () => tex('glass', 64, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d5f1ff'); gr.addColorStop(1, '#7cc4ee'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.moveTo(8, 0); g.lineTo(22, 0); g.lineTo(6, 34); g.lineTo(0, 34); g.lineTo(0, 16); g.fill();
    g.beginPath(); g.moveTo(30, 0); g.lineTo(35, 0); g.lineTo(18, 36); g.lineTo(13, 36); g.fill();
  });
  const woodTex = () => tex('wood', 128, 128, (g, w, h) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = ['#b8793f', '#a86b35', '#c48548', '#9e6331'][i % 4]; g.fillRect(i * 16, 0, 16, h); g.fillStyle = 'rgba(70,40,15,.5)'; g.fillRect(i * 16, 0, 1.5, h); g.fillStyle = 'rgba(255,230,190,.12)'; g.fillRect(i * 16 + 2, 0, 3, h); }
    for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(70,40,15,.18)'; g.beginPath(); const x = rand() * w; g.moveTo(x, rand() * h); g.lineTo(x + 1, rand() * h); g.stroke(); }
  });
  const stripeTex = (a, b) => tex('st' + a + b, 128, 32, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * 16, 0, 16, h); } });
  // varmt lampeskær: lyst øverst ved lampen (v = 1), blødt ud mod siderne og nedad
  const SUN_DIR = new T.Vector3(12, -19, -10).normalize();   // sollysets retning (fra solen i init mod midten)
  // Solplet: tre lyse ruder (vinduets sprosser) med bløde kanter
  const sunPatchTex = () => tex('sunpatch', 128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.filter = 'blur(5px)'; g.fillStyle = '#fff'; const m0 = 12, bar = 7, pw = (w - 2 * m0 - 2 * bar) / 3; for (let i = 0; i < 3; i++) g.fillRect(m0 + i * (pw + bar), m0, pw, h - 2 * m0); g.filter = 'none'; });
  const lampWashTex = () => tex('lampwash', 128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 18, 2, 64, 30, 104); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const dotTex = () => tex('dot', 64, 64, (g, w) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  // tyk, tegneserieagtig dampsky med blød kant og let skygge forneden
  const puffTex = () => tex('puff', 96, 96, (g) => {
    [[48, 50, 30], [30, 56, 20], [66, 56, 21], [48, 34, 22]].forEach(([x, y, r]) => { const gr = g.createRadialGradient(x, y - 4, 2, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.75, 'rgba(240,244,248,.95)'); gr.addColorStop(1, 'rgba(225,232,240,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
  });
  const blobTex = () => tex('blob', 64, 64, (g, w) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(20,35,10,.62)'); gr.addColorStop(0.55, 'rgba(20,35,10,.35)'); gr.addColorStop(1, 'rgba(20,35,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const tileMarkTex = () => tex('tilemark', 64, 64, (g) => { rr(g, 4, 4, 56, 56, 12); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.stroke(); });
  const arrowTex = () => tex('arrow', 128, 128, (g) => {
    g.beginPath(); g.moveTo(40, 8); g.lineTo(88, 8); g.lineTo(88, 62); g.lineTo(116, 62); g.lineTo(64, 120); g.lineTo(12, 62); g.lineTo(40, 62); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#3d7a00'; g.stroke();
    const gr = g.createLinearGradient(0, 8, 0, 120); gr.addColorStop(0, '#9be35a'); gr.addColorStop(1, '#58cc02'); g.fillStyle = gr; g.fill();
    g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(48, 16, 12, 40);
  });
  const waterTex = () => tex('water', 256, 256, (g, w, h) => {
    g.fillStyle = '#4fb4e6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 20; i++) softBlob(g, rand() * w, rand() * h, 30 + rand() * 40, '120,210,250', 0.5);
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.lineCap = 'round';
    for (let i = 0; i < 26; i++) { const x = rand() * w, y = rand() * h, l = 10 + rand() * 18; wrapDraw(w, h, x, y, l, (X, Y) => { g.beginPath(); g.moveTo(X - l / 2, Y); g.quadraticCurveTo(X, Y - 4, X + l / 2, Y); g.stroke(); }); }
  });
  function fitFont(g, text, size, maxW, weight = 900) { do { g.font = `${weight} ${size}px Nunito, "Avenir Next", "Segoe UI", Arial, sans-serif`; size -= 2; } while (g.measureText(text).width > maxW && size > 16); }
  // træskilt med tekst
  // Kobbermønt i stedet for 🪙-emojien på skilte (3D-grafikeren 4): samme stil som .coin-ic i HTML (gradient #ffe2b0 → #f0a35a → #c4692a → #8a4419,
  // mørk kant og en indre ring), i tekstens højde. Emojien ligner en måne på nogle telefoner. Linjen holdes centreret.
  const COIN = '\u{1FA99}';
  function drawCoin(g, cx, cy, R, outline) {
    g.save();
    if (outline) { g.shadowColor = 'transparent'; g.beginPath(); g.arc(cx, cy, R + outline / 2, 0, Math.PI * 2); g.fillStyle = g.strokeStyle; g.fill(); g.restore(); return; }
    const s = R / 10, gr = g.createRadialGradient(cx - 0.3 * R, cy - 0.4 * R, 0, cx - 0.3 * R, cy - 0.4 * R, 1.91 * R);
    [[0, '#ffe2b0'], [0.18, '#ffe2b0'], [0.38, '#f0a35a'], [0.72, '#c4692a'], [1, '#8a4419']].forEach(([o, c]) => gr.addColorStop(o, c));
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = gr; g.fill();
    g.shadowColor = 'transparent';
    g.save(); g.clip(); g.beginPath(); g.arc(cx, cy - 2 * s, R, 0, Math.PI * 2); g.arc(cx, cy, R + 4 * s, 0, Math.PI * 2, true); g.fillStyle = 'rgba(0,0,0,.15)'; g.fill(); g.restore();
    g.beginPath(); g.arc(cx, cy, R - s, 0, Math.PI * 2); g.lineWidth = 2 * s; g.strokeStyle = 'rgba(122,61,20,.55)'; g.stroke();
    g.beginPath(); g.arc(cx, cy, R - 5.75 * s, 0, Math.PI * 2); g.lineWidth = 1.5 * s; g.strokeStyle = 'rgba(122,61,20,.45)'; g.stroke();
    g.restore();
  }
  function coinText(g, ln, x, y, stroke) {
    if (!ln.includes(COIN)) { if (stroke) g.strokeText(ln, x, y); else g.fillText(ln, x, y); return; }
    const pm = /(\d+(?:\.\d+)?)px/.exec(g.font), px = pm ? +pm[1] : 40, R = px * 0.4, gap = px * 0.08, parts = ln.split(COIN);
    let W = 0; parts.forEach((pt, i) => { W += g.measureText(pt).width; if (i < parts.length - 1) W += 2 * R + 2 * gap; });
    const al = g.textAlign; g.textAlign = 'left'; let cx = x - W / 2;
    parts.forEach((pt, i) => {
      if (pt) { if (stroke) g.strokeText(pt, cx, y); else g.fillText(pt, cx, y); cx += g.measureText(pt).width; }
      if (i < parts.length - 1) { cx += gap; drawCoin(g, cx + R, y - px * 0.02, R, stroke ? g.lineWidth : 0); cx += 2 * R + gap; }
    });
    g.textAlign = al;
  }
  function signTex(lines, opt = {}) {
    const key = 'sign' + JSON.stringify([lines, opt]);
    if (TEX[key]) return TEX[key];
    const W = 512, H = opt.h || (lines.length > 1 ? 200 : 124);
    return (TEX[key] = canvasTex(W, H, g => {
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, opt.top || '#d99a5c'); gr.addColorStop(1, opt.bot || '#a8672f');
      rr(g, 8, 8, W - 16, H - 16, 26); g.fillStyle = gr; g.fill();
      g.save(); g.clip(); grain(g, 8, 8, W - 16, H - 16, 40, 'rgba(90,50,20,.22)');
      if (lines.length > 1) { g.fillStyle = 'rgba(90,50,20,.35)'; g.fillRect(8, H * 0.54, W, 4); }
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(8, 12, W, 8); g.restore();
      rr(g, 8, 8, W - 16, H - 16, 26); g.lineWidth = 10; g.strokeStyle = opt.edge || '#6d3f1c'; g.stroke();
      [[30, 30], [W - 30, 30], [30, H - 30], [W - 30, H - 30]].forEach(([x, y]) => { g.fillStyle = '#5a3a20'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(x - 2, y - 2, 2.5, 0, 7); g.fill(); });
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      lines.forEach((ln, i) => {
        const y = lines.length > 1 ? (i ? H * 0.74 : H * 0.33) : H / 2 + 4;
        fitFont(g, ln, i ? (opt.size2 || 46) : (opt.size || 64), W - 90);
        if (i === 0) { g.lineWidth = 11; g.strokeStyle = '#5b3416'; coinText(g, ln, W / 2, y, true); }
        else { g.shadowColor = 'rgba(60,30,10,.9)'; g.shadowOffsetY = 4; }
        g.fillStyle = i ? (opt.fg2 || '#fff4dc') : (opt.fg || '#fff4dc'); coinText(g, ln, W / 2, y);
        g.shadowColor = 'transparent'; g.shadowOffsetY = 0;
      });
    }));
  }
  function boardTex(key, w, h, draw) { return tex('board' + key, w, h, draw); }
  const chalkTex = () => boardTex('chalk', 256, 170, (g, w, h) => {
    g.fillStyle = '#2f3d35'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) softBlob(g, rand() * w, rand() * h, 40, '255,255,255', 0.05);
    g.textAlign = 'center'; g.fillStyle = '#f4f1e6';
    fitFont(g, 'MÆSK', 40, 220, 800); g.fillText('MÆSK', w / 2, 44);
    fitFont(g, '62-68 °C', 44, 220, 900); g.fillStyle = '#ffe28a'; g.fillText('62-68 °C', w / 2, 92);
    g.fillStyle = '#f4f1e6'; fitFont(g, 'ALE 15-22 · LAGER 8-13 °C', 26, 236, 800); g.fillText('ALE 15-22 · LAGER 8-13 °C', w / 2, 140);
  });
  const atexTex = () => boardTex('atex', 128, 128, (g, w, h) => {
    g.fillStyle = '#f5c518'; g.beginPath(); g.moveTo(64, 8); g.lineTo(122, 116); g.lineTo(6, 116); g.closePath(); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#1b1b1b'; g.lineJoin = 'round'; g.stroke();
    g.fillStyle = '#1b1b1b'; g.textAlign = 'center'; g.font = '900 44px Arial, sans-serif'; g.fillText('Ex', 64, 100);
  });
  const etTex = () => boardTex('etanol', 256, 110, (g, w, h) => {
    g.fillStyle = '#f7f2e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8443a'; g.fillRect(0, 0, w, 30);
    g.textAlign = 'center'; g.fillStyle = '#fff'; fitFont(g, 'KOGEPUNKTER', 22, 230, 900); g.fillText('KOGEPUNKTER', w / 2, 23);
    g.fillStyle = '#1b2233'; fitFont(g, 'ETHANOL 78 °C · VAND 100 °C', 26, 236, 800); g.fillText('ETHANOL 78 °C · VAND 100 °C', w / 2, 76);
  });
  const rumTex = () => boardTex('rum', 200, 240, (g, w, h) => {
    g.fillStyle = '#fbf1d9'; g.fillRect(0, 0, w, h); g.fillStyle = '#e0a800'; g.fillRect(0, 0, w, 46);
    g.textAlign = 'center'; g.fillStyle = '#1b2233'; fitFont(g, 'EU-REGEL', 28, 180, 900); g.fillText('EU-REGEL', w / 2, 33);
    g.strokeStyle = '#3f8a33'; g.lineWidth = 8; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(60 + i * 40, 190); g.lineTo(64 + i * 40, 70); g.stroke(); g.fillStyle = '#58a832'; g.beginPath(); g.ellipse(76 + i * 40, 80, 20, 6, -0.6, 0, 7); g.fill(); }
    g.fillStyle = '#1b2233'; fitFont(g, 'ROM = KUN SUKKERRØR', 22, 186, 900); g.fillText('ROM = KUN SUKKERRØR', w / 2, 222);
  });
  const caskTex = () => boardTex('cask', 256, 130, (g, w, h) => {
    g.fillStyle = '#e9d8b5'; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.fillStyle = '#4a2a12'; fitFont(g, 'WHISKY', 44, 230, 900); g.fillText('WHISKY', w / 2, 52);
    fitFont(g, 'MIN. 3 ÅR PÅ FAD', 30, 236, 800); g.fillStyle = '#8b3a2a'; g.fillText('MIN. 3 ÅR PÅ FAD', w / 2, 100);
  });
  const ageTex = () => boardTex('age', 128, 128, (g) => {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill(); g.lineWidth = 12; g.strokeStyle = '#d33a2c'; g.stroke();
    g.fillStyle = '#1b2233'; g.textAlign = 'center'; g.font = '900 50px Arial, sans-serif'; g.fillText('18+', 64, 82);
  });
  const artTex = () => boardTex('art', 160, 200, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2b3a55'); gr.addColorStop(1, '#141c2b'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9a24a'; g.beginPath(); g.moveTo(66, 40); g.lineTo(94, 40); g.lineTo(96, 70); g.quadraticCurveTo(118, 90, 116, 140); g.lineTo(116, 168); g.lineTo(44, 168); g.lineTo(44, 140); g.quadraticCurveTo(42, 90, 64, 70); g.fill();
    g.fillStyle = '#1b2233'; g.fillRect(56, 108, 48, 34); g.fillStyle = '#c9a24a'; g.fillRect(60, 112, 40, 2); g.fillRect(60, 136, 40, 2);
  });

  // ------------------------------------------------------------------ materialer med "malet" lys
  // Alle standardmaterialer får en blød mørkning ved foden (malet ambient occlusion) og lidt
  // ekstra farvemætning, så det ligner håndmalede mobilspil. Blade og korn kan svaje i vinden.
  // Billig støj (bruges til græssets pletter, skyskygger og dammens glimt): ét opslag i en lille, sømløs støjtekstur
  // i stedet for regnet støj, så det koster næsten intet pr. pixel på en telefon
  const NOISE_GLSL = `uniform sampler2D uNoise;
float vn(vec2 p) { return texture2D(uNoise, p * 0.125).r; }
`;
  const noiseTex = () => TEX.noise || (TEX.noise = (() => { const t = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) { const x = rand() * w, y = rand() * h, r = 9 + rand() * 16, k = i % 2; wrapDraw(w, h, x, y, r, (X, Y) => softBlob(g, X, Y, r, k ? '255,255,255' : '0,0,0', 0.42)); }
    // stræk kontrasten (10-90 %) til hele 0-1, så støjen svarer til den regnede værdistøj
    const id = g.getImageData(0, 0, w, h), d = id.data, v = []; for (let i = 0; i < d.length; i += 4) v.push(d[i]); v.sort((x, y) => x - y);
    const lo = v[Math.floor(v.length * 0.1)], hi = v[Math.floor(v.length * 0.9)], k = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < d.length; i += 4) { const q = Math.max(0, Math.min(255, (d[i] - lo) * k)); d[i] = d[i + 1] = d[i + 2] = q; d[i + 3] = 255; }
    g.putImageData(id, 0, 0);
  }); t.colorSpace = T.NoColorSpace; t.needsUpdate = true; return t; })());
  const uNoise = { value: null };
  // Hallernes yderkanter (op til 6), så græs og brosten kan få en blød kontaktskygge langs murene (3D-grafikeren 2)
  const uRects = { value: [...Array(6)].map(() => new T.Vector4(999, 999, 999, 999)) };
  function enhance(mat, o = {}) {
    const ao = o.ao !== false, base = o.base || 0, sat = o.sat || 1.12, sway = o.sway || null, macro = !!o.macro, room = !!o.room, yard = !!o.yard;
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = uTime; sh.uniforms.uNoise = uNoise; if (!uNoise.value) uNoise.value = noiseTex();
      if (room) sh.uniforms.uRoom = { value: mat.userData.room || new T.Vector4(-999, -999, 999, 999) };
      if (yard) sh.uniforms.uRects = uRects;
      let vs = 'uniform float uTime;\nvarying float vWY;\nvarying vec3 vWP;\n' + sh.vertexShader;
      if (sway) vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 sw = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            sw = instanceMatrix * sw;
          #endif
          sw = modelMatrix * sw;
          float k = smoothstep(${sway[1].toFixed(2)}, ${sway[2].toFixed(2)}, position.y) * ${sway[0].toFixed(3)};
          transformed.x += sin(uTime * 1.7 + sw.x * 0.8 + sw.z * 0.6) * k;
          transformed.z += cos(uTime * 1.3 + sw.x * 0.5 - sw.z * 0.4) * k * 0.7; }`);
      vs = vs.replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          vWP = (modelMatrix * wp).xyz; vWY = vWP.y; }`);
      sh.vertexShader = vs;
      // macro: store, bløde pletter i græsset (kølig mørkegrøn og varm gylden), så fliserne i teksturen ikke kan ses
      sh.fragmentShader = 'uniform float uTime;\nvarying float vWY;\nvarying vec3 vWP;\n' + (room ? 'uniform vec4 uRoom;\n' : '') + (yard ? 'uniform vec4 uRects[6];\n' : '') + NOISE_GLSL + sh.fragmentShader
        // Skyskygger (3D-grafikeren): store, bløde skygger driver langsomt hen over alt; de dæmper kun det direkte sollys
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          { vec2 cp = vWP.xz * 0.09 + vec2(uTime * 0.024, uTime * 0.014);
            float cl = vn(cp) * 0.66 + vn(cp * 2.3 + 3.1) * 0.34;
            float ck = 1.0 - smoothstep(0.44, 0.64, cl) * 0.5;
            reflectedLight.directDiffuse *= ck; reflectedLight.directSpecular *= ck; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${ao ? `diffuseColor.rgb *= mix(0.56, 1.0, smoothstep(${(base - 0.02).toFixed(2)}, ${(base + 0.9).toFixed(2)}, vWY));` : ''}
          ${macro ? `{ float mn = vn(vWP.xz * 0.11) * 0.62 + vn(vWP.xz * 0.43 + 7.0) * 0.38; diffuseColor.rgb *= mix(vec3(0.8, 0.9, 0.8), vec3(1.12, 1.06, 0.84), smoothstep(0.15, 0.85, mn)); }` : ''}
          ${room ? `{ vec2 ra = vWP.xz - uRoom.xy, rb = uRoom.zw - vWP.xz; float ex = min(ra.x, rb.x), ez = min(ra.y, rb.y);
            float k = smoothstep(0.0, 0.7, ex) * smoothstep(0.0, 0.7, ez), k2 = smoothstep(0.0, 0.14, ex) * smoothstep(0.0, 0.14, ez);
            diffuseColor.rgb *= mix(0.6, 1.0, k) * mix(0.78, 1.0, k2) * (0.92 + vn(vWP.xz * 0.31 + 3.7) * 0.13); }` : ''}
          ${yard ? `{ float od = 9.0; for (int i = 0; i < 6; i++) { vec4 r = uRects[i]; vec2 dd = max(max(r.xy - vWP.xz, vWP.xz - r.zw), 0.0); od = min(od, length(dd)); }
            diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.0, 0.6, od)) * mix(0.85, 1.0, smoothstep(0.0, 0.12, od)); }` : ''}`)
        // Farvegradering (3D-grafikeren): mætning, varme højlys, kølige skygger og en blød S-kurve,
        // så scenen får eftermiddagens gyldne stemning i stedet for hvidt middagslys
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
{ vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(vec3(0.0), mix(vec3(l), c, ${sat.toFixed(2)}));
  c *= vec3(1.03, 1.0, 0.95);
  c += (1.0 - smoothstep(0.0, 0.6, l)) * vec3(-0.012, 0.0, 0.03);
  c = mix(c, c * c * (3.0 - 2.0 * clamp(c, 0.0, 1.0)), 0.14);
  gl_FragColor.rgb = c; }`);
    };
    mat.customProgramCacheKey = () => ['enh3', ao, base, sat, sway && sway.join(), macro, room, yard].join('|');
    mat.userData.enh = o;
    return mat;
  }
  const MAT = {};
  let warmEnv = null;   // varmt miljøkort til kobber og messing (laves i init)
  // Hamret kobber: små, blanke fordybninger i en lidt matteret flade (ruhedskort, grøn kanal)
  const hammerTex = () => TEX.hammer || (TEX.hammer = (() => { const t = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = 'rgb(118,118,118)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { const x = rand() * w, y = rand() * h, r = 6 + rand() * 9; wrapDraw(w, h, x, y, r, (X, Y) => { const gr = g.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, 'rgba(40,40,40,.55)'); gr.addColorStop(0.7, 'rgba(90,90,90,.25)'); gr.addColorStop(1, 'rgba(170,170,170,.3)'); g.fillStyle = gr; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); }); }
    for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(200,200,200,.18)'; g.lineWidth = 1; const y = rand() * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + (rand() - .5) * 6); g.stroke(); }
  }); t.colorSpace = T.NoColorSpace; t.repeat.set(5, 3); return t; })());
  const std = (key, o, opt) => MAT[key] || (MAT[key] = enhance(new T.MeshStandardMaterial(o), opt));
  const OUT = { base: -0.6 };                       // ting på engen uden for øen
  const m = {
    // Kobber og messing (3D-grafikeren): rigtigt metal med varmt værkstedslys i refleksionerne og en let hamret overflade
    copper: () => std('copper', { color: 0xeba27c, metalness: 0.92, roughness: 0.52, roughnessMap: hammerTex(), envMap: warmEnv, envMapIntensity: 1.4 }, { sat: 1.0 }),
    copperD: () => std('copperD', { color: 0xc98058, metalness: 0.88, roughness: 0.66, roughnessMap: hammerTex(), envMap: warmEnv, envMapIntensity: 1.25 }, { sat: 1.0 }),
    steel: () => std('steel', { color: 0xe4eaef, metalness: 0.55, roughness: 0.3 }),
    steelD: () => std('steelD', { color: 0x8d99a3, metalness: 0.5, roughness: 0.4 }),
    brass: () => std('brass', { color: 0xecc06a, metalness: 0.88, roughness: 0.3, envMap: warmEnv, envMapIntensity: 1.3 }, { sat: 1.0 }),
    wood: () => std('wood', { color: 0xffffff, map: woodTex(), roughness: 0.85 }),
    woodD: () => std('woodD', { color: 0x74492a, roughness: 0.85 }),
    brick: () => std('brick', { color: 0xffffff, map: repTex(brickTex(), 2, 1), roughness: 0.9 }),
    dark: () => std('dark', { color: 0x2f353d, roughness: 0.55, metalness: 0.2 }),
    black: () => std('black', { color: 0x1c2027, roughness: 0.4 }),
    cream: () => std('cream', { color: 0xf8efdc, roughness: 0.8 }),
    white: () => std('white', { color: 0xffffff, roughness: 0.6 }),
    red: () => std('red', { color: 0xd9463b, roughness: 0.55 }),
    navy: () => std('navy', { color: 0x26365a, roughness: 0.6 }),
    blue: () => std('blue', { color: 0x3f78c0, roughness: 0.5, metalness: 0.2 }),
    orange: () => std('orange', { color: 0xf59a1a, roughness: 0.5 }),
    yellow: () => std('yellow', { color: 0xf6c630, roughness: 0.5 }),
    green: () => std('green', { color: 0x58a832, roughness: 0.6 }),
    molasses: () => std('molasses', { color: 0x4a2c14, roughness: 0.25, metalness: 0.2 }),
    foam: () => std('foam', { color: 0xfff1c9, roughness: 0.9 }),
    amber: () => std('amber', { color: 0xe0902e, roughness: 0.2, transparent: true, opacity: 0.88 }),
    glass: () => std('glassT', { color: 0xcdefff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.5 }),
    win: () => std('win', { color: 0xffffff, map: glassTex(), emissive: 0xffffff, emissiveMap: glassTex(), emissiveIntensity: 0.35, roughness: 0.2 }, { ao: false }),
    bulb: () => std('bulb', { color: 0xfff1b8, emissive: 0xffd66b, emissiveIntensity: 1.3 }, { ao: false }),
    leaf1: () => std('leaf1', { color: 0x4c9a3c, roughness: 0.9 }, { sway: [0.035, -9, -8] }),
    leaf2: () => std('leaf2', { color: 0x74ad48, roughness: 0.9 }, { sway: [0.035, -9, -8] }),
    leaf3: () => std('leaf3', { color: 0x3a7f37, roughness: 0.9 }, { sway: [0.035, -9, -8] }),
    pine1: () => std('pine1', { color: 0x2f7d45, roughness: 0.9 }, { sway: [0.02, -9, -8] }),
    pine2: () => std('pine2', { color: 0x3b9152, roughness: 0.9 }, { sway: [0.02, -9, -8] }),
    trunk: () => std('trunk', { color: 0x7d4c26, roughness: 0.9 }),
    rock: () => std('rock', { color: 0xaeb0a8, roughness: 0.95, flatShading: true }, OUT),
    skin: () => std('skin', { color: 0xf5c9a3, roughness: 0.7 }, { ao: false })
  };
  // Samme farver, men med malet skygge fra engens højde (-0.6) i stedet for øens
  const mo = (k, color) => MAT[k + '_o'] || (MAT[k + '_o'] = enhance(new T.MeshStandardMaterial({ color: color !== undefined ? color : m[k]().color.clone(), roughness: 0.9 }), { base: -0.6, sway: /leaf|pine/.test(k) ? [0.035, -9, -8] : null }));

  // ------------------------------------------------------------------ Kenney-modeller (CC0, www.kenney.nl)
  // Modellerne ligger som base64 i models/kenney.js, så spillet også virker, når index.html åbnes direkte.
  const KA = window.KENNEY_ASSETS, KM = {}, kPal = {};
  let kReady = false;
  function b64buf(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
  function prepKenney(pack, g) {
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const conv = mt => {
        if (mt.map) { if (!kPal[pack]) { kPal[pack] = mt.map; mt.map.colorSpace = T.SRGBColorSpace; } mt.map = kPal[pack]; }
        const key = 'k:' + pack + ':' + (mt.name || '') + ':' + (mt.map ? 'map' : mt.color.getHexString());
        if (!MAT[key]) { mt.roughness = Math.max(0.6, mt.roughness === undefined ? 1 : mt.roughness); mt.metalness = Math.min(0.15, mt.metalness || 0); MAT[key] = enhance(mt, {}); }
        return MAT[key];
      };
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
      o.castShadow = o.receiveShadow = true;
    });
  }
  function loadKenney() {
    if (!KA || !T.GLTFLoader) return Promise.resolve(false);
    return Promise.all(Object.entries(KA.glb).map(([key, b64]) => new Promise(res => {
      const pack = key.split('/')[0], mgr = new T.LoadingManager();
      mgr.setURLModifier(u => /colormap\.png$/i.test(u) && KA.pal[pack] ? KA.pal[pack] : u);
      try { new T.GLTFLoader(mgr).parse(b64buf(b64), '', g => { prepKenney(pack, g); KM[key] = g; res(); }, e => { console.warn('Model', key, e); res(); }); }
      catch (e) { console.warn('Model', key, e); res(); }
    }))).then(() => { kReady = Object.keys(KM).length > 0; return kReady; });
  }
  const kLoad = loadKenney().catch(() => false);
  let kDone = false; kLoad.then(() => { kDone = true; });
  // Klon en model og normalisér størrelsen (h = højde, w = største vandrette mål, l = længde langs z)
  function kModel(key, o = {}) {
    const src = KM[key]; if (!src) return null;
    const skinned = src.animations && src.animations.length && window.THREE_SkeletonUtils;
    const obj = skinned ? window.THREE_SkeletonUtils.clone(src.scene) : src.scene.clone(true);
    const box = new T.Box3().setFromObject(obj), size = box.getSize(V3()), ctr = box.getCenter(V3());
    const sc = o.h ? o.h / size.y : o.w ? o.w / Math.max(size.x, size.z) : o.l ? o.l / size.z : o.s || 1;
    obj.scale.setScalar(sc); obj.position.set(-ctr.x * sc, -box.min.y * sc, -ctr.z * sc);
    const wrap = new T.Group(); wrap.add(obj);
    wrap.userData.anims = src.animations || []; wrap.userData.inner = obj; wrap.userData.size = size.multiplyScalar(sc);
    return wrap;
  }
  // Giv en model egne materialer (fx til engen ved -0.6, svajende blade eller en ny farve)
  function kRemat(root, opt, tag, recolor) {
    root.traverse(o => {
      if (!o.isMesh) return;
      const conv = mt => { const key = 'kr:' + tag + ':' + mt.uuid; if (!MAT[key]) { const c = mt.clone(); if (recolor && recolor[mt.name]) c.color.setHex(recolor[mt.name]); MAT[key] = enhance(c, opt || {}); } return MAT[key]; };
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
    });
    return root;
  }
  const kFind = (root, name) => { let f = null; root.traverse(o => { if (!f && o.name === name) f = o; }); return f; };

  // ------------------------------------------------------------------ geometri-hjælpere
  function mesh(geo, mat, x = 0, y = 0, z = 0) { const me = new T.Mesh(geo, mat); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; return me; }
  // Kasse med bløde, afrundede kanter (algoritme som three.js' RoundedBoxGeometry)
  const RB = {};
  function roundedBoxGeo(w, h, d, r) {
    const key = [w, h, d, r].map(v => v.toFixed(3)).join();
    if (RB[key]) return RB[key];
    const seg = 3, geo = new T.BoxGeometry(1, 1, 1, seg, seg, seg)   /* F22-YDELSE: 3 i stedet for 5 (ulige, så fladen forbliver flad): 108 i stedet for 300 trekanter pr. kasse; kanten er højst 5 cm */, pos = geo.attributes.position, nor = geo.attributes.normal;
    const inner = V3(w / 2 - r, h / 2 - r, d / 2 - r), p = V3(), n = V3(), hs = 0.5 / seg;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      n.set(p.x - Math.sign(p.x) * hs, p.y - Math.sign(p.y) * hs, p.z - Math.sign(p.z) * hs).normalize();
      pos.setXYZ(i, inner.x * Math.sign(p.x) + n.x * r, inner.y * Math.sign(p.y) + n.y * r, inner.z * Math.sign(p.z) + n.z * r);
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    geo.userData.shared = true;
    return (RB[key] = geo);
  }
  const box = (w, h, d, mat, x, y, z) => { const mn = Math.min(w, h, d); return mesh(mn >= 0.05 ? roundedBoxGeo(w, h, d, Math.min(0.05, mn * 0.28)) : new T.BoxGeometry(w, h, d), mat, x, y, z); };
  const cyl = (rt, rb, h, mat, x, y, z, seg = 20) => mesh(new T.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);
  const sph = (r, mat, x, y, z, ws = 16, hs = 12) => mesh(new T.SphereGeometry(r, ws, hs), mat, x, y, z);
  const torus = (r, t, mat, x, y, z, rx = Math.PI / 2) => { const me = mesh(new T.TorusGeometry(r, t, 8, 24), mat, x, y, z); me.rotation.x = rx; return me; };
  const lathe = (pts, mat, x = 0, y = 0, z = 0, seg = 28) => mesh(new T.LatheGeometry(pts.map(p => V2(p[0], p[1])), seg), mat, x, y, z);
  function tube(points, r, mat, seg = 40) { const curve = new T.CatmullRomCurve3(points.map(p => V3(p[0], p[1], p[2]))); return mesh(new T.TubeGeometry(curve, seg, r, 8, false), mat); }
  // F22-YDELSE: standardopløsningen ovenfor er sænket (cylinder 28->20, kugle 24x16->16x12, torus 10x32->8x24, drejet form 36->28, rør 12->8 sider).
  // Afvigelsen fra den runde form er under 1 pixel ved normal zoom, men det sparer ca. 40 % af maskinernes trekanter.
  function smoothProfile(ctrl, n = 18) { const curve = new T.SplineCurve(ctrl.map(p => V2(p[0], p[1]))); return curve.getPoints(n).map(p => [Math.max(0.001, p.x), p.y]); }
  const plane = (w, h, mat, x = 0, y = 0, z = 0) => { const p = new T.Mesh(new T.PlaneGeometry(w, h), mat); p.position.set(x, y, z); p.receiveShadow = true; return p; };
  const blobMat = () => MAT.blob || (MAT.blob = new T.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false }));
  function blob(w, d, y = 0.012) { const b = new T.Mesh(new T.PlaneGeometry(w, d), blobMat()); b.rotation.x = -Math.PI / 2; b.position.y = y; b.renderOrder = 1; b.userData.blob = true; return b; }
  function glowSprite(color, s, op = 0.5) { const sp = new T.Sprite(new T.SpriteMaterial({ map: dotTex(), color, transparent: true, opacity: op, depthWrite: false, blending: T.AdditiveBlending })); sp.scale.setScalar(s);
    if (color === 0xffd27a) { sp.material.userData.op0 = op; sp.material.opacity = Math.min(1, op * (1 + DL.lamp * 0.8)); DL.glows.add(sp.material); }   // 2.2 I3: lampeskær
    return sp; }
  function disposeTree(o) { o.traverse(n => { if (n.geometry && !n.geometry.userData.shared) n.geometry.dispose(); }); }

  // Bager alle ikke-animerede, uigennemsigtige meshes i en gruppe sammen til én mesh pr. materiale.
  // Det giver langt færre draw calls (vigtigt på mobil).
  function mergeStatic(root) {
    root.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(root.matrixWorld).invert();
    const buckets = new Map(), remove = [], list = [];
    (function walk(o) { if (o !== root && o.userData.keep) return; list.push(o); o.children.forEach(walk); })(root);
    // Meshes med flere materialer (fx vægkasser: kant + facade) deles op pr. materialegruppe og bages med (3D-grafikeren)
    const slice = (geo, start, count) => { const out = new T.BufferGeometry(); ['position', 'normal', 'uv'].forEach(n => { const a = geo.attributes[n]; out.setAttribute(n, new T.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize)); }); return out; };
    list.forEach(o => {
      if (!o.isMesh || o.isInstancedMesh || o.children.length || o.userData.blob || o.layers.mask !== 1) return;   // lag 1 = skyggekopier
      const multi = Array.isArray(o.material);
      // F22-BARFX: gennemsigtigt glas med samme materiale (skueglas, flasker) bages også, når det skriver dybde og ikke lyser additivt
      const glasOk = mt => mt.transparent && mt.depthWrite && mt.blending === T.NormalBlending && mt.visible && !mt.map;
      if (multi ? (!o.geometry.groups.length || o.material.some(mt => !mt || mt.transparent)) : (o.material.transparent && !glasOk(o.material))) return;
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      if (!geo.attributes.uv) geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const parts = multi ? geo.groups.filter(gr => o.material[gr.materialIndex]).map(gr => [o.material[gr.materialIndex], slice(geo, gr.start, Math.min(gr.count, geo.attributes.position.count - gr.start))]) : [[o.material, geo]];
      if (multi) geo.dispose();
      parts.forEach(([mt, gg]) => {
        // F22-BARFX: dele med og uden skygge deles ikke længere i to synlige meshes (se nedenfor)
        const k = mt.uuid + (o.renderOrder ? 'r' + o.renderOrder : '') + (mt.transparent && !o.receiveShadow ? 'n' : '');
        let b = buckets.get(k); if (!b) buckets.set(k, b = { mat: mt, ro: o.renderOrder, recv: !(mt.transparent && !o.receiveShadow), geos: [], cast: [] });
        b.geos.push(gg); b.cast.push(!!o.castShadow);
      });
      remove.push(o);
    });
    remove.forEach(o => { o.parent.remove(o); if (!o.geometry.userData.shared) o.geometry.dispose(); });
    buckets.forEach(b => {
      let n = 0, ns = 0; b.geos.forEach((gg, i) => { n += gg.attributes.position.count; if (b.cast[i]) ns += gg.attributes.position.count; });
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), mixed = ns > 0 && ns < n, spos = mixed ? new Float32Array(ns * 3) : null;
      let off = 0, soff = 0;
      b.geos.forEach((gg, i) => { pos.set(gg.attributes.position.array, off * 3); nor.set(gg.attributes.normal.array, off * 3); uv.set(gg.attributes.uv.array, off * 2); off += gg.attributes.position.count;
        if (mixed && b.cast[i]) { spos.set(gg.attributes.position.array, soff * 3); soff += gg.attributes.position.count; } gg.dispose(); });
      // F22-BARFX: blandes skyggekastende og ikke-kastende dele med samme materiale, tegnes de synligt som ÉN mesh (ét draw call i stedet for to),
      // og de kastende dele får en usynlig skyggekopi på lag 1 (kun solens skyggekamera ser den; proxyShadows fletter den videre). Samme udseende.
      if (mixed) { const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(spos, 3)); sg.computeBoundingSphere();
        const sm = new T.Mesh(sg, proxyMat(b.mat.side)); sm.layers.set(1); sm.castShadow = true; sm.receiveShadow = false; sm.userData.skyg = true; root.add(sm); }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const me = new T.Mesh(geo, b.mat); me.castShadow = ns === n; me.receiveShadow = b.recv; if (b.ro) me.renderOrder = b.ro; me.userData.bk = 1; root.add(me);
    });
    return root;
  }

  // 2.2 YD: kasser med samme materiale på flere sider (fx [side, side, top, side, side, side]) tegnes med ét draw call pr. materiale
  // i stedet for ét pr. side (BoxGeometry har 6 grupper). Indekset sorteres efter materiale; udseendet er det samme.
  function faerreGrupper(me) {
    const geo = me.geometry, mats = me.material; if (!Array.isArray(mats) || !geo.index || !geo.groups.length) return me;
    const uniq = [...new Set(mats)], idx = geo.index.array, out = [], groups = [];
    uniq.forEach((mt, k) => { const s0 = out.length; geo.groups.forEach(gr => { if (mats[gr.materialIndex] === mt) for (let i = gr.start; i < gr.start + gr.count; i++) out.push(idx[i]); }); if (out.length > s0) groups.push([s0, out.length - s0, k]); });
    geo.setIndex(out); geo.clearGroups(); groups.forEach(([a, n, k]) => geo.addGroup(a, n, k)); me.material = uniq;
    return me;
  }
  // Flet flere geometrier (position, normal, uv) til én, så mange ens småting kan tegnes som instanser (3D-grafikeren 2)
  function mergeGeos(list) {
    const gs = list.map(gg => gg.index ? gg.toNonIndexed() : gg), out = new T.BufferGeometry();
    ['position', 'normal', 'uv'].forEach(nm => { const arr = new Float32Array(gs.reduce((a, gg) => a + gg.attributes[nm].array.length, 0)); let off = 0; gs.forEach(gg => { arr.set(gg.attributes[nm].array, off); off += gg.attributes[nm].array.length; }); out.setAttribute(nm, new T.BufferAttribute(arr, nm === 'uv' ? 2 : 3)); });
    out.computeBoundingSphere(); return out;
  }
  let CASKG = null;
  function caskGeos() {
    if (CASKG) return CASKG;
    const body = new T.LatheGeometry(smoothProfile([[0.14, -0.25], [0.19, 0], [0.14, 0.25]], 10).map(p => V2(p[0], p[1])), 20).rotateX(Math.PI / 2);
    const head = mergeGeos([new T.CircleGeometry(0.14, 20).translate(0, 0, 0.251), new T.SphereGeometry(0.018, 6, 4).translate(0, 0.12, 0.25)]);
    const hoop = mergeGeos([-0.16, 0, 0.16].map(zz => new T.TorusGeometry(0.17 + (zz ? -0.01 : 0.02), 0.013, 4, 20).translate(0, 0, zz)));
    const ring = new T.TorusGeometry(0.17, 0.028, 6, 20).translate(0, 0, 0.27);   // F22-YDELSE: tynde bånd med færre segmenter (fadet: ca. 1.900 -> 1.000 trekanter)
    CASKG = { body, head, hoop, ring }; Object.values(CASKG).forEach(gg => { gg.userData.shared = true; });
    return CASKG;
  }
  // 2.2 K2: fadlageret som tidskapsel. Farven går glidende fra lys eg (nyt fad) mod mørkt, gammelt træ,
  // og et kridtmærke på bunden viser alderen. Mærkerne er ét lille lærred pr. reol og én mesh med 6 felter (mobilvenligt).
  const caskTint = age => { const d = 1 - Math.exp(-Math.max(0, age || 0) / 4); return [1.12 - 0.7 * d, 1.0 - 0.73 * d, 0.8 - 0.62 * d]; };
  const chalkTxt = a => { a = Math.max(0, a || 0); if (a < 1) return Math.floor(a * 12) + ' md'; const y = Math.floor(a), h = a - y >= 0.5; return y + (h ? '½' : '') + ' år'; };
  // 2.2 FX3: P er enten [x, y] (fadreolen: liggende fad, bund mod ±z) eller en Matrix4 pr. plads (reollager og kælder, også stående fade).
  // Lærredet er et gitter med cols × rows felter, ét pr. plads.
  function chalkMarks(g, P, cols = 3, rows = 2) {
    const CW = 128, CH = 64, cv = document.createElement('canvas'); cv.width = CW * cols; cv.height = CH * rows;
    const cx = cv.getContext('2d'), tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace;
    const quad = (p, i, back) => { const q = new T.PlaneGeometry(0.26, 0.13), uv = q.attributes.uv, u0 = (i % cols) / cols, v0 = 1 - (Math.floor(i / cols) + 1) / rows; for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) / cols, v0 + uv.getY(k) / rows); if (back) q.rotateY(Math.PI);
      if (p.isMatrix4) return q.translate(0, -0.02, back ? -0.256 : 0.256).applyMatrix4(p);
      return q.translate(p[0], p[1] - 0.02, back ? -0.256 : 0.256); };
    const geo = mergeGeos(P.map((p, i) => quad(p, i, false)).concat(P.map((p, i) => quad(p, i, true))));   // begge ender, så mærket ses fra alle fire kameravinkler
    const me = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    me.castShadow = false; me.receiveShadow = false; me.userData.keep = true; me.renderOrder = 2; g.add(me);
    return { draw(list) {
      cx.clearRect(0, 0, cv.width, cv.height);
      list.forEach(c => { if (c.ghost) return; const x = (c.i % cols) * CW + CW / 2, y = Math.floor(c.i / cols) * CH + CH / 2, t = chalkTxt(c.age);
        cx.save(); cx.translate(x, y); cx.rotate(-0.06); cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = '700 38px Georgia, serif';
        cx.lineWidth = 3; cx.strokeStyle = 'rgba(40,24,12,.55)'; cx.strokeText(t, 0, 0); cx.fillStyle = c.ready ? '#ffe28a' : 'rgba(246,240,224,.95)'; cx.fillText(t, 0, 0);
        cx.fillRect(-cx.measureText(t).width / 2, 21, cx.measureText(t).width, 3); cx.restore(); });
      tx.needsUpdate = true; me.visible = list.some(c => !c.ghost);
    } };
  }
  // F22-MARK3D (B fund 4): flasker på butikkens disk og reoler som én instans-mesh (1 draw call); antal og farve følger lageret (bridge.shelf3d)
  const SHARED = {};
  const BTL_COL = { whisky: 0xc8782a, rum: 0x5a3214, gin: 0x9fd0e0, beer: 0x6a4418 }, BTL_STD = [0xc8782a, 0x5a3214, 0x9fd0e0, 0x26365a];
  function lagerFlasker(g, api, o, slots, s) {
    const geo = SHARED.btl || (SHARED.btl = mergeGeos([new T.CylinderGeometry(0.05, 0.05, 0.2, 10).translate(0, 0.1, 0), new T.CylinderGeometry(0.018, 0.022, 0.08, 8).translate(0, 0.24, 0)]));
    geo.userData.shared = true;
    const im = instMesh(g, geo, std('shelfBtl', { color: 0xffffff, roughness: 0.22, metalness: 0.15 }), slots.length, false), col = new T.Color();
    slots.forEach(([x, y, z], i) => { im.setMatrixAt(i, new T.Matrix4().makeScale(s, s, s).setPosition(x, y, z)); im.setColorAt(i, col.setHex(BTL_STD[i % 4])); });
    im.computeBoundingSphere();
    let next = 0, last = '';
    api.tick(t => {
      if (t < next || !o || !bridge.shelf3d) return; next = t + 0.8 + Math.random() * 0.4;
      const S = bridge.shelf3d(o.uid), n = S ? Math.min(slots.length, S.n > 0 ? Math.max(1, Math.round(S.n / S.cap * slots.length)) : 0) : slots.length, key = S ? n + ':' + S.t.join(',') : 'std';
      if (key === last) return; last = key;
      for (let i = 0; i < n; i++) im.setColorAt(i, col.setHex(S && S.t.length ? BTL_COL[S.t[i % S.t.length]] || BTL_STD[0] : BTL_STD[i % 4]));
      im.count = n; im.visible = n > 0; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });
  }
  function instMesh(g, geo, mat, n, shadow = true) { const im = new T.InstancedMesh(geo, mat, n); im.castShadow = shadow; im.receiveShadow = true; im.userData.keep = true; g.add(im); return im; }

  // Kun større dele kaster skygge (sparer mange draw calls i skyggepasset)
  function shadowBySize(root, min = 0.11) {
    root.traverse(o => { if (!o.isMesh || o.userData.blob) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const sc = o.getWorldScale(V3()).x; if (o.geometry.boundingSphere.radius * sc < min) o.castShadow = false; });
  }

  // Skygge-stedfortrædere (3D-grafikeren 4): alle faste, skyggekastende meshes under samme forælder bages til ÉN usynlig mesh,
  // som kun tegnes i skyggepasset (lag 1, som kun solens skyggekamera ser). Originalerne kaster ikke længere selv skygge.
  // Det fjerner ca. 3/4 af skyggepassets draw calls uden synlig forskel. Flytter eller skjules en original senere
  // (fx en animeret del), opdager proxyCheck det og giver originalerne skyggen tilbage.
  const PROXIES = [], proxyMats = {};
  const proxyMat = side => proxyMats[side] || (proxyMats[side] = new T.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false }));
  function proxyShadows(root) {
    if (!root) return root;
    root.updateMatrixWorld(true);
    const mtx = new T.Matrix4(), v = new T.Vector3();
    (function visit(node) {
      if (node.userData.noProxy) return;
      const cand = node.children.filter(o => o.isMesh && o.castShadow && o.visible && !o.isInstancedMesh && !o.isSkinnedMesh && !o.children.length && !o.userData.keep && !o.userData.proxy && (o.layers.mask === 1 || o.userData.skyg) && o.geometry && o.geometry.attributes.position && !o.morphTargetInfluences && !(Array.isArray(o.material) ? o.material : [o.material]).some(mt => !mt || mt.alphaTest > 0 || mt.alphaMap));
      if (cand.length >= 2) {
        const inv = new T.Matrix4().copy(node.matrixWorld).invert(), bySide = new Map();
        cand.forEach(o => { const mt = Array.isArray(o.material) ? o.material[0] : o.material; const k = mt.side; if (!bySide.has(k)) bySide.set(k, []); bySide.get(k).push(o); });
        bySide.forEach((list, side) => {
          if (list.length < 2) return;
          let n = 0; list.forEach(o => { n += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; });
          const arr = new Float32Array(n * 3); let off = 0;
          list.forEach(o => {
            mtx.multiplyMatrices(inv, o.matrixWorld);
            const pos = o.geometry.attributes.position, idx = o.geometry.index, cnt = idx ? idx.count : pos.count, flip = mtx.determinant() < 0;
            if (pos.isInterleavedBufferAttribute || pos.itemSize !== 3) { for (let i = 0; i < cnt; i++) { const j = flip ? (i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i) : i; v.fromBufferAttribute(pos, idx ? idx.getX(j) : j).applyMatrix4(mtx); arr[off++] = v.x; arr[off++] = v.y; arr[off++] = v.z; } }
            else {   // hurtig vej (rå tal, affin matrix): vigtigt for indlæsningstiden på telefonen
              const A = pos.array, I = idx ? idx.array : null, e = mtx.elements;
              for (let i = 0; i < cnt; i++) { const j = flip ? (i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i) : i, k = (I ? I[j] : j) * 3, x = A[k], y = A[k + 1], z = A[k + 2]; arr[off++] = e[0] * x + e[4] * y + e[8] * z + e[12]; arr[off++] = e[1] * x + e[5] * y + e[9] * z + e[13]; arr[off++] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
            }
          });
          const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(arr, 3)); geo.computeBoundingSphere();
          const pm = new T.Mesh(geo, proxyMat(side)); pm.layers.set(1); pm.castShadow = true; pm.receiveShadow = false; pm.frustumCulled = true;
          pm.userData.proxy = { list, snap: list.map(o => o.matrix.clone()) };
          list.forEach(o => { o.castShadow = false; });
          node.add(pm); PROXIES.push(pm);
        });
      }
      node.children.forEach(ch => { if (!ch.userData.proxy && ch.children.length) visit(ch); });
    })(root);
    return root;
  }
  // Faste dele står stille (3D-grafikeren 4): matrixAutoUpdate slås fra for statiske knuder, så three.js ikke regner ca. 1.500
  // matricer om i hvert billede (ca. 5 ms pr. billede ved 4× CPU-throttling). Vagten (freezeCheck) tjekker hvert 30. billede
  // (de første 12 billeder efter en frysning: hvert billede), om en frossen knude alligevel er flyttet, og giver den automatikken tilbage.
  const FROZEN = [], _fm = new T.Matrix4(); let frozenNew = 0;
  function freezeTree(root, skipRoot) {
    (function f(o) {
      if (o.isSprite || o.isSkinnedMesh || o.isBone || o.userData.live) return;
      if (!(skipRoot && o === root) && o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate = false; FROZEN.push(o); }
      o.children.forEach(f);
    })(root);
    frozenNew = 12;
    return root;
  }
  function freezeCheck(full) {
    for (let i = FROZEN.length - 1; i >= 0; i--) {
      const o = FROZEN[i];
      if (o.matrixAutoUpdate) { FROZEN.splice(i, 1); continue; }
      if (full) { let r = o; while (r.parent) r = r.parent; if (r !== scene) { FROZEN.splice(i, 1); continue; } }
      _fm.compose(o.position, o.quaternion, o.scale);
      if (!_fm.equals(o.matrix)) { o.matrixAutoUpdate = true; o.matrixWorldNeedsUpdate = true; o.userData.live = true; FROZEN.splice(i, 1); }
    }
  }
  // Tjekkes hvert 2. sek.: er en original flyttet, skjult eller fjernet, får den sin egen skygge igen (og forælderen bages ikke igen)
  function proxyCheck() {
    for (let i = PROXIES.length - 1; i >= 0; i--) {
      const pm = PROXIES[i], ud = pm.userData.proxy; let r = pm; while (r.parent) r = r.parent;
      if (r !== scene) { PROXIES.splice(i, 1); continue; }
      if (ud.list.some((o, j) => o.parent !== pm.parent || !o.visible || !o.matrix.equals(ud.snap[j]))) {
        ud.list.forEach(o => { o.castShadow = true; }); pm.parent.userData.noProxy = true; pm.parent.remove(pm); pm.geometry.dispose(); PROXIES.splice(i, 1);
      }
    }
  }

  // F22-YDELSE: samlet tegning af maskinernes faste dele. Efter mergeStatic har hver maskine stadig 5-15 meshes (ét pr. materiale),
  // men mange maskiner deler materialer (kobber, stål, træ ...). Her flettes de faste dele fra ALLE maskiner til én mesh pr. materiale
  // i verdenskoordinater (ca. -130 draw calls i testspil=alt). Originalerne bliver i scenen på lag 5 (kameraet ser dem ikke, men
  // tryk/raycast gør), så valg, flytning og alt andet virker som før. Ændrer en maskine sig (hop, hover, kører, skjult, flyttet,
  // nyt materiale), vises dens egne dele igen i samme billede, og dens del af den samlede mesh foldes sammen til ingenting.
  // Er den tilbage i ro på samme sted, går den ind i den samlede tegning igen. Nye/fjernede/flyttede maskiner: ny sammenfletning efter 1 sek. ro.
  const SAMB = { roots: [], meshes: [], dirty: true, t: -1e9, on: true, ms: 0, sig: '' }, SAMB_LAG = 5, _sm = new T.Matrix4(), _sn = new T.Matrix3();
  function sambClear() {
    SAMB.roots.forEach(R => R.src.forEach(s => s.o.layers.set(0)));
    SAMB.meshes.forEach(me => { if (me.parent) me.parent.remove(me); me.geometry.dispose(); });
    SAMB.roots = []; SAMB.meshes = [];
  }
  const sambStill = (o, root) => { for (let p = o.parent; p && p !== root; p = p.parent) if (p.matrixAutoUpdate || p.userData.live || p.userData.keep || !p.visible) return false; return !!o.parent; };
  function sambBuild() {
    sambClear(); SAMB.dirty = false;
    if (!SAMB.on || !groups.objs) return;
    const t0 = performance.now(), buckets = new Map(), roots = [];
    objById.forEach(g => {
      if (!g.visible || g.userData.spawn !== undefined || g.parent !== groups.objs) return;
      g.updateMatrixWorld(true);
      const src = [];
      g.traverse(o => {
        if (!o.isMesh || !o.userData.bk || o.isInstancedMesh || o.isSkinnedMesh || !o.visible || o.layers.mask !== 1 || o.renderOrder) return;
        const mt = o.material, geo = o.geometry;
        if (!mt || Array.isArray(mt) || mt.transparent || mt.vertexColors || (mt.userData.enh && mt.userData.enh.sway) || o.onBeforeRender !== T.Object3D.prototype.onBeforeRender) return;
        if (geo.index || !geo.attributes.normal || !geo.attributes.uv || geo.attributes.position.itemSize !== 3 || geo.attributes.position.isInterleavedBufferAttribute || geo.morphAttributes.position || !sambStill(o, g)) return;
        const k = mt.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '');
        let b = buckets.get(k); if (!b) buckets.set(k, b = { mt, cast: o.castShadow, recv: o.receiveShadow, list: [], n: 0 });
        const sr = { o, mt, cast: o.castShadow, b, off: 0, cnt: geo.attributes.position.count };
        b.list.push(sr); src.push(sr);
      });
      if (src.length) roots.push({ g, m: new T.Matrix4().compose(g.position, g.quaternion, g.scale), src, on: true });
    });
    buckets.forEach(b => {
      if (b.list.length < 2) { b.skip = true; return; }   // kun ét sted: ingen gevinst
      b.list.forEach(sr => { sr.off = b.n; b.n += sr.cnt; });
      const pos = new Float32Array(b.n * 3), nor = new Float32Array(b.n * 3), uv = new Float32Array(b.n * 2);
      b.list.forEach(sr => {
        const ga = sr.o.geometry.attributes, A = ga.position.array, N = ga.normal.array, e = sr.o.matrixWorld.elements, ne = _sn.getNormalMatrix(sr.o.matrixWorld).elements;
        let k = sr.off * 3;
        for (let i = 0; i < sr.cnt * 3; i += 3) {
          const x = A[i], y = A[i + 1], z = A[i + 2], nx = N[i], ny = N[i + 1], nz = N[i + 2];
          pos[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          const ax = ne[0] * nx + ne[3] * ny + ne[6] * nz, ay = ne[1] * nx + ne[4] * ny + ne[7] * nz, az = ne[2] * nx + ne[5] * ny + ne[8] * nz, l = Math.hypot(ax, ay, az) || 1;
          nor[k] = ax / l; nor[k + 1] = ay / l; nor[k + 2] = az / l; k += 3;
        }
        if (ga.uv.itemSize === 2 && ga.uv.array.length >= sr.cnt * 2) uv.set(ga.uv.array.subarray(0, sr.cnt * 2), sr.off * 2);
      });
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
      geo.computeBoundingSphere(); geo.computeBoundingBox(); b.orig = pos.slice(); b.geo = geo;
      const me = new T.Mesh(geo, b.mt); me.castShadow = b.cast; me.receiveShadow = b.recv; me.matrixAutoUpdate = false; me.raycast = () => {}; me.userData.samb = true;
      groups.samb.add(me); SAMB.meshes.push(me);
    });
    roots.forEach(R => { R.src = R.src.filter(sr => !sr.b.skip); if (!R.src.length) return; R.src.forEach(sr => sr.o.layers.set(SAMB_LAG)); SAMB.roots.push(R); });
    SAMB.ms = Math.round(performance.now() - t0);
  }
  function sambSet(R, on) {
    R.on = on;
    R.src.forEach(sr => {
      sr.o.layers.set(on ? SAMB_LAG : 0);
      const P = sr.b.geo.attributes.position, a = sr.off * 3, z = a + sr.cnt * 3;
      if (on) P.array.set(sr.b.orig.subarray(a, z), a); else P.array.fill(0, a, z);   // sammenfoldet: trekanter uden areal tegnes ikke
      P.needsUpdate = true;
    });
  }
  // Kaldes lige før renderer.render (efter alle animationer har sat skala/position), så der aldrig er et billede uden maskinen
  function sambTick(now) {
    if (!groups.samb) return;
    if (groups.inited) {   // maskinsættet ændret (ny, fjernet, flyttet, ombygget)?
      let sig = ''; objById.forEach((g, uid) => { sig += uid + ':' + g.userData.key + ':' + g.userData.msig + ';'; });
      if (sig !== SAMB.sig) { SAMB.sig = sig; SAMB.dirty = true; SAMB.t = now; }
    }
    for (const R of SAMB.roots) {
      const g = R.g; let ok = g.parent === groups.objs && g.visible && groups.objs.visible && _sm.compose(g.position, g.quaternion, g.scale).equals(R.m);
      if (ok) for (const sr of R.src) {
        const o = sr.o;
        if (o.material !== sr.mt || o.castShadow !== sr.cast || !sambStill(o, g)) { ok = false; if (!SAMB.dirty) { SAMB.dirty = true; SAMB.t = now; } break; }
        if (!o.visible) { ok = false; break; }
      }
      if (ok !== R.on) sambSet(R, ok);
    }
    if (SAMB.dirty && now - SAMB.t > 1000) { let spawn = false; objById.forEach(g => { if (g.userData.spawn !== undefined) spawn = true; }); if (!spawn) sambBuild(); }
  }

  // F22-YDELSE: figurernes og dyrenes bløde kontaktskygger (blob) og lampernes gule glød (additive sprites) tegnes som 2 instans-meshes
  // i stedet for én mesh/sprite hver (ca. -70 draw calls). Originalerne bliver, hvor de er (lag 6: kameraet og tryk ser dem ikke),
  // og deres placering, størrelse, farve og synlighed kopieres i hvert billede, så alt bevæger sig som før.
  // Glød: farve i instansfarven, gennemsigtighed i en egen attribut (alfa), så blandingen er præcis som spritens. Kontaktskygger: samme farve, så rækkefølgen er ligegyldig.
  const INSTG = { bl: [], gl: [], n: 0, on: true, blM: null, glM: null }, INST_LAG = 6, _ic = new T.Color(), _im = new T.Matrix4(), _is = new T.Matrix4();
  function instIm(geo, mat, n, ro) { const im = new T.InstancedMesh(geo, mat, n); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.setColorAt(0, _ic.set(1, 1, 1)); im.count = 0; im.frustumCulled = false; im.castShadow = im.receiveShadow = false; im.raycast = () => {}; im.renderOrder = ro; im.userData.keep = true; return im; }
  function instGrow(key, need) {
    const old = INSTG[key]; if (old && old.instanceMatrix.count >= need) return old;
    const cap = Math.max(64, Math.ceil(need * 1.5));
    let im;
    if (key === 'blM') im = instIm(SHARED.unitPlane || (SHARED.unitPlane = Object.assign(new T.PlaneGeometry(1, 1), { userData: { shared: true } })), blobMat(), cap, 1);
    else {
      if (!MAT.glowInst) {
        MAT.glowInst = new T.MeshBasicMaterial({ map: dotTex(), transparent: true, depthWrite: false, blending: T.AdditiveBlending });
        MAT.glowInst.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvPosition.xy += transformed.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
          gl_Position = projectionMatrix * mvPosition; vOp = iOp;`).replace('void main() {', 'attribute float iOp; varying float vOp;\nvoid main() {');
          sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vOp;\nvoid main() {').replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= vOp;'); };   // som en sprite: altid vendt mod kameraet; gennemsigtighed i alfa (før farverum), præcis som en sprite
      }
      const gg = new T.PlaneGeometry(1, 1); gg.setAttribute('iOp', new T.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(T.DynamicDrawUsage));
      im = instIm(gg, MAT.glowInst, cap, 0);
    }
    if (old) { old.parent && old.parent.remove(old); if (key === 'glM') old.geometry.dispose(); old.dispose(); }
    groups.samb.add(im); INSTG[key] = im; return im;
  }
  const instLive = o => { for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p === scene) return true; } return false; };
  function instScan() {
    const bl = [], gl = [], dt = dotTex(), bm = blobMat();
    [groups.people, groups.critters].forEach(G => G && G.traverse(o => { if (o.userData.blob && o.isMesh && !o.isInstancedMesh && o.material === bm && o.geometry.type === 'PlaneGeometry' && (o.layers.mask === 1 || o.layers.mask === 1 << INST_LAG)) bl.push(o); }));
    [groups.zones, groups.static, groups.brand, groups.park].forEach(G => G && G.traverse(o => { const mt = o.material;
      if (o.isSprite && mt.map === dt && mt.blending === T.AdditiveBlending && !mt.depthWrite && mt.depthTest && !mt.rotation && o.center.x === 0.5 && o.center.y === 0.5 && !o.renderOrder && mt.sizeAttenuation && (o.layers.mask === 1 || o.layers.mask === 1 << INST_LAG)) gl.push(o); }));
    INSTG.bl.forEach(o => { if (!bl.includes(o)) o.layers.set(0); }); INSTG.gl.forEach(o => { if (!gl.includes(o)) o.layers.set(0); });
    bl.forEach(o => o.layers.set(INST_LAG)); gl.forEach(o => o.layers.set(INST_LAG));
    INSTG.bl = bl; INSTG.gl = gl;
  }
  function instTick() {
    if (!groups.samb) return;
    if (!INSTG.on) { if (INSTG.bl.length || INSTG.gl.length) { INSTG.bl.concat(INSTG.gl).forEach(o => o.layers.set(0)); INSTG.bl = []; INSTG.gl = []; } if (INSTG.blM) INSTG.blM.count = 0; if (INSTG.glM) INSTG.glM.count = 0; return; }
    if (INSTG.n++ % 30 === 0) instScan();
    const B = instGrow('blM', INSTG.bl.length); let k = 0;
    INSTG.bl.forEach(o => { if (!instLive(o)) return; o.updateWorldMatrix(true, false); const P = o.geometry.parameters; B.setMatrixAt(k++, _im.multiplyMatrices(o.matrixWorld, _is.makeScale(P.width, P.height, 1))); });
    B.count = k; B.instanceMatrix.needsUpdate = true;
    const G = instGrow('glM', INSTG.gl.length); k = 0;
    INSTG.gl.forEach(o => { const mt = o.material; if (!mt.visible || mt.opacity <= 0 || !instLive(o)) return; o.updateWorldMatrix(true, false); G.setMatrixAt(k, o.matrixWorld); G.setColorAt(k, mt.color); G.geometry.attributes.iOp.array[k] = mt.opacity; k++; });
    G.count = k; G.instanceMatrix.needsUpdate = true; if (G.instanceColor) G.instanceColor.needsUpdate = true; G.geometry.attributes.iOp.needsUpdate = true;
  }

  // Damp: puljer af bløde sprites, der stiger op
  function steamEmitter(parent, x, y, z, scale = 1, color = 0xffffff) {
    const mat = new T.SpriteMaterial({ map: puffTex(), color, transparent: true, opacity: 0, depthWrite: false });
    const parts = [];
    for (let i = 0; i < 7; i++) { const s = new T.Sprite(mat.clone()); s.position.set(x, y, z); s.scale.setScalar(0.1); s.userData.ph = i / 7; parent.add(s); parts.push(s); }
    return (t, busy) => parts.forEach(s => {
      const p = (t * 0.45 + s.userData.ph) % 1;
      s.material.opacity = busy ? Math.min(1, Math.sin(p * Math.PI) * 1.3) * 0.95 : 0; s.visible = s.material.opacity > 0.01;   // usynlige puf koster ikke et draw call (3D-grafikeren 4)
      s.position.set(x + Math.sin(p * 5 + s.userData.ph * 9) * 0.12 * scale, y + p * 1.3 * scale, z);
      s.scale.setScalar((0.3 + p * 0.75) * scale);
    });
  }
  // 2.2 YD: boblerne er én instans-mesh (1 draw call) i stedet for 8 kugler (8 draw calls); skjult, når maskinen står stille
  let BUBG = null;
  function bubbleEmitter(parent, y, r, cx = 0, cz = 0, size = 1) {
    const N = 8, geo = BUBG || (BUBG = new T.SphereGeometry(1, 8, 6)); geo.userData.shared = true;
    const im = new T.InstancedMesh(geo, m.white(), N); im.castShadow = false; im.userData.keep = true; im.frustumCulled = false; im.visible = false; parent.add(im);
    const P = [...Array(N)].map(() => ({ s: (0.035 + rand() * 0.03) * size, ph: rand(), a: rand() * Math.PI * 2, d: rand() * r })), m4 = new T.Matrix4();
    return (t, busy) => {
      im.visible = busy; if (!busy) return;
      P.forEach((b, i) => { const p = (t * 0.8 + b.ph) % 1, k = b.s * (1 - p * 0.5); m4.makeScale(k, k, k).setPosition(cx + Math.cos(b.a) * b.d, y + p * 0.18, cz + Math.sin(b.a) * b.d); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true;
    };
  }
  // 2.2 YD (F4 maskinliv): billige bevægelser, der kun ses, når maskinen kører. Hver er én instans-mesh (1 draw call), ingen nye lys.
  // prefers-reduced-motion: tilstanden vises (lys/bobler står stille), men intet bevæger sig.
  const YDG = {};
  // bobler, der stiger op i et rundt skueglas (x, y, z = glassets midte, r = radius)
  function glasBobler(parent, x, y, z, r, n = 6) {
    const geo = BUBG || (BUBG = new T.SphereGeometry(1, 8, 6)); geo.userData.shared = true;
    const mat = YDG.bob || (YDG.bob = new T.MeshBasicMaterial({ color: 0xfff1cf, transparent: true, opacity: 0.92 }));
    const im = new T.InstancedMesh(geo, mat, n); im.castShadow = false; im.userData.keep = true; im.userData.live = true; im.frustumCulled = false; im.visible = false; parent.add(im);
    const P = [...Array(n)].map((_, i) => ({ ph: i / n, x: (rand() - 0.5) * 1.1 * r, s: r * (0.15 + rand() * 0.1) })), m4 = new T.Matrix4();
    return (t, busy) => {
      im.visible = busy; if (!busy) return;
      const still = reducedMotion();
      P.forEach((b, i) => { const p = still ? b.ph : (t * 0.9 + b.ph) % 1, yy = (p - 0.5) * 1.6 * r, w = Math.sqrt(Math.max(0, 0.8 * r * r - yy * yy)), xx = Math.max(-w, Math.min(w, b.x + (still ? 0 : Math.sin(t * 3 + i) * r * 0.12))); m4.makeScale(b.s, b.s, b.s * 0.4).setPosition(x + xx, y + yy, z); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true;
    };
  }
  // skueglas, der lyser op i en bølge, som løber nedefra og op (pts: [x, y, z, drejning om y], nederst først)
  function glasBoelge(parent, pts, r) {
    const geo = YDG.disc || (YDG.disc = new T.CircleGeometry(1, 16)); geo.userData.shared = true;
    const mat = YDG.glow || (YDG.glow = new T.MeshBasicMaterial({ color: 0xffc35a, transparent: true, opacity: 0.9, depthWrite: false }));
    const im = new T.InstancedMesh(geo, mat, pts.length); im.castShadow = false; im.userData.keep = true; im.userData.live = true; im.frustumCulled = false; im.visible = false; parent.add(im);
    const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = V3(), sc = V3();
    return (t, busy) => {
      im.visible = busy; if (!busy) return;
      const still = reducedMotion();
      pts.forEach(([x, y, z, ry], i) => { const k = still ? 0.75 : 0.3 + 0.7 * Math.max(0, Math.sin(t * 4 - i * 0.85)); q.setFromEuler(e.set(0, ry || 0, 0)); m4.compose(v.set(x, y, z), q, sc.setScalar(r * k)); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true;
    };
  }
  // kedlen rumler (dirrer let om sin fod), når den koger
  const rumle = (me, t, busy) => { const on = busy && !reducedMotion(); me.rotation.z = on ? Math.sin(t * 21) * 0.012 + Math.sin(t * 2.3) * 0.008 : 0; me.rotation.x = on ? Math.cos(t * 17) * 0.01 : 0; };

  // Røg fra skorstenen (3D-grafikeren): bløde, lysegrå skyer, der stiger op og driver med vinden (lokal vindretning)
  function smokeEmitter(parent, x, y, z, wx0, wz0) {
    const parts = [];
    for (let i = 0; i < 6; i++) { const s = new T.Sprite(new T.SpriteMaterial({ map: puffTex(), color: 0xd9d3cb, transparent: true, opacity: 0, depthWrite: false })); s.userData.ph = i / 6; s.position.set(x, y, z); s.scale.setScalar(0.1); parent.add(s); parts.push(s); }
    return (t, busy) => parts.forEach(s => {
      const p = (t * (busy ? 0.2 : 0.14) + s.userData.ph) % 1;
      s.material.opacity = Math.sin(p * Math.PI) * Math.min(1, p * 5) * (busy ? 0.95 : 0.7); s.visible = s.material.opacity > 0.01;
      s.position.set(x + wx0 * p * 1.1 + Math.sin(p * 6 + s.userData.ph * 9) * 0.07, y + p * 1.9, z + wz0 * p * 1.1);
      s.scale.setScalar(0.32 + p * (busy ? 1.25 : 0.95));
    });
  }
  function heatGlow(meshes) {
    meshes.forEach(me => { me.userData.keep = true; });
    return (t, busy) => meshes.forEach(me => { if (!me.material.userData.glow) { const c = me.material.clone(); me.material = c.userData.enh ? enhance(c, c.userData.enh) : c; me.material.userData.glow = true; } me.material.emissive = me.material.emissive || new T.Color(); me.material.emissive.setHex(0xff6a1a); me.material.emissiveIntensity = busy ? 0.14 + Math.sin(t * 3) * 0.07 : 0; });
  }

  // ------------------------------------------------------------------ maskinmodeller
  function stillBody(g, s, neckH, lyneDir) {
    const prof = smoothProfile([[0.01, 0], [0.52, 0.02], [0.72, 0.35], [0.74, 0.62], [0.55, 1.0], [0.22, 1.28], [0.14, 1.4]]).map(p => [p[0] * s, p[1] * s]);
    const body = lathe(prof, m.copper(), 0, 0.32);
    g.add(body);
    g.add(box(1.7 * s, 0.32, 1.7 * s, m.brick(), 0, 0.16, 0));
    g.add(box(1.76 * s, 0.05, 1.76 * s, std('stone', { color: 0xcfc6b8, roughness: 0.9 }), 0, 0.345, 0));
    g.add(box(0.36 * s, 0.2, 0.02, m.black(), 0, 0.14, 0.851 * s));                     // fyrlåge
    g.add(mesh(new T.PlaneGeometry(0.3 * s, 0.14), std('fire', { color: 0xff8a2a, emissive: 0xff5a00, emissiveIntensity: 0.6 }, { ao: false }), 0, 0.14, 0.863 * s));
    [0.33, 0.6].forEach(y => g.add(torus(0.735 * s * (y > 0.5 ? 1 : 0.97), 0.025, m.copperD(), 0, 0.32 + y * s, 0)));
    const neck = cyl(0.1 * s, 0.14 * s, neckH, m.copper(), 0, 0.32 + 1.38 * s + neckH / 2);
    g.add(neck);
    const top = 0.32 + 1.38 * s + neckH;
    g.add(sph(0.17 * s, m.copper(), 0, top, 0));
    g.add(tube([[0, top + 0.05, 0], [lyneDir * 0.35, top + 0.12, 0], [lyneDir * 0.75, top - 0.05, 0], [lyneDir * 0.95, top - 0.4, 0]], 0.07 * s, m.copperD()));
    g.add(cyl(0.16 * s, 0.16 * s, 0.5, m.copper(), lyneDir * 0.98, top - 0.62, 0));        // køler
    const port = mesh(new T.CircleGeometry(0.12 * s, 24), m.glass(), 0, 0.32 + 0.45 * s, 0.735 * s + 0.01); g.add(port);
    g.add(torus(0.13 * s, 0.03, m.brass(), 0, 0.32 + 0.45 * s, 0.735 * s + 0.01, 0));
    return { top, heat: [body, neck], port: [0, 0.32 + 0.45 * s, 0.735 * s + 0.014, 0.12 * s] };   // 2.2 YD: port = skueglassets midte og radius
  }

  const MODELS = {
    silo(g, api) {
      flSilo(g, api);   // F22-LIV
      [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].forEach(([x, z]) => g.add(cyl(0.04, 0.045, 0.95, m.steelD(), x, 0.47, z, 10)));
      g.add(lathe([[0.07, 0.72], [0.41, 1.22]], m.steel(), 0, 0));
      g.add(cyl(0.41, 0.41, 1.9, std('siloW', { color: 0xf3f0ea, metalness: 0.3, roughness: 0.45 }), 0, 2.17));
      [1.3, 1.9, 2.5, 3.08].forEach(y => g.add(torus(0.415, 0.028, m.red(), 0, y, 0)));
      g.add(cyl(0.02, 0.5, 0.5, m.red(), 0, 3.37));
      g.add(sph(0.06, m.brass(), 0, 3.64, 0, 10, 8));
      g.add(box(0.44, 0.24, 0.03, m.navy(), 0, 2.2, 0.41));
      g.add(mesh(new T.PlaneGeometry(0.4, 0.2), new T.MeshBasicMaterial({ map: signTex(['MALT'], { h: 120, size: 70, top: '#2b3a55', bot: '#1b2233', edge: '#c9a24a' }) }), 0, 2.2, 0.427));
      for (let y = 1.3; y < 3.1; y += 0.16) g.add(box(0.15, 0.018, 0.018, m.steelD(), 0.45, y, 0));
      g.add(box(0.018, 1.85, 0.018, m.steelD(), 0.45, 2.2, -0.075)); g.add(box(0.018, 1.85, 0.018, m.steelD(), 0.45, 2.2, 0.075));
      g.add(tube([[0, 0.72, 0], [0, 0.45, 0], [0.4, 0.3, 0.1]], 0.05, m.steelD(), 12));
    },
    molle(g, api) {
      const body = std('mill', { color: 0x4f86a0, roughness: 0.5, metalness: 0.25 });
      g.add(box(0.62, 0.55, 0.55, body, 0, 0.3, 0)); g.add(box(0.66, 0.06, 0.59, m.steelD(), 0, 0.03, 0));
      g.add(lathe([[0.1, 0.57], [0.32, 0.95], [0.34, 0.98]], m.red()));
      for (let i = 0; i < 7; i++) g.add(sph(0.05, std('grain', { color: 0xe8bb60, roughness: 0.8 }), (rand() - .5) * 0.3, 0.9, (rand() - .5) * 0.3, 8, 6));
      const wheel = new T.Group(); wheel.position.set(0.35, 0.33, 0.1); wheel.userData.keep = true;
      const rim = torus(0.2, 0.035, m.dark(), 0, 0, 0, 0); rim.rotation.y = Math.PI / 2; wheel.add(rim);
      wheel.add(box(0.035, 0.38, 0.035, m.dark()), box(0.035, 0.035, 0.38, m.dark()), cyl(0.05, 0.05, 0.06, m.brass(), 0, 0, 0, 12));
      wheel.children[wheel.children.length - 1].rotation.z = Math.PI / 2;
      g.add(wheel);
      g.add(box(0.3, 0.18, 0.2, std('sack', { color: 0xe6d3a6, roughness: 1 }), -0.1, 0.09, 0.4));
      api.tick((t, busy, dt) => { wheel.rotation.x += dt * (busy ? 5 : 0.6); });
    },
    maeskekar(g, api, o) {
      [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].forEach(([x, z]) => g.add(cyl(0.06, 0.06, 0.22, m.steelD(), x, 0.11, z, 10)));
      g.add(cyl(0.74, 0.74, 0.95, m.steel(), 0, 0.68));
      g.add(torus(0.745, 0.035, m.steelD(), 0, 0.3, 0)); g.add(torus(0.745, 0.035, m.steelD(), 0, 1.12, 0));
      const dome = mesh(new T.SphereGeometry(0.76, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), m.copper(), 0, 1.15, 0); dome.scale.y = 0.42; dome.userData.keep = true; g.userData.lid = dome; g.add(dome);   // 2.2 I2: låget vipper, når karret kører
      g.add(cyl(0.14, 0.16, 0.26, m.dark(), 0, 1.56, 0, 16));
      const paddle = new T.Group(); paddle.position.set(0, 1.72, 0); paddle.userData.keep = true;
      paddle.add(cyl(0.03, 0.03, 0.12, m.steelD(), 0, 0, 0, 8), box(0.5, 0.04, 0.06, m.red(), 0, 0.06, 0), sph(0.05, m.red(), 0.25, 0.06, 0, 8, 6), sph(0.05, m.red(), -0.25, 0.06, 0, 8, 6));
      g.add(paddle);
      const port = mesh(new T.CircleGeometry(0.15, 24), m.glass(), 0, 0.72, 0.745); g.add(port); g.add(torus(0.16, 0.035, m.steelD(), 0, 0.72, 0.745, 0));
      g.add(tube([[0.74, 0.4, 0], [0.97, 0.4, 0], [1.0, 0.1, 0]], 0.055, m.steelD(), 12));
      g.add(box(0.2, 0.16, 0.05, m.dark(), -0.45, 0.75, 0.6)); g.add(sph(0.025, std('led', { color: 0x58cc02, emissive: 0x58cc02, emissiveIntensity: 1 }, { ao: false }), -0.45, 0.78, 0.63, 8, 6));
      if (o && o.skive) {   // F4: skivemølle ved siden af karret (blå krop, tragt, skive og tilløb)
        const sx = -0.82, sz = -0.82, sb = std('mill', { color: 0x4f86a0, roughness: 0.5, metalness: 0.25 });
        g.add(box(0.38, 0.5, 0.38, sb, sx, 0.25, sz)); g.add(box(0.44, 0.05, 0.44, m.steelD(), sx, 0.03, sz));
        g.add(lathe([[0.06, 0.52], [0.18, 0.8], [0.2, 0.84]], m.red(), sx, 0, sz));
        const disc = cyl(0.14, 0.14, 0.05, m.steel(), sx + 0.2, 0.3, sz, 18); disc.rotation.z = Math.PI / 2; g.add(disc);
        g.add(cyl(0.04, 0.04, 0.06, m.brass(), sx + 0.23, 0.3, sz, 10).rotateZ(Math.PI / 2));
        g.add(tube([[sx, 0.4, sz + 0.2], [sx + 0.1, 0.3, sz + 0.45], [-0.5, 1.05, -0.35], [-0.35, 1.25, -0.25]], 0.05, m.steelD(), 14));
      }
      if (o && o.damp) {   // F4: dampkappe om karret med dampforsyning og manometer
        const dj = std('dampJ', { color: 0xb96a3a, metalness: 0.7, roughness: 0.4 });
        g.add(cyl(0.775, 0.775, 0.55, dj, 0, 0.72, 0, 32)); g.add(torus(0.78, 0.03, m.brass(), 0, 0.46, 0)); g.add(torus(0.78, 0.03, m.brass(), 0, 0.98, 0));
        g.add(cyl(0.04, 0.04, 1.0, m.copperD(), 0.82, 0.5, -0.42, 8));
        g.add(tube([[0.82, 0.9, -0.42], [0.72, 0.9, -0.25], [0.7, 0.9, -0.1]], 0.035, m.copperD(), 10)); g.add(tube([[0.82, 0.55, -0.42], [0.72, 0.55, -0.25], [0.7, 0.55, -0.1]], 0.035, m.copperD(), 10));
        g.add(torus(0.07, 0.015, m.brass(), 0.82, 1.03, -0.36, 0)); g.add(mesh(new T.CircleGeometry(0.06, 14), std('gauge', { color: 0xfafafa, roughness: 0.4 }, { ao: false }), 0.82, 1.03, -0.358));
      }
      const steam = steamEmitter(g, 0.05, 1.75, 0, 0.7);
      api.tick((t, busy, dt) => { steam(t, busy); paddle.rotation.y += dt * (busy ? 3 : 0.3); });
    },
    urtkedel(g, api) {
      // Kedlen skal kunne være i sit felt (1 felt dybt), så den ikke stikker ud gennem væggen
      g.add(cyl(0.45, 0.47, 0.14, m.steelD(), -0.4, 0.07, 0));
      const kettle = lathe(smoothProfile([[0.01, 0], [0.36, 0.02], [0.44, 0.3], [0.44, 0.78], [0.34, 1.02], [0.1, 1.12]]), m.copper(), -0.4, 0.14);
      g.add(kettle);
      g.add(torus(0.445, 0.026, m.copperD(), -0.4, 0.55, 0));
      const chim = cyl(0.08, 0.09, 0.8, m.copper(), -0.4, 1.6); g.add(chim);
      const vent = cyl(0.12, 0.08, 0.08, m.copperD(), -0.4, 2.02, 0, 16); vent.userData.keep = true; vent.userData.live = true; g.add(vent);   // 2.2 YD: dampventilen hopper, når urten koger
      g.add(box(0.42, 0.72, 0.34, m.steel(), 0.58, 0.36, 0));
      g.add(box(0.32, 0.2, 0.02, m.black(), 0.58, 0.56, 0.18));
      g.add(mesh(new T.PlaneGeometry(0.26, 0.12), std('lcd', { color: 0x9be37a, emissive: 0x58cc02, emissiveIntensity: 0.5 }, { ao: false }), 0.58, 0.56, 0.192));
      g.add(sph(0.03, std('led', { color: 0x58cc02, emissive: 0x58cc02, emissiveIntensity: 1 }, { ao: false }), 0.51, 0.4, 0.17, 8, 6));
      const steam = steamEmitter(g, -0.4, 2.05, 0, 1.1);
      const glow = heatGlow([kettle]); kettle.userData.live = true;
      api.tick((t, busy) => { steam(t, busy); glow(t, busy); rumle(kettle, t, busy); vent.position.y = 2.02 + (busy && !reducedMotion() ? Math.abs(Math.sin(t * 9)) * 0.05 : 0); });   // 2.2 YD
    },
    gaerkar(g, api, o) {
      // Cylindrokonisk gærtank (CCT) i rustfrit stål med kølekappe, mandehul og blow-off-slange i en spand
      const st = m.steel(), sd = m.steelD();
      [[-0.26, -0.26], [0.26, -0.26], [-0.26, 0.26], [0.26, 0.26]].forEach(([x, z]) => { g.add(cyl(0.03, 0.03, 0.62, sd, x, 0.31, z, 8)); g.add(cyl(0.05, 0.05, 0.03, sd, x, 0.015, z, 10)); });
      g.add(lathe([[0.04, 0.3], [0.35, 0.62]], st));
      g.add(cyl(0.05, 0.04, 0.12, sd, 0, 0.25, 0, 10));
      const handle = box(0.12, 0.02, 0.02, m.red(), 0.07, 0.24, 0); g.add(handle);
      const body = cyl(0.35, 0.35, 0.78, st, 0, 1.01); g.add(body);
      [0.78, 1.18].forEach(y => g.add(cyl(0.357, 0.357, 0.16, std('jacket', { color: 0xaeb9c1, metalness: 0.55, roughness: 0.35 }), 0, y, 0, 28)));
      const dome = mesh(new T.SphereGeometry(0.35, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), st, 0, 1.4, 0); dome.scale.y = 0.35; dome.userData.keep = true; g.userData.lid = dome; g.add(dome);   // 2.2 I2
      g.add(cyl(0.08, 0.09, 0.08, sd, 0.08, 1.52, 0.04, 14)); g.add(torus(0.09, 0.015, sd, 0.08, 1.56, 0.04));
      g.add(cyl(0.05, 0.05, 0.05, m.dark(), 0, 0.95, 0.36, 12)); g.children[g.children.length - 1].rotation.x = Math.PI / 2;
      g.add(mesh(new T.CircleGeometry(0.042, 16), std('gauge', { color: 0xfafafa, roughness: 0.4 }, { ao: false }), 0, 0.95, 0.387));
      g.add(box(0.2, 0.1, 0.01, m.navy(), 0, 1.22, 0.353));
      g.add(tube([[-0.1, 1.5, 0], [-0.25, 1.62, 0], [-0.42, 1.2, 0.05], [-0.46, 0.35, 0.18], [-0.44, 0.16, 0.3]], 0.018, std('hose', { color: 0xeaf4f7, roughness: 0.2, transparent: true, opacity: 0.75 }), 30));
      g.add(cyl(0.09, 0.08, 0.16, std('bucket', { color: 0xf2f2f2, roughness: 0.6 }), -0.44, 0.08, 0.3, 14));
      if (o && o.koele) {   // F4: kølekappe (blå) med kølerør om tanken
        const kj = std('koeleJ', { color: 0x4fa9d6, metalness: 0.55, roughness: 0.32 });
        g.add(cyl(0.395, 0.395, 0.46, kj, 0, 1.0, 0, 28)); g.add(torus(0.4, 0.02, m.steelD(), 0, 0.77, 0)); g.add(torus(0.4, 0.02, m.steelD(), 0, 1.23, 0));
        const pts = []; for (let i = 0; i <= 30; i++) { const a = i / 30 * Math.PI * 2 * 2.5; pts.push([Math.cos(a) * 0.43, 0.7 + i / 30 * 0.6, Math.sin(a) * 0.43]); }
        g.add(tube(pts, 0.016, m.copper(), 90));
        g.add(tube([[0.43, 0.7, 0], [0.46, 0.5, 0], [0.46, 0.12, 0.05]], 0.022, m.copperD(), 10)); g.add(tube([[0.3, 1.3, 0.3], [0.4, 1.45, 0.2], [0.46, 1.45, 0.1]], 0.022, m.copperD(), 10));
        g.add(torus(0.045, 0.014, m.red(), 0.46, 0.3, 0.05, 0));
      }
      const bub = bubbleEmitter(g, 0.12, 0.05, -0.44, 0.3, 0.6);
      const led = sph(0.02, enhance(new T.MeshStandardMaterial({ color: 0x1cb0f6, emissive: 0x1cb0f6, emissiveIntensity: 0 }), { ao: false }), 0.1, 1.22, 0.36, 8, 6); led.userData.keep = true; g.add(led);
      api.tick((t, busy) => { bub(t, busy); led.material.emissiveIntensity = busy ? 0.6 + Math.sin(t * 5) * 0.4 : 0; });
    },
    aftapning(g, api) {
      g.add(box(1.75, 0.08, 0.6, m.steel(), 0, 0.72, 0));
      [[-0.8, -0.24], [0.8, -0.24], [-0.8, 0.24], [0.8, 0.24]].forEach(([x, z]) => g.add(cyl(0.035, 0.035, 0.7, m.steelD(), x, 0.35, z, 8)));
      g.add(box(1.7, 0.04, 0.3, m.black(), 0, 0.78, 0.05));
      g.add(box(0.38, 0.44, 0.38, m.steel(), 0, 1.2, -0.08));
      g.add(box(0.3, 0.1, 0.02, m.red(), 0, 1.3, 0.115));
      g.add(cyl(0.035, 0.035, 0.14, m.steelD(), 0, 0.93, 0.05, 8));
      // Flaskerne på båndet er instanser (3D-grafikeren 2): 3 draw calls i stedet for 24
      const bmat = std('bottle', { color: 0x1f2a44, roughness: 0.15, metalness: 0.2 });
      const bl = [[mergeGeos([new T.CylinderGeometry(0.055, 0.055, 0.2, 20).translate(0, 0.1, 0), new T.CylinderGeometry(0.022, 0.04, 0.09, 16).translate(0, 0.24, 0)]), bmat], [new T.CylinderGeometry(0.026, 0.026, 0.035, 12).translate(0, 0.3, 0), m.brass()], [new T.CylinderGeometry(0.057, 0.057, 0.07, 20).translate(0, 0.1, 0), m.cream()]]
        .map(([geo, mat]) => { const im = instMesh(g, geo, mat, 6); im.frustumCulled = false; return im; });
      const bx = [...Array(6)].map((_, i) => -0.8 + i * 0.3), bm4 = new T.Matrix4();
      const putBottles = () => { bx.forEach((x, i) => { bm4.makeTranslation(x, 0.8, 0.05); bl.forEach(im => im.setMatrixAt(i, bm4)); }); bl.forEach(im => { im.instanceMatrix.needsUpdate = true; }); };
      putBottles();
      const crate = new T.Group(); crate.position.set(0.72, 0, 0.42);
      crate.add(box(0.36, 0.2, 0.26, m.wood(), 0, 0.1, 0));
      for (let i = 0; i < 3; i++) crate.add(cyl(0.04, 0.04, 0.16, bmat, -0.11 + i * 0.11, 0.24, 0, 8));
      g.add(crate);
      api.tick((t, busy, dt) => { if (!busy) return; bx.forEach((x, i) => { bx[i] = x + dt * 0.35 > 0.82 ? x + dt * 0.35 - 1.64 : x + dt * 0.35; }); putBottles(); });
    },
    lab(g, api) {
      flLab(g, api);   // F22-LIV
      g.add(box(0.8, 0.06, 0.56, m.wood(), 0, 0.68, 0));
      [[-0.34, -0.22], [0.34, -0.22], [-0.34, 0.22], [0.34, 0.22]].forEach(([x, z]) => g.add(box(0.05, 0.66, 0.05, m.woodD(), x, 0.33, z)));
      g.add(box(0.72, 0.03, 0.48, m.woodD(), 0, 0.22, 0));
      g.add(cyl(0.07, 0.07, 0.36, m.glass(), -0.2, 0.89, 0));
      g.add(cyl(0.062, 0.062, 0.22, m.amber(), -0.2, 0.82, 0));
      g.add(cyl(0.02, 0.02, 0.36, m.white(), -0.2, 0.99, 0, 8));
      g.add(lathe([[0.1, 0], [0.1, 0.02], [0.04, 0.2], [0.04, 0.26]], m.glass(), 0.15, 0.71, 0.05));
      g.add(cyl(0.05, 0.05, 0.12, m.amber(), 0.15, 0.77, 0.05));
      g.add(box(0.18, 0.12, 0.14, m.dark(), 0.22, 0.77, -0.16));
      g.add(sph(0.02, std('ledR', { color: 0xff4b4b, emissive: 0xff4b4b, emissiveIntensity: 1 }, { ao: false }), 0.18, 0.8, -0.085, 8, 6));
      for (let i = 0; i < 3; i++) g.add(cyl(0.03, 0.03, 0.12, i === 1 ? m.amber() : m.glass(), -0.05 + i * 0.07, 0.77, -0.18, 8));
    },
    lagerreol(g, api) {
      [[-0.38, -0.3], [0.38, -0.3], [-0.38, 0.3], [0.38, 0.3]].forEach(([x, z]) => g.add(box(0.06, 1.3, 0.06, m.blue(), x, 0.65, z)));
      [0.12, 0.62, 1.12].forEach(y => { g.add(box(0.82, 0.06, 0.06, m.orange(), 0, y, -0.3)); g.add(box(0.82, 0.06, 0.06, m.orange(), 0, y, 0.3)); g.add(box(0.8, 0.025, 0.6, m.woodD(), 0, y + 0.035, 0)); });
      // Kasserne med flasker er instanser (3D-grafikeren 2): 3 draw calls i stedet for op til 30
      const CP = [...Array(6)].map((_, i) => [-0.19 + (i % 2) * 0.38, 0.3 + Math.floor(i / 2) * 0.5]);
      const bgeo = mergeGeos([0, 1, 2].map(k => new T.CylinderGeometry(0.035, 0.035, 0.1, 8).translate(-0.08 + k * 0.08, 0.19, 0)));
      const crates = [[roundedBoxGeo(0.32, 0.28, 0.42, 0.05), m.wood(), true], [new T.BoxGeometry(0.33, 0.035, 0.43).translate(0, 0.05, 0), m.woodD(), false], [bgeo, std('bottle', { color: 0x1f2a44, roughness: 0.15, metalness: 0.2 }), false]]
        .map(([geo, mat, sh]) => { const im = instMesh(g, geo, mat, 6, sh); CP.forEach(([x, y], i) => im.setMatrixAt(i, new T.Matrix4().makeTranslation(x, y, 0))); im.computeBoundingSphere(); return im; });
      let lastN = -1;
      api.tick(() => { const n = Math.round(bridge.lagerFill() * 6); if (n !== lastN) { lastN = n; crates.forEach(im => { im.count = n; im.visible = n > 0; }); } });
    },
    washstill(g, api) {
      const s = stillBody(g, 1.0, 0.5, 1);
      const steam = steamEmitter(g, 0, s.top + 0.25, 0, 0.8), glow = heatGlow(s.heat), bob = glasBobler(g, ...s.port), lys = glasBoelge(g, [[s.port[0], s.port[1], s.port[2] - 0.006, 0]], s.port[3] * 0.95);   // 2.2 YD: skueglasset gløder og bobler
      api.tick((t, busy) => { steam(t, busy); glow(t, busy); bob(t, busy); lys(t, busy); });
    },
    spiritstill(g, api) {
      const s = stillBody(g, 0.72, 0.75, -1);
      g.add(sph(0.21, m.copper(), 0, 0.32 + 1.0 + 0.35, 0));
      const steam = steamEmitter(g, 0, s.top + 0.25, 0, 0.7), glow = heatGlow(s.heat), bob = glasBobler(g, ...s.port), lys = glasBoelge(g, [[s.port[0], s.port[1], s.port[2] - 0.006, 0]], s.port[3] * 0.95);   // 2.2 YD: skueglasset gløder og bobler
      api.tick((t, busy) => { steam(t, busy); glow(t, busy); bob(t, busy); lys(t, busy); });
    },
    safe(g, api) {
      flSafe(g, api);   // F22-LIV
      g.add(cyl(0.23, 0.23, 1.5, m.copper(), -0.55, 0.8));
      g.add(sph(0.23, m.copper(), -0.55, 1.55, 0));
      [0.4, 0.9, 1.3].forEach(y => g.add(torus(0.235, 0.02, m.copperD(), -0.55, y, 0)));
      g.add(tube([[-0.55, 0.1, 0], [-0.3, 0.1, 0], [-0.1, 0.35, 0.05]], 0.045, m.copperD(), 12));
      [[0.05, -0.15], [0.65, -0.15], [0.05, 0.15], [0.65, 0.15]].forEach(([x, z]) => g.add(cyl(0.03, 0.03, 0.45, m.brass(), x, 0.22, z, 8)));
      g.add(box(0.74, 0.46, 0.4, m.brass(), 0.35, 0.67, 0));
      g.add(box(0.28, 0.3, 0.01, m.glass(), 0.2, 0.68, 0.205)); g.add(box(0.28, 0.3, 0.01, m.glass(), 0.52, 0.68, 0.205));
      g.add(cyl(0.05, 0.03, 0.08, m.amber(), 0.2, 0.6, 0.1)); g.add(cyl(0.05, 0.03, 0.08, m.amber(), 0.52, 0.6, 0.1));
      g.add(box(0.12, 0.12, 0.05, std('lock', { color: 0x2b3a55, roughness: 0.4, metalness: 0.4 }), 0.35, 0.96, 0.2));
      g.add(sph(0.04, m.red(), 0.35, 0.96, 0.23, 10, 8));
    },
    melassetank(g, api) {
      flMelasse(g, api);   // F22-LIV
      g.add(cyl(0.38, 0.38, 1.3, m.molasses(), 0, 0.75));
      const cap = sph(0.38, m.molasses(), 0, 1.4, 0); cap.scale.y = 0.35; g.add(cap);
      [0.35, 0.8, 1.25].forEach(y => g.add(torus(0.385, 0.022, m.steelD(), 0, y, 0)));
      g.add(cyl(0.39, 0.39, 0.24, std('label', { color: 0xf3d9b1, roughness: 0.7 }), 0, 1.0));
      g.add(cyl(0.31, 0.35, 0.1, m.steelD(), 0, 0.05));
      g.add(tube([[0.3, 0.2, 0.2], [0.55, 0.15, 0.3], [0.62, 0.05, 0.3]], 0.045, m.steelD(), 12));
      const drip = sph(0.05, m.molasses(), 0.3, 1.52, 0.2, 10, 8); drip.scale.y = 1.4; g.add(drip);
    },
    kolonne(g, api) {
      g.add(box(0.72, 0.22, 0.72, m.brick(), 0, 0.11, 0));
      const col = cyl(0.28, 0.28, 3.3, m.copper(), 0, 1.87); g.add(col);
      for (let y = 0.6; y < 3.4; y += 0.42) { g.add(mesh(new T.CircleGeometry(0.075, 20), m.glass(), 0, y, 0.282)); g.add(torus(0.08, 0.02, m.brass(), 0, y, 0.282, 0)); g.add(torus(0.285, 0.018, m.copperD(), 0, y + 0.2, 0)); }
      const dome = mesh(new T.SphereGeometry(0.29, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m.copper(), 0, 3.52, 0); g.add(dome);
      g.add(tube([[0, 3.77, 0], [0, 3.97, 0], [0.42, 3.97, 0], [0.44, 2.6, 0]], 0.055, m.copperD(), 20));
      const steam = steamEmitter(g, 0, 3.97, 0, 0.8), glow = heatGlow([col]);
      const wpts = []; for (let y = 0.6; y < 3.4; y += 0.42) wpts.push([0, y, 0.287, 0]);
      const wave = glasBoelge(g, wpts, 0.062);   // 2.2 YD: lys bølge op gennem skueglassene
      api.tick((t, busy) => { steam(t, busy); glow(t, busy); wave(t, busy); });
    },
    reollager(g, api, o) {   // F7b: 3 etager x 4 pladser. Øverst varmest (rød liste), nederst koldest (blå liste)
      { const g0 = g; g = new T.Group(); g.scale.setScalar(0.68); g0.add(g); }   // 2.2 N10d (C9): reolen var 2,8 bred på 2 felter og stak ind i nabotanken; nu holder den sig inden for sine felter
      [-1.3, -0.45, 0.45, 1.3].forEach(x => [-0.3, 0.3].forEach(z => g.add(box(0.08, 1.75, 0.08, m.woodD(), x, 0.87, z))));
      const LIST = [0x4a86d9, 0xe0b040, 0xd9463b];
      [0, 1, 2].forEach(e => { const y = 0.05 + e * 0.55; g.add(box(2.8, 0.07, 0.08, m.woodD(), 0, y, -0.3)); g.add(box(2.8, 0.07, 0.08, m.woodD(), 0, y, 0.3)); g.add(box(2.8, 0.04, 0.02, new T.MeshBasicMaterial({ color: LIST[e] }), 0, y + 0.06, 0.345)); });
      g.add(box(2.8, 0.07, 0.68, m.woodD(), 0, 1.75, 0));
      const F = caskGeos(), N = 4, cap = 3 * N;
      const body = instMesh(g, F.body, MAT.caskBody || (MAT.caskBody = enhance(new T.MeshStandardMaterial({ color: 0xffffff, map: woodTex(), roughness: 0.85 }))), cap);
      const head = instMesh(g, F.head, std('caskhead', { color: 0xc98a4f, roughness: 0.85 }), cap), hoop = instMesh(g, F.hoop, m.dark(), cap);
      const m4 = new T.Matrix4(), col = new T.Color(), TINT = [[0.78, 0.88, 1], [1, 0.9, 0.8], [1, 0.74, 0.58]];
      // 2.2 FX3: fadets farve følger alderen som i fadreolen (K2), med etagens kulde/varme som et svagt skær ovenpå, og kridtmærke på bundene
      const PM = []; for (let e = 0; e < 3; e++) for (let i = 0; i < N; i++) PM.push(new T.Matrix4().makeTranslation(-1.05 + i * 0.7, 0.3 + e * 0.55, 0));
      const chalk = chalkMarks(g, PM, N, 3);
      let sig = '';
      const place = (et, ages) => {   // et = [top, midt, bund] antal fade pr. etage; ages = samme rækkefølge, {age, ready} pr. plads
        let n = 0; const list = [];
        for (let e = 0; e < 3; e++) { const cnt = Math.max(0, Math.min(N, et[2 - e] | 0)), ag = ages ? ages[2 - e] || [] : null; for (let i = 0; i < cnt; i++) {
          m4.copy(PM[e * N + i]); [body, head, hoop].forEach(im => im.setMatrixAt(n, m4));
          const a = ag && ag[i], ct = a ? caskTint(a.age) : [1, 1, 1], et2 = TINT[e], k = a ? 0.35 : 1, tn = [0, 1, 2].map(j => ct[j] * (1 - k + k * et2[j]));
          body.setColorAt(n, col.setRGB(tn[0], tn[1], tn[2])); if (a) head.setColorAt(n, col.setRGB(ct[0], ct[1], ct[2])); else head.setColorAt(n, col.setRGB(1, 1, 1));
          list.push(a ? { i: e * N + i, age: a.age, ready: a.ready } : { i: e * N + i, ghost: true }); n++; } }
        [body, head, hoop].forEach(im => { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); });
        body.instanceColor.needsUpdate = true; if (head.instanceColor) head.instanceColor.needsUpdate = true;
        chalk.draw(list);
      };
      place([N, N, N]);
      let nPoll = 0;
      api.tick(t => {
        if (t < nPoll) return; nPoll = t + 0.5;
        const v = bridge.reol && o && o.uid != null ? bridge.reol(o.uid) : null, et = v && v.etager ? v.etager : [3, 3, 2], ages = v && v.ages ? v.ages : null;
        const s2 = et.join() + '|' + (ages ? ages.map(l => l.map(a => chalkTxt(a.age) + (a.ready ? 'r' : '')).join()).join('/') : '');   // tegnes kun om, når et mærke skifter
        if (s2 !== sig) { sig = s2; place(et, ages); }
      });
    },
    fadlager(g, api, o) {
      [-0.9, 0.9].forEach(x => [-0.3, 0.3].forEach(z => g.add(box(0.08, 1.05, 0.08, m.woodD(), x, 0.52, z))));
      [0.05, 0.5].forEach(y => { g.add(box(1.9, 0.07, 0.08, m.woodD(), 0, y, -0.3)); g.add(box(1.9, 0.07, 0.08, m.woodD(), 0, y, 0.3)); });
      // Fadene tegnes som instanser (3D-grafikeren 2): 4 draw calls pr. reol i stedet for ca. 30. Fadets alder ses i farven (instansfarve)
      const F = caskGeos(), P = [...Array(6)].map((_, i) => [-0.6 + (i % 3) * 0.6, 0.27 + Math.floor(i / 3) * 0.45]);
      const body = instMesh(g, F.body, MAT.caskBody || (MAT.caskBody = enhance(new T.MeshStandardMaterial({ color: 0xffffff, map: woodTex(), roughness: 0.85 }))), 6);
      const head = instMesh(g, F.head, std('caskhead', { color: 0xc98a4f, roughness: 0.85 }), 6), hoop = instMesh(g, F.hoop, m.dark(), 6);
      const ring = instMesh(g, F.ring, std('gold', { color: 0xffc800, emissive: 0xffa000, emissiveIntensity: 0.9 }, { ao: false }), 6, false);
      const m4 = new T.Matrix4(), col = new T.Color();
      const place = list => {
        let n = 0, nr = 0;
        list.forEach(c => { m4.makeTranslation(P[c.i][0], P[c.i][1], 0); [body, head, hoop].forEach(im => im.setMatrixAt(n, m4)); const tn = caskTint(c.age); body.setColorAt(n, col.setRGB(tn[0], tn[1], tn[2])); head.setColorAt(n, col.setRGB(tn[0], tn[1], tn[2])); n++; if (c.ready) ring.setMatrixAt(nr++, m4); });   // 2.2 K2: lys eg → mørk, glidende (også bunden)
        [body, head, hoop].forEach(im => { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); });
        body.instanceColor.needsUpdate = true; if (head.instanceColor) head.instanceColor.needsUpdate = true;
        ring.count = nr; ring.visible = nr > 0; ring.instanceMatrix.needsUpdate = true; ring.computeBoundingSphere();
        chalk.draw(list);   // 2.2 K2
      };
      const chalk = chalkMarks(g, P);   // 2.2 K2: kridtmærke med alderen på hver fadbund (1 draw call pr. reol)
      place(P.map((_, i) => ({ i, age: 0, ready: false, ghost: true })));   // fuld reol, også som spøgelse ved placering
      let sig = '';
      api.tick(t => {
        const list = bridge.casks(o.uid).slice(0, 6).map((c, i) => ({ i, age: c.age, ready: c.ready }));
        const s2 = list.map(c => chalkTxt(c.age) + (c.ready ? 'r' : '')).join();   // 2.2 K2: tegnes kun om, når mærket skifter (hver spilmåned det første år, siden hvert halve år)
        if (s2 !== sig) { sig = s2; place(list); }
        if (ring.visible) ring.material.emissiveIntensity = 0.6 + Math.sin(t * 4) * 0.4;
      });
    },
    butik(g, api, o) {
      const lv = Math.min(3, (o && o.lv) || 1);
      const wood = m.wood(), dark = m.woodD(), gold = std('goldM', { color: 0xc9a24a, metalness: 0.5, roughness: 0.35 }), leather = std('leather', { color: 0x7a4526, roughness: 0.6 });
      if (lv === 1) {
        // 2.2 (ejeren 17/11): Lille bar = en kort disk med 2 barstole (barens pladser), så den ikke ligner et smagebord
        g.add(box(1.3, 0.08, 0.5, dark, -0.4, 0.92, 0.05)); g.add(box(1.2, 0.84, 0.42, wood, -0.4, 0.46, 0.05)); g.add(box(1.32, 0.03, 0.04, gold, -0.4, 0.7, 0.28));
        [-0.75, -0.05].forEach(x => { g.add(cyl(0.02, 0.026, 0.12, m.glass(), x, 1.02, 0.05, 10)); g.add(cyl(0.035, 0.012, 0.05, m.amber(), x, 0.99, 0.05, 10)); g.add(cyl(0.03, 0.03, 0.6, m.dark(), x, 0.3, 0.6, 8)); g.add(cyl(0.16, 0.16, 0.06, leather, x, 0.62, 0.6, 16)); });
        g.add(box(1.0, 0.05, 0.3, wood, 0.75, 1.05, -0.65)); g.add(box(0.05, 1.05, 0.3, dark, 0.27, 0.52, -0.65)); g.add(box(0.05, 1.05, 0.3, dark, 1.23, 0.52, -0.65));
        [0.45, 0.65, 0.85, 1.05].forEach((x, i) => g.add(cyl(0.05, 0.05, 0.2, [m.amber(), m.molasses(), m.glass(), m.navy()][i], x, 1.18, -0.65, 10)));
        const sg = mesh(new T.PlaneGeometry(0.8, 0.22), new T.MeshBasicMaterial({ map: signTex(['SMAGSPRØVER'], { h: 120, size: 54, top: '#2b3a55', bot: '#1b2233', edge: '#c9a24a', fg: '#f0cf7e' }), transparent: true, side: T.DoubleSide }), 0.75, 1.5, -0.62);
        g.add(sg);
        return;
      }
      // Smagsbar indendørs: bardisk, reol med flasker, barstole og et bord med smagsglas
      g.add(box(2.7, 0.06, 0.45, dark, 0, 1.5, -0.62));
      [0.45, 0.95].forEach(y => g.add(box(2.6, 0.05, 0.36, wood, 0, y, -0.62)));
      [-1.28, 1.28].forEach(x => g.add(box(0.06, 1.5, 0.4, dark, x, 0.75, -0.62)));
      const cols = [m.amber(), m.molasses(), m.glass(), m.navy(), m.amber()];
      for (let k = 0; k < 2; k++) for (let i = 0; i < 9; i++) { const x = -1.12 + i * 0.28, y = (k ? 0.95 : 0.45) + 0.13; g.add(cyl(0.05, 0.05, 0.2, cols[(i + k) % cols.length], x, y, -0.62, 10)); g.add(cyl(0.018, 0.018, 0.07, m.dark(), x, y + 0.13, -0.62, 6)); }
      g.add(box(2.4, 0.08, 0.5, dark, 0, 0.92, 0.05)); g.add(box(2.3, 0.84, 0.42, wood, 0, 0.46, 0.05));
      g.add(box(2.42, 0.03, 0.04, gold, 0, 0.7, 0.28));
      [-0.8, -0.2, 0.4].forEach(x => { g.add(cyl(0.02, 0.026, 0.12, m.glass(), x, 1.02, 0.05, 10)); g.add(cyl(0.035, 0.012, 0.05, m.amber(), x, 0.99, 0.05, 10)); });
      [-0.9, -0.3, 0.3, 0.9].forEach(x => { g.add(cyl(0.03, 0.03, 0.6, m.dark(), x, 0.3, 0.6, 8)); g.add(cyl(0.16, 0.16, 0.06, std('leather', { color: 0x7a4526, roughness: 0.6 }), x, 0.62, 0.6, 16)); });
      const sign = mesh(new T.PlaneGeometry(1.1, 0.3), new T.MeshBasicMaterial({ map: signTex(['SMAGNING I DAG'], { h: 120, size: 54, top: '#2b3a55', bot: '#1b2233', edge: '#c9a24a', fg: '#f0cf7e' }), transparent: true, side: T.DoubleSide }), 0, 1.34, 0.05);
      g.add(sign);   // hænger over bardisken (ikke på bagvæggen, hvor den kan forsvinde ind i bygningens væg)
      [-0.45, 0.45].forEach(x => g.add(cyl(0.008, 0.008, 0.5, m.dark(), x, 1.74, 0.05, 4)));
      if (lv >= 3) {
        // Lounge: lav sofa og et sofabord med glas i hjørnet
        const sofa = std('sofaL', { color: 0x2b3a55, roughness: 0.8 });
        g.add(box(0.9, 0.22, 0.42, sofa, -1.45, 0.2, 1.0)); g.add(box(0.9, 0.3, 0.1, sofa, -1.45, 0.42, 1.2));
        g.add(box(0.36, 0.06, 0.26, wood, 1.5, 0.32, 0.75)); g.add(cyl(0.025, 0.03, 0.3, dark, 1.5, 0.15, 0.75, 8));
        g.add(cyl(0.02, 0.026, 0.1, m.glass(), 1.5, 0.4, 0.75, 10));
      }
    }
  };

  // ---- F4 3D-pakke 1: hybridanlæg og røgeri (egne modeller). Delte materialer via std(), ingen geometri bygges pr. frame.
  MODELS.hybrid = function (g, api, o) {
    const hy = (o && o.hyb) || {}, pl = hy.plader === 4 ? 4 : hy.plader === 2 ? 2 : 0;
    const cu = m.copper(), cd = m.copperD(), br = m.brass();
    // 2.2: kedlens størrelse (hyb.size: lille 300 L, mellem 600 L, stor 1.000 L). Kedlen, foden og omrøreren skaleres om kedlens midte.
    const kS = { lille: 0.8, stor: 1.18 }[hy.size] || 1, k0 = -0.55 - (kS - 1) * 0.35, kg = new T.Group(); kg.position.set(k0, 0, 0); kg.scale.setScalar(kS); g.add(kg);
    // kobberkedel (pot) på murstensfod
    kg.add(box(0.95, 0.3, 0.95, m.brick(), 0, 0.15, 0));
    kg.add(box(1.0, 0.05, 1.0, std('stone', { color: 0xcfc6b8, roughness: 0.9 }), 0, 0.325, 0));
    const pot = lathe(smoothProfile([[0.01, 0], [0.3, 0.02], [0.42, 0.28], [0.45, 0.55], [0.34, 0.82], [0.2, 0.98], [0.17, 1.04]]), cu, 0, 0.35);
    kg.add(pot);
    kg.add(torus(0.455, 0.025, cd, 0, 0.62, 0));
    kg.add(cyl(0.06, 0.07, 0.3, cu, 0.17, 1.5, 0, 12));   // damprør op fra låget
    kg.add(box(0.3, 0.2, 0.02, m.black(), 0, 0.14, 0.48)); kg.add(mesh(new T.PlaneGeometry(0.24, 0.12), std('fire', { color: 0xff8a2a, emissive: 0xff5a00, emissiveIntensity: 0.6 }, { ao: false }), 0, 0.14, 0.492));
    const kx = k0 + 0.17 * kS, ky = 1.62 * kS;   // damprørets top
    // kolonne på egen fod
    g.add(box(0.5, 0.2, 0.5, m.brick(), 0.62, 0.1, 0));
    g.add(cyl(0.2, 0.2, 2.7, cu, 0.62, 1.55, 0, 20));
    g.add(cyl(0.22, 0.22, 0.06, cd, 0.62, 0.26, 0, 20));
    g.add(mesh(new T.SphereGeometry(0.2, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), cu, 0.62, 2.9, 0));
    const wy = pl === 4 ? [0.95, 1.35, 1.75, 2.15] : pl === 2 ? [1.2, 1.9] : [];
    wy.forEach(y => { g.add(mesh(new T.CircleGeometry(0.125, 16), std('winBack', { color: 0x14202a, roughness: 0.6 }, { ao: false }), 0.62, y, 0.206)); g.add(mesh(new T.CircleGeometry(0.1, 16), std('winLit', { color: 0xbfe8ff, emissive: 0x6fc4f0, emissiveIntensity: 0.55 }, { ao: false }), 0.62, y, 0.212)); g.add(torus(0.125, 0.03, br, 0.62, y, 0.206, 0)); g.add(torus(0.208, 0.022, cd, 0.62, y + 0.2, 0));
      const side = (geo, mt, d) => { const w = mesh(geo, mt, 0.62 + d, y, 0); w.rotation.y = Math.PI / 2; g.add(w); };   // samme vindue på +x-siden, så det ses fra begge sider af den isometriske kamera-vinkel
      side(new T.CircleGeometry(0.125, 16), std('winBack', { color: 0x14202a, roughness: 0.6 }, { ao: false }), 0.206); side(new T.CircleGeometry(0.1, 16), std('winLit', { color: 0xbfe8ff, emissive: 0x6fc4f0, emissiveIntensity: 0.55 }, { ao: false }), 0.212); });
    if (!pl) g.add(box(0.14, 0.05, 0.01, m.steelD(), 0.62, 1.5, 0.202));   // tom kolonne: kun en lille plade
    // vandret rør fra kedel til kolonnens fod
    g.add(tube([[kx, ky, 0], [kx, Math.max(ky + 0.18, 1.8), 0], [0.0, Math.max(ky + 0.18, 1.8), 0], [0.6, 1.35, 0]], 0.05, cd, 24));
    // køler og lyne fra kolonnetoppen
    g.add(tube([[0.62, 3.0, 0], [0.45, 3.12, 0.1], [0.04, 2.9, 0.3], [0.04, 1.15, 0.3]], 0.045, cd, 24));
    g.add(cyl(0.12, 0.12, 0.85, cu, 0.04, 0.72, 0.3, 14)); g.add(sph(0.12, cu, 0.04, 1.14, 0.3, 12, 8));
    g.add(tube([[0.04, 0.3, 0.3], [0.04, 0.08, 0.3], [0.04, 0.08, 0.5]], 0.04, cd, 12));
    // spiral: kobberrør om køleren
    if (hy.spiral) {
      const pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2 * 4; pts.push([0.04 + Math.cos(a) * 0.19, 0.3 + i / 40 * 0.8, 0.3 + Math.sin(a) * 0.19]); }
      g.add(tube(pts, 0.016, br, 120));
    }
    // dephlegmator: lille kappe øverst på kolonnen med kølerør
    if (hy.deph) {
      const jk = std('depJ', { color: 0x2fb4f5, emissive: 0x1a78b0, emissiveIntensity: 0.35, metalness: 0.45, roughness: 0.3 });
      g.add(cyl(0.32, 0.32, 0.38, jk, 0.62, 2.6, 0, 20)); g.add(torus(0.325, 0.03, cd, 0.62, 2.79, 0)); g.add(torus(0.325, 0.03, cd, 0.62, 2.41, 0));
      g.add(tube([[0.88, 2.55, 0], [1.0, 2.55, 0], [1.0, 2.2, 0]], 0.025, m.steelD(), 10)); g.add(tube([[0.88, 2.72, 0], [0.97, 2.72, 0], [0.97, 3.05, 0]], 0.025, m.steelD(), 10));
    }
    // omrører: motor på kedlens låg
    let shaft = null;
    if (hy.omr) {
      kg.add(cyl(0.12, 0.12, 0.26, m.dark(), 0, 1.5, 0, 14));
      kg.add(cyl(0.035, 0.035, 0.12, m.steelD(), 0, 1.37, 0, 8));
      kg.add(box(0.2, 0.03, 0.03, m.steelD(), 0, 1.32, 0));
      kg.add(sph(0.03, std('led', { color: 0x58cc02, emissive: 0x58cc02, emissiveIntensity: 1 }, { ao: false }), 0, 1.5, 0.125, 8, 6));
      shaft = new T.Group(); shaft.position.set(0, 1.66, 0); shaft.userData.keep = true;
      shaft.add(box(0.28, 0.03, 0.04, m.red(), 0, 0, 0)); kg.add(shaft);
    }
    const steam = steamEmitter(g, 0.62, 3.1, 0, 0.7), glow = heatGlow([pot]); pot.userData.live = true;
    const wave = wy.length ? glasBoelge(g, wy.flatMap(y => [[0.62, y, 0.214, 0], [0.832, y, 0, Math.PI / 2]]).sort((a, b) => a[1] - b[1]), 0.085) : null;   // 2.2 YD: lys bølge i kolonnens vinduer
    api.tick((t, busy, dt) => { steam(t, busy); glow(t, busy); rumle(pot, t, busy); if (wave) wave(t, busy); if (shaft) shaft.rotation.y += dt * (busy ? 8 : 0.5); });   // 2.2 YD: kedlen rumler
  };
  MODELS.roegeri = function (g, api) {
    const wd = m.wood(), wdD = m.woodD(), dk = m.dark();
    // røgkammer: plankevægge, tag, jerndør med ildskær
    g.add(box(0.98, 0.07, 0.8, m.steelD(), -0.4, 0.04, 0));
    g.add(box(0.9, 1.1, 0.72, wd, -0.4, 0.62, 0));
    [-0.78, -0.55, -0.32, -0.09].forEach(x => g.add(box(0.03, 1.08, 0.015, wdD, x, 0.62, 0.366)));
    g.add(box(0.5, 0.78, 0.04, std('ironDoor', { color: 0x4a4f55, metalness: 0.6, roughness: 0.45 }), -0.4, 0.5, 0.38));
    g.add(box(0.06, 0.1, 0.03, m.brass(), -0.22, 0.5, 0.41));
    g.add(box(0.22, 0.06, 0.02, std('smokeGlow', { color: 0xffa05a, emissive: 0xff7a20, emissiveIntensity: 0.7 }, { ao: false }), -0.4, 0.2, 0.402));
    g.add(box(1.04, 0.07, 0.86, dk, -0.4, 1.2, 0));
    const roof = mesh(new T.CylinderGeometry(0.02, 0.62, 0.3, 4), std('roofR', { color: 0x7a3f2a, roughness: 0.8 }), -0.4, 1.38, 0); roof.rotation.y = Math.PI / 4; roof.scale.z = 0.8; g.add(roof);
    // skorsten (mursten) med hat
    g.add(box(0.2, 0.75, 0.2, m.brick(), -0.62, 1.7, -0.12)); g.add(box(0.26, 0.06, 0.26, m.steelD(), -0.62, 2.1, -0.12));
    g.add(box(0.2, 0.2, 0.2, m.brick(), -0.62, 1.48, -0.12));
    // stablet brænde: 3-2-1 (bøgetræ)
    const bark = std('bark', { color: 0x8a5a36, roughness: 0.95 }), endc = std('logEnd', { color: 0xd9b27a, roughness: 0.8 });
    const log = (x, y, z) => { const l = cyl(0.075, 0.075, 0.55, bark, x, y, z, 8); l.rotation.x = Math.PI / 2; g.add(l); const e = mesh(new T.CircleGeometry(0.066, 8), endc, x, y, z + 0.277); g.add(e); };
    [[0.38, 0.09, 0.1], [0.65, 0.09, 0.1], [0.92, 0.09, 0.1], [0.52, 0.22, 0.1], [0.78, 0.22, 0.1], [0.65, 0.35, 0.1]].forEach(([x, y, z]) => log(x - 0.0, y, z - 0.1));
    g.add(box(0.05, 0.4, 0.06, wdD, 0.28, 0.2, 0.08)); g.add(box(0.05, 0.4, 0.06, wdD, 1.0, 0.2, 0.08));
    const smoke = steamEmitter(g, -0.62, 2.15, -0.12, 0.8);
    api.tick((t, busy) => smoke(t, busy));
  };

  Object.assign(MODELS, {
    shop(g, api, o) {
      const lv = Math.min(3, (o && o.lv) || 1), sty = (o && o.style) || 'trae';   // 2.1 del 2: kassediskens udseende (træ, marmor, industri)
      const wood = sty === 'marmor' ? std('marble', { color: 0xeeeae4, roughness: 0.22, metalness: 0.05 }) : sty === 'industri' ? std('deskSteel', { color: 0x5a6066, metalness: 0.65, roughness: 0.38 }) : m.wood();
      const dark = sty === 'marmor' ? std('marbleTop', { color: 0x2f2f33, roughness: 0.18 }) : sty === 'industri' ? m.woodD() : m.woodD();
      // Disk med kasse foran, reol med flasker bagved
      g.add(box(1.4, 0.82, 0.42, wood, 0, 0.41, 0.15)); g.add(box(1.46, 0.06, 0.48, dark, 0, 0.85, 0.15));
      g.add(box(0.24, 0.16, 0.2, m.dark(), 0.45, 0.96, 0.12)); g.add(box(0.2, 0.02, 0.12, m.white(), 0.45, 1.05, 0.08));
      g.add(box(1.6, 0.05, 0.3, wood, 0, 1.25, -0.32)); g.add(box(1.6, 0.05, 0.3, wood, 0, 0.75, -0.32));
      [-0.82, 0.82].forEach(x => g.add(box(0.05, 1.3, 0.3, dark, x, 0.65, -0.32)));
      lagerFlasker(g, api, o, [...Array(14)].map((_, j) => [-0.66 + (j % 7) * 0.22, j < 7 ? 0.775 : 1.275, -0.32]), 1);   // F22-MARK3D: flaskerne følger butikkens lager
      if (lv >= 2) {
        // Merch: t-shirts på et stativ og et bord med glas
        g.add(box(0.05, 1.0, 0.05, m.dark(), -0.95, 0.5, 0.35)); g.add(box(0.5, 0.03, 0.03, m.dark(), -0.95, 0.98, 0.35));
        [0xd9463b, 0x26365a, 0xf6f1e7].forEach((c, i) => g.add(box(0.3, 0.34, 0.04, std('shirt' + i, { color: c, roughness: 0.9 }), -1.07 + i * 0.12, 0.76, 0.32 + i * 0.03)));
        [-0.25, -0.1, 0.05].forEach(x => g.add(cyl(0.022, 0.03, 0.1, m.glass(), x, 0.93, 0.18, 10)));
      }
      if (lv >= 3) [[0.85, 0.12, 0.35], [0.85, 0.32, 0.35], [1.05, 0.12, 0.3]].forEach(([x, y, z], i) => g.add(box(0.2, 0.18, 0.2, std('gift' + i, { color: [0x1b2233, 0x8b3a2a, 0xc9a24a][i], roughness: 0.6 }), x, y, z)));
      const sg = mesh(new T.PlaneGeometry(0.8, 0.22), new T.MeshBasicMaterial({ map: signTex(['BUTIK'], { h: 120, size: 60, top: '#2b3a55', bot: '#1b2233', edge: '#c9a24a', fg: '#f0cf7e' }), transparent: true, side: T.DoubleSide }), 0, 1.62, -0.3);
      g.add(sg);
    },
    parkering(g, api, o) {
      const lv = Math.min(3, (o && o.lv) || 1);
      const asph = std('asphaltP', { color: 0x5d6268, roughness: 0.95 }), line = std('lineW', { color: 0xf4f4f4, roughness: 0.6 });
      g.add(box(2.9, 0.03, 1.9, asph, 0, 0.015, 0));
      for (let i = 0; i <= 4; i++) { const ln = box(0.04, 0.008, 0.7, line, -1.2 + i * 0.6, 0.035, -0.5); ln.castShadow = false; g.add(ln); }
      const sign = new T.Group(); sign.position.set(1.32, 0, 0.82);
      sign.add(cyl(0.025, 0.025, 0.9, m.steelD(), 0, 0.45, 0, 8));
      sign.add(mesh(new T.PlaneGeometry(0.32, 0.32), new T.MeshBasicMaterial({ map: signTex(['P'], { h: 512, size: 360, top: '#1f6fb2', bot: '#1f6fb2', edge: '#ffffff', fg: '#ffffff' }), side: T.DoubleSide }), 0, 0.95, 0.02));
      g.add(sign);
      const cars = lv === 1 ? ['car/sedan'] : lv === 2 ? ['car/sedan', 'car/suv', 'car/hatchback-sports'] : ['car/suv', 'car/sedan'];
      cars.forEach((key, i) => {
        const car = kReady && kModel(key, { l: 0.62 });
        if (car) { car.position.set(-0.9 + i * 0.6, 0.03, -0.5); car.rotation.y = Math.PI; g.add(car); }
        else { g.add(box(0.3, 0.18, 0.55, std('carF' + i, { color: [0xd9463b, 0x3f78c0, 0xf6c630][i % 3], roughness: 0.4, metalness: 0.3 }), -0.9 + i * 0.6, 0.13, -0.5)); }
      });
      if (lv >= 3) {
        // Bus til grupper (enkel model: kasse med vinduer)
        const bus = new T.Group(); bus.position.set(0.25, 0, 0.45); bus.rotation.y = Math.PI / 2 * 0;
        bus.add(box(1.9, 0.5, 0.5, std('busB', { color: 0xf6f1e7, roughness: 0.5 }), 0, 0.33, 0));
        bus.add(box(1.92, 0.14, 0.52, std('busW', { color: 0x2b3a55, roughness: 0.3, metalness: 0.3 }), 0, 0.45, 0));
        [-0.65, 0.65].forEach(x => [-0.24, 0.24].forEach(z => bus.add(cyl(0.09, 0.09, 0.06, m.black(), x, 0.09, z, 12).rotateX(Math.PI / 2))));
        g.add(bus);
      }
    },
    fadvaerksted(g, api, o) {
      // Bødkerværksted (F5b): værkbænk med skruestik, et fad på bukke, ristekurv med glød, stave og bøjler
      const wood = m.wood(), dark = m.woodD(), iron = m.dark();
      const bx = -0.52;
      g.add(box(0.95, 0.07, 0.42, wood, bx, 0.78, -0.12));
      [-0.4, 0.4].forEach(dx => [-0.15, 0.15].forEach(dz => g.add(box(0.07, 0.75, 0.07, dark, bx + dx, 0.37, -0.12 + dz))));
      g.add(box(0.9, 0.05, 0.3, dark, bx, 0.3, -0.12));
      g.add(box(0.12, 0.1, 0.1, iron, bx + 0.38, 0.87, -0.3)); g.add(box(0.04, 0.08, 0.14, iron, bx + 0.38, 0.9, -0.2));   // skruestik
      g.add(cyl(0.012, 0.012, 0.28, dark, bx - 0.12, 0.84, -0.05, 6).rotateZ(Math.PI / 2));   // hammerskaft
      g.add(box(0.1, 0.06, 0.06, iron, bx - 0.24, 0.84, -0.05));
      g.add(box(0.22, 0.03, 0.012, m.steel(), bx + 0.12, 0.83, -0.02));   // sav
      // fad på to bukke
      const F = caskGeos(), cm = MAT.caskBody || (MAT.caskBody = enhance(new T.MeshStandardMaterial({ color: 0xffffff, map: woodTex(), roughness: 0.85 }))), cx = 0.38;
      [-0.2, 0.2].forEach(dz => { g.add(box(0.07, 0.3, 0.07, dark, cx - 0.14, 0.15, dz)); g.add(box(0.07, 0.3, 0.07, dark, cx + 0.14, 0.15, dz)); g.add(box(0.4, 0.05, 0.08, dark, cx, 0.32, dz)); });
      const cask = mesh(F.body, cm, cx, 0.58, 0); cask.scale.setScalar(1.5); cask.rotation.y = Math.PI / 2; g.add(cask);
      [-0.22, 0, 0.22].forEach((dx, i) => { const hp = torus(i === 1 ? 0.285 : 0.25, 0.017, m.dark(), cx + dx, 0.58, 0, 0); hp.rotation.y = Math.PI / 2; g.add(hp); });
      // ristning: kurv med gløder under fadet
      const emb = new T.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff5a00, emissiveIntensity: 1.0, roughness: 0.6 });
      g.add(cyl(0.17, 0.12, 0.1, iron, cx + 0.02, 0.07, 0, 14));
      const glow = mesh(new T.CylinderGeometry(0.14, 0.14, 0.02, 14), emb, cx + 0.02, 0.125, 0); glow.userData.keep = true; g.add(glow);
      const gs = glowSprite(0xff8a3a, 0.75, 0.55); gs.position.set(cx + 0.02, 0.28, 0); g.add(gs);
      // stave og bøjler
      for (let i = 0; i < 6; i++) { const s = box(0.05, 0.75, 0.02, i % 2 ? wood : dark, -0.88 + i * 0.045, 0.37, 0.4); s.rotation.z = -0.12; s.rotation.y = 0.05 * (i - 3); g.add(s); }
      [0.14, 0.34].forEach((y, i) => g.add(torus(0.18 - i * 0.02, 0.014, m.steelD(), 0.35 + i * 0.01, 0.02 + i * 0.03, 0.42, Math.PI / 2)));
      g.add(torus(0.2, 0.014, m.steelD(), 0.7, 0.03, 0.42, Math.PI / 2));
      api.tick((t, busy) => {
        const f = reducedMotion() ? 0 : Math.sin(t * 7.1) * 0.12 + Math.sin(t * 13.3 + 1) * 0.08, k = busy ? 1 : 0.4;   // 2.2 YD: gløderne blusser op, når der ristes; stille: svag glød
        emb.emissiveIntensity = (0.9 + f * (busy ? 2.2 : 1)) * k; gs.material.opacity = (0.5 + f * (busy ? 1.6 : 0.8)) * k; gs.scale.setScalar((0.72 + f * (busy ? 0.6 : 0.25)) * (busy ? 1.25 : 0.85));
      });
    },
    varmtlager(g, api, o) {
      // Varmt lager (F5b): murstenshus uden forside, varmerør, fadstativ, termometer og et langsomt pulserende varmt lys
      const brick = m.brick(), wood = m.woodD(), roof = std('tileR', { color: 0xa5482e, roughness: 0.85 });
      g.add(box(2.0, 0.08, 1.0, std('stone', { color: 0xcfc6b8, roughness: 0.9 }), 0, 0.04, 0));
      g.add(box(2.0, 1.15, 0.12, brick, 0, 0.62, -0.44)); g.add(box(0.12, 1.15, 0.9, brick, -0.94, 0.62, 0)); g.add(box(0.12, 0.3, 0.9, brick, 0.94, 0.19, 0)); [-0.4, 0.4].forEach(z => g.add(box(0.12, 1.15, 0.12, brick, 0.94, 0.62, z)));   // lav sidemur mod kameraet, så rummet kan ses
      g.add(box(2.1, 0.08, 0.34, roof, 0, 1.28, -0.34));   // lavt halvtag over bagvæg
            // varmerør langs bagvæg og gulv (delt, ét glødemateriale)
      const pipe = new T.MeshStandardMaterial({ color: 0xc98058, metalness: 0.8, roughness: 0.45, emissive: 0xff5a1a, emissiveIntensity: 0.25 });
      const p1 = tube([[-0.85, 0.3, -0.34], [0.5, 0.3, -0.34], [0.8, 0.3, -0.34]], 0.04, pipe, 6), p2 = tube([[-0.85, 0.5, -0.34], [0.8, 0.5, -0.34]], 0.04, pipe, 6);
      const p3 = tube([[0.8, 0.3, -0.34], [0.8, 0.5, -0.34]], 0.04, pipe, 4);
      [p1, p2, p3].forEach(p => { p.userData.keep = true; g.add(p); });
      [-0.55, 0.05, 0.65].forEach(x => g.add(box(0.05, 0.28, 0.05, m.dark(), x, 0.4, -0.38)));   // rørbeslag
      // fadstativ med fade (instanser): antal følger lageret, hvis spillet oplyser det
      [-0.7, 0.7].forEach(x => [0.12, 0.34].forEach(z => g.add(box(0.07, 1.2, 0.07, wood, x * 1.0, 0.6, z - 0.04))));
      [0.12, 0.3].forEach(z => g.add(box(1.5, 0.06, 0.07, wood, 0, 0.12, z)));
      g.add(box(1.5, 0.05, 0.4, wood, 0, 0.3, 0.2).translateY(-0.02));
      const F = caskGeos(), POS = [[-0.5, 0.5], [0, 0.5], [0.5, 0.5], [-0.5, 0.96], [0, 0.96], [0.5, 0.96]];
      g.add(box(1.5, 0.05, 0.4, wood, 0, 0.7, 0.2));
      const body = instMesh(g, F.body, MAT.caskBody || (MAT.caskBody = enhance(new T.MeshStandardMaterial({ color: 0xffffff, map: woodTex(), roughness: 0.85 }))), 6);
      const head = instMesh(g, F.head, std('caskhead', { color: 0xc98a4f, roughness: 0.85 }), 6), hoop = instMesh(g, F.hoop, m.dark(), 6);
      const m4 = new T.Matrix4(), col = new T.Color();
      const place = n => {
        for (let i = 0; i < n; i++) { const pp = POS[i]; m4.makeTranslation(pp[0], pp[1], 0.2); [body, head, hoop].forEach(im => im.setMatrixAt(i, m4)); body.setColorAt(i, col.setRGB(0.75, 0.55, 0.45)); }
        [body, head, hoop].forEach(im => { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); });
        body.instanceColor.needsUpdate = true;
      };
      place(3);
      // termometer på højre væg
      const th = mesh(new T.PlaneGeometry(0.16, 0.5), new T.MeshBasicMaterial({ color: 0xf2ead8 }), -0.874, 0.78, 0.0); th.rotation.y = Math.PI / 2; th.userData.keep = true; g.add(th);
      const tcol = new T.MeshBasicMaterial({ color: 0xd9463b });
      const tube0 = mesh(new T.BoxGeometry(0.012, 0.4, 0.04), tcol, -0.866, 0.58, 0.0); tube0.userData.keep = true; tube0.geometry.translate(0, 0.2, 0); tube0.position.set(-0.866, 0.58, 0.0); tube0.scale.y = 0.55; g.add(tube0);
      const bulb = mesh(new T.SphereGeometry(0.045, 10, 8), tcol, -0.862, 0.56, 0.0); bulb.userData.keep = true; g.add(bulb);
      for (let i = 0; i < 5; i++) { const tk = box(0.006, 0.01, i % 2 ? 0.05 : 0.08, m.dark(), -0.866, 0.62 + i * 0.07, 0.0); g.add(tk); }
      // varmt lys: ét glødemateriale (rør) + to sprites, pulserer langsomt
      const gl = glowSprite(0xff9a3a, 1.5, 0.32); gl.position.set(0, 0.6, -0.1); g.add(gl);
      const gl2 = glowSprite(0xffb86a, 0.9, 0.3); gl2.position.set(0.78, 0.4, -0.2); g.add(gl2);
      let nPoll = 0, n = 3, sv = true, T0 = 0.5;
      api.tick((t, busy) => {
        if (t >= nPoll) {
          nPoll = t + 0.5;
          const v = bridge.varm && o && o.uid != null ? bridge.varm(o.uid) : null;
          if (v) { if (v.n !== n) { n = Math.max(0, Math.min(6, v.n | 0)); place(n); } sv = v.sv !== false; if (v.T) { T0 = Math.max(0.15, Math.min(1, (v.T - 10) / 30)); tube0.scale.y = T0; } }
        }
        const p = sv ? 0.5 + 0.5 * Math.sin(t * 0.6) : 0.5;   // langsom puls (svingende temperatur)
        pipe.emissiveIntensity = 0.15 + p * 0.55; gl.material.opacity = 0.18 + p * 0.28; gl2.material.opacity = 0.18 + p * 0.28;
      });
    },
    blendetank(g, api) {
      const st = m.steel();
      g.add(cyl(0.34, 0.34, 1.25, st, 0, 0.85, 0, 28)); g.add(lathe([[0.34, 1.47], [0.08, 1.65]], st, 0, 0));
      g.add(lathe([[0.34, 0.22], [0.1, 0.12]], st, 0, 0));
      [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]].forEach(([x, z]) => g.add(cyl(0.025, 0.03, 0.25, m.steelD(), x, 0.12, z, 8)));
      [0.6, 1.1].forEach(y => g.add(torus(0.345, 0.018, m.steelD(), 0, y, 0)));
      g.add(box(0.36, 0.16, 0.02, m.navy(), 0, 1.0, 0.345));
      g.add(mesh(new T.PlaneGeometry(0.32, 0.12), new T.MeshBasicMaterial({ map: signTex(['BLEND'], { h: 120, size: 70, top: '#2b3a55', bot: '#1b2233', edge: '#c9a24a' }) }), 0, 1.0, 0.357));
      const pad = new T.Group(); pad.position.set(0, 1.72, 0); pad.add(cyl(0.012, 0.012, 0.18, m.steelD(), 0, 0, 0, 6)); g.add(pad);
      const blade = box(0.22, 0.02, 0.05, m.steelD(), 0, 0.09, 0); pad.add(blade); pad.userData.keep = true;
      api.tick((t, busy, dt) => { pad.rotation.y += dt * (busy ? 4 : 0.2); });
    },
    romkar(g, api) {
      // Bredt, åbent gærkar af træ med stålbånd, skummende overflade og en røreåre: det ligner ikke et fad
      const wood = m.wood(), sd = m.steelD();
      g.add(cyl(0.44, 0.4, 0.72, wood, 0, 0.38, 0, 28));
      [0.12, 0.42].forEach(y => g.add(torus(0.402 + 0.04 * (y - 0.02) / 0.72, 0.018, sd, 0, y, 0)));
      g.add(torus(0.44, 0.03, m.woodD(), 0, 0.74, 0));
      const liq = mesh(new T.CircleGeometry(0.41, 28), std('romwash', { color: 0x5a3414, roughness: 0.3 }, { ao: false }), 0, 0.7, 0); liq.rotation.x = -Math.PI / 2; g.add(liq);
      const foam = mesh(new T.RingGeometry(0.16, 0.39, 28), std('romfoam', { color: 0xd8b77a, roughness: 0.95 }, { ao: false }), 0, 0.705, 0); foam.rotation.x = -Math.PI / 2; foam.userData.keep = true; g.add(foam);
      const paddle = new T.Group(); paddle.position.set(0.18, 0.7, 0.05); paddle.rotation.z = -0.5; paddle.add(cyl(0.018, 0.018, 0.75, m.woodD(), 0, 0.3, 0, 8)); paddle.add(box(0.1, 0.22, 0.03, m.woodD(), 0, -0.08, 0));
      const stir = new T.Group(); stir.userData.keep = true; stir.userData.live = true; stir.add(paddle); mergeStatic(stir); g.add(stir);   // 2.2 YD: røreåren går rundt i karret, når det gærer
      g.add(box(0.22, 0.08, 0.02, m.navy(), 0, 0.5, 0.425));
      const bub = bubbleEmitter(g, 0.71, 0.3, 0, 0, 0.8);
      api.tick((t, busy, dt) => { bub(t, busy); foam.scale.setScalar(busy ? 1 + Math.sin(t * 3) * 0.03 : 0.9); if (busy && !reducedMotion()) stir.rotation.y += dt * 1.1; });   // 2.2 YD
    },
    dundergrube(g, api) {
      // Muret grube med mørk, sur dunder og en planke hen over
      const brick = std('brick', { color: 0x8a4b36, roughness: 0.9 });
      g.add(box(0.9, 0.24, 0.1, brick, 0, 0.12, -0.4)); g.add(box(0.9, 0.24, 0.1, brick, 0, 0.12, 0.4));
      g.add(box(0.1, 0.24, 0.7, brick, -0.4, 0.12, 0)); g.add(box(0.1, 0.24, 0.7, brick, 0.4, 0.12, 0));
      const liq = mesh(new T.PlaneGeometry(0.72, 0.72), std('dunder', { color: 0x2b1708, roughness: 0.2, metalness: 0.1 }, { ao: false }), 0, 0.16, 0); liq.rotation.x = -Math.PI / 2; g.add(liq);
      g.add(box(0.92, 0.04, 0.16, m.wood(), 0, 0.26, 0.2));
      const bub = bubbleEmitter(g, 0.16, 0.25, 0, -0.12, 0.5);
      api.tick(t => bub(t, true));
    }
  });

  // ------------------------------------------------------------------ pynt (reservemodeller)
  const neonTex = (txt = 'BRYG') => tex('neon' + txt, 256, 128, (g, w, h) => {
    g.fillStyle = '#12151c'; rr(g, 4, 4, w - 8, h - 8, 16); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle'; fitFont(g, txt, 60, 220);
    g.shadowColor = '#ff4fa0'; g.shadowBlur = 18; g.fillStyle = '#ffd1e6'; g.fillText(txt, w / 2, h / 2 - 4);
    g.shadowColor = '#4fd8ff'; g.shadowBlur = 12; g.strokeStyle = '#bff1ff'; g.lineWidth = 4; rr(g, 16, 16, w - 32, h - 32, 12); g.stroke();
  });
  Object.assign(MODELS, {
    d_baenk(g) {
      const wd = m.wood(), blk = m.dark();
      g.add(box(1.5, 0.06, 0.62, wd, 0, 0.72, 0));
      [-0.46, 0.46].forEach(z => g.add(box(1.5, 0.05, 0.24, wd, 0, 0.44, z)));
      [-0.6, 0.6].forEach(x => { [-1, 1].forEach(s => { const leg = box(0.05, 0.8, 0.05, blk, x, 0.38, s * 0.25); leg.rotation.x = s * 0.5; g.add(leg); }); g.add(box(0.05, 0.05, 1.1, blk, x, 0.4, 0)); });
      g.add(cyl(0.04, 0.05, 0.16, m.navy(), 0.3, 0.83, 0.05, 10)); g.add(cyl(0.035, 0.035, 0.12, std('beer', { color: 0xf2b233, roughness: 0.2 }), -0.25, 0.81, -0.1, 10));
    },
    d_lys(g) {
      const blk = m.dark();
      g.add(cyl(0.035, 0.045, 1.9, blk, 0, 0.95, 0, 8)); g.add(box(0.06, 0.06, 0.9, blk, 0, 1.88, 0));
      g.add(cyl(0.12, 0.14, 0.08, std('conc', { color: 0x9a968f, roughness: 0.9 }), 0, 0.04, 0, 12));
      const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([0, 1.84 - Math.sin(t * Math.PI) * 0.25, -0.45 + t * 0.9]); }
      g.add(tube(pts, 0.012, blk, 16));   // F22-FX8: lidt tykkere ledning, så kæden kan ses (også i byggemenuens billede)
      pts.slice(1, -1).forEach(([x, y, z]) => { g.add(sph(0.045, m.bulb(), x, y - 0.05, z, 8, 6)); const gl = glowSprite(0xffd27a, 0.3, 0.55); gl.position.set(x, y - 0.05, z); g.add(gl); });
    },
    // 2.1 del 2 (ejeren): borde, whiskygrotte og butikshylder
    d_langbord(g) {   // 2.2: bord og bænke holdes inden for fodaftrykket (3×1); bænkene stak før 0,2 felt ind på nabofelterne
      const w = m.woodD(); g.add(box(2.6, 0.07, 0.52, w, 0, 0.75, 0)); [-1.15, 1.15].forEach(x => [-0.2, 0.2].forEach(z => g.add(box(0.07, 0.72, 0.07, m.dark(), x, 0.36, z)))); [-0.9, -0.3, 0.3, 0.9].forEach(x => [-0.37, 0.37].forEach(z => { g.add(box(0.36, 0.05, 0.2, w, x, 0.45, z)); g.add(box(0.04, 0.43, 0.04, m.dark(), x, 0.22, z)); })); [-0.8, 0, 0.8].forEach(x => g.add(cyl(0.03, 0.025, 0.09, m.glass(), x, 0.83, 0.1, 10))); },
    d_laenestol(g) { const lea = std('leather', { color: 0x6b3420, roughness: 0.55 }); g.add(box(0.7, 0.3, 0.7, lea, 0, 0.3, 0)); g.add(box(0.7, 0.55, 0.16, lea, 0, 0.65, -0.28)); [-0.31, 0.31].forEach(x => g.add(box(0.12, 0.42, 0.66, lea, x, 0.5, 0))); [-0.28, 0.28].forEach(x => [-0.28, 0.28].forEach(z => g.add(cyl(0.03, 0.03, 0.15, m.dark(), x, 0.07, z, 8)))); },
    d_pejs(g) { const st = std('brickP', { color: 0x8a4a35, roughness: 0.95 }); g.add(box(1.6, 1.3, 0.45, st, 0, 0.65, -0.1)); g.add(box(1.8, 0.1, 0.55, m.woodD(), 0, 1.33, -0.08)); g.add(box(0.9, 0.6, 0.3, m.black(), 0, 0.38, 0.03)); [-0.15, 0.1].forEach(x => g.add(cyl(0.06, 0.06, 0.5, m.woodD(), x, 0.14, 0.08, 8).rotateZ(Math.PI / 2))); const fl = glowSprite(0xff8a2a, 0.9, 0.55); fl.position.set(0, 0.35, 0.12); g.add(fl); const fl2 = glowSprite(0xffd27a, 0.6, 0.3); fl2.position.set(0, 0.3, 0.15); g.add(fl2); [-0.5, 0.5].forEach(x => g.add(cyl(0.05, 0.05, 0.22, m.amber(), x, 1.49, -0.08, 10))); },
    d_taeppe(g) { const r = box(1.8, 0.02, 1.4, std('rug', { color: 0x7a2630, roughness: 1 }), 0, 0.01, 0); r.castShadow = false; g.add(r); const b = box(1.5, 0.022, 1.1, std('rugB', { color: 0xc9a24a, roughness: 1 }), 0, 0.012, 0); b.castShadow = false; g.add(b); const c = box(1.3, 0.024, 0.9, std('rugC', { color: 0x4a1a22, roughness: 1 }), 0, 0.014, 0); c.castShadow = false; g.add(c); },
    d_stearin(g) { g.add(cyl(0.22, 0.22, 0.05, m.woodD(), 0, 0.42, 0, 16)); g.add(cyl(0.03, 0.04, 0.4, m.dark(), 0, 0.2, 0, 8)); [[-0.1, 0], [0.1, 0.03], [0, -0.1]].forEach(([x, z], i) => { g.add(cyl(0.035, 0.035, 0.12 + i * 0.04, m.cream(), x, 0.5 + i * 0.02, z, 10)); const f = glowSprite(0xffc46a, 0.45, 0.16); f.position.set(x, 0.6 + i * 0.04, z); g.add(f); }); },
    d_gamleflasker(g) { const w = m.woodD(); [0.35, 0.8, 1.25].forEach(y => g.add(box(0.85, 0.04, 0.28, w, 0, y, -0.2))); [-0.42, 0.42].forEach(x => g.add(box(0.04, 1.45, 0.28, w, x, 0.72, -0.2))); const dust = std('oldGlass', { color: 0x5b6b4a, roughness: 0.75, transparent: true, opacity: 0.8 }); [0.35, 0.8, 1.25].forEach((y, k) => [-0.28, -0.1, 0.08, 0.26].forEach((x, i) => { if ((i + k) % 3 === 2) return; g.add(cyl(0.045, 0.05, 0.24, dust, x, y + 0.14, -0.2, 10)); g.add(cyl(0.018, 0.02, 0.07, dust, x, y + 0.29, -0.2, 8)); })); },
    d_fadbund(g) { g.add(box(0.9, 1.3, 0.08, std('wallP', { color: 0x6b4a32, roughness: 0.9 }), 0, 0.65, -0.35)); const d = cyl(0.33, 0.33, 0.05, std('caskEnd', { color: 0x9a6a3e, roughness: 0.8 }), 0, 0.85, -0.29, 24); d.rotation.x = Math.PI / 2; g.add(d); const h = new T.Mesh(new T.TorusGeometry(0.33, 0.02, 6, 24), m.dark()); h.position.set(0, 0.85, -0.27); g.add(h); g.add(box(0.36, 0.06, 0.01, m.dark(), 0, 0.85, -0.255)); },
    d_kort(g) { g.add(box(0.9, 1.3, 0.08, std('wallP', { color: 0x6b4a32, roughness: 0.9 }), 0, 0.65, -0.35)); g.add(box(0.72, 0.52, 0.03, m.woodD(), 0, 0.88, -0.3)); const p = box(0.64, 0.44, 0.01, std('mapP', { color: 0xe6d3a3, roughness: 0.9 }), 0, 0.88, -0.28); g.add(p); [[-0.15, 0.95, 0.18, 0.12], [0.12, 0.82, 0.2, 0.15], [0.05, 0.98, 0.1, 0.08]].forEach(([x, y, w, h], i) => g.add(box(w, h, 0.005, std('land' + i, { color: [0x8aa36a, 0x7a9a5a, 0x9ab07a][i], roughness: 1 }), x, y, -0.27))); },
    d_lysekrone(g) { g.add(cyl(0.015, 0.015, 0.9, m.dark(), 0, 1.75, 0, 6)); const r1 = new T.Mesh(new T.TorusGeometry(0.42, 0.025, 6, 24), m.dark()); r1.rotation.x = Math.PI / 2; r1.position.y = 1.3; g.add(r1); const r2 = new T.Mesh(new T.TorusGeometry(0.25, 0.025, 6, 20), m.dark()); r2.rotation.x = Math.PI / 2; r2.position.y = 1.5; g.add(r2); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, x = Math.cos(a) * 0.42, z = Math.sin(a) * 0.42; g.add(cyl(0.025, 0.025, 0.08, m.cream(), x, 1.36, z, 8)); const f = glowSprite(0xffc46a, 0.4, 0.14); f.position.set(x, 1.44, z); g.add(f); } g.add(cyl(0.02, 0.02, 1.25, m.dark(), 0.45, 0.62, 0.45, 6)); },
    d_vaerktoej(g) { g.add(box(0.9, 1.3, 0.08, std('wallP', { color: 0x6b4a32, roughness: 0.9 }), 0, 0.65, -0.35)); g.add(box(0.7, 0.5, 0.03, std('pegB', { color: 0xa88a5e, roughness: 0.9 }), 0, 0.9, -0.3)); g.add(box(0.05, 0.3, 0.03, m.woodD(), -0.2, 0.9, -0.28)); g.add(box(0.14, 0.07, 0.05, m.steelD(), -0.2, 1.05, -0.27)); g.add(box(0.3, 0.04, 0.02, m.steel(), 0.1, 1.0, -0.28)); const ring = new T.Mesh(new T.TorusGeometry(0.1, 0.015, 6, 16), m.dark()); ring.position.set(0.15, 0.8, -0.28); g.add(ring); },
    d_etiketter(g) { g.add(box(0.9, 1.3, 0.08, std('wallP', { color: 0x6b4a32, roughness: 0.9 }), 0, 0.65, -0.35)); [[-0.2, 1.0], [0.2, 1.0], [-0.2, 0.68], [0.2, 0.68]].forEach(([x, y], i) => { g.add(box(0.3, 0.26, 0.03, m.woodD(), x, y, -0.3)); g.add(box(0.24, 0.2, 0.01, std('lab' + i, { color: [0xf3e6c4, 0xe9d6a8, 0xf6f1e7, 0xe8d2b0][i], roughness: 0.9 }), x, y, -0.28)); g.add(box(0.16, 0.03, 0.005, std('labT', { color: 0x8b3a2a, roughness: 0.8 }), x, y + 0.04, -0.274)); }); },
    d_gondol(g) { const w = m.woodD(); g.add(box(0.8, 0.08, 0.6, w, 0, 0.04, 0)); g.add(box(0.06, 1.3, 0.5, w, 0, 0.7, 0)); [0.45, 0.85, 1.2].forEach(y => g.add(box(0.8, 0.03, 0.55, m.wood(), 0, y, 0))); [[0xd9463b, 0.47], [0x26365a, 0.47], [0xf6f1e7, 0.87]].forEach(([c, y], i) => [-0.27, 0.27].forEach(x => g.add(box(0.2, 0.08, 0.2, std('fold' + i, { color: c, roughness: 0.9 }), x, y + 0.05, (i - 1) * 0.15)))); [-0.3, -0.15, 0.15, 0.3].forEach(x => g.add(cyl(0.05, 0.045, 0.1, std('mug', { color: 0xf6f1e7, roughness: 0.5 }), x, 1.27, 0.1, 10))); [-0.25, 0.25].forEach(x => { const cp = new T.Mesh(new T.SphereGeometry(0.09, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), std('cap', { color: 0x1b2233, roughness: 0.8 })); cp.position.set(x, 1.22, -0.15); g.add(cp); }); },
    d_gavebord(g) { g.add(box(0.85, 0.05, 0.6, m.woodD(), 0, 0.72, 0)); [-0.36, 0.36].forEach(x => [-0.24, 0.24].forEach(z => g.add(box(0.05, 0.7, 0.05, m.dark(), x, 0.35, z)))); [[-0.22, -0.1, 0x1b2233], [0.05, -0.12, 0x8b3a2a], [0.27, -0.05, 0xc9a24a], [-0.15, 0.15, 0x26365a], [0.18, 0.15, 0x1b2233]].forEach(([x, z, c], i) => { g.add(box(0.2, 0.2 + (i % 2) * 0.06, 0.16, std('gb' + i, { color: c, roughness: 0.6 }), x, 0.85 + (i % 2) * 0.03, z)); g.add(box(0.21, 0.02, 0.03, std('ribbon', { color: 0xe8c66a, roughness: 0.4 }), x, 0.96 + (i % 2) * 0.06, z)); }); },
    d_flaskevitrine(g) { g.add(box(0.8, 0.5, 0.5, m.woodD(), 0, 0.25, 0)); g.add(box(0.8, 0.08, 0.5, m.woodD(), 0, 1.62, 0)); const gl = mesh(new T.BoxGeometry(0.78, 1.08, 0.48), new T.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.16, roughness: 0.05 }), 0, 1.04, 0); gl.castShadow = false; g.add(gl); g.add(box(0.74, 0.02, 0.44, m.glass(), 0, 1.04, 0)); [0.5, 1.05].forEach(y => [-0.22, 0, 0.22].forEach(x => { g.add(cyl(0.05, 0.05, 0.24, m.amber(), x, y + 0.13, 0, 10)); g.add(cyl(0.018, 0.02, 0.08, m.dark(), x, y + 0.29, 0, 8)); })); const l = glowSprite(0xfff1c4, 0.6, 0.35); l.position.set(0, 1.5, 0.1); g.add(l); },
    // 2.1 trin D: reserve-modeller (bruges, hvis Kenney-modellerne ikke er indlæst)
    d_bord(g) { g.add(cyl(0.38, 0.38, 0.05, m.woodD(), 0, 0.75, 0)); g.add(cyl(0.05, 0.08, 0.72, m.dark(), 0, 0.37, 0)); [-0.62, 0.62].forEach(x => { g.add(cyl(0.025, 0.025, 0.42, m.dark(), x, 0.21, 0, 8)); g.add(cyl(0.15, 0.15, 0.05, std('leather', { color: 0x7a4526, roughness: 0.6 }), x, 0.44, 0, 14)); }); },
    d_lampe(g) { g.add(cyl(0.04, 0.12, 1.3, m.dark(), 0, 0.65, 0)); g.add(cyl(0.12, 0.2, 0.22, m.cream(), 0, 1.35, 0)); const gl = glowSprite(0xffd27a, 0.7, 0.4); gl.position.set(0, 1.3, 0); g.add(gl); },
    d_reol(g, api, o) { [0.05, 0.45, 0.85, 1.25, 1.62].forEach(y => g.add(box(0.8, 0.04, 0.3, m.woodD(), 0, y, 0))); [-0.4, 0.4].forEach(x => g.add(box(0.04, 1.62, 0.3, m.woodD(), x, 0.81, 0))); lagerFlasker(g, api, o, [1.25, 0.85, 0.45].flatMap(y => [-0.25, -0.08, 0.09, 0.26].map(x => [x, y + 0.02, 0])), 0.7); },   // F22-MARK3D: flaskerne følger lageret
    // 2.2 VT (ejeren): vitrinen viser spillerens præmier. Fadet ligger nederst, medaljer og pokaler står på to hylder (én flettet mesh)
    d_vitrine(g) { g.add(box(0.8, 0.5, 0.6, m.woodD(), 0, 0.25, 0)); [-0.29, 0.29].forEach(z => g.add(box(0.8, 0.04, 0.04, m.woodD(), 0, 1.42, z))); [-0.39, 0.39].forEach(x => g.add(box(0.04, 0.04, 0.6, m.woodD(), x, 1.42, 0))); g.add(box(0.7, 0.06, 0.18, m.woodD(), 0, 0.99, -0.15)); const ck = cyl(0.12, 0.12, 0.34, std('cask', { color: 0x8a5a2e, roughness: 0.8 }), 0, 0.63, -0.14, 16); ck.rotation.z = Math.PI / 2; g.add(ck); [-0.11, 0.11].forEach(x => { const h = torus(0.123, 0.012, m.dark(), x, 0.63, -0.14, 0); h.rotation.y = Math.PI / 2; g.add(h); }); const vel = std('vtVelvet', { color: 0x5a1c24, roughness: 1 }); g.add(box(0.74, 0.012, 0.5, vel, 0, 0.506, 0)); g.add(box(0.74, 0.02, 0.5, m.glass(), 0, 0.95, 0)); g.add(box(0.7, 0.008, 0.46, vel, 0, 0.964, 0)); [-0.37, 0.37].forEach(x => [-0.27, 0.27].forEach(z => g.add(box(0.025, 0.9, 0.025, m.brass(), x, 0.95, z)))); const pr = vtPrizes(); if (pr.length) g.add(vtPrizeMesh(pr)); const gl = mesh(new T.BoxGeometry(0.78, 0.9, 0.58), new T.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.14, roughness: 0.05 }), 0, 0.95, 0); gl.castShadow = false; g.add(gl); const l = glowSprite(0xfff1c4, 0.5, 0.25); l.position.set(0, 1.3, 0.12); g.add(l); },
    d_neon(g) {
      g.add(box(0.9, 0.08, 0.35, m.dark(), 0, 0.04, 0));
      g.add(box(0.06, 0.9, 0.06, m.dark(), 0, 0.5, -0.1));
      const bn = bridge.brand ? bridge.brand().name.split(' ')[0].toUpperCase().slice(0, 10) : 'BRYG';
      const p = mesh(new T.PlaneGeometry(0.9, 0.45), new T.MeshBasicMaterial({ map: neonTex(bn), transparent: true }), 0, 1.15, -0.05); p.castShadow = false; g.add(p);
      const back = box(0.94, 0.49, 0.03, m.dark(), 0, 1.15, -0.08); g.add(back);
      const gl = glowSprite(0xff6fb0, 1.3, 0.35); gl.position.set(0, 1.15, 0.05); g.add(gl);
    },
    d_sofa(g) {
      const lth = std('leather', { color: 0x6b3a22, roughness: 0.45, metalness: 0.05 });
      g.add(box(1.5, 0.3, 0.62, lth, 0, 0.25, 0)); g.add(box(1.5, 0.42, 0.18, lth, 0, 0.55, -0.24));
      [-0.72, 0.72].forEach(x => { g.add(box(0.16, 0.38, 0.64, lth, x, 0.45, 0)); const arm = cyl(0.1, 0.1, 0.64, lth, x, 0.62, 0, 14); arm.rotation.x = Math.PI / 2; g.add(arm); });
      for (let i = 0; i < 6; i++) g.add(sph(0.016, m.brass(), -0.55 + i * 0.22, 0.6, -0.14, 6, 4));
      [-0.65, 0.65].forEach(x => [-0.24, 0.24].forEach(z => g.add(cyl(0.03, 0.02, 0.1, m.woodD(), x, 0.05, z, 8))));
      g.add(box(0.3, 0.08, 0.4, std('cushion', { color: 0x1f2a44, roughness: 0.8 }), -0.35, 0.43, 0.02));
    },
    d_bar(g) {
      const wd = std('barwood', { color: 0x4a2c18, roughness: 0.5 });
      g.add(box(1.7, 0.95, 0.5, wd, 0, 0.48, 0)); g.add(box(1.8, 0.06, 0.62, std('bartop', { color: 0x2b2e33, roughness: 0.25, metalness: 0.3 }), 0, 0.98, 0.02));
      g.add(tube([[-0.85, 0.18, 0.3], [0.85, 0.18, 0.3]], 0.02, m.brass(), 4));
      for (let i = 0; i < 5; i++) g.add(cyl(0.035, 0.035, 0.2, [m.navy(), m.molasses(), std('bottleG', { color: 0x2f6b3a, roughness: 0.2 })][i % 3], -0.6 + i * 0.3, 1.11, -0.12, 10));
      [-0.5, 0.1, 0.7].forEach(x => { g.add(cyl(0.14, 0.14, 0.05, std('seat', { color: 0x6b3a22, roughness: 0.45 }), x, 0.72, 0.55, 14)); g.add(cyl(0.025, 0.025, 0.7, m.dark(), x, 0.36, 0.55, 8)); g.add(torus(0.1, 0.012, m.dark(), x, 0.25, 0.55)); });
    },
    // 2.2 BAR: bardisken (2×1, gæsterne sidder på +z-siden), barstolen (sædet i samme højde som smagerummets barstole) og bagbaren
    bardisk(g) {
      const wd = std('barwood2', { color: 0x3e2416, roughness: 0.5 }), top = std('bartop', { color: 0x2b2e33, roughness: 0.25, metalness: 0.3 });
      // F22-BARFX: disken står forrest i feltet (z -0,06..0,5), så bartenderen har plads bag den
      g.add(box(1.8, 0.8, 0.42, wd, 0, 0.4, 0.2)); g.add(box(1.9, 0.06, 0.56, top, 0, 0.83, 0.22));   // lavere end før, så bartenderen ses over disken
      g.add(tube([[-0.88, 0.16, 0.45], [0.88, 0.16, 0.45]], 0.022, m.brass(), 4));
      [-0.7, -0.35, 0, 0.35, 0.7].forEach((x, i) => g.add(box(0.3, 0.5, 0.02, std('barpanel', { color: 0x5a3622, roughness: 0.55 }), x, 0.42, 0.415)));
      [-0.6, 0.15, 0.6].forEach(x => { g.add(cyl(0.035, 0.025, 0.09, m.glass(), x, 0.91, 0.3, 10)); g.add(cyl(0.03, 0.03, 0.02, m.amber(), x, 0.88, 0.3, 10)); });
      [-0.25, -0.12].forEach((x, i) => g.add(cyl(0.035, 0.035, 0.22, [m.navy(), m.molasses()][i], x, 0.97, 0.05, 10)));

      g.add(box(1.9, BAR_TRIN, 0.36, m.woodD(), 0, BAR_TRIN / 2, -0.25));   // F22-BARFX: trin bag disken
    },
    d_barstol(g, api, o) {
      const leather = std('leather', { color: 0x7a4526, roughness: 0.6 });
      g.add(cyl(0.18, 0.2, 0.03, m.dark(), 0, 0.015, 0, 16)); g.add(cyl(0.03, 0.03, 0.6, m.dark(), 0, 0.3, 0, 8));
      g.add(torus(0.13, 0.012, m.brass(), 0, 0.26, 0)); g.add(cyl(0.17, 0.16, 0.07, leather, 0, 0.63, 0, 16));
      // F22-FX8: står stolen ikke lige foran skænkedisken, forlænges disken med en smal bardisk-hylde på stolens felt (mod disken eller muren)
      const L = o && o.c != null && bridge && bridge.barLedge ? bridge.barLedge(o.c, o.r) : null;
      if (L && L.k !== 'disk') {
        const h = new T.Group(), wd = std('barpanel', { color: 0x5a3622, roughness: 0.55 }), top = std('barledgeTop', { color: 0xc99a5b, roughness: 0.45 });   // farver som skænkedisken (Kenney-disken: lyst træ på top)
        h.add(box(1.0, 0.78, 0.2, wd, 0, 0.39, 0.4)); h.add(box(1.0, 0.06, 0.32, top, 0, 0.81, 0.34)); h.add(tube([[-0.48, 0.16, 0.29], [0.48, 0.16, 0.29]], 0.02, m.brass(), 4));
        h.rotation.y = Math.atan2(L.d[0], L.d[1]) + (o.rot || 0) * Math.PI / 2;   // lokal +z peger mod hyldesiden
        g.add(h);
      }
    },
    d_bagbar(g) {
      const wd = std('barwood2', { color: 0x3e2416, roughness: 0.5 });
      g.add(box(1.8, 1.8, 0.08, wd, 0, 0.9, -0.38)); g.add(box(1.4, 0.7, 0.01, std('barmirror', { color: 0xbfd6dd, roughness: 0.08, metalness: 0.6 }), 0, 1.35, -0.33));
      [0.55, 1.0].forEach(y => g.add(box(1.8, 0.04, 0.3, wd, 0, y, -0.22)));
      g.add(box(1.8, 0.5, 0.4, wd, 0, 0.25, -0.18));
      for (let i = 0; i < 7; i++) { const x = -0.75 + i * 0.25; g.add(cyl(0.035, 0.035, 0.22, [m.amber(), m.navy(), m.molasses(), std('bottleG', { color: 0x2f6b3a, roughness: 0.2 })][i % 4], x, 0.68, -0.22, 10)); g.add(cyl(0.032, 0.032, 0.2, [m.molasses(), m.amber(), m.glass()][i % 3], x + 0.1, 1.12, -0.22, 10)); }
    },
    d_plante(g) {
      g.add(cyl(0.2, 0.15, 0.32, std('pot', { color: 0xc86a42, roughness: 0.8 }), 0, 0.16, 0, 16));
      g.add(cyl(0.19, 0.19, 0.02, std('soil2', { color: 0x4a3222, roughness: 1 }), 0, 0.31, 0, 16));
      [[0, 0.62, 0, 0.2], [-0.12, 0.5, 0.06, 0.15], [0.12, 0.52, -0.05, 0.15], [0.02, 0.8, 0.02, 0.14]].forEach(([x, y, z, r], i) => g.add(sph(r, i % 2 ? m.leaf1() : m.leaf2(), x, y, z, 12, 8)));
    },
    d_palle(g) {
      const wd = m.wood();
      [-0.35, 0, 0.35].forEach(z => g.add(box(0.85, 0.05, 0.14, wd, 0, 0.13, z)));
      [-0.35, 0, 0.35].forEach(x => g.add(box(0.12, 0.1, 0.85, wd, x, 0.05, 0)));
      const sack = std('sack', { color: 0xe6d3a6, roughness: 1 });
      [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].forEach(([x, z], i) => { const b = sph(0.2, sack, x, 0.28 + (i > 3 ? 0.2 : 0), z, 12, 8); b.scale.set(1, 0.55, 1.2); g.add(b); });
      const b2 = sph(0.2, sack, 0, 0.5, 0, 12, 8); b2.scale.set(1, 0.55, 1.2); g.add(b2);
    },
    d_truck(g) {
      const body = std('ftruck', { color: 0x1f2a44, roughness: 0.4, metalness: 0.2 }), gold = std('goldM', { color: 0xc9a24a, metalness: 0.5, roughness: 0.35 });
      g.add(box(1.7, 0.95, 0.8, body, -0.05, 0.75, 0)); g.add(box(0.45, 0.65, 0.78, body, 0.95, 0.6, 0));
      g.add(box(0.3, 0.3, 0.76, m.win(), 1.0, 0.8, 0)); g.add(box(0.9, 0.45, 0.02, std('hatch', { color: 0x14181f, roughness: 0.5 }), -0.1, 0.85, 0.41));
      const aw = mesh(new T.BoxGeometry(1.0, 0.04, 0.4), enhance(new T.MeshStandardMaterial({ map: stripeTex('#c9a24a', '#1f2a44'), roughness: 0.7 })), -0.1, 1.15, 0.58); aw.rotation.x = 0.3; g.add(aw);
      g.add(box(1.0, 0.05, 0.2, gold, -0.1, 0.62, 0.5));
      [[-0.6, -0.4], [-0.6, 0.4], [0.8, -0.4], [0.8, 0.4]].forEach(([x, z]) => { const w = cyl(0.17, 0.17, 0.12, m.black(), x, 0.17, z, 16); w.rotation.x = Math.PI / 2; g.add(w); });
    },
    d_gaffel(g) {
      const yel = m.yellow(), blk = m.dark();
      g.add(box(0.55, 0.35, 0.8, yel, 0, 0.35, 0.05)); g.add(box(0.5, 0.3, 0.3, yel, 0, 0.62, -0.2));
      g.add(box(0.36, 0.05, 0.3, blk, 0, 0.56, 0.1)); g.add(box(0.36, 0.3, 0.05, blk, 0, 0.72, -0.05));
      [-0.18, 0.18].forEach(x => { g.add(box(0.04, 1.25, 0.04, blk, x, 0.8, 0.12)); g.add(box(0.04, 1.25, 0.04, blk, x, 0.8, -0.28)); });
      g.add(box(0.44, 0.04, 0.44, blk, 0, 1.44, -0.08));
      [-0.14, 0.14].forEach(x => g.add(box(0.07, 0.03, 0.5, m.steelD(), x, 0.1, 0.62)));
      g.add(box(0.46, 0.35, 0.03, blk, 0, 0.3, 0.46));
      [[-0.3, 0.3], [0.3, 0.3], [-0.3, -0.25], [0.3, -0.25]].forEach(([x, z]) => { const w = cyl(0.13, 0.13, 0.1, m.black(), x, 0.13, z, 14); w.rotation.z = Math.PI / 2; g.add(w); });
      g.add(cyl(0.05, 0.05, 0.05, m.orange(), 0, 1.5, -0.08, 8));
    },
    d_fade(g) {
      const geo = new T.LatheGeometry(smoothProfile([[0.2, -0.3], [0.26, 0], [0.2, 0.3]], 10).map(p => V2(p[0], p[1])), 20);
      [[-0.22, 0.26, 0], [0.22, 0.26, 0], [0, 0.7, 0]].forEach(([x, y, z]) => { const b = mesh(geo, m.wood(), x, y, z); b.rotation.x = Math.PI / 2; g.add(b); [-0.2, 0.2].forEach(zz => g.add(torus(0.235, 0.014, m.dark(), x, y, zz, 0))); });
    }
  });

  // ------------------------------------------------------------------ Kælderen (3D-grafikeren 5)
  // En jordkælder i gården: græsklædt jordhøj med en gavl af kampesten, en lav teglbue og en dobbeltdør på klem,
  // hvor en trappe går ned i varmt lys. To kobberlanterner, et KÆLDER-skilt, et lufthul med kobberhat og fade ved indgangen.
  // Alle faste dele bages (mergeStatic) til 10 draw calls; fadene er instanser (3), lys og glød er 3 sprites + 1 lysskær.
  // Lever ud fra bridge.kael() (tjekkes 2 gange i sek., og der ændres kun noget, når værdierne skifter):
  // flere fade ved højere niveau og flere fade i reserven, varmere glød med fyldt reserve, auktionsflag + hammer-boble
  // under en auktion og gyldne gnister (og jubel), når auktionen slutter.
  const kStoneTex = () => tex('kstone', 128, 128, (g, w, h) => {
    let s = 4242; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;   // egen talrække: rører ikke scenens rand()
    g.fillStyle = '#6f675b'; g.fillRect(0, 0, w, h);
    const cols = ['#b9b0a0', '#a89f8f', '#c4bba9', '#9d9484', '#b6a78e', '#a9a59b', '#bfb09a'], rh = h / 6;
    for (let row = 0; row < 6; row++) {
      const x0 = rnd() * 14; let x = x0;
      while (x < x0 + w - 6) {
        const sw = Math.min(16 + rnd() * 22, x0 + w - x), col = cols[Math.floor(rnd() * cols.length)], j = rnd() * 2;
        for (const dx of [0, -w]) {
          rr(g, x + dx + 1.5, row * rh + 1.5 + j * 0.5, sw - 3, rh - 3 - j * 0.5, 6); g.fillStyle = col; g.fill();
          g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(x + dx + 4, row * rh + 3, sw - 9, 3);
          g.fillStyle = 'rgba(40,30,20,.16)'; g.fillRect(x + dx + 3, row * rh + rh - 6, sw - 7, 3);
        }
        x += sw;
      }
    }
  });
  // Indersiden bag døren: en stentrappe, der går ned i varmt lanternelys
  const kCellarTex = () => tex('kcellar', 128, 160, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#120a05'); gr.addColorStop(0.55, '#3a1f0c'); gr.addColorStop(1, '#8a4a18'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    softBlob(g, 40, 70, 46, '255,170,70', 0.55);
    for (let i = 0; i < 6; i++) {   // trinene: forreste trin nederst og bredest, de nederste trin forsvinder i mørket
      const y = h - 6 - i * 19, k = 1 - i / 6, inset = i * 5;
      g.fillStyle = `rgba(${Math.round(150 * k + 30)},${Math.round(95 * k + 18)},${Math.round(50 * k + 8)},1)`; g.fillRect(inset, y - 7, w - 2 * inset, 7);
      g.fillStyle = `rgba(255,${Math.round(190 * k + 40)},120,${(0.55 * k).toFixed(2)})`; g.fillRect(inset, y - 8, w - 2 * inset, 2);
      g.fillStyle = `rgba(0,0,0,${(0.35 + 0.4 * (1 - k)).toFixed(2)})`; g.fillRect(inset, y, w - 2 * inset, 12);
    }
  });
  const kAucTex = () => tex('kauc', 128, 128, (g, w, h) => {
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.arc(66, 58, 50, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(64, 54, 50, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(52, 98); g.lineTo(64, 124); g.lineTo(78, 98); g.fill();
    g.lineWidth = 6; g.strokeStyle = '#c9a24a'; g.beginPath(); g.arc(64, 54, 47, 0, Math.PI * 2); g.stroke();
    g.font = '58px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🔨', 64, 58);
  });
  const kFlagTex = () => tex('kflag', 128, 64, (g, w, h) => {
    g.fillStyle = '#b8322a'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h / 2); g.lineTo(0, h); g.closePath(); g.fill();
    g.strokeStyle = '#f2c14e'; g.lineWidth = 5; g.stroke();
    g.fillStyle = '#f2c14e'; g.font = '900 26px Nunito, Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('BUD', 10, h / 2 + 1);
  });
  Object.assign(MODELS, {
    kaelder(g, api, o) {
      const stone = std('kStone', { color: 0xffffff, map: repTex(kStoneTex(), 1.6, 1.6), roughness: 0.92 });
      const brickM = std('kBrick', { color: 0xb5583b, roughness: 0.88 }), grassM = std('kGrass', { color: 0xc4dcae, map: repTex(grassTex(), 1.2, 1.2), roughness: 0.95 });
      const wd = m.woodD(), dk = m.dark(), cu = m.copper();
      // jordhøjen bag gavlen (og to skrænter, der går rundt om gavlens ender)
      const hill = (rx, ry, rz, x, z, ws = 14, hs = 6) => { const me = mesh(new T.SphereGeometry(1, ws, hs, 0, Math.PI * 2, 0, Math.PI / 2), grassM, x, 0, z); me.scale.set(rx, ry, rz); g.add(me); };
      hill(0.98, 1.0, 0.56, 0, -0.45); hill(0.34, 0.5, 0.4, -0.74, -0.05, 10, 5); hill(0.34, 0.5, 0.4, 0.74, -0.05, 10, 5);
      const hy = (x, z) => Math.sqrt(Math.max(0, 1 - (x / 0.98) ** 2 - ((z + 0.45) / 0.56) ** 2));
      [[-0.45, -0.75, 0.13], [0.55, -0.62, 0.11], [-0.15, -0.95, 0.1], [0.82, -0.25, 0.09]].forEach(([x, z, s]) => { const tf = mesh(new T.ConeGeometry(s, s * 1.6, 5), grassM, x, hy(x, z) + s * 0.55, z); g.add(tf); });
      [[-0.62, -0.88, 0.1], [-0.95, 0.3, 0.08]].forEach(([x, z, s]) => g.add(mesh(new T.DodecahedronGeometry(s, 0), stone, x, s * 0.5, z)));
      // lufthullet med kobberhat
      g.add(cyl(0.075, 0.085, 0.36, stone, 0.38, 1.0, -0.42, 10)); const hat = mesh(new T.ConeGeometry(0.13, 0.1, 10), cu, 0.38, 1.23, -0.42); g.add(hat);
      // gavlen af kampesten med en buet top og en åbning til buen
      const sh = new T.Shape(); const R = 0.31, Y0 = 0.42;
      sh.moveTo(-0.8, 0); sh.lineTo(-R, 0); sh.lineTo(-R, Y0); sh.absarc(0, Y0, R, Math.PI, 0, true); sh.lineTo(R, 0); sh.lineTo(0.8, 0); sh.lineTo(0.8, 0.8); sh.quadraticCurveTo(0, 1.2, -0.8, 0.8); sh.lineTo(-0.8, 0);
      g.add(mesh(new T.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false, curveSegments: 10 }), stone, 0, 0, 0.1));
      // teglbuen: 9 buesten, slutsten og to stolper
      for (let i = 0; i <= 8; i++) { const a = i * Math.PI / 8, key = i === 4, rr0 = R + 0.055; const b = box(key ? 0.13 : 0.112, key ? 0.13 : 0.1, 0.07, brickM, Math.cos(a) * rr0, Y0 + Math.sin(a) * rr0, 0.325); b.rotation.z = a - Math.PI / 2; g.add(b); }
      [-1, 1].forEach(sd => { for (let j = 0; j < 4; j++) g.add(box(j % 2 ? 0.1 : 0.12, 0.1, 0.07, brickM, sd * (R + 0.055), 0.055 + j * 0.105, 0.325)); });
      // indersiden med trappen ned i varmt lys (ulyst materiale, så det gløder)
      const ins = new T.ShapeGeometry(new T.Shape().moveTo(-R, 0).lineTo(R, 0).lineTo(R, Y0).absarc(0, Y0, R, 0, Math.PI, false).lineTo(-R, 0), 10);
      const up = ins.attributes.uv, pp = ins.attributes.position; for (let i = 0; i < up.count; i++) up.setXY(i, (pp.getX(i) + R) / (2 * R), pp.getY(i) / (Y0 + R));
      const inMat = MAT.kCellar || (MAT.kCellar = new T.MeshBasicMaterial({ map: kCellarTex(), color: 0xe6e6e6 }));
      g.add(mesh(ins, inMat, 0, 0.002, 0.215));
      // dobbeltdøren: højre fløj lukket, venstre fløj står åben (ind ad), så man ser trappen ned, med jernbånd og en kobberring
      const leaf = mirror => { const s2 = new T.Shape(); if (!mirror) { s2.moveTo(0, 0).lineTo(R - 0.01, 0).lineTo(R - 0.01, Y0).absarc(0, Y0, R - 0.01, 0, Math.PI / 2, false).lineTo(0, 0); } else { s2.moveTo(0, 0).lineTo(R - 0.01, 0).lineTo(R - 0.01, Y0 + R - 0.01).absarc(R - 0.01, Y0, R - 0.01, Math.PI / 2, Math.PI, false).lineTo(0, 0); } return new T.ExtrudeGeometry(s2, { depth: 0.04, bevelEnabled: false, curveSegments: 6 }); };
      const dR = mesh(leaf(false), wd, 0.005, 0.005, 0.225); g.add(dR);
      [0.12, 0.38].forEach(y => g.add(box(0.27, 0.03, 0.012, dk, 0.15, y, 0.271)));
      [0.08, 0.16, 0.24].forEach(x => g.add(box(0.008, 0.5, 0.008, dk, x, 0.3, 0.267)));
      g.add(torus(0.026, 0.007, cu, 0.05, 0.3, 0.28, 0));
      const dL = new T.Group(); dL.position.set(-R + 0.005, 0.005, 0.225); dL.rotation.y = 1.0; g.add(dL);
      dL.add(mesh(leaf(true), wd)); [0.12, 0.38].forEach(y => dL.add(box(0.27, 0.03, 0.012, dk, 0.155, y, 0.046)));
      // trappens forreste trin og en flisebelagt forplads
      g.add(box(0.7, 0.05, 0.16, stone, 0, 0.025, 0.38)); g.add(box(0.64, 0.035, 0.3, stone, 0, 0.017, 0.6));
      // KÆLDER-skiltet over buen
      g.add(box(0.56, 0.16, 0.03, wd, 0, 0.94, 0.31));
      g.add(mesh(new T.PlaneGeometry(0.5, 0.121), MAT.kSign || (MAT.kSign = new T.MeshBasicMaterial({ map: signTex(['KÆLDER'], { h: 124, size: 66, top: '#4a2c18', bot: '#2e1c10', edge: '#c9a24a', fg: '#f6e6c4' }) })), 0, 0.94, 0.327));
      // to kobberlanterner på gavlen
      const lights = [];
      [-0.57, 0.57].forEach(x => {
        g.add(box(0.025, 0.025, 0.1, dk, x, 0.66, 0.35)); g.add(box(0.025, 0.08, 0.025, dk, x, 0.63, 0.4));
        g.add(box(0.085, 0.12, 0.085, m.bulb(), x, 0.53, 0.4)); g.add(box(0.11, 0.02, 0.11, cu, x, 0.46, 0.4));
        const cap = mesh(new T.ConeGeometry(0.085, 0.07, 4), cu, x, 0.625, 0.4); cap.rotation.y = Math.PI / 4; g.add(cap);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => g.add(box(0.012, 0.13, 0.012, cu, x + a * 0.045, 0.53, 0.4 + b * 0.045)));
        const gl = glowSprite(0xffc46b, 0.55, 0.5); gl.position.set(x, 0.53, 0.43); g.add(gl); lights.push(gl);
      });
      // varmt lys fra døren: en glød i åbningen og et lysskær på forpladsen
      const dGlow = glowSprite(0xff9a3c, 0.85, 0.32); dGlow.position.set(-0.1, 0.3, 0.33); g.add(dGlow);
      const spill = new T.Mesh(new T.PlaneGeometry(0.75, 0.7), MAT.kSpill || (MAT.kSpill = new T.MeshBasicMaterial({ map: lampWashTex(), color: 0xffa54a, transparent: true, opacity: 0.4, depthWrite: false, blending: T.AdditiveBlending })));
      spill.rotation.x = -Math.PI / 2; spill.position.set(-0.04, 0.04, 0.62); spill.renderOrder = 2; g.add(spill);
      // fadebuk til de liggende fade
      [0.47, 0.77].forEach(z => g.add(box(0.72, 0.05, 0.06, wd, -0.66, 0.025, z)));
      // fadene ved indgangen (instanser): 3 liggende på bukken (to + én ovenpå) og 3 stående til højre
      const F = caskGeos(), N = 6;
      const body = instMesh(g, F.body, MAT.caskBody || (MAT.caskBody = enhance(new T.MeshStandardMaterial({ color: 0xffffff, map: woodTex(), roughness: 0.85 }))), N);
      const head = instMesh(g, F.head, std('caskhead', { color: 0xc98a4f, roughness: 0.85 }), N, false), hoop = instMesh(g, F.hoop, dk, N, false);
      const SL = [[-0.49, 0.215, 0.62, 0], [0.5, 0.25, 0.62, 1], [-0.83, 0.215, 0.62, 0], [0.8, 0.25, 0.42, 1], [-0.66, 0.55, 0.62, 0], [0.78, 0.25, 0.84, 1]];
      const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = V3(1, 1, 1), col = new T.Color();
      // 2.2 FX3: fadene ved indgangen viser de ældste fade i reserven: farve efter alder og kridtmærke på bunden (som fadreolen, K2).
      // Pladser uden et rigtigt fad (pynt) beholder den gamle farve og får intet mærke.
      const SM = SL.map(([x, y, z, up], i) => { e.set(up ? -Math.PI / 2 : 0, 0, up ? i * 0.9 : 0); q.setFromEuler(e); return new T.Matrix4().compose(V3(x, y, z), q, one); });
      const chalk = chalkMarks(g, SM, 3, 2);
      const setCasks = (n, ages) => {
        const list = [];
        SM.forEach((mx, i) => { [body, head, hoop].forEach(im => im.setMatrixAt(i, mx)); const a = ages && ages[i];
          if (a) { const tn = caskTint(a.age); body.setColorAt(i, col.setRGB(tn[0], tn[1], tn[2])); head.setColorAt(i, col.setRGB(tn[0], tn[1], tn[2])); list.push({ i, age: a.age, ready: false }); }
          else { body.setColorAt(i, col.setRGB(1 - 0.07 * (i % 3), 0.95 - 0.08 * (i % 3), 0.9 - 0.08 * (i % 3))); head.setColorAt(i, col.setRGB(1, 1, 1)); list.push({ i, ghost: true }); } });
        [body, head, hoop].forEach(im => { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); });
        body.instanceColor.needsUpdate = true; if (head.instanceColor) head.instanceColor.needsUpdate = true;
        chalk.draw(list.filter(c => c.i < n));
      };
      setCasks(2);
      // auktion: et rødt budflag på højen og en hammer-boble over døren (skjult, indtil der er en auktion)
      const auc = new T.Group(); auc.visible = false; auc.userData.keep = true; auc.userData.live = true; auc.userData.noProxy = true; g.add(auc);
      auc.add(cyl(0.015, 0.015, 0.62, dk, -0.4, 1.05, -0.5, 6)); auc.add(sph(0.03, cu, -0.4, 1.37, -0.5, 8, 6));
      const flag = new T.Mesh(new T.PlaneGeometry(0.34, 0.17).translate(0.17, 0, 0), new T.MeshBasicMaterial({ map: kFlagTex(), transparent: true, side: T.DoubleSide }));
      flag.position.set(-0.4, 1.25, -0.5); auc.add(flag);
      const bub = new T.Sprite(new T.SpriteMaterial({ map: kAucTex(), transparent: true, depthWrite: false })); bub.scale.setScalar(0.42); bub.position.set(0, 1.42, 0.3); auc.add(bub);
      // gyldne gnister, når en auktion slutter (16 sprites med ét fælles materiale; kun synlige i 2 sek.)
      const sparkM = new T.SpriteMaterial({ map: dotTex(), color: 0xffd15a, transparent: true, opacity: 1, depthWrite: false, blending: T.AdditiveBlending });
      const sparks = new T.Group(); sparks.visible = false; sparks.userData.keep = true; sparks.userData.live = true; g.add(sparks);
      for (let i = 0; i < 16; i++) { const sp = new T.Sprite(sparkM); sp.userData.v = V3(); sparks.add(sp); }
      let ks = '', nextPoll = 0, wasAuc = null, burst = -9, glowK = 0.75;
      const apply = k => {
        const built = !!(k && k.built), lv = built ? Math.max(1, k.lv || 1) : 1, res = built ? k.res || 0 : 0;
        setCasks(built ? Math.min(6, Math.max(lv + 1 + Math.ceil(res / 3), (k.ages || []).length)) : 3, built ? k.ages : null);
        glowK = built ? 0.7 + 0.3 * Math.min(1, res / Math.max(1, k.slots || 4)) : 0.75;
        inMat.color.setScalar(0.62 + 0.38 * glowK); spill.material.opacity = 0.22 + 0.28 * glowK;
        auc.visible = built && !!k.auction;
      };
      apply(null);
      api.tick((t, busy, dt) => {
        if (t >= nextPoll) {
          nextPoll = t + 0.5;
          const k = bridge.kael ? bridge.kael() : null, sig = k ? [k.built, k.lv, k.res, k.slots, k.auction, (k.ages || []).map(a => chalkTxt(a.age)).join('/')].join() : '';
          if (sig !== ks) {
            ks = sig; apply(k);
            const a = !!(k && k.auction);
            if (wasAuc === true && !a && k && k.built) {   // auktionen er slut: gnister, et lille hop og jubel fra folkene
              burst = t; sparks.visible = true; g.userData.bounce = t; cheerUntil = lastPeopleT + 2.2;
              sparks.children.forEach((sp, i) => { const an = i / 16 * Math.PI * 2 + Math.random() * 0.4; sp.position.set(0, 0.95, 0.3); sp.userData.v.set(Math.cos(an) * (0.6 + Math.random() * 0.5), 1.5 + Math.random() * 0.6, Math.sin(an) * (0.45 + Math.random() * 0.4)); });
            }
            wasAuc = a;
          }
        }
        const f = Math.sin(t * 7.3) * 0.05 + Math.sin(t * 12.7 + 1.3) * 0.03;   // lanterner og dør flakker blødt
        lights[0].material.opacity = 0.5 + f; lights[1].material.opacity = 0.5 - f * 0.8;
        const fl = t - burst < 1.2 ? 1 + 2.2 * (1 - (t - burst) / 1.2) : 1;   // døren blusser op, når hammeren falder
        dGlow.material.opacity = Math.min(0.9, (0.26 + Math.sin(t * 1.6) * 0.04 + f * 0.4) * glowK * 1.3 * fl);
        if (auc.visible) { bub.position.y = 1.42 + Math.sin(t * 3) * 0.05; flag.rotation.y = Math.sin(t * 2.4) * 0.35; flag.scale.y = 1 + Math.sin(t * 5.1) * 0.06; }
        if (sparks.visible) {
          const p = (t - burst) / 2.0;
          if (p >= 1 || p < 0) sparks.visible = false;
          else { sparkM.opacity = 1 - p * p * p * p; sparks.children.forEach((sp, i) => { const v = sp.userData.v; v.y -= 2.6 * dt; sp.position.addScaledVector(v, dt); sp.scale.setScalar((0.24 + 0.08 * Math.sin(t * 22 + i * 1.7)) * (1.15 - p * 0.4)); }); }
        }
      });
    }
  });

  const LEATHER = { carpet: 0x7a4526, wood: 0x3b2416 };
  const BARCOL = { wood: 0x5a3620, woodDark: 0x2e1c12, metal: 0xc9a24a };
  const STOOLCOL = { wood: 0x2b2e33, carpet: 0x7a4526 };
  const POTCOL = { wood: 0xb0643f, woodDark: 0x7a4128 };
  const KDECOR = {
    d_bar(g) { const a = kModel('furniture/kitchenBar', { h: 0.82 }), b = kModel('furniture/kitchenBar', { h: 0.82 }), e = kModel('furniture/kitchenBarEnd', { h: 0.82 }); if (!a || !b || !e) return false; const w = a.userData.size.x, we = e.userData.size.x, L = -(2 * w + we) / 2; a.position.x = L + w / 2; b.position.x = L + 1.5 * w; e.position.x = L + 2 * w + we / 2;   // 2.2: centreret og inden for fodaftrykket (2×1)
 [a, b, e].forEach(x => { kRemat(x, {}, 'bar', BARCOL); g.add(x); }); [-0.6, 0, 0.6].forEach(x => { const st = kModel('furniture/stoolBar', { h: 0.72 }); if (st) { kRemat(st, {}, 'stool', STOOLCOL); st.position.set(x, 0, 0.44); g.add(st); } }); return true; },
    bardisk(g) { const a = kModel('furniture/kitchenBar', { h: 0.82 }), b = kModel('furniture/kitchenBar', { h: 0.82 }), e = kModel('furniture/kitchenBarEnd', { h: 0.82 }); if (!a || !b || !e) return false; const w = a.userData.size.x, we = e.userData.size.x, L = -(2 * w + we) / 2; a.position.x = L + w / 2; b.position.x = L + 1.5 * w; e.position.x = L + 2 * w + we / 2;   // 2.2 BAR: som pyntens bardisk, men uden stole (barstolene købes)
      [a, b, e].forEach(x => { const d = x.userData.size.z, f = Math.min(1, BAR_DYB / d); x.scale.z *= f; x.position.z = 0.5 - d * f / 2; kRemat(x, {}, 'bar', BARCOL); g.add(x); });   // F22-BARFX: disken rykket frem i feltet, så bartenderen kan stå bag den (mellem disk og bagvæg)
      [-0.55, 0.1, 0.55].forEach(x => { g.add(cyl(0.035, 0.025, 0.09, m.glass(), x, 0.87, 0.5 - BAR_DYB / 2, 10)); g.add(cyl(0.03, 0.03, 0.02, m.amber(), x, 0.84, 0.5 - BAR_DYB / 2, 10)); }); g.add(box(1.9, BAR_TRIN, 0.36, m.woodD(), 0, BAR_TRIN / 2, 0.5 - BAR_DYB - 0.19)); return true; },
    d_sofa(g) { const s = kModel('furniture/loungeSofa', { w: 1.7 }); if (!s) return false; kRemat(s, {}, 'leather', LEATHER); g.add(s); return true; },
    d_plante(g) { const s = kModel('furniture/pottedPlant', { h: 1.05 }); if (!s) return false; kRemat(s, {}, 'pot', POTCOL); g.add(s); return true; },
    d_fade(g) { const mk = () => { const b = kModel('survival/barrel', { h: 0.5 }); return b; }; const ps = [[-0.22, 0, 0], [0.22, 0, 0], [0, 0.5, 0]]; for (const [x, y, z] of ps) { const b = mk(); if (!b) return false; b.position.set(x, y, z); g.add(b); } return true; },
    d_truck(g) { const v = kModel('car/van', { l: 1.9 }); if (!v) return false; v.rotation.y = Math.PI / 2; g.add(v); const aw = mesh(new T.BoxGeometry(1.1, 0.04, 0.45), enhance(new T.MeshStandardMaterial({ map: stripeTex('#c9a24a', '#1f2a44'), roughness: 0.7 })), -0.05, 1.05, 0.62); aw.rotation.x = 0.35; g.add(aw); g.add(box(0.9, 0.5, 0.02, std('hatch', { color: 0x14181f, roughness: 0.5 }), -0.05, 0.8, 0.44)); const mn = mesh(new T.PlaneGeometry(0.5, 0.36), new T.MeshBasicMaterial({ map: signTex(['MAD'], { h: 124, size: 70 }) }), 0.75, 0.45, 0.8); g.add(mn); g.add(box(0.05, 0.45, 0.05, m.woodD(), 0.75, 0.22, 0.78)); return true; },
    d_container(g) { const c = kModel('industrial/shipping-container-a', { w: 2.0 }); if (!c) return false; const sz = c.userData.size; if (sz.z > sz.x) c.rotation.y = Math.PI / 2; g.add(c); g.add(box(1.4, 0.08, 0.35, std('bartop', { color: 0x2b2e33, roughness: 0.25, metalness: 0.3 }), 0, 0.95, 0.62)); g.add(box(1.3, 0.9, 0.06, std('barwood', { color: 0x4a2c18, roughness: 0.5 }), 0, 0.45, 0.72)); [-0.5, 0, 0.5].forEach(x => { const st = kModel('furniture/stoolBar', { h: 0.72 }); if (st) { kRemat(st, {}, 'stool', STOOLCOL); st.position.set(x, 0, 1.05); g.add(st); } }); const gl = glowSprite(0xffd27a, 0.9, 0.35); gl.position.set(0, 1.2, 0.6); g.add(gl); return true; },
    d_sol(g) { const s = kModel('industrial/solar-panel-landscape-group', { w: 1.9 }); if (!s) return false; g.add(s); return true; },
    d_bord(g) { const s = kModel('furniture/tableRound', { w: 0.8 }); if (!s) return false; g.add(s); [-0.62, 0.62].forEach(x => { g.add(cyl(0.025, 0.025, 0.42, m.dark(), x, 0.21, 0, 8)); g.add(cyl(0.15, 0.15, 0.05, std('leather', { color: 0x7a4526, roughness: 0.6 }), x, 0.44, 0, 14)); }); return true; },
    d_lampe(g) { const s = kModel('furniture/lampRoundFloor', { h: 1.4 }); if (!s) return false; g.add(s); const gl = glowSprite(0xffd27a, 0.7, 0.4); gl.position.set(0, 1.3, 0); g.add(gl); return true; },
  };
  // F7b: anlægsstørrelse (o.size 1-3) skalerer modellen; fodaftrykket er det samme
  const SIZED = ['maeskekar', 'gaerkar', 'washstill', 'spiritstill', 'hybrid'], SIZEF = [1, 1, 1.12, 1.24];
  const sizeOf = o => SIZED.includes(o.type) ? Math.max(1, Math.min(3, o.size | 0 || 1)) : 1;
  // 2.2 VT: præmierne i vitrinen ('guld', 'solv', 'bronze', 'pokal'), højst 12. Alle bygges ind i én mesh med farver pr. hjørne,
  // så en fuld vitrine kun koster ét tegnekald
  const vtPrizes = () => { try { return (bridge && bridge.praemier ? bridge.praemier() : []).slice(0, 12); } catch (e) { return []; } };
  const VT_COL = { guld: 0xffd84a, solv: 0xeef1f5, bronze: 0x9a5a2c, pokal: 0xf5cf55, rib: 0xd0403a, ribB: 0x3f66b8, foot: 0x2a1a10 };
  let vtGeo = null;
  function vtPrizeMesh(list) {
    const G0 = vtGeo || (vtGeo = (() => {
      const cup = new T.LatheGeometry([[0, 0], [0.012, 0], [0.012, 0.004], [0.035, 0.012], [0.05, 0.04], [0.055, 0.07], [0.05, 0.072]].map(([x, y]) => new T.Vector2(x, y)), 14);
      return { disc: new T.CylinderGeometry(0.048, 0.048, 0.012, 18).rotateX(Math.PI / 2), rim: new T.TorusGeometry(0.048, 0.005, 5, 18), rib: new T.BoxGeometry(0.022, 0.07, 0.004), foot: new T.BoxGeometry(0.06, 0.014, 0.05), stem: new T.CylinderGeometry(0.008, 0.012, 0.05, 8), base: new T.CylinderGeometry(0.04, 0.045, 0.03, 12), cup, handle: new T.TorusGeometry(0.022, 0.005, 5, 10, Math.PI) };
    })());
    const parts = [], M = (x, y, z, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(V3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V3(1.3, 1.3, 1.3));
    const put = (geo, mtx, col) => parts.push([geo, mtx, col]);
    // pladserne: øverste hylde bagerst (pokaler først), øverste hylde forrest, nederst forrest foran fadet
    const xs = [-0.25, -0.083, 0.083, 0.25], slots = { back: xs.map(x => [x, 1.02, -0.15]), front: xs.map(x => [x, 0.968, 0.13]), low: xs.map(x => [x, 0.512, 0.15]) };
    const cups = list.filter(k => k === 'pokal'), meds = list.filter(k => k !== 'pokal');
    const order = [...slots.back, ...slots.front, ...slots.low], used = new Set(), take = pref => { for (const k of pref) { const i = order.indexOf(k); if (!used.has(i)) { used.add(i); return k; } } return order.find((_, i) => !used.has(i) && used.add(i)); };
    cups.forEach(() => { const [x, y, z] = take([...slots.back, ...slots.front, ...slots.low]); const c = VT_COL.pokal; put(G0.base, M(x, y + 0.02, z), VT_COL.foot); put(G0.stem, M(x, y + 0.07, z), c); put(G0.cup, M(x, y + 0.1, z), c); [-1, 1].forEach(s => put(G0.handle, M(x + s * 0.065, y + 0.155, z, 0, 0, -s * Math.PI / 2), c)); });
    meds.forEach((k, i) => { const [x, y, z] = take([...slots.front, ...slots.low, ...slots.back]); const c = VT_COL[k] || VT_COL.bronze, rc = i % 2 ? VT_COL.ribB : VT_COL.rib; put(G0.foot, M(x, y + 0.009, z), VT_COL.foot); put(G0.disc, M(x, y + 0.09, z - 0.006, -0.18), c); put(G0.rim, M(x, y + 0.09, z - 0.005, -0.18), c); put(G0.rib, M(x - 0.018, y + 0.18, z - 0.023, -0.18, 0, 0.3), rc); put(G0.rib, M(x + 0.018, y + 0.18, z - 0.023, -0.18, 0, -0.3), rc); });
    let n = 0; const flat = parts.map(([geo, mtx, col]) => { const gg = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(mtx); n += gg.attributes.position.count; return [gg, new T.Color(col)]; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), colA = new Float32Array(n * 3); let off = 0;
    flat.forEach(([gg, c]) => { const cnt = gg.attributes.position.count; pos.set(gg.attributes.position.array, off * 3); nor.set(gg.attributes.normal.array, off * 3); for (let i = 0; i < cnt; i++) { colA[(off + i) * 3] = c.r; colA[(off + i) * 3 + 1] = c.g; colA[(off + i) * 3 + 2] = c.b; } off += cnt; gg.dispose(); });
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('color', new T.BufferAttribute(colA, 3)); geo.computeBoundingSphere();
    const me = new T.Mesh(geo, std('vtPrize', { color: 0xffffff, vertexColors: true, metalness: 0.65, roughness: 0.3, envMap: warmEnv, envMapIntensity: 1.3, side: T.DoubleSide }, { sat: 1.0, ao: false }));
    me.castShadow = false; me.receiveShadow = true; me.userData.keep = true;   // egen mesh: mergeStatic skal ikke røre den
    return me;
  }
  function modelSig(o) {
    const t = o.type, sz = sizeOf(o) > 1 ? 'z' + sizeOf(o) : '';
    return sz + modelSig0(o);
  }
  // 2.2 N10b: lidt hygge i baren på niveau 3: tre lamper hænger over disken, og en lille plante står for enden af disken
  function barHygge(g) {
    const shade = std('barShade2', { color: 0xc98a3a, roughness: 0.35, metalness: 0.6, emissive: 0x3a2008 })   /* 2.2 N10d (C8): lyse messingskærme, så lamperne ses mod den mørke væg */, cord = m.dark();
    [-0.6, 0, 0.6].forEach(x => {
      g.add(cyl(0.006, 0.006, 0.55, cord, x, 1.72, 0.22, 4));
      g.add(cyl(0.05, 0.13, 0.13, shade, x, 1.42, 0.22, 14));
      g.add(sph(0.05, m.bulb(), x, 1.35, 0.22, 10, 8));
    });
    g.add(cyl(0.07, 0.055, 0.12, std('barPot', { color: 0xb0643f, roughness: 0.7 }), 0.82, 0.92, 0.3, 12));
    [[0, 1.02, 0, 0.08], [-0.05, 1.08, 0.03, 0.06], [0.05, 1.07, -0.02, 0.06]].forEach(([x, y, z, r], i) => g.add(sph(r, m[i ? 'leaf3' : 'leaf1'](), 0.82 + x, y, 0.3 + z, 10, 8)));
  }
  function modelSig0(o) {
    const t = o.type;
    if (t === 'butik' || t === 'shop' || t === 'parkering') return 'lv' + (o.lv || 1) + (o.style || '');
    if (t === 'maeskekar') return (o.skive ? 's' : '') + (o.damp ? 'd' : '');
    if (t === 'gaerkar') return o.koele ? 'k' : '';
    if (t === 'hybrid') { const h = o.hyb || {}; return [h.plader || 0, h.spiral ? 1 : 0, h.deph ? 1 : 0, h.omr ? 1 : 0, h.size || ''].join(); }
    if (t === 'd_vitrine') return 'vt' + vtPrizes().join(',');   // 2.2 VT: vitrinen bygges om, når en ny præmie vindes
    if (t === 'bardisk') return bridge && bridge.barNiv && bridge.barNiv() >= 3 ? 'hygge' : '';   // 2.2 N10b: niveau 3 giver lamper og en plante ved disken
    if (t === 'd_barstol' && o.c != null && bridge && bridge.barLedge) { const L = bridge.barLedge(o.c, o.r); return L && L.k !== 'disk' ? 'L' + L.d.join('') : ''; }   // F22-FX8: disk-hylden
    return '';
  }
  function buildModel(o) {
    const g = new T.Group();
    const ticks = [];
    const api = { tick: f => ticks.push(f) };
    if (!(kReady && KDECOR[o.type] && KDECOR[o.type](g))) (MODELS[o.type] || MODELS.lab)(g, api, o);
    if (o.type === 'bardisk' && modelSig0(o) === 'hygge') barHygge(g);   // 2.2 N10b
    g.traverse(me => { if (me.isMesh && !me.material.transparent) { me.castShadow = true; me.receiveShadow = true; } });
    mergeStatic(g);
    shadowBySize(g);
    proxyShadows(g);
    freezeTree(g, true);
    const f = bridge.fp(o.type) || { w: 1, h: 1 };   // ukendte typer må ikke stoppe scenen
    g.add(blob(f.w * 1.15, f.h * 1.15));
    g.userData.ticks = ticks; g.userData.sz = SIZEF[sizeOf(o)];
    return g;
  }

  // ------------------------------------------------------------------ natur
  function treeModel(s = 1, seed = 0, out = false) {
    const g = new T.Group();
    const L = k => out ? mo(k) : m[k]();
    if (seed % 4 === 3) {
      g.add(cyl(0.06 * s, 0.09 * s, 0.4 * s, L('trunk'), 0, 0.2 * s, 0, 8));
      [[0.5, 0.55, 0.42], [0.41, 0.5, 0.74], [0.31, 0.45, 1.02], [0.19, 0.38, 1.28]].forEach(([r, h, y], i) => g.add(mesh(new T.ConeGeometry(r * s, h * s, 10), L(i % 2 ? 'pine1' : 'pine2'), 0, y * s, 0)));
      return g;
    }
    g.add(cyl(0.07 * s, 0.11 * s, 0.6 * s, L('trunk'), 0, 0.3 * s, 0, 8));
    const mats = [L('leaf1'), L('leaf2'), L('leaf3')];
    [[0, 0.86, 0, 0.44], [-0.27, 0.72, 0.08, 0.3], [0.27, 0.74, -0.04, 0.32], [0.05, 0.72, 0.28, 0.3], [-0.05, 0.76, -0.26, 0.3], [0.02, 1.14, 0.02, 0.3]]
      .forEach(([x, y, z, r], i) => g.add(sph(r * s, mats[(i + seed) % 3], x * s, y * s, z * s, 10, 7)));   // F22-YDELSE: 10x7 (før 12x8)
    if (seed % 3 === 0) for (let k = 0; k < 6; k++) { const a = k * 1.1 + seed, y = 0.75 + (k % 3) * 0.13; g.add(sph(0.045 * s, out ? mo('red') : m.red(), Math.cos(a) * 0.43 * s, y * s, Math.sin(a) * 0.43 * s, 8, 6)); }
    return g;
  }
  function bushModel(s = 1, out = false) {
    const g = new T.Group(), L = k => out ? mo(k) : m[k]();
    [[0, 0.18, 0, 0.26], [-0.22, 0.13, 0.05, 0.19], [0.22, 0.14, -0.02, 0.2]].forEach(([x, y, z, r], i) => { const b = sph(r * s, L(i ? 'leaf3' : 'leaf1'), x * s, y * s, z * s, 12, 8); b.scale.y = 0.85; g.add(b); });
    return g;
  }
  function flowerBed(g, x, z, n, out) {
    const cols = ['#ffffff', '#ffd84a', '#ff8fb0', '#c59bff', '#ff6b5a'];
    for (let i = 0; i < n; i++) { const c = cols[i % 5]; g.add(sph(0.05, out ? mo('fl' + c, c) : std('fl' + c, { color: c, roughness: 0.6 }), x + (rand() - .5) * 0.5, (out ? -0.6 : 0) + 0.1, z + (rand() - .5) * 0.5, 8, 6)); }
  }

  // ------------------------------------------------------------------ verden (statisk + dyr)
  function buildStatic() {
    const S = new T.Group(), deco = new T.Group(), outside = new T.Group();
    S.add(deco, outside);
    const gm = (map, o = {}, macro = false, yard = false) => enhance(new T.MeshStandardMaterial({ map, roughness: 1, ...o }), { ao: false, macro, yard });
    // fjerne omgivelser
    const far = plane(260, 260, gm(repTex(grassTex(), 48, 48), { color: 0xd8e4c4 }, true), 0, -0.62, 0); far.rotation.x = -Math.PI / 2; S.add(far);
    // øen
    const top = gm(repTex(grassTex(), COLS / 4, ROWS / 4), {}, true, true), side = gm(repTex(dirtTex(), 6, 1));
    const island = new T.Mesh(new T.BoxGeometry(COLS + 0.6, 0.6, ROWS + 0.6), [side, side, top, side, side, side]);
    island.position.y = -0.3; island.receiveShadow = true; faerreGrupper(island); S.add(island);   // 2.2 YD: 6 -> 2 draw calls
    const lip = box(COLS + 0.76, 0.1, ROWS + 0.76, std('lip', { color: 0x5a973a, roughness: 1 }, { ao: false }), 0, -0.06, 0); lip.castShadow = false; S.add(lip);
    // stier (brosten) og vej med dæmning ud til begge sider
    const PATHS = (bridge.PATHS || []).map(p => [wx(p.c) + p.w / 2, wz(p.r) + p.h / 2, p.w - (p.w > 20 ? 0.3 : 0), p.h]);
    PATHS.forEach(([x, z, w, d], i) => { const p = plane(w, d, gm(repTex(cobbleTex(), w / 1.2, d / 1.2), { roughness: 0.95 }, false, true), x, 0.008 + i * 0.004, z); p.rotation.x = -Math.PI / 2; p.material.polygonOffset = true; p.material.polygonOffsetFactor = -i; S.add(p); });
    const roadZ = wz(ROWS - 1) + 0.5, RL = COLS + 40;
    const road = plane(RL, 1, gm(repTex(roadTex(), RL / 2, 1)), 0, 0.01, roadZ); road.rotation.x = -Math.PI / 2; S.add(road);
    const eTop = gm(repTex(grassTex(), 5, 0.4), {}, true);
    [-1, 1].forEach(s => { const e = new T.Mesh(new T.BoxGeometry(20, 0.6, 1.5), [side, side, eTop, side, side, side]); e.position.set(s * (COLS / 2 + 0.3 + 10), -0.3, roadZ); e.receiveShadow = true; faerreGrupper(e); S.add(e); });   // 2.2 YD: faerreGrupper
    const onPath = (x, z) => PATHS.some(([px, pz, w, d]) => Math.abs(x - px) < w / 2 + 0.1 && Math.abs(z - pz) < d / 2 + 0.1) || z > roadZ - 0.6;
    const inZone = (x, z) => bridge.SECTIONS.some(s0 => { const s = bridge.maxRect(s0.id); return x >= wx(s.c) - 0.15 && x <= wx(s.c + s.w) + 0.15 && z >= wz(s.r) - 0.15 && z <= wz(s.r + s.h) + 0.15; });
    // hegn (bag og siderne)
    if (kReady && KM['survival/fence']) {
      const seg = (x, z, ry) => { const f = kModel('survival/fence', { w: 1.02 }); f.position.set(x, 0, z); f.rotation.y = ry; deco.add(f); };
      for (let x = -COLS / 2 + 0.5; x < COLS / 2; x += 1) seg(x, -ROWS / 2 - 0.15, 0);
      for (let z = -ROWS / 2 + 0.5; z < ROWS / 2 - 0.6; z += 1) { seg(-COLS / 2 - 0.15, z, Math.PI / 2); seg(COLS / 2 + 0.15, z, Math.PI / 2); }
    } else {
    const postM = m.woodD(), railM = m.wood();
    for (let x = -COLS / 2; x <= COLS / 2 + 0.01; x += 1) { deco.add(box(0.1, 0.5, 0.1, postM, x, 0.25, -ROWS / 2 - 0.15)); deco.add(box(0.13, 0.04, 0.13, railM, x, 0.51, -ROWS / 2 - 0.15)); }
    for (let z = -ROWS / 2 + 1; z <= ROWS / 2 - 1; z += 1) [-1, 1].forEach(s => { deco.add(box(0.1, 0.5, 0.1, postM, s * (COLS / 2 + 0.15), 0.25, z)); deco.add(box(0.13, 0.04, 0.13, railM, s * (COLS / 2 + 0.15), 0.51, z)); });
    [0.2, 0.38].forEach(y => {
      deco.add(box(COLS + 0.3, 0.06, 0.04, railM, 0, y, -ROWS / 2 - 0.15));
      [-1, 1].forEach(s => deco.add(box(0.04, 0.06, ROWS - 1, railM, s * (COLS / 2 + 0.15), y, -0.5)));
    });
    }
    // græstotter og blomster på gårdspladsen (instanser = 1 draw call)
    const tuftGeo = new T.ConeGeometry(0.05, 0.18, 4);   /* F22-YDELSE: 4 sider (græstot på få pixels) */ tuftGeo.translate(0, 0.09, 0);
    const tufts = new T.InstancedMesh(tuftGeo, std('tuft', { color: 0x58983a, roughness: 0.9 }, { ao: false, macro: true, sway: [0.03, 0.0, 0.18] }), 520);
    let n = 0;
    for (let i = 0; i < 3000 && n < 520; i++) { const x = (rand() - .5) * COLS, z = (rand() - .5) * ROWS; if (inZone(x, z) || onPath(x, z)) continue; tufts.setMatrixAt(n++, new T.Matrix4().compose(V3(x, 0, z), new T.Quaternion().setFromAxisAngle(V3(0, 1, 0), rand() * 6), V3(1, 0.6 + rand(), 1))); }
    tufts.count = n; tufts.castShadow = false; S.add(tufts);
    const fl = new T.InstancedMesh(new T.SphereGeometry(0.045, 5, 4), std('flower', { color: 0xffffff, roughness: 0.6 }, { ao: false }), 220);
    const fcols = [0xffffff, 0xffd84a, 0xff8fb0, 0xc59bff, 0xff6b5a];
    n = 0;
    for (let i = 0; i < 2500 && n < 220; i++) { const x = (rand() - .5) * COLS, z = (rand() - .5) * ROWS; if (inZone(x, z) || onPath(x, z)) continue; fl.setMatrixAt(n, new T.Matrix4().makeTranslation(x, 0.07, z)); fl.setColorAt(n, new T.Color(fcols[n % 5])); n++; }
    fl.count = n; S.add(fl);
    // træer: på grunden (optager felter) og rundt om øen
    const blobs = [];
    bridge.TREES.forEach(([c, r], i) => { const t = treeModel(0.95, i); t.position.set(wx(c) + 0.5, 0, wz(r) + 0.5); t.rotation.y = rand() * 6; deco.add(t); blobs.push([wx(c) + 0.5, 0.012, wz(r) + 0.5, 1.3]); });
    const pond = V3(COLS / 2 + 4.5, -0.6, -ROWS / 2 + 3);
    const FIELDS = [[-COLS / 2 - 9.5, -1, 7, 9], [COLS / 2 + 4.4, 2.4, 6, 4.2]];
    const inField = (x, z, pad = 0.6) => FIELDS.some(([fx, fz, w, d]) => Math.abs(x - fx) < w / 2 + pad && Math.abs(z - fz) < d / 2 + pad);
    const nearPond = (x, z) => Math.abs(x - pond.x) < 4.2 && Math.abs(z - pond.z) < 3.2;
    const nearRoad = (x, z) => Math.abs(z - roadZ) < 1.3 || (z > roadZ - 1 && Math.abs(x) < COLS / 2 + 2) || (x > COLS / 2 + 2 && x < COLS / 2 + 15.6 && z > roadZ - 4.1 && z < roadZ);
    const TURB = [V3(-COLS / 2 - 14, -0.6, -ROWS / 2 - 12), V3(-COLS / 2 - 6, -0.6, -ROWS / 2 - 17), V3(COLS / 2 - 2, -0.6, -ROWS / 2 - 16)];
    for (let i = 0; i < 90; i++) {
      const a = rand() * Math.PI * 2, rr2 = 1.4 + rand() * 11;
      const x = Math.cos(a) * (COLS / 2 + rr2), z = Math.sin(a) * (ROWS / 2 + rr2);
      if (nearPond(x, z) || inField(x, z) || nearRoad(x, z) || TURB.some(q => Math.hypot(x - q.x, z - q.z) < 1.6)) continue;
      const s = 0.9 + rand() * 0.7;
      let t = null;
      // Blandet skov (3D-grafikeren): ca. halvdelen er runde, frodige løvtræer, resten Kenney-træer og kun få gyldne efterårstræer
      const r0 = rand();
      if (kReady && r0 > 0.48) { const kind = r0 > 0.93 ? 'survival/tree-autumn' : pick(['survival/tree', 'survival/tree-tall', 'survival/tree']); t = kModel(kind, { h: (kind.includes('tall') ? 2.4 : 1.7) * s }); if (t) kRemat(t, { base: -0.6, sway: [0.035, -0.1, 1.6] }, 'treeO'); }
      if (!t) t = treeModel(s * 1.15, i * 4 + (i % 3), true);
      t.position.set(x, -0.6, z); t.rotation.y = rand() * 6; outside.add(t); blobs.push([x, -0.588, z, 1.3 * s]);
    }
    for (let i = 0; i < 40; i++) {
      const a = rand() * Math.PI * 2, x = Math.cos(a) * (COLS / 2 + 1 + rand() * 1.4), z = Math.sin(a) * (ROWS / 2 + 1 + rand() * 1.2);
      if (nearPond(x, z) || inField(x, z, 0.2) || nearRoad(x, z)) continue;
      const b = bushModel(0.8 + rand() * 0.6, true); b.position.set(x, -0.6, z); outside.add(b);
      if (i % 3 === 0) flowerBed(outside, x + 0.5, z, 5, true);
    }
    // sten
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2, r = 15 + rand() * 7, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8; if (nearRoad(x, z) || inField(x, z) || nearPond(x, z)) continue;
      const kr = kReady && kModel(pick(['survival/rock-a', 'survival/rock-b', 'survival/rock-c']), { w: 0.5 + rand() * 0.6 });
      if (kr) { kRemat(kr, { base: -0.6 }, 'rockO'); kr.position.set(x, -0.6, z); kr.rotation.y = rand() * 6; outside.add(kr); }
      else { const rk = mesh(new T.DodecahedronGeometry(0.2 + rand() * 0.3, 0), m.rock(), x, -0.55, z); rk.scale.y = 0.6; outside.add(rk); }
    }
    // bygmarker (kornet bølger i vinden)
    FIELDS.forEach(([fx, fz, w, d]) => {
      const gnd = plane(w, d, gm(repTex(fieldTex(), w / 1.2, d / 1.2)), fx, -0.605, fz); gnd.rotation.x = -Math.PI / 2; S.add(gnd);
      const geo = new T.ConeGeometry(0.045, 0.5, 4, 1, true); geo.translate(0, 0.25, 0);   /* F22-YDELSE: bygstrå uden bund (ses aldrig), 4 sider */
      const cnt = Math.floor(w * d * 14);
      const im = new T.InstancedMesh(geo, std('barley', { color: 0xe7c35a, roughness: 0.85 }, { ao: false, sway: [0.09, 0.0, 0.5] }), cnt);
      const ears = new T.InstancedMesh(new T.SphereGeometry(0.05, 5, 3), std('ear', { color: 0xf2d27a, roughness: 0.8 }, { ao: false, sway: [0.09, -1, -0.9] }), cnt);
      for (let i = 0; i < cnt; i++) {
        const x = fx - w / 2 + 0.15 + rand() * (w - 0.3), z = fz - d / 2 + 0.1 + Math.floor(rand() * (d / 0.22)) * 0.22 + (rand() - .5) * 0.05, s = 0.8 + rand() * 0.45;
        im.setMatrixAt(i, new T.Matrix4().compose(V3(x, -0.6, z), new T.Quaternion(), V3(1, s, 1)));
        ears.setMatrixAt(i, new T.Matrix4().compose(V3(x, -0.6 + 0.5 * s, z), new T.Quaternion(), V3(0.9, 1.8, 0.9)));
      }
      im.castShadow = false; ears.castShadow = false; S.add(im, ears);
    });
    // dam med åkander, siv og ænder
    const water = plane(1, 1, new T.MeshStandardMaterial({ map: repTex(waterTex(), 2, 2), roughness: 0.15, metalness: 0.05, color: 0xffffff }), pond.x, pond.y + 0.005, pond.z);
    water.geometry = new T.CircleGeometry(2.3, 40); water.rotation.x = -Math.PI / 2; water.scale.set(1.3, 0.85, 1); S.add(water);
    animators.push(t => { water.material.map.offset.set(t * 0.02, t * 0.013); });
    // Dammen (3D-grafikeren): dybere og mørkere mod midten og små solglimt, der danser på overfladen
    water.material.onBeforeCompile = sh => {
      sh.uniforms.uTime = uTime; sh.uniforms.uNoise = uNoise; if (!uNoise.value) uNoise.value = noiseTex();
      sh.vertexShader = 'varying vec3 vWP2;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWP2 = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'uniform float uTime;\nvarying vec3 vWP2;\n' + NOISE_GLSL + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          { float r = length((vWP2.xz - vec2(${pond.x.toFixed(2)}, ${pond.z.toFixed(2)})) / vec2(2.99, 1.95));
            diffuseColor.rgb *= mix(vec3(0.42, 0.66, 0.82), vec3(1.0), smoothstep(0.1, 0.95, r)); }`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          { float s1 = vn(vWP2.xz * 6.0 + vec2(uTime * 0.7, -uTime * 0.45)), s2 = vn(vWP2.xz * 4.7 - vec2(uTime * 0.5, uTime * 0.6));
            gl_FragColor.rgb += smoothstep(0.88, 1.05, s1 * s2 * 1.6) * vec3(1.0, 0.97, 0.88) * 0.7; }`);
    };
    water.material.customProgramCacheKey = () => 'pond';
    const shore = plane(1, 1, gm(repTex(tex('sand', 64, 64, (g2) => { g2.fillStyle = '#ead29a'; g2.fillRect(0, 0, 64, 64); for (let i = 0; i < 40; i++) { g2.fillStyle = 'rgba(180,140,80,.35)'; g2.beginPath(); g2.arc(rand() * 64, rand() * 64, 1.5, 0, 7); g2.fill(); } }), 4, 4)), pond.x, pond.y + 0.003, pond.z);
    shore.geometry = new T.RingGeometry(2.25, 2.62, 40); shore.rotation.x = -Math.PI / 2; shore.scale.set(1.3, 0.85, 1); S.add(shore);
    for (let i = 0; i < 6; i++) { const a = rand() * 6.28, r = 0.6 + rand() * 1.2; const lp = mesh(new T.CircleGeometry(0.2, 16, 0.5, 5.6), mo('lily', 0x58a832), pond.x + Math.cos(a) * r * 1.3, pond.y + 0.02, pond.z + Math.sin(a) * r * 0.85); lp.rotation.x = -Math.PI / 2; lp.rotation.z = rand() * 6; lp.castShadow = false; outside.add(lp); if (i % 2) outside.add(sph(0.05, mo('lilyf', 0xff8fb0), lp.position.x, pond.y + 0.05, lp.position.z, 8, 6)); }
    for (let i = 0; i < 22; i++) { const a = -0.4 + rand() * 2.2, x = pond.x + Math.cos(a) * 2.75 * 1.3 * 0.93, z = pond.z + Math.sin(a) * 2.6 * 0.85; outside.add(cyl(0.012, 0.015, 0.5 + rand() * 0.3, mo('leaf3'), x, -0.35, z, 5)); if (i % 2) outside.add(cyl(0.03, 0.03, 0.12, mo('trunk'), x, -0.08, z, 6)); }
    // brygge ved dammen
    const dock = new T.Group(); dock.position.set(pond.x - 2.9, -0.55, pond.z + 0.2);
    for (let i = 0; i < 5; i++) dock.add(box(0.2, 0.05, 0.8, mo('trunk'), 0.2 + i * 0.22, 0, 0));
    [[0.1, -0.35], [1.1, -0.35], [0.1, 0.35], [1.1, 0.35]].forEach(([x, z]) => dock.add(cyl(0.04, 0.04, 0.3, mo('trunk'), x, -0.1, z, 6)));
    outside.add(dock);
    // moderne vindmøller i horisonten (dansk landskab)
    TURB.forEach((q, i) => {
      const kw = kReady && kModel('industrial/windmill', { h: 8.5 });
      if (kw) {
        kRemat(kw, { base: -0.6 }, 'turbO'); kw.position.copy(q); kw.rotation.y = Math.PI / 4 + 0.3 + i * 0.2; S.add(kw);
        const bl = kFind(kw, 'blades'); if (bl) animators.push((t, dt) => { bl.rotation.z -= dt * (0.8 + i * 0.15); });
        return;
      }
      const wt = new T.Group(); wt.position.copy(q); wt.rotation.y = Math.PI / 4 + 0.3;
      const wm = mo('turb', 0xf2f4f5);
      wt.add(cyl(0.12, 0.26, 7, wm, 0, 3.5, 0, 12));
      wt.add(box(0.36, 0.34, 0.9, wm, 0, 7.05, 0.1));
      const hub = new T.Group(); hub.position.set(0, 7.05, 0.62); wt.add(hub);
      hub.add(sph(0.16, wm, 0, 0, 0, 12, 10));
      for (let k = 0; k < 3; k++) { const arm = new T.Group(); arm.rotation.z = k * Math.PI * 2 / 3; arm.add(box(0.16, 3.4, 0.05, wm, 0, 1.75, 0)); hub.add(arm); }
      S.add(wt);
      animators.push((t, dt) => { hub.rotation.z -= dt * (0.9 + i * 0.15); });
    });
    // vandtårn og parkeringsplads med biler (kun med Kenney-modeller)
    if (kReady) {
      const wtw = kModel('industrial/water-tower', { h: 4.2 }); if (wtw) { kRemat(wtw, { base: -0.6 }, 'wtO'); wtw.position.set(COLS / 2 + 8, -0.6, -ROWS / 2 - 3); S.add(wtw); blobs.push([COLS / 2 + 8, -0.588, -ROWS / 2 - 3, 2.4]); }
      const px = COLS / 2 + 7, pz = roadZ - 2.25; parkSpot = { px, pz };   // 2.1 (ejeren): større parkering, bilerne i samme størrelse som bilen på vejen
      const lot = plane(9.2, 3.0, gm(repTex(tex('asphalt', 128, 128, (g2) => { g2.fillStyle = '#5d6166'; g2.fillRect(0, 0, 128, 128); for (let i = 0; i < 300; i++) { g2.fillStyle = rand() < .5 ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.12)'; g2.fillRect(rand() * 128, rand() * 128, 2, 2); } }), 4.3, 1.5)), px, -0.595, pz); lot.rotation.x = -Math.PI / 2; S.add(lot);
      for (let i = 0; i <= 5; i++) { const ln = box(0.06, 0.005, 1.6, std('lineW', { color: 0xf4f4f4, roughness: 0.6 }, { ao: false }), px - 4.5 + i * 1.8, -0.59, pz - 0.7); ln.castShadow = false; outside.add(ln); }
      ['car/sedan', 'car/suv', null, 'car/hatchback-sports', 'car/van'].forEach((key, i) => {
        if (!key) return;
        const car = kModel(key, { l: 1.7 }); if (!car) return;
        kRemat(car, { base: -0.6 }, 'carO'); mergeStatic(car); car.position.set(px - 3.6 + i * 1.8, -0.6, pz - 0.6); car.rotation.y = Math.PI; S.add(car);   // F22-BARFX: 5 dele med samme materiale -> 1 draw call pr. bil blobs.push([car.position.x, -0.588, car.position.z, 1.8]);
      });
    }
    // vejen: lygtepæle, postkasse og skilt ved indkørslen
    const mainP = (bridge.PATHS || []).filter(p => p.h >= 6 && p.w >= 1 && p.r + p.h >= ROWS - 1).sort((a, b) => Math.abs(wx(a.c) + a.w / 2) - Math.abs(wx(b.c) + b.w / 2))[0];
    const jxM = mainP ? wx(mainP.c) + mainP.w / 2 : 99;   // indkørslen: lastbilerne svinger ind og ud her (3D-grafikeren 3)
    for (let x0 = -COLS / 2 + 1.5; x0 < COLS / 2; x0 += 5) {
      if (!(mainP && mainP.w >= 1.5) && Math.abs(x0 - wx(8)) < 2.1) continue;   // plads til indkørslens piller med lygter (kun når porten ikke kan stå ved hovedstien)
      const x = Math.abs(x0 - jxM) < 1.7 ? jxM + 2.2 : x0;
      const lp = new T.Group(); lp.position.set(x, 0, roadZ + 0.44);
      lp.add(cyl(0.04, 0.05, 1.3, std('lampPost', { color: 0x2f4b3a, roughness: 0.5, metalness: 0.3 }), 0, 0.65, 0, 8));
      lp.add(cyl(0.09, 0.07, 0.06, std('lampPost', {}), 0, 0.03, 0, 8));
      lp.add(box(0.16, 0.2, 0.16, m.bulb(), 0, 1.38, 0)); lp.add(cyl(0.001, 0.14, 0.12, std('lampPost', {}), 0, 1.53, 0, 4));
      deco.add(lp);
      const gl = glowSprite(0xffd27a, 0.7, 0.45); gl.position.set(x, 1.38, roadZ + 0.44); S.add(gl);
    }
    const mbx = Math.abs(wx(10) + 0.4 - jxM) < 2.4 ? jxM + 3.0 : wx(10) + 0.4;
    const mb = new T.Group(); mb.position.set(mbx, 0, roadZ + 0.42);
    mb.add(box(0.06, 0.6, 0.06, m.woodD(), 0, 0.3, 0)); mb.add(box(0.22, 0.2, 0.3, m.red(), 0, 0.68, 0));
    const mbTop = cyl(0.11, 0.11, 0.3, m.red(), 0, 0.78, 0, 12); mbTop.rotation.x = Math.PI / 2; mb.add(mbTop); mb.add(box(0.02, 0.14, 0.06, m.yellow(), 0.12, 0.86, -0.08));
    deco.add(mb);
    // bløde skygger under træer (én instans-mesh)
    const bl = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blobMat(), blobs.length);
    blobs.forEach(([x, y, z, s], i) => bl.setMatrixAt(i, new T.Matrix4().compose(V3(x, y, z), new T.Quaternion(), V3(s, 1, s))));
    bl.renderOrder = 1; S.add(bl);
    mergeStatic(deco); mergeStatic(outside);
    return S;
  }

  // ------------------------------------------------------------------ bygninger
  // Detaljer på indersiden af de høje vægge (3D-grafikeren 2): rør, hylder, små fade og flasker. De bages ind i væggen
  // (få draw calls) og skjules sammen med den, når kameraet drejer. Små ting kaster ikke skygge (sparer skyggepasset)
  const noSh = me => { me.castShadow = false; return me; };
  const hPipe = (p, a, b, y, z, r, mat, seg = 10) => { const c = cyl(r, r, b - a, mat, (a + b) / 2, y, z, seg); c.rotation.z = Math.PI / 2; p.add(c); return c; };
  const shelfBottles = (p, a, b, y, z, cols, step = 0.13) => { let i = 0; for (let x = a + 0.1; x < b - 0.08; x += step, i++) { if (i % 6 === 5) continue; const h = 0.12 + (i % 3) * 0.02; p.add(noSh(cyl(0.03, 0.03, h, cols[i % cols.length], x, y + 0.02 + h / 2, z, 8))); p.add(noSh(cyl(0.011, 0.011, 0.05, m.dark(), x, y + 0.045 + h, z, 6))); } };
  const DECO = {
    bryghus(p, a, b, z) {
      hPipe(p, a, b, FLOOR + 0.2, z + 0.06, 0.03, m.steelD()); hPipe(p, a, b, FLOOR + 0.31, z + 0.055, 0.024, m.steelD());
      for (let x = a + 0.12; x < b - 0.05; x += 0.85) p.add(box(0.04, 0.2, 0.05, m.dark(), x, FLOOR + 0.255, z + 0.025));
      if (b - a > 1.2) { const xm = (a + b) / 2 + 0.2; p.add(noSh(cyl(0.012, 0.012, 0.09, m.dark(), xm, FLOOR + 0.36, z + 0.055, 6))); p.add(noSh(torus(0.05, 0.011, m.red(), xm, FLOOR + 0.41, z + 0.055))); }
    },
    destil(p, a, b, z) {
      const y = FLOOR + WALL_H - 0.12;
      hPipe(p, a, b, y, z + 0.075, 0.034, m.copper(), 14);
      [a + 0.08, b - 0.08].forEach(x => p.add(box(0.06, 0.06, 0.09, m.brass(), x, y, z + 0.04)));
      for (let x = a + 0.6; x < b - 0.3; x += 1.1) p.add(noSh(box(0.05, 0.05, 0.09, m.brass(), x, y, z + 0.04)));
      if (b - a > 1.5) { const xg = a + (b - a) * 0.3; p.add(noSh(cyl(0.012, 0.012, 0.1, m.copperD(), xg, y - 0.08, z + 0.075, 6))); const gg = noSh(cyl(0.048, 0.048, 0.025, m.brass(), xg, y - 0.17, z + 0.075, 16)); gg.rotation.x = Math.PI / 2; p.add(gg); p.add(noSh(mesh(new T.CircleGeometry(0.038, 16), std('gauge', { color: 0xfafafa, roughness: 0.4 }, { ao: false }), xg, y - 0.17, z + 0.089))); }
    },
    fadlager(p, a, b, z) {
      const y = FLOOR + WALL_H - 0.2;
      p.add(box(b - a, 0.04, 0.2, m.woodD(), (a + b) / 2, y, z + 0.1));
      [a + 0.06, b - 0.06].forEach(x => p.add(box(0.035, 0.14, 0.17, m.woodD(), x, y - 0.08, z + 0.085)));
      for (let x = a + 0.22; x < b - 0.15; x += 0.34) { const k = cyl(0.074, 0.08, 0.17, m.wood(), x, y + 0.1, z + 0.1, 12); k.rotation.x = Math.PI / 2; p.add(k); [-0.055, 0.055].forEach(dz => { const hp = noSh(cyl(0.081, 0.081, 0.014, m.dark(), x, y + 0.1, z + 0.1 + dz, 12)); hp.rotation.x = Math.PI / 2; p.add(hp); }); }
    },
    romhal(p, a, b, z) {
      const y = FLOOR + WALL_H - 0.22;
      p.add(box(b - a, 0.035, 0.16, m.wood(), (a + b) / 2, y, z + 0.08));
      shelfBottles(p, a, b, y, z + 0.08, [m.molasses(), std('amberS', { color: 0xd08a30, roughness: 0.25 }), std('rumW', { color: 0xf2ead8, roughness: 0.3 })], 0.15);
    },
    besog(p, a, b, z) {
      const y = FLOOR + WALL_H - 0.22;
      p.add(box(b - a, 0.035, 0.17, std('barwood', { color: 0x4a2c18, roughness: 0.5 }), (a + b) / 2, y, z + 0.085));
      noSh(hPipe(p, a, b, y + 0.07, z + 0.165, 0.008, m.brass(), 6));
      shelfBottles(p, a, b, y, z + 0.08, [std('amberS', { color: 0xd08a30, roughness: 0.25 }), m.molasses(), std('bottleG', { color: 0x2f6b3a, roughness: 0.2 })]);
    }
  };
  const STYLE = {
    bryghus: { chimney: 1, wall: brickWallTex, floor: tileFloorTex, gable: 0xa9503a, trim: 0x23262b, frame: 0x1c1f24, low: 0x8f4431, roof: 0x3a3f47, drains: true,
      prop: (p, x, z) => board(p, x, FLOOR + WALL_H * 0.55, z, 0.95, 0.63, chalkTex(), m.dark()) },
    destil: { chimney: 2, wall: charcoalTex, floor: concreteTex, gable: 0x2b2d31, trim: 0xb8672d, frame: 0x1c1f24, low: 0x2b2d31, roof: 0x2b2f36, safety: true,
      prop: (p, x, z) => { board(p, x - 0.32, FLOOR + WALL_H * 0.62, z, 0.36, 0.36, atexTex()); board(p, x + 0.25, FLOOR + WALL_H * 0.5, z, 0.62, 0.27, etTex(), m.dark()); p.add(cyl(0.07, 0.07, 0.3, m.red(), x - 0.32, FLOOR + 0.3, z + 0.1, 12)); p.add(cyl(0.02, 0.02, 0.08, m.black(), x - 0.32, FLOOR + 0.49, z + 0.1, 6)); } },
    romhal: { wall: tealTex, floor: aquaTex, gable: 0x58b9bd, trim: 0xf4f1e8, frame: 0xf4f1e8, low: 0x3f9ea3, roof: 0x1f8a99,
      prop: (p, x, z) => board(p, x, FLOOR + WALL_H * 0.56, z, 0.5, 0.6, rumTex(), m.woodD()) },
    fadlager: { entry: (p, x, z) => { p.add(cyl(0.16, 0.16, 0.44, m.wood(), x, 0.22, z, 16)); [0.07, 0.37].forEach(y => p.add(cyl(0.168, 0.168, 0.035, m.dark(), x, y, z, 16))); p.add(cyl(0.15, 0.15, 0.01, std('caskhead', { color: 0xc98a4f, roughness: 0.85 }), x, 0.445, z, 16)); },
      wall: tarTex, floor: earthTex, gable: 0x45301f, trim: 0x2e1f14, frame: 0x2e1f14, low: 0x7d705f, roof: 0x3b3f46,
      prop: (p, x, z) => board(p, x, FLOOR + WALL_H * 0.58, z, 0.8, 0.41, caskTex(), m.wood()) },
    // Gentleman-indgang: buksbom i sorte krukker med messingkant
    besog: { entry: (p, x, z) => { p.add(box(0.27, 0.26, 0.27, std('planter', { color: 0x1d2633, roughness: 0.55 }), x, 0.13, z)); p.add(box(0.31, 0.04, 0.31, m.brass(), x, 0.27, z)); p.add(cyl(0.022, 0.028, 0.2, m.trunk(), x, 0.36, z, 6)); p.add(sph(0.17, std('boxwood', { color: 0x3b7838, roughness: 0.9 }), x, 0.5, z, 14, 10)); p.add(sph(0.1, std('boxwood', {}), x, 0.71, z, 12, 8)); },
      wall: navyTex, floor: herringTex, gable: 0x22314f, trim: 0xc9a24a, frame: 0xc9a24a, low: 0x1b2640, roof: 0x1b2640,
      prop: (p, x, z) => { board(p, x - 0.3, FLOOR + WALL_H * 0.68, z, 0.36, 0.45, artTex(), std('goldM', { color: 0xc9a24a, metalness: 0.5, roughness: 0.35 })); board(p, x + 0.3, FLOOR + WALL_H * 0.68, z, 0.3, 0.3, ageTex()); } }
  };
  function board(parent, x, y, z, w, h, map, frame) {
    if (frame) parent.add(box(w + 0.08, h + 0.08, 0.04, frame, x, y, z + 0.02));
    const p = new T.Mesh(new T.PlaneGeometry(w, h), enhance(new T.MeshStandardMaterial({ map, roughness: 0.8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }), { ao: false }));
    p.position.set(x, y, z + (frame ? 0.045 : 0.012)); p.receiveShadow = true; parent.add(p);
  }
  function windowAt(p, x, y, z, trim) {
    const W = 0.7, H = 0.62;
    p.add(box(W + 0.1, H + 0.1, 0.05, trim, x, y, z + 0.02));
    p.add(box(W, H, 0.02, m.win(), x, y, z + 0.05));
    [-W / 6, W / 6].forEach(dx => p.add(box(0.025, H, 0.028, trim, x + dx, y, z + 0.066)));
    p.add(box(W, 0.025, 0.028, trim, x, y, z + 0.066));
    p.add(box(W + 0.14, 0.04, 0.1, trim, x, y - H / 2 - 0.06, z + 0.05));
  }
  function lampAt(p, x, y, z, glows) {
    const blk = m.dark();
    p.add(box(0.08, 0.1, 0.04, blk, x, y - 0.1, z + 0.02));
    p.add(tube([[x, y - 0.1, z + 0.03], [x, y + 0.02, z + 0.1], [x, y + 0.02, z + 0.2]], 0.015, blk, 8));
    const shade = mesh(new T.ConeGeometry(0.11, 0.08, 16, 1, true), blk, x, y, z + 0.22); p.add(shade);
    p.add(sph(0.045, m.bulb(), x, y - 0.035, z + 0.22, 10, 8));
    glows.push([x, y - 0.05, z + 0.22]);
  }
  const DOOR_W = 0.86, DOOR_H = 1.02;
  // Væg med en eventuel døråbning (door = dørens midte langs væggen, ellers null)
  function wallPiece(sec, st, len, gable, door = null) {
    const tall = new T.Group(), short = new T.Group(), glows = [], wins = [];
    const trim = std('trim' + sec.id, { color: st.trim, roughness: 0.7 });
    // F22-VAEG: ét tagmateriale pr. tagfarve (før ét pr. væg). Teksturens gentagelse (len·2) ligger nu i tagpladernes UV, så udseendet er det samme,
    // og tagene på alle en hals vægge kan bages sammen
    const roofMat = MAT['roofW' + st.roof] || (MAT['roofW' + st.roof] = enhance(new T.MeshStandardMaterial({ map: repTex(corrTex(st.roof), 1, 1), roughness: 0.55, metalness: 0.25 })));
    const roofUV = me => { const gg = me.geometry.clone(); delete gg.userData.shared; const uv = gg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len * 2); me.geometry = gg; return me; };
    const spans = door === null ? [[-len / 2, len / 2]] : [[-len / 2, door - DOOR_W / 2], [door + DOOR_W / 2, len / 2]];
    const face = MAT['wallF' + sec.id] || (MAT['wallF' + sec.id] = enhance(new T.MeshStandardMaterial({ map: repTex(st.wall(), 1, 1), roughness: 0.85 })));
    const wallBox = (a, b, h, y) => { const L = b - a; if (L < 0.02) return; const bg = new T.BoxGeometry(L, h, WALL_T), uv = bg.attributes.uv; for (let i = 16; i < 24; i++) uv.setXY(i, uv.getX(i) * L / 2, uv.getY(i) * h / WALL_H); const bd = new T.Mesh(bg, [trim, trim, trim, trim, face, face]); bd.position.set((a + b) / 2, y, 0); bd.castShadow = bd.receiveShadow = true; tall.add(bd); };
    spans.forEach(([a, b]) => wallBox(a, b, WALL_H, FLOOR + WALL_H / 2));
    spans.forEach(([a, b]) => { if (b - a > 0.05) tall.add(box(b - a, 0.075, 0.03, trim, (a + b) / 2, FLOOR + 0.037, WALL_T / 2 + 0.014)); });   // fodliste
    if (door !== null) {
      wallBox(door - DOOR_W / 2, door + DOOR_W / 2, WALL_H - DOOR_H, FLOOR + DOOR_H + (WALL_H - DOOR_H) / 2);
      [-1, 1].forEach(sd => tall.add(box(0.07, DOOR_H, WALL_T + 0.06, trim, door + sd * (DOOR_W / 2 + 0.02), FLOOR + DOOR_H / 2, 0)));
      tall.add(box(DOOR_W + 0.14, 0.07, WALL_T + 0.06, trim, door, FLOOR + DOOR_H + 0.02, 0));
    }
    const nearDoor = x => door !== null && Math.abs(x - door) < 0.8;
    tall.add(box(len + 0.14, 0.1, WALL_T + 0.14, trim, 0, FLOOR + WALL_H + 0.05, 0));
    const zi = WALL_T / 2;
    if (gable) {
      const gh = len * 0.3, base = FLOOR + WALL_H + 0.1;
      const sh = new T.Shape(); sh.moveTo(-len / 2, 0); sh.lineTo(len / 2, 0); sh.lineTo(0, gh); sh.closePath();
      tall.add(mesh(new T.ExtrudeGeometry(sh, { depth: WALL_T, bevelEnabled: false }), std('gable' + sec.id, { color: st.gable, roughness: 0.85 }, { base: 1 }), 0, base, -WALL_T / 2));
      const a = Math.atan2(gh, len / 2), L = Math.hypot(len / 2, gh) + 0.36;
      [-1, 1].forEach(s => { const r = roofUV(box(L, 0.16, WALL_T + 0.36, roofMat, s * len / 4, base + gh / 2 + 0.09, 0)); r.rotation.z = -s * a; tall.add(r); });
      tall.add(roofUV(box(0.28, 0.22, WALL_T + 0.4, roofMat, 0, base + gh + 0.08, 0)));
      const wy = base + gh * 0.4;
      tall.add(torus(0.19, 0.045, trim, 0, wy, zi + 0.02, 0));
      const oc = mesh(new T.CircleGeometry(0.18, 24), m.win(), 0, wy, zi + 0.012); tall.add(oc);
      tall.add(box(0.36, 0.03, 0.03, trim, 0, wy, zi + 0.03)); tall.add(box(0.03, 0.36, 0.03, trim, 0, wy, zi + 0.03));
    } else {
      const r = roofUV(box(len + 0.36, 0.12, 0.66, roofMat, 0, FLOOR + WALL_H + 0.17, -0.22)); r.rotation.x = -0.38; tall.add(r);
    }
    const n = Math.max(1, Math.floor(len / 2)), sp = len / n, xs = [...Array(n)].map((_, i) => -len / 2 + sp * (i + 0.5));
    const free = xs.map((x, i) => i).filter(i => !nearDoor(xs[i])), propI = gable ? -1 : free.length ? free.reduce((b, i) => Math.abs(i - (n - 1) / 2) < Math.abs(b - (n - 1) / 2) ? i : b, free[0]) : -1;
    for (let i = 0; i < n; i++) {
      const x = xs[i];
      if (!nearDoor(x)) { if (i === propI) st.prop(tall, x, zi); else { windowAt(tall, x, FLOOR + WALL_H * 0.54, zi, std('frame' + sec.id, { color: st.frame, roughness: 0.5, metalness: 0.3 })); wins.push(x); } }
      if (i < n - 1 && !nearDoor(x + sp / 2)) lampAt(tall, x + sp / 2, FLOOR + WALL_H * 0.78, zi, glows);
    }
    if (DECO[sec.id]) spans.forEach(([a, b]) => { if (b - a > 0.6) DECO[sec.id](tall, a + 0.12, b - 0.12, zi); });
    const lowMat = std('low' + sec.id, { color: st.low, roughness: 0.85 });
    spans.forEach(([a, b]) => { if (b - a < 0.02) return; short.add(box(b - a, 0.3, WALL_T, lowMat, (a + b) / 2, FLOOR + 0.15, 0)); short.add(box(b - a + 0.1, 0.07, WALL_T + 0.1, trim, (a + b) / 2, FLOOR + 0.33, 0)); });
    if (door !== null) [-1, 1].forEach(sd => short.add(box(0.07, 0.44, WALL_T + 0.06, trim, door + sd * (DOOR_W / 2 + 0.02), FLOOR + 0.22, 0)));
    mergeStatic(tall); mergeStatic(short); bakePart(tall); bakePart(short);
    // Lampelys (3D-grafikeren): varmt skær på væggen under hver lampe og en lys plet på gulvet, bagt til ét draw call pr. væg
    if (glows.length) {
      const pos = [], uv = [], quad = (pts) => { [0, 1, 2, 0, 2, 3].forEach(i => { pos.push(...pts[i]); uv.push(...[[0, 0], [1, 0], [1, 1], [0, 1]][i]); }); };
      glows.forEach(([x, y, z]) => {
        const zw = WALL_T / 2 + 0.006, y0 = FLOOR + 0.12, y1 = y + 0.42;
        quad([[x - 0.6, y0, zw], [x + 0.6, y0, zw], [x + 0.6, y1, zw], [x - 0.6, y1, zw]]);
        const fy = FLOOR + 0.007; quad([[x - 0.75, fy, zw + 1.0], [x + 0.75, fy, zw + 1.0], [x + 0.75, fy, zw - 0.05], [x - 0.75, fy, zw - 0.05]]);
      });
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      const wash = new T.Mesh(geo, MAT.lampWash || (MAT.lampWash = new T.MeshBasicMaterial({ map: lampWashTex(), color: 0xffa548, transparent: true, opacity: 0.78, blending: T.AdditiveBlending, depthWrite: false })));
      wash.renderOrder = 1; tall.add(wash);
    }
    glows.forEach(([x, y, z]) => { const gl = glowSprite(0xffd27a, 0.55, 0.5); gl.position.set(x, y, z); tall.add(gl); });
    return { tall, short, wins };
  }

  function zoneGroup(sec0) {
    const g = new T.Group();
    const info = bridge.zoneInfo(sec0.id);
    const sec = Object.assign({}, sec0, info.rect);
    const x0 = wx(sec.c), z0 = wz(sec.r), cx = x0 + sec.w / 2, cz = z0 + sec.h / 2;
    const st = STYLE[sec.id] || STYLE.bryghus;
    if (!info.built) {
      // byggegrund: jord, pæle og snor, kran, kegler, planker, mursten og et træskilt
      const fill = new T.Mesh(new T.PlaneGeometry(sec.w - 0.1, sec.h - 0.1), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false })); fill.material.visible = false;   // 2.2 YD: kun trykflade
      fill.rotation.x = -Math.PI / 2; fill.position.set(cx, 0.02, cz); fill.userData.sec = sec.id; g.add(fill);
      const soil = plane(sec.w - 0.35, sec.h - 0.35, enhance(new T.MeshStandardMaterial({ map: repTex(soilTex(), (sec.w - 0.35) / 2, (sec.h - 0.35) / 2), roughness: 1 }), { ao: false }), cx, 0.012, cz); soil.rotation.x = -Math.PI / 2; g.add(soil);
      const props = new T.Group(); g.add(props);
      const ropeM = std('rope', { color: info.can ? 0xf3d36b : 0xe8d7a8, roughness: 0.9 });
      const px0 = x0 + 0.12, px1 = x0 + sec.w - 0.12, pz0 = z0 + 0.12, pz1 = z0 + sec.h - 0.12;
      for (let x = px0; x <= px1 + 0.01; x += (px1 - px0) / Math.round(sec.w)) [pz0, pz1].forEach(z => props.add(box(0.07, 0.36, 0.07, m.woodD(), x, 0.18, z)));
      for (let z = pz0; z <= pz1 + 0.01; z += (pz1 - pz0) / Math.round(sec.h)) [px0, px1].forEach(x => props.add(box(0.07, 0.36, 0.07, m.woodD(), x, 0.18, z)));
      props.add(box(px1 - px0, 0.025, 0.025, ropeM, cx, 0.3, pz0), box(px1 - px0, 0.025, 0.025, ropeM, cx, 0.3, pz1), box(0.025, 0.025, pz1 - pz0, ropeM, px0, 0.3, cz), box(0.025, 0.025, pz1 - pz0, ropeM, px1, 0.3, cz));
      const cone = (x, z) => { props.add(cyl(0.001, 0.09, 0.28, m.orange(), x, 0.14, z, 12)); props.add(cyl(0.05, 0.065, 0.05, m.white(), x, 0.16, z, 12)); props.add(box(0.2, 0.02, 0.2, m.orange(), x, 0.01, z)); };
      cone(x0 + 0.55, z0 + sec.h - 0.55); cone(x0 + sec.w - 0.55, z0 + sec.h - 0.55);
      const crane = new T.Group(); crane.position.set(x0 + 0.7, 0, z0 + 0.7);
      crane.add(box(0.14, 2.3, 0.14, m.yellow(), 0, 1.15, 0)); crane.add(box(1.9, 0.12, 0.12, m.yellow(), 0.6, 2.3, 0)); crane.add(box(0.42, 0.28, 0.28, m.dark(), -0.3, 2.2, 0));
      crane.add(box(0.012, 0.8, 0.012, m.dark(), 1.35, 1.9, 0)); crane.add(box(0.28, 0.2, 0.28, m.wood(), 1.35, 1.42, 0)); crane.add(box(0.5, 0.08, 0.5, m.dark(), 0, 0.04, 0));
      props.add(crane);
      for (let i = 0; i < 4; i++) props.add(box(0.9, 0.06, 0.16, m.wood(), x0 + sec.w - 1.1, 0.03 + i * 0.07, z0 + 0.9 + (i % 2) * 0.05));
      for (let i = 0; i < 6; i++) props.add(box(0.22, 0.1, 0.11, std('brickR', { color: 0xc0613f, roughness: 0.9 }), x0 + 1.6 + (i % 3) * 0.24, 0.05 + Math.floor(i / 3) * 0.1, z0 + sec.h - 1.1));
      mergeStatic(props);
      const sp = new T.Sprite(new T.SpriteMaterial({ map: signTex([sec.name.toUpperCase(), info.label], { fg2: info.can ? '#c8ff8a' : '#f3e6cf', size2: 44 }), depthTest: false, transparent: true }));
      sp.scale.set(2.6, 2.6 * 200 / 512, 1); sp.position.set(cx, 1.15, cz); sp.renderOrder = 10; sp.userData.sec = sec.id; g.add(sp);
      g.userData.pick = [fill, sp];
      if (info.can) { const ar = new T.Sprite(new T.SpriteMaterial({ map: arrowTex(), depthTest: false, transparent: true })); ar.scale.set(0.6, 0.6, 1); ar.position.set(cx, 2.05, cz); ar.renderOrder = 11; ar.userData.sec = sec.id; g.add(ar); g.userData.arrow = ar; g.userData.pick.push(ar); }
      return g;
    }
    // gulv
    const topM = enhance(new T.MeshStandardMaterial({ map: repTex(st.floor(), sec.w, sec.h), roughness: 0.85 }), { ao: false, room: true });
    topM.userData.room = new T.Vector4(x0 + WALL_T / 2, z0 + WALL_T / 2, x0 + sec.w - WALL_T / 2, z0 + sec.h - WALL_T / 2);   // kontaktskygge langs væggene
    topM.emissive = new T.Color(0xffb46e); topM.emissiveMap = topM.map; topM.emissiveIntensity = 0.32 * ((typeof DL !== 'undefined' && DL.lamp) || 0); INDE_GULV.add(topM);   /* 2.2 (ejeren 17/11): indendørs lys om aftenen/natten (dagslys) */
    const sideM = std('floorside', { color: 0xcdbb9d, roughness: 0.9 }, { ao: false });
    const floor = new T.Mesh(new T.BoxGeometry(sec.w - 0.02, FLOOR, sec.h - 0.02), [sideM, sideM, topM, sideM, sideM, sideM]);
    floor.position.set(cx, FLOOR / 2, cz); floor.receiveShadow = true; floor.castShadow = false;
    const floorG = new T.Group(); floorG.add(floor); mergeStatic(floorG); g.add(floorG);   // 6 materialegrupper -> 2 draw calls
    const fx = new T.Group();
    if (st.drains) { const grate = std('grate', { color: 0x6f777d, metalness: 0.6, roughness: 0.4 }); for (let x = x0 + 0.6; x < x0 + sec.w - 0.4; x += 1) { fx.add(box(0.7, 0.012, 0.16, grate, x + 0.2, FLOOR + 0.006, cz)); } }
    if (st.safety) { const ym = std('safety', { color: 0xf2c230, roughness: 0.6 }, { ao: false }); const i = 0.28; [[cx, z0 + i, sec.w - 2 * i, 0.06], [cx, z0 + sec.h - i, sec.w - 2 * i, 0.06], [x0 + i, cz, 0.06, sec.h - 2 * i], [x0 + sec.w - i, cz, 0.06, sec.h - 2 * i]].forEach(([x, z, w, d]) => fx.add(box(w, 0.01, d, ym, x, FLOOR + 0.005, z))); }
    fx.traverse(o => { o.castShadow = false; }); mergeStatic(fx); g.add(fx);
    // vægge (høje bagved, lave foran – skiftes når kameraet drejer)
    const longX = sec.w >= sec.h;
    const defs = [
      { n: V3(0, 0, -1), len: sec.w, x: cx, z: z0 },
      { n: V3(0, 0, 1), len: sec.w, x: cx, z: z0 + sec.h },
      { n: V3(-1, 0, 0), len: sec.h, x: x0, z: cz },
      { n: V3(1, 0, 0), len: sec.h, x: x0 + sec.w, z: cz }
    ];
    const doors = (bridge.doors ? bridge.doors() : []).filter(d => d.id === sec.id), SIDES = ['N', 'S', 'W', 'E'], sunQuads = [];
    const doorOff = (i, d) => i === 0 ? wx(d.in[0]) + 0.5 - cx : i === 1 ? -(wx(d.in[0]) + 0.5 - cx) : i === 2 ? -(wz(d.in[1]) + 0.5 - cz) : wz(d.in[1]) + 0.5 - cz;
    // 2.2 (ejeren): to bygninger, der ligger kant i kant (smagehus og butik), fik to vægge og to tagkanter oven i hinanden.
    // Ligger nord- eller vestvæggen præcis på en anden bygget bygnings syd- eller østvæg (og er dækket af den), bygges den ikke; naboens væg deles.
    const others = bridge.SECTIONS.filter(o => o.id !== sec.id).map(o => bridge.zoneInfo(o.id)).filter(i => i && i.built && i.rect).map(i => i.rect);
    const sharedN = others.some(R => R.r + R.h === sec.r && R.c <= sec.c && R.c + R.w >= sec.c + sec.w);
    const sharedW = others.some(R => R.c + R.w === sec.c && R.r <= sec.r && R.r + R.h >= sec.r + sec.h);
    const walls = defs.map((d, i) => {
      const gable = longX ? i >= 2 : i < 2, dr = doors.find(x => x.side === SIDES[i]);
      const top = FLOOR + WALL_H + 0.2 + (gable ? d.len * 0.3 : 0.1), geo = { x: d.x, z: d.z, len: d.len, top };
      if ((i === 0 && sharedN) || (i === 2 && sharedW)) { const tall = new T.Group(), short = new T.Group(); g.add(tall, short); return { n: d.n, tall, short, shared: true, ...geo }; }
      const wg = new T.Group(); wg.position.set(d.x, 0, d.z); wg.rotation.y = Math.atan2(-d.n.x, -d.n.z);
      const { tall, short, wins } = wallPiece(sec, st, d.len, gable, dr ? doorOff(i, dr) : null);
      wg.add(tall, short); g.add(wg);
      // Solpletter (3D-grafikeren 3): sollyset falder ind ad vinduerne i solsiden (vest og syd) og tegner varme, bløde
      // ruder på gulvet. Projiceret langs solens retning, bagt til ét additivt draw call pr. hal
      if (wins.length && d.n.x * SUN_DIR.x + d.n.z * SUN_DIR.z < 0) {
        const ry = wg.rotation.y, cs = Math.cos(ry), sn = Math.sin(ry), hb = WALL_H * 0.54 - 0.31, ht = WALL_H * 0.54 + 0.31, k = -1 / SUN_DIR.y;
        wins.forEach(xw => { const pts = [[xw - 0.35, hb], [xw + 0.35, hb], [xw + 0.35, ht], [xw - 0.35, ht]].map(([lx, h]) => [d.x + lx * cs + (WALL_T / 2) * sn + SUN_DIR.x * k * h, d.z - lx * sn + (WALL_T / 2) * cs + SUN_DIR.z * k * h]); sunQuads.push(pts); });
      }
      return { n: d.n, tall, short, ...geo };
    });
    const trim = std('trim' + sec.id, { color: st.trim, roughness: 0.7 });
    const corners = [[x0, z0, 0, 2], [x0 + sec.w, z0, 0, 3], [x0, z0 + sec.h, 1, 2], [x0 + sec.w, z0 + sec.h, 1, 3]].map(([x, z, a, b]) => {
      const post = me => { const G = new T.Group(); G.add(me); bakePart(G, true); return G; };   // F22-VAEG: stolpen ligger i en bagedel som væggene
      const tall = post(box(WALL_T + 0.1, WALL_H + 0.18, WALL_T + 0.1, trim, x, FLOOR + (WALL_H + 0.18) / 2, z));
      const short = post(box(WALL_T + 0.1, 0.44, WALL_T + 0.1, trim, x, FLOOR + 0.22, z));
      g.add(tall, short);
      return { a, b, tall, short, top: FLOOR + WALL_H + 0.18 };
    });
    g.userData.walls = walls; g.userData.cornerPosts = corners; g.userData.rect = [x0, z0, x0 + sec.w, z0 + sec.h];
    g.userData.bakeW = walls.filter(w => !w.shared).concat(corners); g.userData.bakeW.forEach(w => { w.g = g; });   // F22-VAEG
    if (sunQuads.length) {
      const pos = [], uv = [], UV = [[0, 0], [1, 0], [1, 1], [0, 1]], fy = FLOOR + 0.006;
      sunQuads.forEach(pts => [0, 1, 2, 0, 2, 3].forEach(i => { pos.push(pts[i][0], fy, pts[i][1]); uv.push(...UV[i]); }));
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      const sp = new T.Mesh(geo, MAT.sunPatch || (MAT.sunPatch = new T.MeshBasicMaterial({ map: sunPatchTex(), color: 0xffc47e, transparent: true, opacity: 0.58, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
      sp.renderOrder = 1; g.add(sp);
    }
    // Skorsten i mursten med kobberkappe og røg (3D-grafikeren). Den sidder uden på bagvæggen og skjules sammen med den,
    // når kameraet drejer, så den aldrig dækker maskinerne
    if (st.chimney) {
      const wi = longX ? 0 : 2, wall = walls[wi], d = defs[wi], len = d.len, rotY = Math.atan2(-d.n.x, -d.n.z);
      const dr = doors.find(x => x.side === SIDES[wi]), off = dr ? doorOff(wi, dr) : null;
      const sgn = wi === 0 ? -1 : 1; let xc = sgn * (len / 2 - 0.8); if (off !== null && Math.abs(off - xc) < 1.1) xc = -xc;   // nær hjørnet bagerst
      const H = FLOOR + WALL_H + (st.chimney === 2 ? 1.25 : 1.0), zc = -(WALL_T / 2 + 0.25), chim = new T.Group();
      const bm = MAT.chimney || (MAT.chimney = enhance(new T.MeshStandardMaterial({ map: repTex(brickTex(), 1, 7), roughness: 0.9 })));
      chim.add(box(0.44, H, 0.44, bm, xc, H / 2, zc));
      chim.add(box(0.56, 0.1, 0.56, m.dark(), xc, H + 0.02, zc));
      chim.add(box(0.5, 0.07, 0.5, st.chimney === 2 ? m.copperD() : m.dark(), xc, H - 0.32, zc));
      chim.add(cyl(0.12, 0.14, 0.22, m.dark(), xc, H + 0.17, zc, 12));
      mergeStatic(chim); (wall.tall.userData.M || wall.tall).add(chim);
      const wl = V3(1, 0, 0.6).normalize().applyAxisAngle(V3(0, 1, 0), -rotY);
      const smoke = smokeEmitter(wall.tall, xc, H + 0.32, zc, wl.x, wl.z);
      (g.userData.ticks = g.userData.ticks || []).push(t => smoke(t, busyZones.has(sec.id)));
    }
    const matM = std('doormat', { color: 0x5a4030, roughness: 1 }, { ao: false });
    doors.forEach(d => { const ns = d.side === 'N' || d.side === 'S', mt = box(ns ? 0.7 : 0.46, 0.014, ns ? 0.46 : 0.7, matM, wx(d.out[0]) + 0.5 + (d.side === 'E' ? -0.22 : d.side === 'W' ? 0.22 : 0), 0.008, wz(d.out[1]) + 0.5 + (d.side === 'S' ? -0.22 : d.side === 'N' ? 0.22 : 0)); mt.castShadow = false; g.add(mt); });
    // Indgangen (3D-grafikeren): pynt på hver side af hoveddøren
    if (st.entry && doors[0]) {
      const d = doors[0], ox = wx(d.out[0]) + 0.5, oz = wz(d.out[1]) + 0.5, ns = d.side === 'N' || d.side === 'S';
      const ix = d.side === 'E' ? -1 : d.side === 'W' ? 1 : 0, iz = d.side === 'S' ? -1 : d.side === 'N' ? 1 : 0, ent = new T.Group();
      [-1, 1].forEach(sd => st.entry(ent, ox + (ns ? sd * 0.66 : 0) + ix * 0.3, oz + (ns ? 0 : sd * 0.66) + iz * 0.3));
      mergeStatic(ent); g.add(ent);
    }
    if (info.next) expansionPlot(g, sec, info.next);
    const sp = new T.Sprite(new T.SpriteMaterial({ map: signTex([sec.name.toUpperCase()]), depthTest: false, transparent: true }));   // skiltet tegnes altid foran væggene
    sp.scale.set(1.8, 1.8 * 124 / 512, 1); sp.renderOrder = 9; g.add(sp);
    g.userData.sign = sp;
    if (sec.id === 'bar') g.userData.signUp = 0.85;   // F22-REST: barens skilt sidder højere, så det ikke dækker bartenderen bag disken (disken står ved hovedindgangen)
    // Skiltet sidder over hovedindgangen (den første dør), så det aldrig står oven på en maskine
    const md = doors[0];
    // 2.2: skiltet sidder på bygningens egen mur over døren (0,7 felt inde), ikke ude over stien, så det tydeligt hører til huset
    if (md) { const SI = -0.7, ox = md.side === 'E' ? SI : md.side === 'W' ? -SI : 0, oz = md.side === 'S' ? SI : md.side === 'N' ? -SI : 0; g.userData.signPos = [(wx(md.in[0]) + wx(md.out[0])) / 2 + 0.5 + ox, (wz(md.in[1]) + wz(md.out[1])) / 2 + 0.5 + oz]; }
    g.userData.corners = [[x0, z0], [x0 + sec.w, z0], [x0, z0 + sec.h], [x0 + sec.w, z0 + sec.h]];
    g.userData.center = [cx, cz];
    g.userData.pick = g.userData.pick || [];
    proxyShadows(g); freezeTree(g);
    return g;
  }
  // Udvidelsesgrund: pæle og snor rundt om det næste trin + et lille skilt, man kan trykke på
  function expansionPlot(g, sec, nx) {
    g.userData.pick = g.userData.pick || [];
    const R = nx.rect, cells = [];
    for (let c = R.c; c < R.c + R.w; c++) for (let r = R.r; r < R.r + R.h; r++) if (c < sec.c || c >= sec.c + sec.w || r < sec.r || r >= sec.r + sec.h) cells.push([c, r]);
    if (!cells.length) return;
    const props = new T.Group(), rope = std('ropeX', { color: 0xf3d36b, roughness: 0.9 });
    const x0 = wx(R.c) + 0.1, x1 = wx(R.c + R.w) - 0.1, z0 = wz(R.r) + 0.1, z1 = wz(R.r + R.h) - 0.1;
    const inCur = (x, z) => x > wx(sec.c) - 0.05 && x < wx(sec.c + sec.w) + 0.05 && z > wz(sec.r) - 0.05 && z < wz(sec.r + sec.h) + 0.05;
    const edge = (ax, az, bx, bz) => { const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az))); for (let i = 0; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (!inCur(x, z)) props.add(box(0.06, 0.3, 0.06, m.woodD(), x, 0.15, z)); } for (let i = 0; i < n; i++) { const xa = ax + (bx - ax) * (i + 0.5) / n, za = az + (bz - az) * (i + 0.5) / n; if (inCur(xa, za)) continue; const len = Math.hypot(bx - ax, bz - az) / n, seg = box(len, 0.02, 0.02, rope, xa, 0.26, za); seg.rotation.y = -Math.atan2(bz - az, bx - ax); props.add(seg); } };
    edge(x0, z0, x1, z0); edge(x1, z0, x1, z1); edge(x1, z1, x0, z1); edge(x0, z1, x0, z0);
    mergeStatic(props); g.add(props);
    const pickMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }); pickMat.visible = false;   // 2.2 YD: usynlig trykflade: tegnes ikke (ca. 100 draw calls sparet), men kan stadig rammes af strålen
    let sx = 0, sz = 0;
    cells.forEach(([c, r]) => { const p = new T.Mesh(new T.PlaneGeometry(1, 1), pickMat); p.rotation.x = -Math.PI / 2; p.position.set(wx(c) + 0.5, 0.02, wz(r) + 0.5); p.userData.sec = sec.id; g.add(p); g.userData.pick.push(p); sx += wx(c) + 0.5; sz += wz(r) + 0.5; });
    const sp = new T.Sprite(new T.SpriteMaterial({ map: signTex([nx.label], { h: 110, size: 54, fg: nx.can ? '#c8ff8a' : '#f3e6cf' }), depthTest: false, transparent: true }));
    const ccx = wx(sec.c) + sec.w / 2, ccz = wz(sec.r) + sec.h / 2, mx = sx / cells.length, mz = sz / cells.length, dl = Math.hypot(mx - ccx, mz - ccz) || 1;
    const out = Math.max(0.9, Math.min(R.w, R.h) <= 1 ? 1.4 : 0.9);
    sp.material.depthTest = false;   // UDVID-skiltet er en knap: det må aldrig gemme sig i en væg
    sp.scale.set(1.5, 1.5 * 110 / 512, 1); sp.position.set(mx + (mx - ccx) / dl * out, 0.75, mz + (mz - ccz) / dl * out); sp.renderOrder = 9; sp.userData.sec = sec.id; g.add(sp); g.userData.pick.push(sp);
  }
  // 2.2 fase F (fund 13): de forreste vægge er lave som før. Nyt: en bageste væg (med gavl, tag og skorsten), der står foran en
  // anden bygning og skygger for dens gulv set fra kameraet, sænkes også, så møbler og maskiner bag den kan ses og trykkes.
  // Skyggen på gulvet når top / tan(0,68) ud bag væggen (kameraets hældning). Højdeskiftet glider (væggen synker i jorden), undtagen ved reduced motion.
  const wallAnim = new Set(), bakeDirty = new Set(), CAM_TAN = Math.tan(0.68);
  function coversOther(g, w, dir) {
    if (w.x === undefined) return false;
    const reach = w.top / CAM_TAN, ax = -w.n.z, az = w.n.x, others = [];
    zoneById.forEach(o => { if (o !== g && o.userData.rect && o.userData.walls) others.push(o.userData.rect); });
    if (!others.length) return false;
    for (const s of [-0.45, -0.25, 0, 0.25, 0.45]) for (let k = 0.35; k <= reach; k += 0.4) {
      const x = w.x + ax * s * w.len - dir.x * k, z = w.z + az * s * w.len - dir.z * k;
      if (others.some(R => x > R[0] + 0.15 && x < R[2] - 0.15 && z > R[1] + 0.15 && z < R[3] - 0.15)) return true;
    }
    return false;
  }
  function setLow(w, low, snap) {
    if (w.low === low && w.k !== undefined) return;
    w.low = low;
    if (w.h === undefined) { const b = new T.Box3().setFromObject(w.tall); w.h = b.isEmpty() ? 0 : Math.max(0.5, b.max.y + 0.05); }
    if (snap || w.k === undefined || !w.h) { w.k = low ? 1 : 0; wallPose(w); wallAnim.delete(w); }
    else { w.short.visible = true; w.tall.visible = true; wallAnim.add(w); }
  }
  // F22-VAEG: bagte vægsider. Hver væg (og hjørnestolpe) har en høj og en lav del; de faste, uigennemsigtige dele af hver ligger i en
  // under-gruppe M (bakePart). Når ingen væg i hallen er i gang med at synke/rejse sig, tegnes hallens synlige M-dele som ÉN bagt mesh pr.
  // materiale (+ én skyggemesh), og M-grupperne skjules. Varianterne gemmes pr. tilstand (hvilke vægge er lave), dvs. højst én pr.
  // kamerarotation, og de bygges straks for den aktuelle rotation og i ro og mag for de tre andre. Under selve sænkningen (0,32 s) vises
  // de enkelte vægge som før, så animationen er uændret. Vinduesglød, lampeskær, skilte og røg ligger uden for M og følger væggen som før.
  let WALL_BAKE = !/[?&]vaegbag=0/.test(location.search);
  function bakePart(grp, all) {
    const M = new T.Group();
    [...grp.children].forEach(o => { if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material) && !o.children.length && (all || (o.userData.bk && !o.material.transparent) || o.userData.skyg)) M.add(o); });
    grp.add(M); grp.userData.M = M; return M;
  }
  const _bm = new T.Matrix4(), _bv = new T.Vector3();
  function wallBake(g, lows) {
    const ws = g.userData.bakeW, moved = [];
    ws.forEach((w, i) => { if (!lows[i] && w.tall.position.y !== 0) { moved.push([w.tall, w.tall.position.y]); w.tall.position.y = 0; w.tall.updateMatrix(); } });   // de høje dele bages i oprejst stilling
    g.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(g.matrixWorld).invert(), vis = new Map(), shd = new Map();
    ws.forEach((w, i) => {
      const M = (lows[i] ? w.short : w.tall).userData.M; if (!M) return;
      M.traverse(o => {
        if (!o.isMesh || Array.isArray(o.material) || !o.geometry || !o.geometry.attributes.position) return;
        const mt = o.material, lay0 = o.layers.mask === 1;
        _bm.multiplyMatrices(inv, o.matrixWorld);
        let gg = null;
        if (lay0) {
          gg = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
          if (!gg.attributes.uv) gg.setAttribute('uv', new T.BufferAttribute(new Float32Array(gg.attributes.position.count * 2), 2));
          if (!gg.attributes.normal) gg.computeVertexNormals();
          gg.applyMatrix4(_bm);
          const k = mt.uuid + '|' + (o.renderOrder || 0) + '|' + (o.receiveShadow ? 1 : 0);
          let b = vis.get(k); if (!b) vis.set(k, b = { mt, ro: o.renderOrder || 0, recv: o.receiveShadow, geos: [] });
          b.geos.push(gg);
        }
        if (o.castShadow && (lay0 || o.layers.mask === 2)) {
          let arr;
          if (gg) arr = gg.attributes.position.array;
          else { const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count; arr = new Float32Array(n * 3); for (let j = 0; j < n; j++) { _bv.fromBufferAttribute(pos, idx ? idx.getX(j) : j).applyMatrix4(_bm); arr[j * 3] = _bv.x; arr[j * 3 + 1] = _bv.y; arr[j * 3 + 2] = _bv.z; } }
          const sd = mt.side; if (!shd.has(sd)) shd.set(sd, []); shd.get(sd).push(arr);
        }
      });
    });
    moved.forEach(([t, y]) => { t.position.y = y; t.updateMatrix(); });
    g.updateMatrixWorld(true);
    const bk = new T.Group(), cat = (list, nm, size) => { const out = new Float32Array(list.reduce((a, x) => a + x.length, 0)); let off = 0; list.forEach(x => { out.set(x, off); off += x.length; }); return new T.BufferAttribute(out, size); };
    vis.forEach(b => {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', cat(b.geos.map(x => x.attributes.position.array), 'position', 3));
      geo.setAttribute('normal', cat(b.geos.map(x => x.attributes.normal.array), 'normal', 3));
      geo.setAttribute('uv', cat(b.geos.map(x => x.attributes.uv.array), 'uv', 2));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const me = new T.Mesh(geo, b.mt); me.castShadow = false; me.receiveShadow = b.recv; if (b.ro) me.renderOrder = b.ro; me.raycast = () => {};
      me.matrixAutoUpdate = false; bk.add(me);
    });
    vis.forEach(b => b.geos.forEach(x => x.dispose()));
    shd.forEach((list, side) => {
      const geo = new T.BufferGeometry(); geo.setAttribute('position', cat(list, 'position', 3)); geo.computeBoundingSphere();
      const sm = new T.Mesh(geo, proxyMat(side)); sm.layers.set(1); sm.castShadow = true; sm.receiveShadow = false; sm.raycast = () => {}; sm.matrixAutoUpdate = false; bk.add(sm);
    });
    bk.userData.noProxy = true; bk.userData.vaegbag = true; bk.visible = false; g.add(bk); freezeTree(bk);
    return bk;
  }
  function wallLows(g, dir) {
    const ws = g.userData.walls || [], low = ws.map(w => w.n.dot(dir) > 0.01 || coversOther(g, w, dir));
    return ws.map((w, i) => low[i]).filter((x, i) => !ws[i].shared).concat((g.userData.cornerPosts || []).map(c => low[c.a] && low[c.b]));
  }
  function bakeSync(g) {
    const ws = g.userData.bakeW; if (!ws || !ws.length) return;
    const C = g.userData.bkCache || (g.userData.bkCache = {}), setM = v => ws.forEach(w => { [w.tall, w.short].forEach(p => { if (p.userData.M) p.userData.M.visible = v; }); });
    if (!WALL_BAKE || ws.some(w => wallAnim.has(w) || w.low === undefined)) { setM(true); Object.values(C).forEach(b => { b.visible = false; }); return; }
    const lows = ws.map(w => !!w.low), sig = lows.map(Number).join('');
    const bk = C[sig];
    if (!bk) { setM(true); Object.values(C).forEach(b => { b.visible = false; }); bakeLater(); return; }   // varianten bages om lidt (bakeLater); indtil da vises de enkelte vægge
    Object.values(C).forEach(b => { b.visible = b === bk; }); setM(false);
  }
  // De tre andre rotationers varianter bygges bagefter, én hal ad gangen, så opstarten ikke bliver længere
  let bakeQ = null, bakeT = 0;
  function bakeLater() {
    if (!WALL_BAKE || bakeT) return;
    const jobs = []; zoneById.forEach(g => { if (g.userData.bakeW && g.userData.bakeW.length) for (let k = 0; k < 4; k++) jobs.push([g, (wallRot + k) % 4]); });   // den aktuelle rotation først
    jobs.sort((a, b) => ((a[1] - wallRot + 4) % 4) - ((b[1] - wallRot + 4) % 4));
    const q = bakeQ = jobs, step = () => {
      if (q !== bakeQ) return;
      const t0 = performance.now();
      while (q.length && performance.now() - t0 < 8) {
        const [g, r] = q.shift(); if (!g.parent) continue;
        const az = Math.PI / 4 + r * Math.PI / 2, lows = wallLows(g, V3(Math.sin(az), 0, Math.cos(az))), sig = lows.map(Number).join(''), C = g.userData.bkCache || (g.userData.bkCache = {});
        if (!C[sig]) { C[sig] = wallBake(g, lows); if (r === wallRot) bakeSync(g); }
      }
      if (q.length) (window.requestIdleCallback || setTimeout)(step, { timeout: 400 });
      else zoneById.forEach(bakeSync);
    };
    bakeT = setTimeout(() => { bakeT = 0; step(); }, 600);
  }
  function wallPose(w) {
    const e = w.k * w.k * (3 - 2 * w.k);
    w.tall.position.y = -w.h * e; w.tall.updateMatrix(); w.tall.matrixWorldNeedsUpdate = true;
    w.tall.visible = w.k < 0.999; w.short.visible = w.low || w.k > 0.001;
  }
  animators.push((t, dt) => {
    if (!wallAnim.size) return;
    wallAnim.forEach(w => {
      w.k = Math.max(0, Math.min(1, w.k + (w.low ? 1 : -1) * dt / 0.32));
      wallPose(w);
      if (w.k === (w.low ? 1 : 0)) { wallAnim.delete(w); if (w.g) bakeDirty.add(w.g); }
    });
    if (bakeDirty.size) { bakeDirty.forEach(bakeSync); bakeDirty.clear(); }   // F22-VAEG: hallen er i ro igen -> den bagte variant
  });
  function updateWalls() {
    const az = Math.PI / 4 + wallRot * Math.PI / 2, dir = V3(Math.sin(az), 0, Math.cos(az)), snap = reducedMotion() || !running;
    (groups.pipes && groups.pipes.userData.sets || []).forEach(S => { S.visible = S.userData.rot === wallRot; });   // F22-RB2: rørene følger bagvæggene
    zoneById.forEach(g => {
      const ws = g.userData.walls || [];
      ws.forEach(w => { const front = w.n.dot(dir) > 0.01; setLow(w, front || coversOther(g, w, dir), snap); });
      (g.userData.cornerPosts || []).forEach(c => { const a = ws[c.a], b = ws[c.b]; setLow(c, a.low && b.low, snap); });
      bakeSync(g);
      // Skiltet står uden for døren og over tagkanten, så det ikke dækker maskinerne lige inden for døren
      if (g.userData.sign && g.userData.signPos) g.userData.sign.position.set(g.userData.signPos[0] + dir.x * 0.2, FLOOR + WALL_H + 0.85 + (g.userData.signUp || 0), g.userData.signPos[1] + dir.z * 0.2);
      else if (g.userData.sign) {
        const [cx, cz] = g.userData.center;
        let best = null, bd = Infinity;
        g.userData.corners.forEach(([x, z]) => { const d = (x - cx) * dir.x + (z - cz) * dir.z; if (d < bd) { bd = d; best = [x, z]; } });
        g.userData.sign.position.set(best[0] * 0.55 + cx * 0.45, FLOOR + WALL_H + 0.5, best[1] * 0.55 + cz * 0.45);
      }
    });
  }

  // ------------------------------------------------------------------ spillerens brand: skilt ved indkørslen, lastbil og neon
  const shade = (hex, f) => '#' + new T.Color(hex).multiplyScalar(f).getHexString();
  const brandTex = (b, h = 124) => signTex([`${b.logo} ${b.name.toUpperCase()}`], { h, size: 58, top: b.bg, bot: shade(b.bg, 0.75), edge: b.fg, fg: b.fg });
  // 2.2 noter 17/11: portskiltet viser logoet stort i en medaljon og navnet under, i spillerens skilttype (klassisk, emalje, træ) og skrift
  const GATE_W = 512, GATE_H = 304;
  let jSign = null;   // 2.2 J1.5: portskiltets top (verden)
  function gateTex(b) {
    const key = 'gate' + JSON.stringify([b.name, b.logo, b.bg, b.fg, b.skilt, b.font]);
    if (TEX[key]) return TEX[key];
    const W = GATE_W, H = GATE_H, sk = b.skilt || 'klassisk', fc = b.fontCss || 'Nunito, "Avenir Next", "Segoe UI", Arial, sans-serif';
    return (TEX[key] = canvasTex(W, H, g => {
      const rad = sk === 'emalje' ? 64 : sk === 'trae' ? 12 : 30;
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, b.bg); gr.addColorStop(1, shade(b.bg, 0.7));
      rr(g, 6, 6, W - 12, H - 12, rad); g.fillStyle = gr; g.fill();
      g.save(); g.clip();
      if (sk === 'trae') { g.fillStyle = 'rgba(120,70,30,.28)'; g.fillRect(0, 0, W, H); for (let y = 52; y < H; y += 50) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y, W, 3); } grain(g, 6, 6, W - 12, H - 12, 110, 'rgba(0,0,0,.22)'); }
      else grain(g, 6, 6, W - 12, H - 12, 30, 'rgba(255,255,255,.06)');
      g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, 12, W, 9); g.restore();
      rr(g, 6, 6, W - 12, H - 12, rad); g.lineWidth = sk === 'trae' ? 16 : 11; g.strokeStyle = sk === 'trae' ? '#4a2c18' : b.fg; g.stroke();
      if (sk === 'emalje') { rr(g, 26, 26, W - 52, H - 52, rad - 20); g.lineWidth = 4; g.strokeStyle = b.fg; g.stroke(); }
      else [[30, 30], [W - 30, 30], [30, H - 30], [W - 30, H - 30]].forEach(([x, y]) => { g.fillStyle = sk === 'trae' ? '#2a1a0e' : '#c9a24a'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(x - 2, y - 2, 3, 0, 7); g.fill(); });
      const cx = W / 2, cy = 92;
      g.beginPath(); g.arc(cx, cy, 62, 0, 7); g.fillStyle = shade(b.bg, 0.55); g.fill(); g.lineWidth = 7; g.strokeStyle = b.fg; g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '84px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'; g.fillStyle = '#fff'; g.fillText(b.logo, cx, cy + 6);
      const nm = b.font === 'skrift' ? b.name : b.name.toUpperCase();
      let s = b.font === 'skrift' ? 92 : 82; do { g.font = `900 ${s}px ${fc}`; s -= 2; } while (g.measureText(nm).width > W - 64 && s > 18);
      g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = 'rgba(0,0,0,.45)'; g.strokeText(nm, cx, 210); g.fillStyle = b.fg; g.fillText(nm, cx, 210);
      g.font = `800 22px ${fc}`; g.globalAlpha = 0.85; g.fillText('EST. 2026', cx, 268); g.globalAlpha = 1;
    }));
  }
  function rebuildBrand() {
    const b = bridge.brand ? bridge.brand() : null; if (!b) return;
    disposeTree(groups.brand); groups.brand.clear();
    const roadZ = wz(ROWS - 1) + 0.5, sg = new T.Group(); sg.position.set(wx(8), 0, roadZ + 0.42);
    const post = std('signPost', { color: 0x23262b, roughness: 0.5, metalness: 0.3 });
    // 3D-grafikeren 4: skiltet står nu som en port over den RIGTIGE indkørsel (hovedstien, hvor lastbilerne kører ind), så lastbilen kører ind under brandet
    const mainP = (bridge.PATHS || []).filter(p => p.h >= 6 && p.w >= 1 && p.r + p.h >= ROWS - 1).sort((a, b) => Math.abs(wx(a.c) + a.w / 2) - Math.abs(wx(b.c) + b.w / 2))[0];
    if (mainP && mainP.w >= 1.5) { buildGate(b, sg, post, mainP, roadZ); return; }
    MK.gate = { x: wx(8) - 2.1, z: roadZ + 0.42 };   // F22-MARK3D: kendskabsflaget står ved indkørslen
    // Indkørslen (3D-grafikeren 2): murede piller med kobberhætte og lygte, skiltet i en mørk ramme med messingkant og buksbom ved foden
    const brickM = MAT.pillar || (MAT.pillar = enhance(new T.MeshStandardMaterial({ map: repTex(brickTex(), 1, 5), roughness: 0.9 }))), stone = std('stone', { color: 0xcfc6b8, roughness: 0.9 });
    [-1.33, 1.33].forEach(x => {
      sg.add(box(0.32, 1.3, 0.32, brickM, x, 0.65, 0));
      sg.add(box(0.4, 0.08, 0.4, stone, x, 1.34, 0)); sg.add(box(0.36, 0.06, 0.36, stone, x, 0.03, 0));
      const cap = cyl(0.001, 0.2, 0.15, m.copperD(), x, 1.455, 0, 4); cap.rotation.y = Math.PI / 4; sg.add(cap);
      sg.add(box(0.1, 0.14, 0.1, post, x, 1.6, 0)); sg.add(sph(0.04, m.bulb(), x, 1.6, 0, 8, 6)); sg.add(box(0.13, 0.025, 0.13, post, x, 1.68, 0));
      const gl = glowSprite(0xffd27a, 0.5, 0.5); gl.position.set(x, 1.6, 0); sg.add(gl);
      [-1, 1].forEach(sd => { const px = x + sd * 0.42; if (Math.abs(px) < 1.3) return; sg.add(box(0.24, 0.22, 0.24, std('planter', { color: 0x1d2633, roughness: 0.55 }), px, 0.11, 0)); sg.add(box(0.27, 0.03, 0.27, m.brass(), px, 0.23, 0)); sg.add(sph(0.15, std('boxwood', { color: 0x3b7838, roughness: 0.9 }), px, 0.37, 0, 14, 10)); });
    });
    const fh0 = 2.26 * GATE_H / GATE_W, fy0 = 0.3 + fh0 / 2;
    const face = new T.Mesh(new T.BoxGeometry(2.26, fh0, 0.08), [post, post, post, post, new T.MeshBasicMaterial({ map: gateTex(b) }), post]);
    face.position.y = fy0; face.castShadow = true; sg.add(face);
    sg.updateMatrixWorld(true); jSign = face.localToWorld(new T.Vector3(0, fh0 / 2 + 0.12, 0));   // 2.2 J1.5
    sg.add(box(2.34, 0.05, 0.12, m.brass(), 0, fy0 + fh0 / 2 + 0.025, 0)); sg.add(box(2.34, 0.05, 0.12, m.brass(), 0, fy0 - fh0 / 2 - 0.025, 0));
    sg.add(box(2.34, 0.09, 0.1, std('barwood', { color: 0x4a2c18, roughness: 0.5 }), 0, fy0 + fh0 / 2 + 0.09, 0));
    mergeStatic(sg); proxyShadows(sg); freezeTree(sg);
    groups.brand.add(sg);
    const tr = critters.find(k => k.kind === 'truck');
    if (tr && tr.g.userData.labels) tr.g.userData.labels.forEach(mt => { mt.map = brandTex(b); mt.needsUpdate = true; });
    trkBrand();
  }

  // Porten: to murede piller i stiens kanter med stenkapper, kobberhætter og lygter, en smedejernsbjælke og brand-skiltet hængende i to kæder
  function buildGate(b, sg, post, mainP, roadZ) {
    const jx = wx(mainP.c) + mainP.w / 2, hw = Math.min(1.1, mainP.w / 2 - 0.02), fw = Math.min(2.05, hw * 2 - 0.3), fh = fw * GATE_H / GATE_W, ph = Math.max(2.4, 1.6 + fh + 0.42);
    sg.position.set(jx, 0, roadZ - 0.8);
    MK.gate = { x: jx - hw - 1.6, z: roadZ - 0.6 };   // F22-MARK3D: kendskabsflaget står til venstre for porten
    const brickM = MAT.pillar || (MAT.pillar = enhance(new T.MeshStandardMaterial({ map: repTex(brickTex(), 1, 5), roughness: 0.9 }))), stone = std('stone', { color: 0xcfc6b8, roughness: 0.9 });
    const iron = std('gateIron', { color: 0x1d1f22, roughness: 0.45, metalness: 0.5 });
    [-hw, hw].forEach(x => {
      sg.add(box(0.26, ph, 0.26, brickM, x, ph / 2, 0));
      sg.add(box(0.34, 0.08, 0.34, stone, x, ph + 0.04, 0)); sg.add(box(0.32, 0.07, 0.32, stone, x, 0.035, 0)); sg.add(box(0.3, 0.05, 0.3, stone, x, 0.62, 0));
      const cap = cyl(0.001, 0.19, 0.15, m.copperD(), x, ph + 0.155, 0, 4); cap.rotation.y = Math.PI / 4; sg.add(cap);
      // lygte på ydersiden af pillen
      const lx = x + Math.sign(x) * 0.2;
      sg.add(box(0.12, 0.03, 0.03, iron, x + Math.sign(x) * 0.13, 1.62, 0));
      sg.add(box(0.11, 0.15, 0.11, post, lx, 1.52, 0)); sg.add(sph(0.038, m.bulb(), lx, 1.52, 0, 8, 6)); sg.add(box(0.14, 0.025, 0.14, post, lx, 1.61, 0));
      const gl = glowSprite(0xffd27a, 0.5, 0.5); gl.position.set(lx, 1.52, 0); sg.add(gl);
    });
    // bjælke med små spir og skiltet, der hænger i kæder (frihøjde ca. 1,5 over stien)
    sg.add(box(hw * 2 + 0.1, 0.07, 0.07, iron, 0, ph - 0.12, 0));
    sg.add(box(hw * 2 - 0.3, 0.035, 0.035, iron, 0, ph - 0.3, 0));
    for (let i = -3; i <= 3; i++) sg.add(box(0.025, 0.18, 0.025, iron, i * (hw - 0.15) / 3, ph - 0.21, 0));
    const fy = ph - 0.38 - fh / 2;
    [-1, 1].forEach(sd => sg.add(box(0.02, 0.22, 0.02, iron, sd * fw * 0.36, ph - 0.27, 0)));
    const gm = new T.MeshBasicMaterial({ map: gateTex(b) });
    const face = new T.Mesh(new T.BoxGeometry(fw, fh, 0.07), [post, post, post, post, gm, gm]);
    face.position.y = fy; face.castShadow = true; sg.add(face);
    sg.add(box(fw + 0.08, 0.035, 0.1, m.brass(), 0, fy + fh / 2 + 0.017, 0)); sg.add(box(fw + 0.08, 0.035, 0.1, m.brass(), 0, fy - fh / 2 - 0.017, 0));
    // 2.2 noter 17/11: et fritstående navneskilt ved porten, drejet mod standardkameraet, så logo og navn kan læses forfra
    const mon = new T.Group(), mw = 2.1, mh = mw * GATE_H / GATE_W; mon.position.set(hw + 1.3, 0, -0.32); mon.rotation.y = Math.PI / 4;
    mon.add(box(mw * 0.82, 0.32, 0.3, brickM, 0, 0.16, 0)); mon.add(box(mw * 0.88, 0.05, 0.36, stone, 0, 0.345, 0));
    const mf = new T.Mesh(new T.BoxGeometry(mw, mh, 0.08), [post, post, post, post, gm, post]); mf.position.y = 0.38 + mh / 2; mf.castShadow = true; mon.add(mf);
    [-1, 1].forEach(sd => mon.add(box(0.06, mh + 0.08, 0.1, iron, sd * (mw / 2 + 0.03), 0.38 + mh / 2, 0)));
    mon.add(box(mw + 0.12, 0.05, 0.12, m.brass(), 0, 0.4 + mh + 0.02, 0));
    sg.add(mon);
    sg.updateMatrixWorld(true); jSign = mf.localToWorld(new T.Vector3(0, mh / 2 + 0.12, 0));   // 2.2 J1.5: her sidder kobberbrikken med ventende gæster
    mergeStatic(sg); proxyShadows(sg); freezeTree(sg);
    groups.brand.add(sg);
    const tr = critters.find(k => k.kind === 'truck');
    if (tr && tr.g.userData.labels) tr.g.userData.labels.forEach(mt => { mt.map = brandTex(b); mt.needsUpdate = true; });
    trkBrand();
  }

  // ------------------------------------------------------------------ synkronisering med spillet
  function footCenter(o) { const f = bridge.fpo(o); return [wx(o.c) + f.w / 2, wz(o.r) + f.h / 2, f]; }
  function floorY(c, r) { const z = bridge.zoneAt(c, r); return z && z !== 'yard' && bridge.zoneInfo(z).built ? FLOOR : 0; }

  function sync() {
    if (!scene) return;
    // zoner
    const zs = JSON.stringify(bridge.SECTIONS.map(s => { const i = bridge.zoneInfo(s.id); return [s.id, i.built, i.can, i.label, i.rect, i.next && [i.next.label, i.next.can]]; }));
    if (zs !== groups.zoneSig) {
      groups.zoneSig = zs;
      const tz0 = performance.now();
      zoneById.forEach(g => { groups.zones.remove(g); disposeTree(g); }); zoneById.clear();
      bridge.SECTIONS.forEach(s => { const g = zoneGroup(s); groups.zones.add(g); zoneById.set(s.id, g); });
      updateWalls();
      groups.zoneMs = Math.round(performance.now() - tz0);   // F22-VAEG: måling af hallernes byggetid (drawInfo)
      let ri = 0; bridge.SECTIONS.forEach(s => { const inf = bridge.zoneInfo(s.id); if (!inf.built || ri >= 6) return; const Rr = inf.rect; uRects.value[ri++].set(wx(Rr.c) - WALL_T / 2 - 0.02, wz(Rr.r) - WALL_T / 2 - 0.02, wx(Rr.c + Rr.w) + WALL_T / 2 + 0.02, wz(Rr.r + Rr.h) + WALL_T / 2 + 0.02); });
      for (; ri < 6; ri++) uRects.value[ri].set(999, 999, 999, 999);
    }
    // parkeringen ved vejen (dit niveau 1-3): skilt, flere pladser og en bus
    const parkL = bridge.parkLv ? bridge.parkLv() : 0;
    if (parkSpot && parkL !== groups.parkLv) {
      groups.parkLv = parkL;
      if (groups.park) { scene.remove(groups.park); disposeTree(groups.park); }
      const P = groups.park = new T.Group(); scene.add(P);
      const { px, pz } = parkSpot;
      if (parkL >= 1) {
        const sg = new T.Group(); sg.position.set(px - 4.9, -0.6, pz + 1.2);
        sg.add(cyl(0.03, 0.03, 1.1, m.steelD(), 0, 0.55, 0, 8));
        sg.add(mesh(new T.PlaneGeometry(0.5, 0.5), new T.MeshBasicMaterial({ map: signTex(['P'], { h: 512, size: 360, top: '#1f6fb2', bot: '#1f6fb2', edge: '#ffffff', fg: '#ffffff' }), side: T.DoubleSide }), 0, 1.15, 0.02));
        sg.add(mesh(new T.PlaneGeometry(0.9, 0.22), new T.MeshBasicMaterial({ map: signTex(['GÆSTEPARKERING'], { h: 120, size: 44 }), side: T.DoubleSide }), 0, 0.8, 0.02));
        P.add(sg);
      }
      if (parkL >= 2) {
        const ext = plane(3.6, 3.0, std('asphaltX', { color: 0x5d6166, roughness: 0.95 }), px + 6.4, -0.595, pz);   // udvidelsen ligger på den anden side, væk fra gården ext.rotation.x = -Math.PI / 2; P.add(ext);
        ['car/suv', 'car/sedan'].forEach((k2, i) => { const car = kReady && kModel(k2, { l: 1.7 }); if (car) { car.position.set(px + 5.5 + i * 1.8, -0.6, pz - 0.6); car.rotation.y = Math.PI; P.add(car); } });
      }
      if (parkL >= 3) {
        const bus = new T.Group(); bus.position.set(px, -0.6, pz + 0.95); bus.rotation.y = Math.PI / 2; bus.scale.setScalar(1.3);
        bus.add(box(0.8, 0.75, 2.6, std('busB', { color: 0xf6f1e7, roughness: 0.5 }), 0, 0.5, 0));
        bus.add(box(0.82, 0.22, 2.62, std('busW', { color: 0x2b3a55, roughness: 0.3, metalness: 0.3 }), 0, 0.68, 0));
        bus.add(box(0.84, 0.08, 2.64, std('busS', { color: 0xd9463b, roughness: 0.5 }), 0, 0.35, 0));
        [-0.9, 0.9].forEach(z => [-0.38, 0.38].forEach(x => { const w = cyl(0.13, 0.13, 0.08, m.black(), x, 0.13, z, 14); w.rotation.z = Math.PI / 2; bus.add(w); }));
        P.add(bus);
      }
    }
    pyntSync();   // 2.2 I4
    // brand (skilt, lastbil og neonskilte bygges om, når spilleren ændrer navn, farver eller logo)
    const bs = JSON.stringify(bridge.brand ? bridge.brand() : null);
    if (bs !== groups.brandSig) { groups.brandSig = bs; rebuildBrand(); objById.forEach((g, uid) => { if (g.userData.type === 'd_neon') { groups.objs.remove(g); disposeTree(g); objById.delete(uid); } }); }
    mktSync();   // F22-MARK3D: marketingkontor, banner og kendskabsflag (efter brandet, så porten er kendt)
    // objekter
    const objs = bridge.objs(), seen = new Set(), first = !groups.inited;
    objs.forEach(o => {
      seen.add(o.uid);
      let g = objById.get(o.uid);
      const key = `${o.type}:${o.c}:${o.r}:${o.rot || 0}`;
      const msig = modelSig(o);   // F4: modellen genopbygges, når niveau (lv) eller moduler ændres
      if (g && g.userData.msig !== msig) { groups.objs.remove(g); disposeTree(g); objById.delete(o.uid); g = null; }
      if (!g) { g = buildModel(o); g.userData.uid = o.uid; g.userData.type = o.type; g.userData.lv = o.lv || 1; g.userData.msig = msig; groups.objs.add(g); objById.set(o.uid, g); if (!first && !known.has(o.uid)) { g.userData.spawn = clock.getElapsedTime(); const g0 = g; setTimeout(() => landPuff(g0), 260); } known.add(o.uid); }
      if (g.userData.key !== key) {
        const [x, z] = footCenter(o);
        g.position.set(x, floorY(o.c, o.r), z); g.rotation.y = -(o.rot || 0) * Math.PI / 2;
        g.userData.key = key; g.userData.h = bridge.heightOf(o.type);
      }
      if (bridge.patina && bridge.patina()) patina(g, o.pat || 0);   // 2.2 I5
    });
    objById.forEach((g, uid) => { if (!seen.has(uid)) { groups.objs.remove(g); disposeTree(g); objById.delete(uid); } });
    groups.inited = true;
    // rør i en fælles rørbro, transportbånd og kornsnegle
    const links = bridge.links();
    const ls = zs + JSON.stringify(links.map(([a, b, k]) => [a.uid, a.c, a.r, a.rot, b.uid, b.c, b.r, b.rot, k])) + (links.length ? JSON.stringify(objs.map(o => [o.uid, o.c, o.r, o.rot || 0])) : '');   // F22-RB2: andre maskiner kan spærre rørets vej til muren
    if (ls !== groups.linkSig) {
      groups.linkSig = ls;
      disposeTree(groups.pipes); groups.pipes.clear();
      // Rør (2.2 RB2) langs hallernes bagvægge; transportbånd og kornsnegle tegnes for sig.
      // F22-RB2 (ejeren): "flyt broen, så den er langs væggen". Der bygges ét sæt pr. kamerarotation (0-3), fordi bagvæggene skifter, når kameraet drejer.
      // Kun sættet for den aktuelle rotation er synligt (updateWalls), så tegnekaldene er de samme som for ét sæt.
      let P3 = null;
      const SH = (g2 => (g2.userData.shared = true, g2));
      const flM = m.steelD(), bandM = std('pipeBand', { color: 0x5d6064, roughness: 0.7, metalness: 0.3 });
      const beltM = std('belt', { color: 0x2a2d31, roughness: 0.8 }), railM = m.steelD(), augM = std('augBox', { color: 0xc9d1d8, metalness: 0.5, roughness: 0.38 });
      const G_ = (groups.pipeGeo || (groups.pipeGeo = {
        fl: SH(new T.CylinderGeometry(1, 1, 1, 16)), vb: SH(new T.SphereGeometry(1, 12, 8)), wheel: SH(new T.TorusGeometry(1, 0.14, 6, 14)),
        stem: SH(new T.CylinderGeometry(1, 1, 1, 6)), roll: SH(new T.CylinderGeometry(1, 1, 1, 12)), bx: SH(new T.BoxGeometry(1, 1, 1))
      }));
      const add = (geo, mat, x, y, z, sx, sy, sz, rx = 0, rz = 0) => { const me = new T.Mesh(geo, mat); me.position.set(x, y, z); me.scale.set(sx, sy, sz); me.rotation.set(rx, 0, rz); me.castShadow = true; me.receiveShadow = true; P3.add(me); return me; };
      const orient = (me, dir) => me.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.clone().normalize());
      // ét rør langs en polylinje med rundede hjørner (radius rc) og lige stræk
      const pipePath = (pts, r, mat, rc) => {
        const path = new T.CurvePath();
        let cur = pts[0].clone();
        for (let i = 1; i < pts.length; i++) {
          const p = pts[i], nx = pts[i + 1];
          if (!nx) { path.add(new T.LineCurve3(cur, p.clone())); break; }
          const din = p.clone().sub(pts[i - 1]), dout = nx.clone().sub(p), lin = din.length(), lout = dout.length();
          const rr = Math.min(rc, lin * 0.45, lout * 0.45);
          if (rr < 0.02) continue;
          const a = p.clone().addScaledVector(din.normalize(), -rr), b = p.clone().addScaledVector(dout.normalize(), rr);
          if (cur.distanceTo(a) > 0.001) path.add(new T.LineCurve3(cur, a));
          path.add(new T.QuadraticBezierCurve3(a, p.clone(), b)); cur = b;
        }
        const len = path.getLength(); if (len < 0.05) return;
        // F22-YDELSE: lige stræk får 1 segment, kun hjørnerne 6, og 8 sider (før: 10 segmenter pr. meter over hele røret og 10 sider). Samme form, ca. 1/5 af trekanterne
        const tg = new T.Mesh(mergeGeos(path.curves.map(cv => new T.TubeGeometry(cv, cv.isLineCurve3 ? 1 : 6, r, 8, false))), mat); tg.castShadow = true; tg.receiveShadow = true; P3.add(tg);
      };
      const flange = (p, dir, r) => { const f = add(G_.fl, flM, p.x, p.y, p.z, r * 1.7, 0.035, r * 1.7); orient(f, dir); const f2 = add(G_.fl, flM, p.x, p.y, p.z, r * 1.7, 0.035, r * 1.7); orient(f2, dir); f2.position.addScaledVector(dir.clone().normalize(), 0.05); };
      const hotT = new Set(['washstill', 'spiritstill', 'urtkedel', 'dampkedel']);
      const beltSeg = (a, b) => { const d = b.clone().sub(a), len = Math.hypot(d.x, d.z); if (len < 0.01) return; const ang = Math.atan2(d.x, d.z), mid = a.clone().add(b).multiplyScalar(0.5), sx = Math.cos(ang), sz = -Math.sin(ang);
        const bt = add(G_.bx, beltM, mid.x, mid.y, mid.z, 0.28, 0.045, len + 0.2); bt.rotation.y = ang;
        [-1, 1].forEach(sd => { const rl = add(G_.bx, railM, mid.x + sx * sd * 0.165, mid.y + 0.04, mid.z + sz * sd * 0.165, 0.03, 0.1, len + 0.2); rl.rotation.y = ang; });
        const nL = Math.max(1, Math.round(len / 0.9));
        for (let i = 0; i <= nL; i++) { const p = a.clone().lerp(b, i / nL); [-1, 1].forEach(sd => add(G_.stem, railM, p.x + sx * sd * 0.15, p.y / 2 - 0.02, p.z + sz * sd * 0.15, 0.022, p.y - 0.04, 0.022)); }
        [a, b].forEach((p, i) => { const e = p.clone().addScaledVector(d.clone().setY(0).normalize(), (i ? 1 : -1) * 0.1); add(G_.roll, flM, e.x, p.y, e.z, 0.05, 0.3, 0.05, 0, Math.PI / 2).rotation.y = ang; }); };
      const buildFlow = () => links.forEach(([a, b, kind]) => {
        const [x1, z1] = footCenter(a), [x2, z2] = footCenter(b);
        if (kind === 'belt') {
          const y = Math.max(floorY(a.c, a.r), floorY(b.c, b.r)) + 0.52;
          const P = [V3(x1, y, z1), V3(x2, y, z1), V3(x2, y, z2)];
          beltSeg(P[0], P[1]); beltSeg(P[1], P[2]);
          [[x1 + 0.12, z1], [x2, z2 - 0.12]].forEach(([x, z], i) => add(G_.bx, std('crateB', { color: 0xc98f4d, roughness: 0.85 }), x, y + 0.11, z + i * 0.02, 0.22, 0.16, 0.18));
          return;
        }
        if (kind === 'auger') {
          const y1 = floorY(a.c, a.r) + Math.min(bridge.heightOf(a.type), 2.4) * 0.85, y2 = floorY(b.c, b.r) + Math.min(bridge.heightOf(b.type), 2.4) * 0.95;
          const A = V3(x1, y1, z1), Bv = V3(x2, y2, z2), d = Bv.clone().sub(A), len = d.length(), mid = A.clone().add(Bv).multiplyScalar(0.5);
          // lukket, skrå kasse med tragt i begge ender og beslag
          const bx = add(G_.bx, augM, mid.x, mid.y, mid.z, 0.2, len, 0.2); orient(bx, d);
          const dn = d.clone().normalize();
          for (let i = 1; i < Math.max(2, Math.round(len / 0.7)); i++) { const p = A.clone().lerp(Bv, i / Math.max(2, Math.round(len / 0.7))); const bd = add(G_.bx, bandM, p.x, p.y, p.z, 0.225, 0.04, 0.225); orient(bd, d); }
          const hop = add(G_.fl, m.yellow(), x1, y1 + 0.02, z1, 0.15, 0.2, 0.15); const hop2 = add(G_.fl, m.yellow(), x2, y2 + 0.02, z2, 0.12, 0.14, 0.12);
          const mt = add(G_.bx, flM, A.x - dn.x * 0.08, A.y - dn.y * 0.08, A.z - dn.z * 0.08, 0.16, 0.14, 0.16); orient(mt, d);
          // F22-FX8 (C20): en lang snegl hænger ikke frit over græsset; den står på A-bukke (ca. hver 2. meter) ude i gården.
          // Samme stålmateriale som flangerne, så det flettes ind i de eksisterende draw calls.
          const hl = Math.hypot(d.x, d.z), nb = Math.floor(hl / 2), px = -d.z / (hl || 1), pz = d.x / (hl || 1);
          for (let i = 1; i <= nb; i++) {
            const p = A.clone().lerp(Bv, i / (nb + 1)), gy = flY(p.x, p.z), hh = p.y - gy - 0.1;
            const zn = bridge.zoneAt(Math.floor(p.x + COLS / 2), Math.floor(p.z + ROWS / 2)); if (hh < 0.3 || (zn && zn !== 'yard')) continue;   // inde i en hal bærer muren/loftet
            [-1, 1].forEach(sd => { const lg = add(G_.stem, flM, p.x + px * sd * 0.2, gy + hh / 2, p.z + pz * sd * 0.2, 0.025, hh / Math.cos(0.2), 0.025); lg.rotation.set(0, 0, 0); orient(lg, V3(-px * sd * Math.sin(0.2), Math.cos(0.2), -pz * sd * Math.sin(0.2))); });
            add(G_.bx, bandM, p.x, p.y - 0.14, p.z, 0.05, 0.05, 0.05).scale.set(Math.abs(px) * 0.42 + 0.05, 0.04, Math.abs(pz) * 0.42 + 0.05);
          }
          return;
        }
        return;
      });
      // F22-RB2: rørene går fra maskinen til den nærmeste HØJE væg (bagvæg i den aktuelle kameravinkel), gennem et lille hul lige under
      // murkronen og videre på ydersiden af muren. Mellem haller går de bag om hallerne på lave stativer. Ruten findes som korteste vej
      // mellem hallernes ydre hjørner; den må ikke gå gennem haller eller maskiner i gården og helst ikke foran en lav (skjult) væg.
      // Afdæmpede farver: børstet stål/kobber med et svagt farvebånd pr. væske (vand, urt, wash, spirit). Alt flettes til få meshes (mergeStatic).
      const PL = links.filter(l => l[2] !== 'belt' && l[2] !== 'auger');
      const FLU = { vand: [0xa9b4ba, 0x5c8a96], urt: [0xb08a6c, 0x9a6c42], wash: [0xb1b2a6, 0x7d8858], spirit: [0xbfc4c9, 0x7a7f9c] };
      const bodyM = f => std('rbBody_' + f, { color: FLU[f][0], metalness: 0.62, roughness: 0.44 }), bandMk = f => std('rbBand_' + f, { color: FLU[f][1], metalness: 0.25, roughness: 0.6 });
      const cladM = std('rbClad', { color: 0xb7b4ac, metalness: 0.35, roughness: 0.58 }), rackM = std('rbRack', { color: 0x67645f, metalness: 0.4, roughness: 0.62 });
      const fluidOf = (a, b) => ['maeskekar', 'urtkedel'].includes(a.type) ? 'urt' : ['washstill', 'blendetank', 'spiritstill', 'kolonne'].includes(a.type) ? 'spirit' : ['dampkedel', 'vandtank'].includes(a.type) ? 'vand' : 'wash';
      const zk = o => bridge.zoneAt(o.c, o.r) || 'yard';
      const flY = (x, z) => floorY(Math.floor(x + COLS / 2), Math.floor(z + ROWS / 2));
      const O = 0.2, YP = FLOOR + WALL_H - 0.16, LANE0 = FLOOR + WALL_H - 0.24, LGAP = 0.11, NLANE = 6;   // O: afstand fra murens midte til røret udenfor; YP: hullet i muren
      const HALLS = bridge.SECTIONS.map(s => { const inf = bridge.zoneInfo(s.id); if (!inf || !inf.built || !inf.rect) return null; const R = inf.rect, x0 = wx(R.c), z0 = wz(R.r); return { id: s.id, x0, z0, x1: x0 + R.w, z1: z0 + R.h, g: zoneById.get(s.id) }; }).filter(Boolean);
      const OB = objs.map(o => { const [cx, cz, f] = footCenter(o); return { uid: o.uid, zone: zk(o), cx, cz, hw: f.w / 2, hd: f.h / 2, top: floorY(o.c, o.r) + (bridge.heightOf(o.type) || 1) }; });
      // væg i: 0 N, 1 S, 2 W, 3 E. ax: 'z' = væggen ligger på en fast z (løber langs x). out: fortegn ud af hallen
      const WL = (h, i) => i < 2 ? { fx: false, c: i ? h.z1 : h.z0, a0: h.x0, a1: h.x1, out: i ? 1 : -1 } : { fx: true, c: i === 3 ? h.x1 : h.x0, a0: h.z0, a1: h.z1, out: i === 3 ? 1 : -1 };
      const P2 = (w, a, d) => w.fx ? [w.c + w.out * d, a] : [a, w.c + w.out * d];   // punkt d ud fra væggen (negativ d = inde i hallen)
      const buildPipes = k => {
        if (!PL.length) return;
        const az = Math.PI / 4 + k * Math.PI / 2, dir = V3(Math.sin(az), 0, Math.cos(az));
        HALLS.forEach(h => { const ws = (h.g && h.g.userData.walls) || []; h.tall = [0, 1, 2, 3].map(i => { const w = ws[i]; return !!w && !w.shared && !(w.n.dot(dir) > 0.01 || coversOther(h.g, w, dir)); }); h.ok = [0, 1, 2, 3].map(i => !!ws[i] && !ws[i].shared); });
        // pris for et stykke rute i gården (2D-polylinje). Infinity = forbudt
        const segCost = (pts, skip, soft) => {
          let cost = 0;
          for (let s = 1; s < pts.length; s++) {
            const [ax, az2] = pts[s - 1], [bx, bz] = pts[s], len = Math.hypot(bx - ax, bz - az2); if (len < 1e-4) continue;
            const n = Math.max(1, Math.ceil(len / 0.2));
            for (let i = 0; i <= n; i++) {
              const x = ax + (bx - ax) * i / n, z = az2 + (bz - az2) * i / n, dl = len / (n + 1);
              let along = false, pen = 0;
              for (const h of HALLS) {
                if (x > h.x0 - 0.12 && x < h.x1 + 0.12 && z > h.z0 - 0.12 && z < h.z1 + 0.12) { if (!soft) return Infinity; pen += 60; }
                for (let wi = 0; wi < 4; wi++) {
                  const w = WL(h, wi), pc = w.fx ? x : z, pa = w.fx ? z : x, d = (pc - w.c) * w.out;
                  if (h.tall[wi]) { if (Math.abs(d - O) < 0.03 && pa > w.a0 - O - 0.01 && pa < w.a1 + O + 0.01) along = true; }
                  else if (d > 0 && d < 1.6 && pa > w.a0 && pa < w.a1) pen += 3;   // foran en lav (skjult) væg: rør ville hænge i luften foran hallen
                }
              }
              for (const ob of OB) if (ob.zone === 'yard' && !skip.has(ob.uid) && Math.abs(x - ob.cx) < ob.hw + 0.08 && Math.abs(z - ob.cz) < ob.hd + 0.08) { if (!soft) return Infinity; pen += 60; }
              cost += dl * (along ? 1 : 1.5) + pen * dl * 5;
            }
          }
          return cost;
        };
        // ender: hvilken væg, hvor langs den, og stumpen inde i hallen
        const E = PL.map(([a, b, kind]) => ({ a, b, hot: kind === 'hot' || hotT.has(a.type) || hotT.has(b.type), fl: fluidOf(a, b) }));
        E.forEach(e => { e.r = e.hot ? 0.05 : 0.032; });
        const ends = [];
        E.forEach(e => [e.a, e.b].forEach((o, si) => {
          const ob = OB.find(q => q.uid === o.uid), h = HALLS.find(q => q.id === ob.zone), y1 = floorY(o.c, o.r) + Math.min(bridge.heightOf(o.type), 2.4) * 0.92;
          const en = { e, si, o, ob, h, y1 }; ends.push(en); e[si ? 'B' : 'A'] = en;
          if (!h) return;
          let best = null;
          [0, 1, 2, 3].forEach(i => {
            if (!h.ok[i]) return;
            const w = WL(h, i), ma = w.fx ? ob.cz : ob.cx, mc = w.fx ? ob.cx : ob.cz, mh = w.fx ? ob.hw : ob.hd;
            const dist = Math.max(0, (mc - w.c) * -w.out - mh), a = Math.max(w.a0 + 0.3, Math.min(w.a1 - 0.3, ma));
            let top = 0;   // andre maskiner mellem maskinen og væggen
            OB.forEach(q => { if (q.uid === o.uid || q.zone !== h.id) return; const qa = w.fx ? q.cz : q.cx, qc = w.fx ? q.cx : q.cz, qh = w.fx ? q.hw : q.hd, qah = w.fx ? q.hd : q.hw;
              const dq = (qc - w.c) * -w.out; if (Math.abs(qa - a) < qah + 0.12 && dq - qh < (mc - w.c) * -w.out - mh - 0.02 && dq + qh > 0.02) top = Math.max(top, q.top); });
            const cost = dist + (top > YP - 0.12 ? 0.5 : 0) + (h.tall[i] ? 0 : 50);
            if (!best || cost < best.cost) best = { cost, i, w, a, top };
          });
          if (!best) { en.h = null; return; }
          // lang vej eller en maskine i vejen: røret går ned i gulvet ved maskinen og under gulv og mur ud til ydersiden (ses ikke)
          const run = Math.abs(best.w.c - (best.w.fx ? ob.cx : ob.cz)) - 0.2;
          // F22-FX8: før gik røret under gulvet ved et langt stræk eller en maskine i vejen, og så sås det næsten ikke (blendetank -> aftapning).
          // Nu hænger det over maskinerne (yH) på stativer inde i hallen; kun meget lange stræk eller høje maskiner går stadig under gulvet.
          const yH = Math.max(YP, best.top + 0.14);
          Object.assign(en, { wi: best.i, w: best.w, a: best.a, yS: YP, yH, run, under: run > 4.2 || yH > FLOOR + 2.3 });
        }));
        // flere rør fra samme maskine til samme væg ligger side om side
        const per = new Map(); ends.forEach(en => { if (!en.h) return; const key = en.o.uid + ':' + en.wi; if (!per.has(key)) per.set(key, []); per.get(key).push(en); });
        per.forEach(L => L.forEach((en, i) => { const w = en.w, ah = w.fx ? en.ob.hd : en.ob.hw, off = (i - (L.length - 1) / 2) * 0.15; en.a = Math.max(w.a0 + 0.2, Math.min(w.a1 - 0.2, en.a + Math.max(-ah + 0.1, Math.min(ah - 0.1, off)))); }));
        // knuder: hallernes ydre hjørner + ender (udenfor muren, eller maskinen selv i gården)
        const N = [];
        HALLS.forEach(h => [[h.x0 - O, h.z0 - O], [h.x1 + O, h.z0 - O], [h.x0 - O, h.z1 + O], [h.x1 + O, h.z1 + O]].forEach(p => N.push(p)));
        ends.forEach(en => { en.node = N.length; N.push(en.h ? P2(en.w, en.a, O) : [en.ob.cx, en.ob.cz]); });
        const edges = new Map();   // "i,j" -> [pris, punkter]
        const edge = (i, j, skip, soft) => {
          const key = i + ',' + j + (soft ? 's' : '') + [...skip].join('.');
          if (edges.has(key)) return edges.get(key);
          const A = N[i], B = N[j]; let r = [Infinity, null];
          const vs = Math.abs(A[0] - B[0]) < 1e-3 || Math.abs(A[1] - B[1]) < 1e-3 ? [[A, B]] : [[A, [B[0], A[1]], B], [A, [A[0], B[1]], B]];
          vs.forEach(p => { const c = segCost(p, skip, soft); if (c < r[0]) r = [c, p]; });
          edges.set(key, r); return r;
        };
        const route = (eA, eB, soft) => {
          const skip = new Set([eA.o.uid, eB.o.uid]), n = N.length, dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
          const useful = i => i < HALLS.length * 4 || i === eA.node || i === eB.node;
          dist[eA.node] = 0;
          for (;;) {
            let u = -1; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && useful(i) && (u < 0 || dist[i] < dist[u])) u = i;
            if (u < 0 || u === eB.node) break; done[u] = true;
            for (let v = 0; v < n; v++) { if (done[v] || !useful(v) || v === u) continue; const [c] = edge(Math.min(u, v), Math.max(u, v), skip, soft); if (dist[u] + c < dist[v]) { dist[v] = dist[u] + c; prev[v] = u; } }
          }
          if (dist[eB.node] === Infinity) return null;
          const ids = []; for (let v = eB.node; v >= 0; v = prev[v]) ids.unshift(v);
          const pts = [N[ids[0]]];
          for (let s = 1; s < ids.length; s++) { const i = ids[s - 1], j = ids[s], p = edge(Math.min(i, j), Math.max(i, j), skip, soft)[1]; (i < j ? p : p.slice().reverse()).slice(1).forEach(q => pts.push(q)); }
          return pts;
        };
        E.forEach(e => { e.path = route(e.A, e.B, false) || route(e.A, e.B, true) || [N[e.A.node], N[e.B.node]]; });
        // baner: rør, der ligger på samme linje i gården/langs muren, får hver sin højde
        const segs = e => { const out = []; for (let i = 1; i < e.path.length; i++) out.push([e.path[i - 1], e.path[i]]); return out; };
        const overlap = (s, t) => {
          const hz = Math.abs(s[0][1] - s[1][1]) < 1e-3, hz2 = Math.abs(t[0][1] - t[1][1]) < 1e-3;
          if (hz !== hz2) return false;
          const c = hz ? 1 : 0, a = hz ? 0 : 1; if (Math.abs(s[0][c] - t[0][c]) > 0.02) return false;
          const lo = Math.max(Math.min(s[0][a], s[1][a]), Math.min(t[0][a], t[1][a])), hi = Math.min(Math.max(s[0][a], s[1][a]), Math.max(t[0][a], t[1][a]));
          return hi - lo > 0.05;
        };
        E.forEach((e, i) => { const used = new Set(); E.slice(0, i).forEach(f => { if (segs(e).some(s => segs(f).some(t => overlap(s, t)))) used.add(f.lane); }); let l = 0; while (used.has(l) && l < NLANE - 1) l++; e.lane = l; e.y = LANE0 - l * LGAP;
          // F22-FX8: et rør mellem to haller (fx blendetank -> aftapning) lå i hele sin længde bag bagvæggene og sås næsten ikke.
          // Udenfor ligger det nu oven på murkronen (rørbro langs muren), så det kan følges fra hal til hal ligesom rørene inde i hallerne.
          if (e.A.h !== e.B.h) { e.y = FLOOR + WALL_H + 0.1 + l * LGAP; e.r = Math.max(e.r, 0.042); } });
        // stumpen inde i hallen: fra maskinen vandret til muren lige under murkronen, gennem muren og ned til banen udenfor
        const stub = (en, y) => {
          const o = en.ob;
          if (!en.h) return en.y1 < y - 0.05 ? [V3(o.cx, en.y1, o.cz), V3(o.cx, y, o.cz)] : [V3(o.cx, y, o.cz)];
          const w = en.w, mc = w.fx ? o.cx : o.cz, [sx, sz] = w.fx ? [mc, en.a] : [en.a, mc], [ix, iz] = P2(w, en.a, -0.2), [ox, oz] = P2(w, en.a, O), pts = [];
          if (en.under) {
            const mh = w.fx ? o.hw : o.hd, yL = floorY(en.o.c, en.o.r) + 0.3, yU = -0.07;
            const ed = (mc - w.c) * -w.out - mh - 0.1, [dx, dz] = P2(w, en.a, -ed);
            en.dive = [dx, dz];
            return [V3(sx, yL, sz), V3(dx, yL, dz), V3(dx, yU, dz), V3(ox, yU, oz), V3(ox, y, oz)];
          }
          if (y > YP + 0.01 && y > en.yH) en.yH = y;   // F22-FX8: rørbroen ligger over murkronen: røret går direkte over muren
          if (en.y1 < en.yH - 0.05) pts.push(V3(sx, en.y1, sz));
          pts.push(V3(sx, en.yH, sz), V3(ix, en.yH, iz), V3(ox, en.yH > YP + 0.01 ? en.yH : YP, oz));   // F22-FX8: højere end murkronen = over muren
          if (Math.abs(y - YP) > 0.01) pts.push(V3(ox, y, oz));
          return pts;
        };
        const posts = new Map();
        E.forEach(e => {
          const mat = e.hot ? cladM : bodyM(e.fl), bm = bandMk(e.fl), sA = stub(e.A, e.y), sB = stub(e.B, e.y).reverse(), mid = e.path.slice(1, -1).map(([x, z]) => V3(x, e.y, z));
          const pts = []; [...sA, ...mid, ...sB].forEach(p => { if (!pts.length || pts[pts.length - 1].distanceTo(p) > 0.01) pts.push(p); });
          for (let i = pts.length - 2; i > 0; i--) { const d1 = pts[i].clone().sub(pts[i - 1]).normalize(), d2 = pts[i + 1].clone().sub(pts[i]).normalize(); if (d1.dot(d2) > 0.9999) pts.splice(i, 1); }
          pipePath(pts, e.r, mat, 0.11);
          [e.A, e.B].forEach((en, si) => {
            if (en.h && en.under) { const fy = floorY(en.o.c, en.o.r) + 0.012; add(G_.fl, flM, en.dive[0], fy, en.dive[1], e.r * 1.9, 0.025, e.r * 1.9); return; }   // røret går ned i gulvet
            if (en.y1 < (en.h ? en.yH : e.y) - 0.05) flange(V3(en.ob.cx, en.y1 + 0.02, en.ob.cz), V3(0, 1, 0), e.r);
            if (!en.h) return;
            const w = en.w, nIn = w.fx ? V3(-w.out, 0, 0) : V3(0, 0, -w.out), [fx, fz] = P2(w, en.a, -0.075), [bx, bz] = P2(w, en.a, -0.3);
            if (en.yH <= YP + 0.01) { flange(V3(fx, YP, fz), nIn, e.r);   // krave, hvor røret går ind i muren
            const [kx, kz] = P2(w, en.a, -0.1); add(G_.bx, rackM, kx, YP - e.r - 0.03, kz, w.fx ? 0.06 : 0.05, 0.04, w.fx ? 0.05 : 0.06); }   // lille konsol under røret
            // F22-FX8: et langt stræk inde i hallen står på smalle stålstativer (samme materiale som konsollerne: ingen ekstra draw calls)
            if (en.run > 1.3) { const fy = floorY(en.o.c, en.o.r), ns = Math.floor(en.run / 1.3);
              for (let k = 1; k <= ns; k++) { const [px, pz] = P2(w, en.a, -0.2 - (en.run - 0.2) * k / (ns + 1));
                if (OB.some(q => q.zone === en.h.id && Math.abs(px - q.cx) < q.hw + 0.06 && Math.abs(pz - q.cz) < q.hd + 0.06)) continue;
                add(G_.stem, rackM, px, (fy + en.yH - e.r) / 2, pz, 0.022, en.yH - e.r - fy, 0.022); add(G_.bx, rackM, px, fy + 0.015, pz, 0.14, 0.03, 0.14); add(G_.bx, rackM, px, en.yH - e.r - 0.02, pz, w.fx ? 0.06 : 0.12, 0.03, w.fx ? 0.12 : 0.06); } }
            const mc = w.fx ? en.ob.cx : en.ob.cz, run = Math.abs((w.fx ? fx : fz) - mc);
            if (run > 0.5) { const b2 = add(G_.fl, bm, bx, en.yH, bz, e.r + 0.007, 0.06, e.r + 0.007); orient(b2, nIn); }   // farvebånd
            if (!si && run > 0.8) { const [vx, vz] = P2(w, en.a, -0.5); add(G_.vb, flM, vx, en.yH, vz, e.r * 1.6, e.r * 1.6, e.r * 1.6); add(G_.wheel, flM, vx, en.yH + e.r * 1.9, vz, e.r * 1.3, e.r * 1.3, e.r * 1.3).rotation.x = Math.PI / 2; }
          });
          // stativer i gården: hvor ruten ikke følger en mur
          segs(e).forEach(([p, q]) => {
            const len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 0.05) return;
            const n = Math.max(1, Math.ceil(len / 1.6));
            for (let i = 0; i <= n; i++) {
              const x = p[0] + (q[0] - p[0]) * i / n, z = p[1] + (q[1] - p[1]) * i / n;
              if (HALLS.some(h => x > h.x0 - O - 0.15 && x < h.x1 + O + 0.15 && z > h.z0 - O - 0.15 && z < h.z1 + O + 0.15)) continue;   // tæt på en mur: røret hænger på konsoller
              if (OB.some(ob => Math.abs(x - ob.cx) < ob.hw + 0.1 && Math.abs(z - ob.cz) < ob.hd + 0.1)) continue;
              const key = Math.round(x / 0.3) + ',' + Math.round(z / 0.3), cur = posts.get(key);
              if (!cur || cur[2] < e.y + e.r) posts.set(key, [x, z, e.y + e.r]);
            }
          });
        });
        posts.forEach(([x, z, top]) => { const fy = flY(x, z); add(G_.bx, rackM, x, (top + 0.03 + fy) / 2, z, 0.05, top + 0.03 - fy, 0.05); add(G_.bx, flM, x, fy + 0.015, z, 0.12, 0.03, 0.12); add(G_.bx, rackM, x, top + 0.04, z, 0.14, 0.03, 0.06); });
      };
      groups.pipes.userData.sets = [0, 1, 2, 3].map(k => {
        const S = new T.Group(); S.userData.rot = k; groups.pipes.add(S); P3 = S;
        buildFlow(); buildPipes(k);
        mergeStatic(S); proxyShadows(S); freezeTree(S, true); S.visible = k === wallRot;
        return S;
      });
    }
    // placering
    disposeTree(groups.place); groups.place.clear();
    const pl = bridge.placing();
    if (pl) {
      // F4: tydelige felter. Én lys flade over gulvet (højde 0.07, polygonOffset, ingen z-fight) + en svag kopi, der ses gennem vægge og maskiner,
      // og en lys søjle over de bedste felter. Delt geometri og materialer.
      const mk = (key, color, op, depth) => MAT[key] || (MAT[key] = new T.MeshBasicMaterial({ color, map: tileMarkTex(), transparent: true, opacity: op, depthWrite: false, depthTest: depth, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      const mat = mk('anchor', 0xffd21a, 0.8, true), gold = mk('anchorGold', 0x5ee830, 0.95, true);   // 2.2 (ejeren 17/11): mulige felter gule, bedste felt grønt
      const matT = mk('anchorX', 0xffd21a, 0.3, false), goldT = mk('anchorGoldX', 0x5ee830, 0.42, false);
      const geo = SHARED_TILE || (SHARED_TILE = Object.assign(new T.PlaneGeometry(0.94, 0.94), { userData: { shared: true } }));
      const beam = MAT.anchorBeam || (MAT.anchorBeam = new T.MeshBasicMaterial({ color: 0xffd21a, transparent: true, opacity: 0.28, depthWrite: false, depthTest: false, side: T.DoubleSide }));
      const bgeo = SHARED_BEAM || (SHARED_BEAM = Object.assign(new T.CylinderGeometry(0.3, 0.3, 1.6, 10, 1, true), { userData: { shared: true } }));
      const best = new Set((pl.best || []).map(([c, r]) => c + ',' + r));
      pl.anchors.forEach(([c, r]) => {
        const isB = best.has(c + ',' + r), x = wx(c) + 0.5, y = floorY(c, r) + 0.07, z = wz(r) + 0.5;
        const q = new T.Mesh(geo, isB ? gold : mat); q.rotation.x = -Math.PI / 2; q.position.set(x, y, z); q.renderOrder = 3; groups.place.add(q);
        const q2 = new T.Mesh(geo, isB ? goldT : matT); q2.rotation.x = -Math.PI / 2; q2.position.set(x, y + 0.01, z); q2.renderOrder = 4; groups.place.add(q2);
        if (isB) { const b = new T.Mesh(bgeo, beam); b.position.set(x, y + 0.8, z); b.renderOrder = 4; groups.place.add(b); }
      });
      objById.forEach((g, uid) => { g.visible = uid !== pl.uid; });
    } else { objById.forEach(g => { g.visible = true; }); clearGhost(); }
    rebuildObjBlobs();
    buildOcc();
    rebuildWallFlowers();
    fyldSync();   // F22-LIV: pynt langs væggene
  }

  // Maskinernes bløde kontaktskygger (blob) tegnes som ÉN instans-mesh i stedet for én mesh pr. maskine (3D-grafikeren 4: -40 draw calls)
  let objBlobs = null;
  function rebuildObjBlobs() {
    const list = [];
    objById.forEach(g => { const b = g.children.find(c => c.userData.blob); if (!b) return; b.visible = false; if (g.visible) list.push(b); });
    if (!objBlobs || objBlobs.userData.cap < list.length) {
      if (objBlobs) { groups.objs.remove(objBlobs); objBlobs.dispose(); }
      const geo = MAT.blobGeo || (MAT.blobGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)); geo.userData.shared = true;
      objBlobs = new T.InstancedMesh(geo, blobMat(), Math.max(64, list.length + 16)); objBlobs.userData.cap = objBlobs.count; objBlobs.userData.keep = true;
      objBlobs.renderOrder = 1; objBlobs.frustumCulled = false; objBlobs.castShadow = objBlobs.receiveShadow = false; objBlobs.raycast = () => {};
      groups.objs.add(objBlobs);
    }
    const mx = new T.Matrix4(), sc = new T.Matrix4();
    list.forEach((b, i) => { b.parent.updateMatrixWorld(true); const p = b.geometry.parameters; mx.copy(b.parent.matrixWorld).multiply(sc.makeTranslation(b.position.x, b.position.y, b.position.z)).multiply(sc.makeScale(p.width, 1, p.height)); objBlobs.setMatrixAt(i, mx); });
    objBlobs.count = list.length; objBlobs.instanceMatrix.needsUpdate = true;
  }

  // Blomsterbede langs hallernes ydermure (3D-grafikeren 2): grønne tuer med blomster på de frie græsfelter op ad murene.
  // Bygges om, når haller, døre eller maskiner flytter sig. 2 instans-meshes = 2 draw calls, ingen skygge
  let wallFlowers = null, wallFlowerSig = '';
  function rebuildWallFlowers() {
    const doors = bridge.doors ? bridge.doors() : [];
    const sig = JSON.stringify([groups.zoneSig, bridge.objs().map(o => [o.c, o.r, o.type, o.rot || 0]), doors.map(d => d.out)]);
    if (sig === wallFlowerSig) return; wallFlowerSig = sig;
    if (!wallFlowers) {
      const leaf = new T.InstancedMesh(new T.SphereGeometry(0.075, 6, 4), std('wfLeaf', { color: 0x4f8f36, roughness: 0.9 }, { ao: false, sway: [0.015, 0.0, 0.2] }), 900);
      const fl = new T.InstancedMesh(new T.SphereGeometry(0.034, 5, 3), std('flower', { color: 0xffffff, roughness: 0.6 }, { ao: false }), 900);
      [leaf, fl].forEach(im => { im.castShadow = false; im.receiveShadow = true; groups.static.add(im); });
      wallFlowers = { leaf, fl };
    }
    const { leaf, fl } = wallFlowers, M = new T.Matrix4(), Q = new T.Quaternion(), col = new T.Color(), FC = [0xffffff, 0xffd84a, 0xff8fb0, 0xc59bff, 0xff6b5a, 0xffffff, 0x9fd0ff];
    let nl = 0, nf = 0;
    bridge.SECTIONS.forEach(s0 => {
      const inf = bridge.zoneInfo(s0.id); if (!inf.built) return; const Rr = inf.rect, edges = [];
      for (let c = Rr.c; c < Rr.c + Rr.w; c++) edges.push([c, Rr.r - 1, 0, 1], [c, Rr.r + Rr.h, 0, -1]);
      for (let r = Rr.r; r < Rr.r + Rr.h; r++) edges.push([Rr.c - 1, r, 1, 0], [Rr.c + Rr.w, r, -1, 0]);
      edges.forEach(([c, r, dx, dz]) => {
        if (c < 0 || r < 0 || c >= COLS || r >= ROWS - 1 || bridge.zoneAt(c, r) !== 'yard' || onPathTile(c, r) || (occGrid && occGrid[c][r])) return;
        if (doors.some(d => Math.abs(d.out[0] - c) + Math.abs(d.out[1] - r) <= 1 && (d.out[0] === c || d.out[1] === r) && Math.abs((dx ? d.out[1] - r : d.out[0] - c)) <= 0)) return;
        const xc = wx(c) + 0.5, zc = wz(r) + 0.5;
        for (let i = 0; i < 4 && nl < 900; i++) {
          const along = -0.38 + i * 0.25 + (rand() - .5) * 0.08, off = 0.28 + (rand() - .5) * 0.12, x = xc + (dx ? dx * off : along), z = zc + (dz ? dz * off : along), sc = 0.8 + rand() * 0.55;
          leaf.setMatrixAt(nl++, M.compose(V3(x, 0.03, z), Q.setFromAxisAngle(V3(0, 1, 0), rand() * 6), V3(sc, sc * 0.75, sc)));
          for (let k = 0; k < 2 && nf < 900; k++) { if (rand() < 0.25) continue; fl.setMatrixAt(nf, M.makeTranslation(x + (rand() - .5) * 0.11 * sc, 0.075 + rand() * 0.04, z + (rand() - .5) * 0.11 * sc)); fl.setColorAt(nf++, col.setHex(FC[Math.floor(rand() * FC.length)])); }
        }
      });
    });
    leaf.count = nl; fl.count = nf; leaf.visible = nl > 0; fl.visible = nf > 0;
    leaf.instanceMatrix.needsUpdate = fl.instanceMatrix.needsUpdate = true; if (fl.instanceColor) fl.instanceColor.needsUpdate = true;
    leaf.computeBoundingSphere(); fl.computeBoundingSphere();
  }

  function showGhost(type, c, r, ok, rot = 0) {
    if (!scene) return;
    const key = `${type}:${c}:${r}:${ok}:${rot}`;
    if (key === ghostKey) return;
    ghostKey = key;
    clearGhost(true);
    const f = bridge.fpr(type, rot);
    const g = new T.Group();
    const base = new T.Mesh(new T.PlaneGeometry(f.w - 0.06, f.h - 0.06), new T.MeshBasicMaterial({ color: ok ? 0x58cc02 : 0xff4b4b, map: tileMarkTex(), transparent: true, opacity: 0.75, depthWrite: false }));
    base.rotation.x = -Math.PI / 2; base.position.y = 0.03; g.add(base);
    if (ok) {
      const model = buildModel({ type, uid: -1, c, r });
      const gm = new T.MeshStandardMaterial({ color: 0xa6ff75, transparent: true, opacity: 0.6, depthWrite: false, roughness: 0.5, emissive: 0x3a8a10, emissiveIntensity: 0.4 });
      const drop = [];
      model.traverse(me => { if (me.userData.blob || me.isSprite) drop.push(me); else if (me.isMesh) { me.material = gm; me.castShadow = false; } });
      drop.forEach(me => me.parent.remove(me));
      model.userData.ticks = [];
      model.rotation.y = -rot * Math.PI / 2;
      g.add(model);
      g.userData.bob = true;
    }
    g.position.set(wx(c) + f.w / 2, floorY(c, r), wz(r) + f.h / 2);
    scene.add(g);
    ghost = g;
  }
  function clearGhost(keepKey) { if (ghost) { scene.remove(ghost); disposeTree(ghost); ghost = null; } if (!keepKey) ghostKey = ''; }

  // ------------------------------------------------------------------ folk (arbejdere og gæster)
  function personModel(style) {
    const g = new T.Group(), body = new T.Group(); g.add(body);
    const shirt = std('p' + style.shirt, { color: style.shirt, roughness: 0.75 });
    const pants = std('p' + style.pants, { color: style.pants, roughness: 0.75 });
    const leg = x => { const L = new T.Group(); L.position.set(x, 0.2, 0); L.add(cyl(0.042, 0.038, 0.17, pants, 0, -0.085, 0, 10)); L.add(box(0.075, 0.045, 0.12, m.dark(), 0, -0.18, 0.02)); body.add(L); return L; };
    const legL = leg(-0.055), legR = leg(0.055);
    const torso = mesh(new T.CapsuleGeometry(0.11, 0.1, 6, 14), style.suit ? pants : shirt, 0, 0.34, 0); torso.scale.set(1, 1, 0.85); body.add(torso);
    if (style.bib) { body.add(box(0.14, 0.12, 0.03, pants, 0, 0.35, 0.085)); body.add(box(0.2, 0.08, 0.2, pants, 0, 0.255, 0)); [-0.05, 0.05].forEach(x => body.add(sph(0.012, m.brass(), x, 0.4, 0.1, 6, 4))); }
    if (style.suit) { body.add(box(0.05, 0.13, 0.02, m.white(), 0, 0.38, 0.092)); body.add(box(0.022, 0.11, 0.02, std('tie', { color: 0xc9a24a, roughness: 0.5 }), 0, 0.37, 0.1)); }
    const arm = s => { const A = new T.Group(); A.position.set(s * 0.135, 0.43, 0); A.add(cyl(0.033, 0.03, 0.16, style.suit ? pants : shirt, 0, -0.08, 0, 8)); A.add(sph(0.036, m.skin(), 0, -0.17, 0, 8, 6)); body.add(A); return A; };
    const armL = arm(-1), armR = arm(1);
    const head = new T.Group(); head.position.y = 0.6; body.add(head);
    head.add(sph(0.14, m.skin(), 0, 0, 0, 18, 14));
    [-0.048, 0.048].forEach(x => head.add(sph(0.019, m.black(), x, 0.01, 0.128, 8, 6)));
    head.add(sph(0.024, std('nose', { color: 0xeaa982, roughness: 0.7 }, { ao: false }), 0, -0.025, 0.138, 8, 6));
    [-0.08, 0.08].forEach(x => { const ch = sph(0.025, std('cheek', { color: 0xff9f9f, roughness: 0.8, transparent: true, opacity: 0.6 }, { ao: false }), x, -0.035, 0.112, 8, 6); ch.scale.z = 0.4; head.add(ch); });
    const hat = std('hat' + style.hat, { color: style.hat, roughness: 0.7 });
    if (style.suit) { head.add(cyl(0.2, 0.2, 0.02, hat, 0, 0.09, 0, 20)); head.add(cyl(0.11, 0.12, 0.12, hat, 0, 0.16, 0, 18)); head.add(cyl(0.121, 0.121, 0.025, std('tie', {}), 0, 0.115, 0, 18)); }
    else { const cap = mesh(new T.SphereGeometry(0.145, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), hat, 0, 0.03, 0); head.add(cap); const brim = box(0.2, 0.02, 0.12, hat, 0, 0.04, 0.13); head.add(brim); }
    g.traverse(me => { if (me.isMesh) { me.castShadow = true; } });
    [legL, legR, armL, armR, head].forEach(o => { o.userData.keep = true; mergeStatic(o); });
    mergeStatic(body);
    shadowBySize(g, 0.12);
    g.add(blob(0.38, 0.38, 0.015));
    g.scale.setScalar(1.18);
    g.userData = { body, legL, legR, armL, armR, head, phase: 0 };
    return g;
  }
  // 2.2 (ejeren: en gæst stod inde i langbordet): figurer, der står på et felt, et møbel nu optager, eller hvis vej går gennem et, flyttes
  // til nærmeste ledige felt i samme bygning, og guidens huskede plads glemmes
  function unstick() {
    const blocked = (c, r) => !occGrid[c] || occGrid[c][r] === undefined || occGrid[c][r];
    people.forEach(p => {
      if (p.gs && blocked(p.gs.c, p.gs.r)) p.gs = null;
      if (p.path.length && p.path.some(([c, r]) => blocked(c, r))) { p.path = []; p.tasteNext = false; p.seatNext = null; p.wait = 0; p.g.position.x = wx(p.c) + 0.5; p.g.position.z = wz(p.r) + 0.5; }
      if (!blocked(p.c, p.r)) return;
      const z = bridge.zoneAt(p.c, p.r); let best = null;
      freeTiles((c, r, zz) => zz === z).forEach(([c, r]) => { const d = Math.abs(c - p.c) + Math.abs(r - p.r); if (!best || d < best.d) best = { c, r, d }; });
      if (!best) return;
      p.c = best.c; p.r = best.r; p.path = []; p.wait = 0; p.taste = null; p.seat = null; p.post = null; if (p.glass) p.glass.visible = false;
      p.g.position.set(wx(p.c) + 0.5, floorY(p.c, p.r), wz(p.r) + 0.5);
    });
  }
  function buildOcc() {
    occGrid = [];
    for (let c = 0; c < COLS; c++) { occGrid[c] = []; for (let r = 0; r < ROWS; r++) occGrid[c][r] = false; }
    bridge.TREES.forEach(([c, r]) => { if (occGrid[c]) occGrid[c][r] = true; });
    bridge.objs().forEach(o => { const f = bridge.fpo(o); for (let i = 0; i < f.w; i++) for (let j = 0; j < f.h; j++) if (occGrid[o.c + i]) occGrid[o.c + i][o.r + j] = true; });
    if (MK.spot && occGrid[MK.spot.c]) occGrid[MK.spot.c][MK.spot.r] = true;   // F22-MARK3D: marketingkontoret
    unstick();
    const built = bridge.SECTIONS.filter(s => bridge.zoneInfo(s.id).built).map(s => s.id);
    const visitors = built.includes('butikhus') ? (bridge.visitorN ? bridge.visitorN() : 2) : 0;
    // Dine medarbejdere går rundt i den bygning, de arbejder i. Gæsterne går fra porten til smagehuset, butikken og ud igen.
    const staff = bridge.staff ? bridge.staff().filter(st => built.includes(st.zone)) : [];
    const guideWanted = visitors > 0 && bridge.objs().some(o => TASTE_AT.includes(o.type) && bridge.zoneAt(o.c, o.r) === 'smagehus');   // F7b: guide i smagerummet
    staff.forEach(st => { const p = people.find(q => q.staffId === st.id); if (p && p.zone !== st.zone) { p.zone = st.zone; p.path = []; p.wait = 0; p.face = null; p.fetch = null; setCarry(p, ''); if (p.post) { p.post = null; p.g.position.x = wx(p.c) + 0.5; p.g.position.z = wz(p.r) + 0.5; } } });   // F22-LIV: ny arbejdsplads: figuren går derhen (forsvinder ikke)
    for (let i = people.length - 1; i >= 0; i--) { const p = people[i]; if (!p.visitor && !(p.guide && guideWanted) && !staff.some(st => st.id === p.staffId && st.zone === p.zone)) { groups.people.remove(p.g); people.splice(i, 1); } }
    staff.forEach(st => { if (!people.some(p => p.staffId === st.id)) spawnPerson(false, st); });
    if (guideWanted && !people.some(p => p.guide)) { spawnPerson(false); const gp = people[people.length - 1]; gp.guide = true; gp.zone = 'smagehus'; gp.working = false; }
    while (people.filter(p => p.visitor && !p.holdP && !p.wish && !p.bar).length < visitors) spawnPerson(true);
    while (people.filter(p => p.visitor && !p.holdP && !p.wish && !p.bar).length > visitors) { const i = people.findIndex(p => p.visitor && !p.holdP && !p.wish && !p.bar); groups.people.remove(people[i].g); people.splice(i, 1); }
  }
  const CAPS = [0xd9463b, 0x3f78c0, 0xf6c630, 0x58a832, 0x8e5cf7];
  const CHARS = { worker: ['mini/character-male-a', 'mini/character-female-a'], visitor: ['mini/character-male-d', 'mini/character-female-c'] };
  function kPerson(visitor, i, keyOverride) {
    const key = keyOverride || CHARS[visitor ? 'visitor' : 'worker'][i % 2];
    const w = kModel(key, { h: 0.92 }); if (!w) return null;
    const mixer = new T.AnimationMixer(w.userData.inner), acts = {};
    ['idle', 'walk', 'interact-right', 'emote-yes', 'pick-up', 'holding-both', 'sit'].forEach(n => { const c = w.userData.anims.find(a => a.name === n); if (c) acts[n] = mixer.clipAction(c); });
    if (acts.walk) acts.walk.timeScale = visitor ? 0.8 : 1.1;
    w.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    w.add(blob(0.4, 0.4, 0.015));
    const hb = w.userData.anims.find(a => a.name === 'holding-both'), holdQ = {};
    if (hb) ['arm-left', 'arm-right'].forEach(nm => { const tr = hb.tracks.find(t => t.name === nm + '.quaternion'); if (tr) holdQ[nm] = new T.Quaternion().fromArray(tr.values, 0); });
    Object.assign(w.userData, { mixer, acts, cur: null, holdQ, armNodes: { 'arm-left': w.userData.inner.getObjectByName('arm-left'), 'arm-right': w.userData.inner.getObjectByName('arm-right') } });
    kPlay(w.userData, 'idle');
    return w;
  }
  function kPlay(ud, name) {
    if (ud.cur === name || !ud.acts[name]) return;
    const a = ud.acts[name]; a.reset().setEffectiveWeight(1).fadeIn(0.2).play();
    if (ud.cur && ud.acts[ud.cur]) ud.acts[ud.cur].fadeOut(0.2);
    ud.cur = name;
  }
  function spawnPerson(visitor, st) {
    const style = visitor ? { suit: true, pants: 0x1f2a44, shirt: 0xffffff, hat: 0x2b2b33 } : { bib: true, shirt: 0xf6f1e7, pants: 0x3f78c0, hat: CAPS[people.length % CAPS.length] };
    const g = (kReady && kPerson(visitor, people.length)) || personModel(style);
    const p = { g, c: (bridge.GATE || 14) + people.length % 2, r: ROWS - 2, path: [], wait: rand() * 2, visitor, staffId: st ? st.id : null, zone: st ? st.zone : null };
    if (st) { const t0 = freeTiles((c, r, z) => z === st.zone)[0]; if (t0) { p.c = t0[0]; p.r = t0[1]; } }
    g.position.set(wx(p.c) + 0.5, 0, wz(p.r) + 0.5);
    groups.people.add(g);
    people.push(p);
  }
  function freeTiles(filter) {
    const out = [];
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS - 1; r++) if (!occGrid[c][r]) { const z = bridge.zoneAt(c, r); if ((z === 'yard' || (z && bridge.zoneInfo(z).built)) && (!filter || filter(c, r, z))) out.push([c, r, z]); }
    return out;
  }
  function bfs(from, to, allow) {
    const key = (c, r) => c + ',' + r, prev = new Map([[key(from[0], from[1]), null]]), q = [from];
    while (q.length) {
      const [c, r] = q.shift();
      if (c === to[0] && r === to[1]) break;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dr]) => {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS || occGrid[nc][nr] || prev.has(key(nc, nr)) || (allow && !allow(nc, nr))) return;
        prev.set(key(nc, nr), [c, r]); q.push([nc, nr]);
      });
    }
    if (!prev.has(key(to[0], to[1]))) return [];
    const path = []; let cur = to;
    while (cur) { path.unshift(cur); cur = prev.get(key(cur[0], cur[1])); }
    return path.slice(1);
  }
  function walkAnim(ud, moving, sp, t, work) {
    if (ud.mixer) { kPlay(ud, moving ? 'walk' : work ? 'interact-right' : 'idle'); return; }
    if (moving) {
      ud.phase += sp * 11;
      const s = Math.sin(ud.phase);
      ud.legL.rotation.x = s * 0.7; ud.legR.rotation.x = -s * 0.7;
      ud.armL.rotation.x = -s * 0.6; ud.armR.rotation.x = s * 0.6;
      ud.body.position.y = Math.abs(Math.cos(ud.phase)) * 0.03;
      ud.head.rotation.x = 0;
    } else if (work) {
      ud.legL.rotation.x = ud.legR.rotation.x = 0; ud.body.position.y = 0;
      ud.armR.rotation.x = -1.35 + Math.sin(t * 9) * 0.35; ud.armL.rotation.x = -1.0 + Math.cos(t * 9) * 0.25;
      ud.head.rotation.x = 0.15;
    } else {
      ud.legL.rotation.x = ud.legR.rotation.x = 0; ud.body.position.y = Math.sin(t * 2) * 0.004;
      ud.armL.rotation.x = Math.sin(t * 1.5) * 0.06; ud.armR.rotation.x = -Math.sin(t * 1.5) * 0.06; ud.head.rotation.x = 0;
    }
  }
  let cheerUntil = 0, lastPeopleT = 0;
  // Medarbejdere med ting i hænderne (3D-grafikeren 3): mens maskinen arbejder, henter de jævnligt noget ved hallens væg
  // (en sæk malt, en spand eller en kasse flasker), bærer det hen til maskinen og sætter det fra sig. Turene er korte (2-5 felter),
  // så de stadig står ved deres maskine det meste af tiden. Tingene bages (1-3 draw calls) og deles mellem alle (klonede meshes)
  const FETCH = { bryghus: '🌾', destil: '💧', romhal: '🍯', fadlager: '🥃', butikhus: '🍾' }, CARRY = {};
  function carryProp(ch) {
    if (!CARRY[ch]) {
      const g = new T.Group();
      if (['🥃', '🍾'].includes(ch)) {
        g.add(box(0.28, 0.14, 0.2, m.wood(), 0, 0, 0));
        const bm = std('carryBottle', { color: 0x6b3d17, roughness: 0.3, metalness: 0.1 });
        [[-0.08, -0.05], [0, -0.05], [0.08, -0.05], [-0.08, 0.05], [0, 0.05], [0.08, 0.05]].forEach(([x, z]) => g.add(cyl(0.022, 0.022, 0.1, bm, x, 0.1, z, 7)));
      } else if (ch === '🌾') {
        const sack = sph(0.13, std('sackC', { color: 0xe6d3a6, roughness: 1 }), 0, 0, 0, 12, 9); sack.scale.set(1.2, 0.85, 0.8); g.add(sack);
        g.add(cyl(0.03, 0.05, 0.06, std('sackC', {}), 0, 0.12, 0, 8));
      } else {
        g.add(cyl(0.1, 0.085, 0.18, m.steel(), 0, 0, 0, 14)); g.add(torus(0.1, 0.008, m.steelD(), 0, 0.09, 0));
        g.add(cyl(0.092, 0.092, 0.01, std('liquid' + ch, { color: ch === '🍯' ? 0x4a2c14 : 0xf0c27a, roughness: 0.2 }), 0, 0.075, 0, 14));
      }
      g.traverse(o => { if (o.isMesh) o.castShadow = true; });
      mergeStatic(g); shadowBySize(g, 0.1);
      g.traverse(o => { if (o.geometry) o.geometry.userData.shared = true; });
      CARRY[ch] = g;
    }
    return CARRY[ch].clone();
  }
  function setCarry(p, ch) {
    if ((p.carryCh || '') === ch) return;
    p.carryCh = ch;
    if (!p.carryG) { p.carryG = new T.Group(); p.carryG.position.set(0, p.g.userData.mixer ? 0.47 : 0.37, p.g.userData.mixer ? 0.23 : 0.17); p.g.add(p.carryG); }
    p.carryG.clear(); if (ch) p.carryG.add(carryProp(ch)); p.carryG.visible = !!ch;
  }
  function holdArms(ud) {   // armene frem som i "holding-both", også mens figuren går
    if (ud.mixer) Object.entries(ud.holdQ || {}).forEach(([nm, q]) => { const n = ud.armNodes && ud.armNodes[nm]; if (n) n.quaternion.copy(q); });
    else if (ud.armL) { ud.armL.rotation.x = ud.armR.rotation.x = -1.25; }
  }
  function fetchSpot(p) {
    // et frit felt langs hallens væg, 2-5 felter fra medarbejderen. Helst ved en høj bagvæg (hylder og rør), så de bærer tingen
    // hen mod kameraet og ikke skjuler den med kroppen
    const az = Math.PI / 4 + view.rot * Math.PI / 2, sa = Math.sin(az), ca = Math.cos(az);
    const wallDirs = (c, r) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => bridge.zoneAt(c + dc, r + dr) !== p.zone);
    const tiles = freeTiles((c, r, z) => z === p.zone && Math.abs(c - p.c) + Math.abs(r - p.r) >= 2 && Math.abs(c - p.c) + Math.abs(r - p.r) <= 5
      && wallDirs(c, r).length && !people.some(q => q !== p && q.c === c && q.r === r));
    const back = tiles.filter(([c, r]) => wallDirs(c, r).some(([dc, dr]) => dc * sa + dr * ca < -0.1));
    const pool = back.length ? back : tiles, tt = pool[Math.floor(rand() * pool.length)]; if (!tt) return null;
    let fx = 0, fz = 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dr]) => { if (bridge.zoneAt(tt[0] + dc, tt[1] + dr) !== p.zone) { fx += dc; fz += dr; } });
    return { c: tt[0], r: tt[1], face: [wx(tt[0]) + 0.5 + fx, wz(tt[1]) + 0.5 + fz] };
  }
  function cheerAnim(ud, t) { if (ud.mixer) kPlay(ud, 'emote-yes'); else if (ud.armL) { ud.armL.rotation.x = -2.7 + Math.sin(t * 10) * 0.25; ud.armR.rotation.x = -2.7 + Math.cos(t * 10) * 0.25; ud.body.position.y = Math.abs(Math.sin(t * 8)) * 0.05; } }
  // Gæster, der smager (3D-grafikeren 3): i smagehuset går gæsterne hen til baren, disken eller bordene, får et lille
  // smagsglas med rav-farvet sprit, nipper til det et par gange og viser bagefter en lille reaktion (😋, 👍 eller ⭐) over hovedet
  const TASTE_AT = ['d_bar', 'butik', 'shop', 'd_sofa', 'd_bord'], REACT = ['😋', '👍', '⭐', '🤔', '😊', '🎁'];
  let GLASS = null;
  function tasteGlass() {
    if (!GLASS) {
      const g = new T.Group();
      const bowl = sph(0.05, std('tasteAmber', { color: 0xe39a35, roughness: 0.18, metalness: 0.05 }, { ao: false }), 0, 0.07, 0, 10, 8); bowl.scale.set(1, 1.25, 1); g.add(bowl);
      g.add(cyl(0.042, 0.03, 0.03, std('tasteRim', { color: 0xf4fbff, roughness: 0.1 }, { ao: false }), 0, 0.125, 0, 10));
      g.add(cyl(0.01, 0.01, 0.05, std('tasteRim', {}), 0, 0.015, 0, 6)); g.add(cyl(0.035, 0.035, 0.008, std('tasteRim', {}), 0, -0.01, 0, 10));
      g.traverse(o => { if (o.isMesh) o.castShadow = false; });
      mergeStatic(g); g.traverse(o => { if (o.geometry) o.geometry.userData.shared = true; });
      GLASS = g;
    }
    return GLASS.clone();
  }
  /* 2.2 (ejeren 17/11): pladserne i 3D. [x, z, retning, sæde-højde] i møblets egne mål; retning 0 = mod +z.
     Baren (butik) har barstole efter niveau (2/4/6 pladser), borde og stole har deres egne pladser. */
  const SEAT_AT = {
    d_langbord: [-0.9, -0.3, 0.3, 0.9].flatMap(x => [[x, -0.37, 0, 0.16], [x, 0.37, Math.PI, 0.16]]),
    d_bord: [[-0.62, 0, Math.PI / 2, 0.15], [0.62, 0, -Math.PI / 2, 0.15]],
    d_laenestol: [[0, 0.05, 0, 0.13]],
    d_sofa: [[-0.4, 0.02, 0, 0.13], [0.4, 0.02, 0, 0.13]]
  };
  const barSeats = lv => { const s = (lv >= 2 ? [-0.9, -0.3, 0.3, 0.9] : [-0.75, -0.05]).map(x => [x, 0.6, Math.PI, 0.37]); if (lv >= 3) s.push([-1.65, 1.0, Math.PI, 0.1], [-1.25, 1.0, Math.PI, 0.1]); return s; };
  function seatList() {
    const out = [];
    bridge.objs().forEach(o => { if (bridge.zoneAt(o.c, o.r) !== 'smagehus') return; const g = objById.get(o.uid), L = o.type === 'butik' ? barSeats(Math.min(3, o.lv || 1)) : SEAT_AT[o.type]; if (g && L) L.forEach((s, k) => out.push({ o, g, k, s })); });
    return out;
  }
  function tasteSpot(p, lim) {
    const nowN = lim != null ? lim : bridge.tasteNow ? bridge.tasteNow() : 1; if (!nowN) return null;   // intet at skænke: gæsterne går videre til butikken
    const SL = seatList();
    if (SL.length) {
      const taken = people.filter(q => q !== p && (q.seat || q.seatNext)).map(q => { const s = q.seat || q.seatNext; return s.uid + ':' + s.k; });
      if (taken.length >= nowN) return null;   // alle, der kan smage nu, sidder allerede
      const free = SL.filter(x => !taken.includes(x.o.uid + ':' + x.k)); if (!free.length) return null;
      const S0 = free[Math.floor(rand() * free.length)], o = S0.o, f = bridge.fpo(o), g = S0.g;
      g.updateMatrixWorld(true);
      const v = V3(S0.s[0], 0, S0.s[1]).applyMatrix4(g.matrixWorld), yaw = g.rotation.y + S0.s[2];
      const near = freeTiles((c, r, z) => z === 'smagehus' && c >= o.c - 1 && c <= o.c + f.w && r >= o.r - 1 && r <= o.r + f.h && !people.some(q => q !== p && ((q.c === c && q.r === r) || (q.path.length && q.path[q.path.length - 1][0] === c && q.path[q.path.length - 1][1] === r))))
        .sort((a, b) => Math.hypot(wx(a[0]) + 0.5 - v.x, wz(a[1]) + 0.5 - v.z) - Math.hypot(wx(b[0]) + 0.5 - v.x, wz(b[1]) + 0.5 - v.z));
      const tt = near[0]; if (!tt) return null;
      return { c: tt[0], r: tt[1], face: [v.x + Math.sin(yaw) * 2, v.z + Math.cos(yaw) * 2], seat: { uid: o.uid, k: S0.k, x: v.x, z: v.z, y: g.position.y + S0.s[3] } };
    }
    const objs = bridge.objs().filter(o => TASTE_AT.includes(o.type) && bridge.zoneAt(o.c, o.r) === 'smagehus'); if (!objs.length) return null;
    const o = objs[Math.floor(rand() * objs.length)], f = bridge.fpo(o);
    const near = freeTiles((c, r, z) => z === 'smagehus' && (c >= o.c - 1 && c <= o.c + f.w && r >= o.r - 1 && r <= o.r + f.h) && !people.some(q => q !== p && ((q.c === c && q.r === r) || (q.path.length && q.path[q.path.length - 1][0] === c && q.path[q.path.length - 1][1] === r))));
    // helst på kamerasiden af baren, og gæsten vender sig halvt mod kameraet med glasset (ellers skjuler disken eller kroppen det)
    const az = Math.PI / 4 + view.rot * Math.PI / 2, sa = Math.sin(az), ca = Math.cos(az), ox = wx(o.c) + f.w / 2, oz = wz(o.r) + f.h / 2;
    const front = near.filter(([c, r]) => (wx(c) + 0.5 - ox) * sa + (wz(r) + 0.5 - oz) * ca > 0.2);
    const pool = front.length ? front : near, tt = pool[Math.floor(rand() * pool.length)]; if (!tt) return null;
    const a = az + (rand() - 0.5) * 1.2;
    return { c: tt[0], r: tt[1], face: [wx(tt[0]) + 0.5 + Math.sin(a), wz(tt[1]) + 0.5 + Math.cos(a)] };
  }
  const SEAT = { dx: 0.4, dz: 0.02, y: 0.13, gl: 0.12 };
  // Hop op i sofaen og ned igen (0,45 sek. med en lille bue); returnerer 0 (står) til 1 (sidder)
  function seatTick(p, t) {
    const s = p.seat, k = s.up ? 1 - Math.min(1, (t - s.up) / 0.45) : Math.min(1, (t - s.t0) / 0.45), e = k * k * (3 - 2 * k);
    p.g.position.x = s.from[0] + (s.x - s.from[0]) * e; p.g.position.z = s.from[1] + (s.z - s.from[1]) * e;
    p.g.position.y += (s.y - p.g.position.y) * e + Math.sin(Math.PI * k) * 0.1;
    if (s.up && k <= 0) p.seat = null;
    return k;
  }
  // 2.1 trin B: guiden fortæller (taleboble med argumentets ikon)
  function sayIcon(p, t, icon) { const ud = p.g.userData; if (!ud.react) tasteReact(p, t); ud.react.material.map = emojiTex(icon); ud.react.visible = true; ud.reactT = t; }
  function tasteReact(p, t) {
    const ud = p.g.userData;
    if (!ud.react) { ud.react = new T.Sprite(new T.SpriteMaterial({ map: emojiTex('😋'), depthTest: false, transparent: true })); ud.react.renderOrder = 12; ud.react.scale.set(0.32, 0.32, 1); p.g.add(ud.react); }
    ud.react.material.map = emojiTex(REACT[Math.floor(rand() * REACT.length)]); ud.react.visible = true; ud.reactT = t;
  }
  /* 2.2 (ejeren 17/11): en lille boble "🥃 Smagning · n" over smagehuset, når gæster sidder og smager.
     Skjult ved zoom < 0,5 (fase D's samle-bobler); hopper ikke ved reduced motion. */
  let tasteBub = null, tasteBubN = -1;
  function tasteBubTex(n) {
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 112; const x = cv.getContext('2d');
    x.fillStyle = '#fff7e6'; x.strokeStyle = '#b87333'; x.lineWidth = 6;
    x.beginPath(); x.roundRect ? x.roundRect(6, 6, 308, 76, 30) : x.rect(6, 6, 308, 76); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(146, 80); x.lineTo(160, 104); x.lineTo(174, 80); x.closePath(); x.fill(); x.stroke(); x.fillRect(150, 74, 20, 8);
    x.fillStyle = '#4a2c14'; x.font = 'bold 40px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; { const s = `🥃 Smagning · ${n} ${n === 1 ? 'gæst' : 'gæster'}`; let fs = 40; do { x.font = `bold ${fs}px sans-serif`; fs -= 2; } while (x.measureText(s).width > 292 && fs > 18); x.fillText(s, 160, 45); }
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; return tx;
  }
  function tickTasteBub(t) {
    const H = bridge.hold ? bridge.hold() : null, sat = people.filter(p => p.seat && p.taste && (!H || p.holdP === H.id));
    if (!sat.length || view.zoom < 0.5) { if (tasteBub) tasteBub.visible = false; return; }
    if (!tasteBub) { tasteBub = new T.Sprite(new T.SpriteMaterial({ depthTest: false, transparent: true })); tasteBub.renderOrder = 13; groups.people.add(tasteBub); }
    const bn = H ? H.n : sat.length;
    if (tasteBubN !== bn) { tasteBubN = bn; if (tasteBub.material.map) tasteBub.material.map.dispose(); tasteBub.material.map = tasteBubTex(bn); tasteBub.material.needsUpdate = true; }
    let x = 0, z = 0, y = 0; sat.forEach(p => { x += p.seat.x; z += p.seat.z; y = Math.max(y, p.seat.y); });
    const zs = Math.max(1, 1.15 / view.zoom);
    tasteBub.position.set(x / sat.length, y + 1.7 + (reducedMotion() ? 0 : Math.sin(t * 2) * 0.05), z / sat.length);
    tasteBub.scale.set(1.0 * zs, 0.35 * zs, 1); tasteBub.visible = true;
  }
  /* 2.2 smagehus 2 (ejeren 18/11): et hold gæster kommer samlet ind ad døren til smagehuset, sætter sig og bliver, til smagningen er færdig.
     Bagefter går de en tur i butikken og ud til vejen, hvor de forsvinder. Værten går rundt mellem dem og fortæller (🥃/💬). */
  let holdPoll = 0, holdSeen = 0;
  function tickHold(t) {
    if (t < holdPoll || !bridge.hold) return; holdPoll = t + 0.5;
    const H = bridge.hold();
    if (H && H.id !== holdSeen) {
      holdSeen = H.id;
      const d = bridge.holdDoor ? bridge.holdDoor() : null, n = Math.min(8, H.n);
      for (let i = 0; i < n; i++) {
        spawnPerson(true); const p = people[people.length - 1];
        p.holdP = H.id; p.wait = i * 0.45;
        if (d && occGrid[d[0]] && !occGrid[d[0]][d[1]]) { p.c = d[0]; p.r = d[1]; p.g.position.set(wx(p.c) + 0.5, floorY(p.c, p.r), wz(p.r) + 0.5); }
      }
    }
  }
  function holdDecide(p, t) {
    const H = bridge.hold ? bridge.hold() : null;
    if (!p.hst && H && H.id === p.holdP) {   // ind og sæt dig
      p.hst = 1;
      const ts = tasteSpot(p, H.n);
      if (ts) return { target: [ts.c, ts.r], face: ts.face, seat: ts.seat || null, taste: true };
      const tl = freeTiles((c, r, z) => z === 'smagehus' && !people.some(q => q !== p && q.c === c && q.r === r));
      const tt = tl[Math.floor(rand() * tl.length)]; if (tt) return { target: [tt[0], tt[1]], face: null, taste: true };
    }
    if (H && H.id === p.holdP) { p.wait = 1; return null; }   // holdet er ikke færdigt endnu
    p.hst = Math.max(2, (p.hst || 0) + 1);
    const z0 = p.hst === 2 ? 'butikhus' : p.hst === 3 ? 'yard' : null;
    if (!z0) { p.gone = true; return null; }
    const tl = freeTiles((c, r, z) => z === z0 && (z0 !== 'yard' || r >= ROWS - 3)); const tt = tl[Math.floor(rand() * tl.length)];
    if (!tt) { p.gone = true; return null; }
    return { target: [tt[0], tt[1]], face: null, taste: false };
  }
  function hostRoam(p) {
    const sat = people.filter(q => q.holdP && q.taste && q.seat); if (!sat.length) return null;
    const q = sat[(p.roamI = ((p.roamI || 0) + 1 + Math.floor(rand() * 2)) % sat.length)];
    const tl = freeTiles((c, r, z) => z === 'smagehus' && Math.abs(c - q.c) <= 1 && Math.abs(r - q.r) <= 1 && !(c === q.c && r === q.r) && !(c === p.c && r === p.r) && !people.some(o => o !== p && (o.c === c && o.r === r || (o.path.length && o.path[o.path.length - 1][0] === c && o.path[o.path.length - 1][1] === r))));
    const tt = tl[Math.floor(rand() * tl.length)]; if (!tt) return null;
    p.roamTo = [tt[0], tt[1]];
    return { target: [tt[0], tt[1]], face: [q.seat.x, q.seat.z] };
  }
  // ------------------------------------------------------------------ 2.2 J1: gæster med ønsker (fasej.js styrer listen; her går de bare)
  let wishList = [];
  const GATE_T = () => [bridge.GATE || 14, ROWS - 2];
  function tickWish(t) {
    if (!groups.people) return;
    wishList.forEach(w => { if (!people.some(p => p.wish && p.wish.id === w.id)) { spawnPerson(true); const p = people[people.length - 1], [gc, gr] = GATE_T(); p.wish = { id: w.id }; p.c = gc; p.r = gr; p.wait = 0.2; p.g.position.set(wx(gc) + 0.5, 0, wz(gr) + 0.5); } });
    people.forEach(p => { if (p.wish && !p.wish.leave && !wishList.some(w => w.id === p.wish.id)) { p.wish.leave = true; p.wait = p.wish.glad ? 1.2 : 0.3; if (p.path.length > 1) p.path = p.path.slice(0, 1); } });
  }
  function wishDecide(p, t) {
    const W = p.wish, [gc, gr] = GATE_T();
    if (W.leave) { if (W.out || (p.c === gc && p.r === gr)) { p.gone = true; return null; } W.out = true; return [gc, gr]; }
    if (W.spot && W.spot[0] === p.c && W.spot[1] === p.r) { p.wait = 1; const R = bridge.zoneInfo('butikhus'); if (R && R.rect) p.face = [wx(R.rect.c) + R.rect.w / 2, wz(R.rect.r) + R.rect.h / 2]; return null; }
    const taken = people.filter(q => q !== p && q.wish && q.wish.spot).map(q => q.wish.spot.join());
    let tl = freeTiles((c, r, z) => z === 'butikhus'); if (!tl.length) tl = freeTiles((c, r, z) => z === 'yard' && r >= ROWS - 4);
    tl = tl.filter(x => !taken.includes(x[0] + ',' + x[1])).sort((a, b) => Math.hypot(a[0] - gc, a[1] - gr) - Math.hypot(b[0] - gc, b[1] - gr));
    if (!tl.length) { p.wait = 1; return null; }
    W.spot = [tl[0][0], tl[0][1]];
    return W.spot;
  }
  // ------------------------------------------------------------------ 2.2 BAR: gæster i baren (bar.js styrer listen; her går de hen til en ledig barstol,
  // sætter sig, får glasset, når bar.js siger det, nipper til det og går ud ad porten igen)
  let barList = [];
  // Bartenderens vej om bag disken: fra feltet ved siden af, rundt om diskens ende og ind bag den. Siden vælges, hvor der er et frit felt.
  function barPost(o, p, tiles) {
    const [cx, cz] = footCenter(o), th = -(o.rot || 0) * Math.PI / 2, cs = Math.cos(th), sn = Math.sin(th);
    const W = (lx, lz) => [cx + lx * cs + lz * sn, cz - lx * sn + lz * cs];
    const dx = p.g.position.x - cx, dz = p.g.position.z - cz, plx = dx * cs - dz * sn, plz = dx * sn + dz * cs;   // personens lokale stilling
    const free = s => { const [x, z] = W(s * 1.5, 0); return tiles.some(([c, r]) => Math.abs(wx(c) + 0.5 - x) < 0.3 && Math.abs(wz(r) + 0.5 - z) < 0.3); };
    let s = plx >= 0 ? 1 : -1; if (!free(s) && free(-s)) s = -s;
    return { key: `${o.uid}:${o.c}:${o.r}:${o.rot || 0}`, s, end: W(s * 1.5, 0), pts: [W(s * 1.3, plz), W(s * 1.3, BAR_BAG), W(-s * 0.3, BAR_BAG)], face: W(-s * 0.3, 2),
      lift: (x, z) => { const lx = (x - cx) * cs - (z - cz) * sn, lz = (x - cx) * sn + (z - cz) * cs; return lz > 0.05 ? 0 : BAR_TRIN * Math.min(1, Math.max(0, (1.2 - Math.abs(lx)) / 0.2)); } };   // trinnet bag disken
  }
  const BAR_SEAT_Y = 0.37;   // som smagerummets barstole (barSeats)
  function barStolSpot(p) {
    const taken = people.filter(q => q !== p && q.bar && q.bar.stol && !q.bar.leave).map(q => q.bar.stol), objs = bridge.objs();   // 2.2 N10e: en gæst, der er på vej ud, holder ikke længere stolen (ellers ventede den næste ved porten, til nødudvejen satte ham)
    const disk = objs.find(o => o.type === 'bardisk'), df = disk && bridge.fpo(disk), dc = disk ? [wx(disk.c) + df.w / 2, wz(disk.r) + df.h / 2] : null;
    const stools = objs.filter(o => o.type === 'd_barstol' && !taken.includes(o.uid))
      .sort((a, b) => (dc ? Math.hypot(wx(a.c) + 0.5 - dc[0], wz(a.r) + 0.5 - dc[1]) - Math.hypot(wx(b.c) + 0.5 - dc[0], wz(b.r) + 0.5 - dc[1]) : 0));
    for (const o of stools) {
      const g = objById.get(o.uid); if (!g) continue;
      const sx = wx(o.c) + 0.5, sz = wz(o.r) + 0.5;
      // F22-FX8: stolen kan have en disk-hylde (bridge.barLedge); gæsten vender mod den og kommer fra den anden side (også på skrå)
      const L = bridge.barLedge ? bridge.barLedge(o.c, o.r) : null, fc = L && L.k !== 'disk' ? [sx + L.d[0], sz + L.d[1]] : dc || [sx, sz - 1];
      // 2.2 N10d: kun andre bargæster på vej til et felt tæller som optaget (ikke bartenderen, og ikke gæster, der allerede sidder på deres stol)
      const all = freeTiles((c, r, z) => z === 'bar' && Math.max(Math.abs(c - o.c), Math.abs(r - o.r)) === 1 && !(L && c - o.c === L.d[0] && r - o.r === L.d[1]));
      const fri = all.filter(([c, r]) => !people.some(q => q !== p && q.bar && !q.bar.sat && q.bar.spot && q.bar.spot.c === c && q.bar.spot.r === r)), near = fri.length ? fri : all;
      if (!near.length) continue;
      const away = ([c, r]) => Math.hypot(wx(c) + 0.5 - fc[0], wz(r) + 0.5 - fc[1]) - (Math.abs(c - o.c) + Math.abs(r - o.r) === 2 ? 0.6 : 0);   // helst fra siden væk fra disken, lige frem frem for på skrå
      const tt = near.sort((a, b) => away(b) - away(a))[0];
      return { c: tt[0], r: tt[1], uid: o.uid, oc: o.c, or: o.r, face: fc, seat: { uid: o.uid, k: 0, x: sx, z: sz, y: g.position.y + BAR_SEAT_Y } };
    }
    return null;
  }
  function barSit(p, t) { const B = p.bar; if (!B.spot || B.sat) return; p.seat = Object.assign({ t0: t, from: [p.g.position.x, p.g.position.z] }, B.spot.seat); p.face = B.spot.face; B.sat = t; p.wait = 999; }
  function barDecide(p, t) {
    const B = p.bar, [gc, gr] = GATE_T();
    if (B.leave) { if (B.out || (p.c === gc && p.r === gr)) { p.gone = true; return null; } B.out = true; return [gc, gr]; }
    if (B.sat) { p.wait = 999; return null; }
    if (B.spot && B.spot.c === p.c && B.spot.r === p.r) { barSit(p, t); return null; }
    const sp = barStolSpot(p); if (!sp) { p.wait = 1; return null; }
    B.spot = sp; B.stol = sp.uid;
    return sp;
  }
  function tickBar(t) {
    if (!groups.people) return;
    barList.forEach(e => { if (!people.some(p => p.bar && p.bar.id === e.id)) { spawnPerson(true); const p = people[people.length - 1], [gc, gr] = GATE_T(); p.bar = { id: e.id }; p.c = gc; p.r = gr; p.wait = 0.2; p.g.position.set(wx(gc) + 0.5, 0, wz(gr) + 0.5); } });
    people.forEach(p => {
      if (!p.bar) return;
      const e = barList.find(x => x.id === p.bar.id);
      if (!e) {
        if (!p.bar.leave) { p.bar.leave = true; p.barSeatNext = null; if (p.path.length > 1) p.path = p.path.slice(0, 1); if (p.taste) p.wait = 0; else { if (p.seat) p.seat.up = t; p.wait = 0.6; } }
        return;
      }
      // 2.2 N10e: er baren/stolen flyttet, mens gæsten går eller sidder, finder han en ny stol (og sætter sig straks igen, hvis han sad)
      const S = p.bar.spot, so = S && !p.bar.leave && bridge.objs().find(o => o.uid === S.uid);
      if (S && !p.bar.leave && (!so || so.c !== S.oc || so.r !== S.or)) {
        const wasSat = p.bar.sat; p.bar.spot = null; p.bar.stol = null; p.bar.sat = 0; p.seat = null; p.path = []; p.wait = 0;
        if (wasSat) { const sp = barStolSpot(p); if (sp) { p.bar.spot = sp; p.bar.stol = sp.uid; p.c = sp.c; p.r = sp.r; p.g.position.set(wx(sp.c) + 0.5, floorY(sp.c, sp.r), wz(sp.r) + 0.5); barSit(p, t); } }
      }
      if (e.sid && !p.bar.sat && !p.bar.leave) {   // 2.2 N10d: bar.js har sat gæsten ned (fx efter en lang tur), så figuren sætter sig også
        const sp = p.bar.spot || barStolSpot(p);
        if (sp) { p.bar.spot = sp; p.bar.stol = sp.uid; p.path = []; p.c = sp.c; p.r = sp.r; p.g.position.set(wx(sp.c) + 0.5, floorY(sp.c, sp.r), wz(sp.r) + 0.5); barSit(p, t); }
      }
      if (e.glas && p.bar.sat && !p.taste && p.seat && !p.seat.up) { p.taste = { t0: t }; if (!p.glass) { p.glass = tasteGlass(); p.glass.scale.setScalar(1.35); p.g.add(p.glass); } p.glass.visible = true; }
    });
  }
  function wishScreen(x, y, z) { tmpV.set(x, y, z).project(camera); return [(tmpV.x * 0.5 + 0.5) * container.clientWidth, (-tmpV.y * 0.5 + 0.5) * container.clientHeight, tmpV.z]; }
  function tickPeople(t, dt) {
    if (!occGrid) return;
    tickHold(t);
    tickTasteBub(t);
    tickWish(t);   // 2.2 J1
    tickBar(t);   // 2.2 BAR
    for (let i = people.length - 1; i >= 0; i--) if (people[i].gone) { groups.people.remove(people[i].g); people.splice(i, 1); }
    lastPeopleT = t;
    const half = QA.lite && (QA.lv > 0 || view.zoom < 0.9);   // telefon og udzoomet: figurernes skelet-animation opdateres hvert 2. billede, skiftevis (3D-grafikeren 4)
    people.forEach((p, pi) => {
      const ud = p.g.userData;
      if (ud.mixer) { ud.mdt = (ud.mdt || 0) + dt; if (!half || ((QA.pc + pi) & 1)) { ud.mixer.update(ud.mdt); ud.mdt = 0; } }
      if (ud.react && ud.react.visible) { const u = (t - ud.reactT) / 1.6; if (u >= 1) ud.react.visible = false; else { const s = 0.32 * Math.min(1, u * 6) * (1 + Math.sin(Math.min(1, u * 6) * Math.PI) * 0.25); ud.react.scale.set(s, s, 1); ud.react.position.y = 1.15 + u * 0.3; ud.react.material.opacity = Math.min(1, (1 - u) * 4); } }
      if (!p.visitor && cheerUntil > t && !p.path.length) { cheerAnim(ud, t); return; }
      if (!p.path.length) {
        p.wait -= dt;
        p.g.position.y = floorY(p.c, p.r) + (p.post ? p.post.lift(p.g.position.x, p.g.position.z) : 0);
        if (p.post && p.post.i < p.post.pts.length) {   // F22-BARFX: bartenderen går om bag disken (uden for felterne)
          const w = p.post.pts[p.post.i], gx = w[0] - p.g.position.x, gz = w[1] - p.g.position.z, gd = Math.hypot(gx, gz), sp = 1.1 * dt;
          if (gd <= sp) { p.g.position.x = w[0]; p.g.position.z = w[1]; p.post.i++; } else { p.g.position.x += gx / gd * sp; p.g.position.z += gz / gd * sp; p.g.rotation.y = Math.atan2(gx, gz); }
          walkAnim(ud, true, sp, t, false); p.wait = Math.max(p.wait, 0.3); return;
        }
        if (p.face) { let da = Math.atan2(p.face[0] - p.g.position.x, p.face[1] - p.g.position.z) - p.g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); p.g.rotation.y += da * Math.min(1, dt * 8); }
        // én animation pr. billede (ellers genstarter Kenney-klippene hvert billede)
        const picking = p.fetch && (p.fetch.ph === 'pick' || p.fetch.ph === 'drop'), su = p.seat ? seatTick(p, t) : 0;
        if (picking) { if (ud.mixer) kPlay(ud, 'pick-up'); else { ud.armL.rotation.x = ud.armR.rotation.x = -0.9; ud.body.rotation.x = 0.35; } }
        else if (su > 0.55 && ud.mixer && ud.acts.sit) { kPlay(ud, 'sit'); if (p.taste) holdArms(ud); }
        else if (p.taste || p.carryCh) { if (ud.mixer) kPlay(ud, 'holding-both'); else { ud.legL.rotation.x = ud.legR.rotation.x = 0; holdArms(ud); } }
        else walkAnim(ud, false, 0, t, !!p.face && p.working !== false && !p.fetch && !p.visitor);
        if (p.taste) {
          const u = ((t - p.taste.t0) % 2.4) / 2.4, sip = u > 0.55 && u < 0.85 ? Math.sin((u - 0.55) / 0.3 * Math.PI) : 0;   // nipper hvert 2,4 sek.
          p.glass.position.set(0.02, (ud.mixer ? 0.53 : 0.4) + sip * 0.12 - (su > 0.55 ? SEAT.gl : 0), (ud.mixer ? 0.25 : 0.17) - sip * 0.08);
        }
        if (p.wait > 0) return;
        if (ud.body && !ud.mixer) ud.body.rotation.x = 0;
        if (p.taste) { p.taste = null; if (p.glass) p.glass.visible = false; tasteReact(p, t); p.wait = 0.8; if (p.seat) p.seat.up = t; return; }
        if (p.fetch) {
          const F = p.fetch;
          if (F.ph === 'pick') { setCarry(p, F.ch); F.ph = 'back'; p.path = bridge.findPath ? bridge.findPath([p.c, p.r], F.home) : bfs([p.c, p.r], F.home); p.faceNext = null; if (!p.path.length) { F.ph = 'drop'; p.wait = 0.6; } return; }
          if (F.ph === 'drop') { setCarry(p, ''); p.fetch = null; p.nextFetch = t + 9 + rand() * 12; p.face = F.fc; p.wait = 1 + rand(); return; }
          p.fetch = null; setCarry(p, '');
        }
        p.face = null;
        let target;
        if (p.guide && (p._hr = hostRoam(p))) { target = p._hr.target; p.faceNext = p._hr.face; }
        else if (p.guide) {
          const gs = guideSpot(p);
          if (gs) { if (gs.c === p.c && gs.r === p.r) { p.face = gs.face; p.wait = 2; const gi = bridge.guideIcons ? bridge.guideIcons() : []; if (gi.length && rand() < 0.6) sayIcon(p, t, gi[Math.floor(rand() * gi.length)]); return; } target = [gs.c, gs.r]; p.faceNext = gs.face; }
        } else if (p.holdP) {
          const hd = holdDecide(p, t); if (!hd) return;
          target = hd.target; p.faceNext = hd.face; p.tasteNext = hd.taste; p.seatNext = hd.seat || null;
        } else if (p.wish) {   /* 2.2 J1: gæst med et ønske går fra porten ind i butikken og venter; bagefter ud til vejen */
          const wd = wishDecide(p, t); if (!wd) return;
          target = wd; p.faceNext = null; p.tasteNext = false; p.seatNext = null;
        } else if (p.bar) {   /* 2.2 BAR: hen til en ledig barstol; bagefter ud til vejen */
          const bd = barDecide(p, t); if (!bd) return;
          if (Array.isArray(bd)) { target = bd; p.faceNext = null; } else { target = [bd.c, bd.r]; p.faceNext = bd.face; }
          p.tasteNext = false; p.seatNext = null;
        } else if (p.zone === 'smagehus' && (p._hr = hostRoam(p))) { target = p._hr.target; p.faceNext = p._hr.face; p.working = true; }   /* 2.2 smagehus 2: værten går rundt */
        else if (p.visitor) {
          // 2.2 (ejeren): gæsterne går en rute: porten → smagehus (smager) → butik → gården ved vejen (ud) → forfra. Ubyggede stop springes over.
          const ROUTE = ['smagehus', 'butikhus', 'yard'];
          let ts = null, tiles = [];
          for (let k = 0; k < ROUTE.length && !ts && !tiles.length; k++) {
            const z0 = ROUTE[p.stage = (p.stage || 0) % ROUTE.length];
            if (z0 === 'smagehus') ts = tasteSpot(p);
            if (!ts) tiles = freeTiles((c, r, z) => z === z0 && (z0 !== 'yard' || r >= ROWS - 4));
            p.stage++;
          }
          if (ts) { target = [ts.c, ts.r]; p.faceNext = ts.face; p.tasteNext = true; p.seatNext = ts.seat || null; }
          else if (tiles.length) { target = tiles[Math.floor(rand() * tiles.length)]; p.faceNext = null; p.tasteNext = false; p.seatNext = null; }
        } else {
          const tiles = freeTiles(p.zone ? (c, r, z) => z === p.zone : null);
          // Medarbejdere går hen til deres maskine og bliver der, mens de arbejder
          const info = p.staffId != null && bridge.staff ? bridge.staff().find(st => st.id === p.staffId) : null;
          const o = info && info.mkt && MK.spot ? MK.spot.o : info && info.at ? bridge.objs().find(x => x.uid === info.at) : null;   // F22-MARK3D: marketing går til kontoret
          p.working = !!(info && info.working);
          if (o) {
            const f = o.mkt ? { w: 1, h: 1 } : bridge.fpo(o), fc = [wx(o.c) + f.w / 2, wz(o.r) + f.h / 2], bp = o.type === 'bardisk' ? barPost(o, p, tiles) : null;
            const near = tiles.filter(([c, r]) => c >= o.c - 1 && c <= o.c + f.w && r >= o.r - 1 && r <= o.r + f.h)
              .sort(bp ? (a, b) => Math.hypot(wx(a[0]) + 0.5 - bp.end[0], wz(a[1]) + 0.5 - bp.end[1]) - Math.hypot(wx(b[0]) + 0.5 - bp.end[0], wz(b[1]) + 0.5 - bp.end[1])   // F22-BARFX: bartenderen går til feltet ved diskens ende
                : (a, b) => (Math.abs(a[0] - p.c) + Math.abs(a[1] - p.r)) - (Math.abs(b[0] - p.c) + Math.abs(b[1] - p.r)));
            const spot = near.find(([c, r]) => (c === p.c && r === p.r) || !people.some(q => q !== p && q.c === c && q.r === r)) || near[0];
            if (spot && spot[0] === p.c && spot[1] === p.r) {
              if (p.working && !o.mkt && FETCH[p.zone] && lastPeopleT > (p.nextFetch || (p.nextFetch = lastPeopleT + 3 + rand() * 8))) {
                const sp2 = fetchSpot(p), path = sp2 && (bridge.findPath ? bridge.findPath([p.c, p.r], [sp2.c, sp2.r]) : bfs([p.c, p.r], [sp2.c, sp2.r]));
                if (path && path.length && path.length <= 7) { p.fetch = { ph: 'go', ch: FETCH[p.zone], home: [p.c, p.r], fc, sf: sp2.face }; p.path = path; p.faceNext = null; p.wait = 0; return; }
                p.nextFetch = lastPeopleT + 6;
              }
              if (bp) { if (!p.post || p.post.key !== bp.key) p.post = { key: bp.key, pts: bp.pts, lift: bp.lift, i: 0 }; p.face = bp.face; p.wait = 1.5 + rand(); return; }   // F22-BARFX: bag disken, vendt mod gæsterne
              p.face = fc; p.wait = 1.5 + rand(); return;
            }
            if (spot) { target = spot; p.faceNext = fc; }
          }
          const busyObjs = bridge.objs().filter(o => busySet.has(o.uid) && (!p.zone || bridge.zoneAt(o.c, o.r) === p.zone));
          if (!target && busyObjs.length && rand() < 0.7) {
            const o = busyObjs[Math.floor(rand() * busyObjs.length)], f = bridge.fpo(o);
            const near = tiles.filter(([c, r]) => c >= o.c - 1 && c <= o.c + f.w && r >= o.r - 1 && r <= o.r + f.h);
            target = near[Math.floor(rand() * near.length)];
            if (target) p.faceNext = [wx(o.c) + f.w / 2, wz(o.r) + f.h / 2];
          }
          if (!target) { target = tiles[Math.floor(rand() * tiles.length)]; p.faceNext = null; }
        }
        if (!target) return;
        if (p.post) { p.post = null; p.g.position.x = wx(p.c) + 0.5; p.g.position.z = wz(p.r) + 0.5; }   // F22-BARFX: væk fra disken igen
        p.path = bridge.findPath ? bridge.findPath([p.c, p.r], [target[0], target[1]]) : bfs([p.c, p.r], target);
        p.wait = p.faceNext ? 3 + rand() * 3 : 2 + rand() * 4;
        return;
      }
      const [nc, nr] = p.path[0];
      const tx = wx(nc) + 0.5, tz = wz(nr) + 0.5;
      const dx = tx - p.g.position.x, dz = tz - p.g.position.z, d = Math.hypot(dx, dz);
      const sp = (p.bar && !p.bar.sat ? 1.5 : p.visitor ? 0.9 : 1.3) * dt;   // 2.2 N10e: bargæsten går lidt raskere (porten → stol ca. 12-15 sek.)
      if (d <= sp) {
        p.g.position.x = tx; p.g.position.z = tz; p.c = nc; p.r = nr; p.path.shift();
        if (!p.path.length) {
          p.face = p.faceNext || null;
          if (p.tasteNext) { p.tasteNext = false; p.taste = { t0: t }; if (p.seatNext) { p.seat = Object.assign({ t0: t, from: [p.g.position.x, p.g.position.z] }, p.seatNext); p.seatNext = null; } p.wait = p.holdP ? (() => { const H = bridge.hold ? bridge.hold() : null; return H && H.id === p.holdP ? H.left + rand() * 1.5 : 1; })() : p.seat ? 14 + rand() * 8 : 5 + rand() * 4; if (!p.glass) { p.glass = tasteGlass(); p.glass.scale.setScalar(1.35); p.g.add(p.glass); } p.glass.visible = true; }
          if (p.bar && !p.bar.leave && p.bar.spot && p.bar.spot.c === nc && p.bar.spot.r === nr) barSit(p, t);   // 2.2 BAR
          if (p.roamTo && p.roamTo[0] === nc && p.roamTo[1] === nr) { p.roamTo = null; sayIcon(p, t, rand() < 0.5 ? '🥃' : '💬'); p.wait = 2.2 + rand() * 1.8; }
          if (p.fetch) { if (p.fetch.ph === 'go') { p.fetch.ph = 'pick'; p.face = p.fetch.sf; p.wait = 0.75; } else if (p.fetch.ph === 'back') { p.fetch.ph = 'drop'; p.face = p.fetch.fc; p.wait = 0.65; } }
        }
      }
      else { p.g.position.x += dx / d * sp; p.g.position.z += dz / d * sp; p.g.rotation.y = Math.atan2(dx, dz); }
      p.g.position.y = floorY(p.c, p.r);
      walkAnim(ud, true, sp, t, false);
      if (p.carryCh) { holdArms(ud); p.carryG.position.y = (ud.mixer ? 0.47 : 0.37) + Math.abs(Math.sin(t * 9)) * 0.02; }
    });
  }


  // ------------------------------------------------------------------ F7b: smagningsscenen (guide med taleboble) og mønt over gæst
  const SMAG_STD = [{ navn: 'Dagens smagsprøve', note: 'Duft af korn og vanilje, blød afslutning' }, { navn: 'Fra fadet', note: 'Karamel, ristet træ og et strejf af krydderi' }, { navn: 'Husets klassiker', note: 'Rund og sød med en lang, varm eftersmag' }];
  function guideSpot(p) {
    const objs = bridge.objs().filter(o => TASTE_AT.includes(o.type) && bridge.zoneAt(o.c, o.r) === 'smagehus'); if (!objs.length) return null;
    if (p.gs && objs.some(o => o.uid === p.gs.uid) && occGrid[p.gs.c] && !occGrid[p.gs.c][p.gs.r] && bridge.zoneAt(p.gs.c, p.gs.r) === 'smagehus') return p.gs;
    p.gs = null;
    const o = objs.find(x => x.type === 'd_bar') || objs[0], f = bridge.fpo(o);
    const near = freeTiles((c, r, z) => z === 'smagehus' && c >= o.c - 1 && c <= o.c + f.w && r >= o.r - 1 && r <= o.r + f.h && !people.some(q => q !== p && q.c === c && q.r === r));
    const az = Math.PI / 4 + view.rot * Math.PI / 2, sa = Math.sin(az), ca = Math.cos(az), ox = wx(o.c) + f.w / 2, oz = wz(o.r) + f.h / 2;
    near.sort((a, b) => ((wx(b[0]) + 0.5 - ox) * sa + (wz(b[1]) + 0.5 - oz) * ca) - ((wx(a[0]) + 0.5 - ox) * sa + (wz(a[1]) + 0.5 - oz) * ca));
    const tt = near[0]; if (!tt) return null;
    return (p.gs = { uid: o.uid, c: tt[0], r: tt[1], face: [ox, oz] });
  }
  function bubbleTex(navn, note) {
    const cv = document.createElement('canvas'); cv.width = 384; cv.height = 150; const x = cv.getContext('2d');
    x.fillStyle = '#fffaf0'; x.strokeStyle = '#7a4a26'; x.lineWidth = 5;
    x.beginPath(); x.roundRect ? x.roundRect(6, 6, 372, 108, 18) : x.rect(6, 6, 372, 108); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(170, 112); x.lineTo(192, 144); x.lineTo(214, 112); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#fffaf0'; x.fillRect(176, 108, 32, 8);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#3a2410';
    let fs = 30; do { x.font = `bold ${fs}px sans-serif`; fs -= 2; } while (x.measureText(navn).width > 340 && fs > 14);
    x.fillText(navn, 192, 32);
    x.fillStyle = '#6a4a2a'; fs = 22; x.font = `${fs}px sans-serif`;
    const words = note.split(' '), lines = ['']; words.forEach(w => { const l = lines[lines.length - 1]; if (x.measureText(l + ' ' + w).width > 340 && l) lines.push(w); else lines[lines.length - 1] = (l ? l + ' ' : '') + w; });
    lines.slice(0, 2).forEach((l, i) => x.fillText(l + (i === 1 && lines.length > 2 ? '…' : ''), 192, 66 + i * 28));
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return t;
  }
  let smagIdx = 0, coinPoll = 0; const coins = [];
  function tickSmag(t, dt) {
    const gd = people.find(p => p.guide);
    if (gd) {
      const ud = gd.g.userData, tasters = people.some(q => q.visitor && q.taste);
      if (tasters && !(t < (ud.bubEnd || 0))) {
        let list = bridge.smagning ? bridge.smagning() : null; if (!list || !list.length) list = SMAG_STD;
        const e = list[smagIdx++ % list.length];
        if (!ud.bub) { ud.bub = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false })); ud.bub.renderOrder = 14; ud.bub.scale.set(1.5, 0.586, 1); ud.bub.position.y = 1.55; gd.g.add(ud.bub); }
        if (ud.bub.material.map) ud.bub.material.map.dispose();
        ud.bub.material.map = bubbleTex(String(e.navn || 'Smagsprøve').slice(0, 40), String(e.note || '').slice(0, 90)); ud.bub.material.needsUpdate = true;
        ud.bub.visible = true; ud.bubEnd = t + 5.5; gd.wait = Math.max(gd.wait, 0);
      } else if (ud.bub && ud.bub.visible && t >= (ud.bubEnd || 0)) ud.bub.visible = false;
    }
    if (t >= coinPoll) {
      coinPoll = t + 0.4;
      const q = bridge.salg ? bridge.salg() : [];
      q.forEach(kr => {
        const vs = people.filter(p => p.visitor); let x, z, y = 1.3;
        if (vs.length) { const v = vs[Math.floor(rand() * vs.length)]; x = v.g.position.x; z = v.g.position.z; y = v.g.position.y + 1.3; }
        else { const sh = bridge.objs().find(o => o.type === 'shop' || o.type === 'butik'); if (!sh) return; [x, z] = footCenter(sh); }
        const sp = new T.Sprite(new T.SpriteMaterial({ map: tex('coin' + kr, 192, 72, (g, w, h) => { g.fillStyle = '#e9b52c'; g.strokeStyle = '#8a6410'; g.lineWidth = 5; g.beginPath(); g.arc(34, 36, 28, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#8a6410'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 34, 38); g.fillStyle = '#fff3c4'; g.strokeStyle = '#6a4a10'; g.lineWidth = 6; g.font = 'bold 40px sans-serif'; g.textAlign = 'left'; g.strokeText('+' + kr, 72, 38); g.fillText('+' + kr, 72, 38); }), transparent: true, depthTest: false }));
        sp.scale.set(0.9, 0.34, 1); sp.renderOrder = 15; sp.position.set(x, y, z); sp.userData.t0 = t; sp.userData.y0 = y; groups.people.add(sp); coins.push(sp);
      });
    }
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i], u = (t - c.userData.t0) / 1.8;
      if (u >= 1 || coins.length > 10) { groups.people.remove(c); c.material.dispose(); coins.splice(i, 1); continue; }
      c.position.y = c.userData.y0 + u * 0.9; c.material.opacity = Math.min(1, (1 - u) * 3); const k = Math.min(1, u * 8); c.scale.set(0.9 * k, 0.34 * k, 1);
    }
  }

  // ------------------------------------------------------------------ brygmesteren: din figur, der går hen og gør arbejdet
  let hero = null, parkSpot = null;
  // 2.2 (ejeren 18/11): kobberpilen (samme som i panelerne) i stedet for 👇-emoji
  const PTR_D = 'M14 3h12a2 2 0 0 1 2 2v15h7.5a1.5 1.5 0 0 1 1.1 2.5L21.1 39.6a1.5 1.5 0 0 1-2.2 0L3.4 22.5A1.5 1.5 0 0 1 4.5 20H12V5a2 2 0 0 1 2-2z';
  const PTR_SVG = s => `<svg class="kob-ptr3" width="${s}" height="${Math.round(s * 43 / 40)}" viewBox="0 0 40 43" aria-hidden="true"><defs><linearGradient id="kp${s}" x1="0" x2="1"><stop offset="0" stop-color="#ffd6a6"/><stop offset=".45" stop-color="#e08a4a"/><stop offset="1" stop-color="#9c4f1c"/></linearGradient></defs><path d="${PTR_D}" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><path d="${PTR_D}" fill="url(#kp${s})" stroke="#5a2e12" stroke-width="2" stroke-linejoin="round"/><path d="M12 8.5h16M12 14h16" stroke="#7a3d14" stroke-width="1.8" opacity=".55"/><path d="M16.5 6v12M9.5 23.5l8 8.5" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6"/></svg>`;
  const ptrTex = () => tex('kobptr', 128, 128, g => {
    const p = new Path2D(PTR_D), k = 2.7; g.save(); g.translate(64 - 20 * k, 6); g.scale(k, k); g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke(p);
    const gr = g.createLinearGradient(3, 0, 37, 0); gr.addColorStop(0, '#ffd6a6'); gr.addColorStop(0.45, '#e08a4a'); gr.addColorStop(1, '#9c4f1c'); g.fillStyle = gr; g.fill(p);
    g.strokeStyle = '#5a2e12'; g.lineWidth = 2; g.stroke(p);
    g.globalAlpha = 0.55; g.strokeStyle = '#7a3d14'; g.lineWidth = 1.8; g.stroke(new Path2D('M12 8.5h16M12 14h16'));
    g.globalAlpha = 0.6; g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(new Path2D('M16.5 6v12M9.5 23.5l8 8.5')); g.restore();
  });
  const emojiTex = ch => tex('emo' + ch, 128, 128, (g, w, h) => { g.font = '92px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, w / 2, h / 2 + 6); });
  function ensureHero() {
    if (hero || !bridge || !bridge.avatar || !scene) return;
    const look = bridge.heroLook ? bridge.heroLook() : {}, key = HERO_KEYS[look.model] || HERO_KEYS.a;
    const g = (kReady && kPerson(false, 0, key)) || personModel({ bib: true, shirt: look.model === 'b' || look.model === 'd' ? 0xf3c6d6 : 0xf6f1e7, pants: 0x1f2a44, hat: 0xecbd52 });
    g.userData.lookKey = key;
    const star = new T.Sprite(new T.SpriteMaterial({ map: emojiTex('⭐'), depthTest: false, transparent: true })); star.scale.set(0.34, 0.34, 1); star.position.y = 1.22; star.renderOrder = 12; g.add(star);
    const ring = new T.Mesh(new T.RingGeometry(0.24, 0.32, 28), new T.MeshBasicMaterial({ color: 0xffc800, transparent: true, opacity: 0.85, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.025; ring.renderOrder = 3; g.add(ring);
    // Det, han bærer, er en rigtig ting i hænderne: en kasse med flasker, en sæk malt eller en spand
    const carry = new T.Group(); carry.position.set(0, 0.44, 0.2); carry.visible = false; g.add(carry);
    Object.assign(g.userData, { star, carry, carryCh: '' });
    groups.people.add(g);
    hero = g;
  }
  const HERO_KEYS = { a: 'mini/character-male-a', b: 'mini/character-female-a', c: 'mini/character-male-d', d: 'mini/character-female-c' };
  function carryMesh(ch) {
    const g = new T.Group();
    if (['📦', '🍾', '🍺', '🍻', '🥃', '🍸', '🏝️'].includes(ch)) {
      g.add(box(0.28, 0.15, 0.2, m.wood(), 0, 0, 0));
      [[-0.08, -0.05], [0, -0.05], [0.08, -0.05], [-0.08, 0.05], [0, 0.05], [0.08, 0.05]].forEach(([x, z]) => g.add(cyl(0.022, 0.022, 0.09, m.amber(), x, 0.1, z, 8)));
    } else if (['🌾', '🔥'].includes(ch)) {
      const sack = new T.Mesh(new T.SphereGeometry(0.13, 14, 10), std('sackC', { color: 0xe6d3a6, roughness: 1 })); sack.scale.set(1.2, 0.85, 0.8); g.add(sack);
      g.add(cyl(0.03, 0.05, 0.06, std('sackC', {}), 0, 0.12, 0, 8));
    } else {
      g.add(cyl(0.1, 0.085, 0.18, m.steel(), 0, 0, 0, 16)); g.add(torus(0.1, 0.008, m.steelD(), 0, 0.09, 0));
      g.add(cyl(0.092, 0.092, 0.01, std('liquid' + ch, { color: ch === '🍯' ? 0x4a2c14 : 0xf0c27a, roughness: 0.2 }), 0, 0.075, 0, 16));
    }
    return g;
  }
  function tickHero(t, dt) {
    ensureHero(); if (!hero) return;
    const look0 = bridge.heroLook ? bridge.heroLook() : {}, key0 = HERO_KEYS[look0.model] || HERO_KEYS.a;
    if (kReady && hero.userData.lookKey !== key0) { groups.people.remove(hero); disposeTree(hero); hero = null; ensureHero(); if (!hero) return; }
    const a = bridge.avatar(), ud = hero.userData;
    if (ud.mixer) ud.mixer.update(dt);
    const tx = a.x - COLS / 2, tz = a.y - ROWS / 2, dx = tx - hero.position.x, dz = tz - hero.position.z, d = Math.hypot(dx, dz);
    if (d > 3) { hero.position.x = tx; hero.position.z = tz; } else { const k = Math.min(1, dt * 14); hero.position.x += dx * k; hero.position.z += dz * k; }
    hero.position.y = floorY(Math.floor(a.x), Math.floor(a.y));
    if (a.face && (a.face[0] || a.face[1])) { let da = Math.atan2(a.face[0], a.face[1]) - hero.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); hero.rotation.y += da * Math.min(1, dt * 10); }
    if (cheerUntil > t && !a.walking) cheerAnim(ud, t); else walkAnim(ud, a.walking, 2.6 * dt, t, a.working);
    ud.star.position.y = 1.22 + Math.sin(t * 3) * 0.05;
    if (!ud.goalT || t - ud.goalT > 0.5) { ud.goalT = t; const on = !!(bridge.heroGoal && bridge.heroGoal()); if (on && !ud.goal) { ud.goal = new T.Sprite(new T.SpriteMaterial({ map: ptrTex(), depthTest: false, transparent: true })); ud.goal.scale.set(0.5, 0.5, 1); ud.goal.renderOrder = 13; hero.add(ud.goal); } if (ud.goal) ud.goal.visible = on; }
    if (ud.goal && ud.goal.visible) ud.goal.position.y = 1.62 + Math.abs(Math.sin(t * 4)) * 0.12;
    const ch = a.carry || '';
    if (ch !== ud.carryCh) { ud.carryCh = ch; ud.carry.visible = !!ch; ud.carry.clear(); if (ch) ud.carry.add(carryMesh(ch)); }
    if (ch) {
      // Armene frem som i "holding-both", også mens han går, og kassen gynger lidt i takt med skridtene
      if (ud.mixer) { if (!a.walking) kPlay(ud, 'holding-both'); else Object.entries(ud.holdQ || {}).forEach(([nm, q]) => { const n = ud.armNodes && ud.armNodes[nm]; if (n) n.quaternion.copy(q); }); }
      else if (ud.armL) { ud.armL.rotation.x = ud.armR.rotation.x = -1.25; }
      ud.carry.position.y = 0.44 + (a.walking ? Math.abs(Math.sin(t * 9)) * 0.02 : 0);
    }
  }

  // ------------------------------------------------------------------ 2.2 H2: Kobbi bor i verdenen
  // Lille kobberkedel med øjne (som 2D-tegningen). Han står på et frit felt ved det, der har mest brug for dig (bridge.kobbi),
  // hopper i en kort bue, når målet skifter, og vinker med låget hvert 6. sek., når der er noget at gøre. Ca. 275 trekanter.
  let kobbi = null;
  const KB = { key: '', spot: null, rot: -1, poll: -1, hop: null, wave: 0, tgt: null, hit: null };
  const tmpK = new T.Vector3();
  function kobbiModel() {
    const geo = KB.geo || (KB.geo = (() => {
      const s = { body: new T.SphereGeometry(0.2, 9, 6), lid: new T.CylinderGeometry(0.075, 0.1, 0.05, 8), knob: new T.SphereGeometry(0.03, 5, 3), spout: new T.CylinderGeometry(0.025, 0.04, 0.17, 6, 1, true),
        eye: new T.SphereGeometry(0.05, 6, 4), pupil: new T.CircleGeometry(0.025, 6), foot: new T.BoxGeometry(0.08, 0.04, 0.07), hit: new T.BoxGeometry(0.62, 0.72, 0.62) };
      Object.values(s).forEach(x => { x.userData.shared = true; }); return s;
    })());
    const cu = m.copper(), cuD = m.copperD(), white = std('kbEye', { color: 0xffffff, roughness: 0.35 }), dark = std('kbPupil', { color: 0x2b2b2b, roughness: 0.5 });
    const hitM = MAT.kbHit || (MAT.kbHit = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false, visible: false }));   // 2.2 YD: kun trykflade
    const g = new T.Group(), b = new T.Group(); g.add(b);
    const body = mesh(geo.body, cu, 0, 0.2, 0); body.scale.set(1, 0.85, 1); b.add(body);
    const lid = new T.Group(); lid.position.y = 0.36; b.add(lid);
    lid.add(mesh(geo.lid, cuD, 0, 0.02, 0), mesh(geo.knob, cuD, 0, 0.065, 0));
    const sp = mesh(geo.spout, cuD, 0.2, 0.24, 0.03); sp.rotation.z = -1.0; b.add(sp);
    const eyes = [], pups = [];
    [-1, 1].forEach(s => {
      const e = mesh(geo.eye, white, s * 0.075, 0.24, 0.165); e.scale.z = 0.6; b.add(e); eyes.push(e);
      const pu = mesh(geo.pupil, dark, s * 0.075 + 0.008, 0.245, 0.197); pu.castShadow = false; b.add(pu); pups.push(pu);
      b.add(mesh(geo.foot, cuD, s * 0.09, 0.02, 0.02));
    });
    const hit = new T.Mesh(geo.hit, hitM); hit.position.y = 0.36; hit.renderOrder = -1; g.add(hit); KB.hit = hit;
    g.add(blob(0.42, 0.42, 0.015));
    g.scale.setScalar(1.4);
    Object.assign(g.userData, { body: b, lid, lidY: 0.36, kobbi: true, eyes, pups });
    return g;
  }
  function kobbiHit(e) { if (!kobbi || !kobbi.visible || !KB.hit) return false; setNdc(e); return ray.intersectObject(KB.hit, false).length > 0; }
  // Et frit felt ved målet: helst i samme bygning, foran målet set fra kameraet, ikke under en boble og ikke på brygmesterens felt
  function kobbiSpot(tg) {
    if (!occGrid || !occGrid.length || !renderer) return null;
    const ok = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS - 1 && occGrid[c] && occGrid[c][r] === false && (() => { const z = bridge.zoneAt(c, r); return z === 'yard' || (!!z && bridge.zoneInfo(z).built); })();
    if (tg.at && ok(tg.c, tg.r)) return [tg.c, tg.r];
    const z0 = bridge.zoneAt(tg.c, tg.r), a = bridge.avatar ? bridge.avatar() : null, ac = a ? Math.floor(a.x) : -9, ar = a ? Math.floor(a.y) : -9;
    const rc = renderer.domElement.getBoundingClientRect(), bub = [];
    if (overlay) overlay.querySelectorAll('.b3').forEach(el => { if (el.style.display === 'none') return; const q = el.getBoundingClientRect(); if (q.width > 1) bub.push(q); });
    const scr = (x, y, z) => { tmpK.set(x, y, z).project(camera); return [rc.left + (tmpK.x * 0.5 + 0.5) * rc.width, rc.top + (-tmpK.y * 0.5 + 0.5) * rc.height]; };
    camera.getWorldDirection(tmpK); const fl = Math.hypot(tmpK.x, tmpK.z) || 1, fx = -tmpK.x / fl, fz = -tmpK.z / fl, mx = tg.c + tg.w / 2, mz = tg.r + tg.h / 2, useScr = rc.height > 50;   // fx/fz: mod kameraet
    let best = null;
    for (let d = 1; d <= 3; d++) for (let c = tg.c - d; c < tg.c + tg.w + d; c++) for (let r = tg.r - d; r < tg.r + tg.h + d; r++) {
      if (c > tg.c - d && c < tg.c + tg.w + d - 1 && r > tg.r - d && r < tg.r + tg.h + d - 1) continue;   // kun ringen i afstand d
      if (!ok(c, r)) continue;
      const x = wx(c) + 0.5, y = floorY(c, r), z = wz(r) + 0.5, [sx, sy] = scr(x, y, z), ty = scr(x, y + 0.7, z)[1];
      let s = ((c + 0.5 - mx) * fx + (r + 0.5 - mz) * fz) * 100 - d * 160 - (bridge.zoneAt(c, r) !== z0 ? 400 : 0) - (c === ac && r === ar ? 150 : 0);
      if (useScr && bub.some(q => sx + 24 > q.left && sx - 24 < q.right && sy > q.top && ty < q.bottom)) s -= 1000;
      if (!best || s > best.s) best = { s, c, r };
    }
    if (best) return [best.c, best.r];
    let nb = null; freeTiles().forEach(([c, r]) => { const d = Math.abs(c - tg.c) + Math.abs(r - tg.r); if (!nb || d < nb.d) nb = { c, r, d }; });
    return nb ? [nb.c, nb.r] : null;
  }
  // Står Kobbi uden for billedet, viser en lille kobberpil i kanten, hvor han er. Tryk: kameraet glider hen til ham
  function kobbiEdge() {
    if (!overlay || !container) return;
    let el = KB.edge;
    if (!kobbi || !kobbi.visible) { if (el) el.style.display = 'none'; return; }
    if (!el || el.parentNode !== overlay) {
      el = document.createElement('div'); el.className = 'b3 kb-edge'; el.title = 'Kobbi er her: tryk for at se'; el.innerHTML = '<b>➜</b>';
      el.addEventListener('pointerdown', ev => ev.stopPropagation());
      el.addEventListener('click', ev => { ev.stopPropagation(); if (kobbi) camTo({ tx: kobbi.position.x, tz: kobbi.position.z, zoom: Math.max(camGoal ? camGoal.zoom : view.zoom, 0.95) }); });
      overlay.appendChild(el); KB.edge = el;
    }
    const w = container.clientWidth, h = container.clientHeight;
    tmpK.copy(kobbi.position); tmpK.y += 0.35; tmpK.project(camera);
    const x = (tmpK.x * 0.5 + 0.5) * w, y = (-tmpK.y * 0.5 + 0.5) * h, top = Math.min(h * 0.3, 120), bot = Math.max(h * 0.6, h - 96);
    if (x > 10 && x < w - 10 && y > top && y < bot && tmpK.z < 1) { el.style.display = 'none'; return; }
    // F22-FX8 (C6): pilen skubbes ud langs retningen fra skærmens midte til kanten af rammen (før kunne den lande midt på skærmen)
    const cx = w / 2, cy = (top + bot) / 2, bk = tmpK.z > 1 ? -1 : 1, dx = (x - cx) * bk || 0.001, dy = (y - cy) * bk;
    const k = Math.min((dx > 0 ? w - 28 - cx : cx - 28) / Math.abs(dx), dy ? (dy > 0 ? bot - cy : cy - top) / Math.abs(dy) : 1e9);
    const ex = cx + dx * k, ey = cy + dy * k, ang = Math.atan2(dy, dx) * 180 / Math.PI;
    el.style.display = '';
    el.style.transform = `translate(${Math.round(ex - 22)}px, ${Math.round(ey - 22)}px)`;
    const b = el.firstChild; if (b) b.style.transform = `rotate(${Math.round(ang)}deg)`;
  }
  function tickKobbi(t, dt) {
    if (!bridge.kobbi) return;
    if (t - KB.poll > 0.5) {
      KB.poll = t;
      let tg = null; try { tg = bridge.isPlacing() || bridge.isEditing() ? null : bridge.kobbi(); } catch (e) { tg = null; }
      KB.tgt = tg;
      if (tg) {
        if (!kobbi) { kobbi = kobbiModel(); groups.people.add(kobbi); }
        const blocked = KB.spot && !(occGrid && occGrid[KB.spot[0]] && occGrid[KB.spot[0]][KB.spot[1]] === false);
        const av = KB.spot && bridge.avatar ? bridge.avatar() : null, heroOn = !!(av && !av.walking && Math.floor(av.x) === KB.spot[0] && Math.floor(av.y) === KB.spot[1]);   // brygmesteren står og arbejder på hans felt: Kobbi flytter sig
        if (tg.key !== KB.key || view.rot !== KB.rot || blocked || heroOn || !KB.spot) {
          const sp = kobbiSpot(tg);
          KB.key = tg.key; KB.rot = view.rot;
          if (sp && (!KB.spot || sp[0] !== KB.spot[0] || sp[1] !== KB.spot[1])) {
            const to = V3(wx(sp[0]) + 0.5, floorY(sp[0], sp[1]), wz(sp[1]) + 0.5);
            if (!KB.spot || !kobbi.visible || reducedMotion()) { kobbi.position.copy(to); KB.hop = null; }
            else { const d = kobbi.position.distanceTo(to); KB.hop = { from: kobbi.position.clone(), to, t0: t, dur: Math.min(0.9, 0.4 + d * 0.05), h: Math.min(1.1, 0.3 + d * 0.06) }; }
            KB.spot = sp;
          }
        }
      }
      if (kobbi) kobbi.visible = !!tg && !!KB.spot;
    }
    kobbiEdge();
    if (!kobbi || !kobbi.visible) return;
    const ud = kobbi.userData, rm = reducedMotion();
    const sur = !!(KB.tgt && KB.tgt.kind === 'fejl');   // 2.2 H4: rynket næse ved en fejl (smalle, skrå øjne; et tilstandsskift, ingen bevægelse)
    if (ud.sur !== sur && ud.eyes) { ud.sur = sur; ud.eyes.forEach((e, i) => { e.scale.y = sur ? 0.45 : 1; e.rotation.z = sur ? (i ? 0.4 : -0.4) : 0; }); ud.pups.forEach(p => { p.scale.y = sur ? 0.5 : 1; p.position.y = sur ? 0.236 : 0.245; }); }
    if (KB.hop) {
      const h = KB.hop, p = rm ? 1 : Math.min(1, (t - h.t0) / h.dur);
      kobbi.position.lerpVectors(h.from, h.to, p); kobbi.position.y += Math.sin(p * Math.PI) * h.h;
      ud.body.scale.set(1 - Math.sin(p * Math.PI) * 0.05, 1 + Math.sin(p * Math.PI) * 0.1, 1 - Math.sin(p * Math.PI) * 0.05);
      if (p >= 1) { KB.hop = null; ud.body.scale.set(1, 1, 1); }
    }
    // Han kigger mod kameraet, drejet lidt hen mod målet
    const cp = camera.position, px = kobbi.position.x, pz = kobbi.position.z;
    let yaw = Math.atan2(cp.x - px, cp.z - pz);
    if (KB.tgt) { const tx = wx(KB.tgt.c + KB.tgt.w / 2) - px, tz = wz(KB.tgt.r + KB.tgt.h / 2) - pz; if (Math.abs(tx) + Math.abs(tz) > 0.01) { let da = Math.atan2(tx, tz) - yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); yaw += Math.max(-0.6, Math.min(0.6, da)); } }
    if (rm) kobbi.rotation.y = yaw; else { let da = yaw - kobbi.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); kobbi.rotation.y += da * Math.min(1, dt * 6); }
    // Vink med låget hvert 6. sek., når der er noget at gøre (ingen bevægelse ved prefers-reduced-motion)
    if (!rm && KB.tgt && KB.tgt.kind !== 'idle' && !KB.hop && t - KB.wave > 6) KB.wave = t;
    const wp = rm ? 1 : (t - KB.wave) / 0.9;
    if (wp < 1) { ud.lid.rotation.z = Math.sin(wp * Math.PI * 3) * 0.45 * (1 - wp); ud.lid.position.y = ud.lidY + Math.sin(wp * Math.PI) * 0.05; ud.body.position.y = Math.abs(Math.sin(wp * Math.PI * 2)) * 0.04; }
    else { ud.lid.rotation.z = 0; ud.lid.position.y = ud.lidY; ud.body.position.y = rm ? 0 : Math.abs(Math.sin(t * 2)) * 0.012; }
  }

  // 2.2 H4: grønlig damp over en maskine, hvor en batch gik galt (dampens egne partikler med anden farve). Uden bevægelse ved prefers-reduced-motion
  const FEJLD = new Map();
  function tickFejl(t) {
    if (!FEJLD.size) return;
    const rm = reducedMotion(), nu = Date.now();
    FEJLD.forEach((until, uid) => {
      const g = objById.get(uid); if (!g) { if (nu > until) FEJLD.delete(uid); return; }
      let em = g.userData.fejlEm;
      if (!em) { const bb = new T.Box3().setFromObject(g), sc = g.scale.y || 1; em = g.userData.fejlEm = steamEmitter(g, 0, Math.max(0.6, (bb.max.y - g.position.y) / sc - 0.1), 0, 0.9, 0x8fd05a); }
      const on = nu < until; em(rm ? 0.35 : t, on);
      if (!on) FEJLD.delete(uid);
    });
  }
  // ------------------------------------------------------------------ dyr og liv
  function henModel() {
    const g = new T.Group(), b = new T.Group(); g.add(b);
    const white = std('hen', { color: 0xfffaf0, roughness: 0.8 });
    const bd = sph(0.12, white, 0, 0.16, 0, 14, 10); bd.scale.set(0.85, 0.8, 1.1); b.add(bd);
    const tail = cyl(0.001, 0.075, 0.13, white, 0, 0.24, -0.11, 8); tail.rotation.x = -0.7; b.add(tail);
    [-1, 1].forEach(s => { const w = sph(0.07, std('henW', { color: 0xf2eadb, roughness: 0.8 }), s * 0.095, 0.17, -0.01, 10, 8); w.scale.set(0.4, 0.7, 1.1); b.add(w); });
    const head = new T.Group(); head.position.set(0, 0.26, 0.1); b.add(head);
    head.add(sph(0.065, white, 0, 0, 0, 12, 10));
    head.add(sph(0.028, m.red(), 0, 0.065, 0.005, 8, 6), sph(0.022, m.red(), 0, 0.055, -0.03, 8, 6), sph(0.018, m.red(), 0, -0.05, 0.05, 6, 4));
    const beak = cyl(0.001, 0.025, 0.05, m.orange(), 0, -0.005, 0.078, 6); beak.rotation.x = Math.PI / 2; head.add(beak);
    [-0.035, 0.035].forEach(x => head.add(sph(0.012, m.black(), x, 0.015, 0.05, 6, 4)));
    [-0.04, 0.04].forEach(x => b.add(cyl(0.01, 0.01, 0.09, m.orange(), x, 0.045, 0.01, 5)));
    g.add(blob(0.3, 0.3, 0.013));
    g.scale.setScalar(1.1);
    g.traverse(me => { if (me.isMesh && !me.userData.blob) me.castShadow = true; });
    head.userData.keep = true; mergeStatic(head); mergeStatic(b);
    g.userData = { head, b };
    return g;
  }
  function spawnHen() {
    const tiles = freeTiles((c, r, z) => z === 'yard');
    const [c, r] = tiles.length ? tiles[Math.floor(rand() * tiles.length)] : [8, 7];
    const g = henModel(); g.position.set(wx(c) + 0.3 + rand() * 0.4, 0, wz(r) + 0.3 + rand() * 0.4);
    groups.critters.add(g);
    critters.push({ kind: 'hen', g, c, r, target: null, wait: rand() * 3 });
  }
  // Gårdens dyr (3D-grafikeren 2): en dansk-svensk gårdhund, der luntrer rundt og løber hen til brygmesteren, og en kat, der sover i solen
  function dogModel() {
    const g = new T.Group(), b = new T.Group(); g.add(b);
    const W = std('dogW', { color: 0xf7f2e8, roughness: 0.8 }), B = std('dogB', { color: 0x8a5a2e, roughness: 0.8 }), K = m.black();
    const torso = sph(0.13, W, 0, 0.25, 0, 14, 10); torso.scale.set(0.85, 0.8, 1.45); b.add(torso);
    const patch = sph(0.1, B, 0.02, 0.31, -0.05, 12, 8); patch.scale.set(0.95, 0.55, 1.25); b.add(patch);
    const head = new T.Group(); head.position.set(0, 0.36, 0.19); b.add(head);
    head.add(sph(0.095, W, 0, 0, 0, 14, 10));
    head.add(sph(0.07, B, 0.035, 0.035, -0.012, 10, 8));
    const mz = sph(0.055, W, 0, -0.03, 0.08, 10, 8); mz.scale.set(1, 0.8, 1.2); head.add(mz);
    head.add(sph(0.022, K, 0, -0.012, 0.145, 8, 6));
    [-0.04, 0.04].forEach(x => head.add(sph(0.014, K, x, 0.025, 0.086, 6, 4)));
    [-1, 1].forEach(sd => { const e = sph(0.045, B, sd * 0.078, 0.055, -0.01, 8, 6); e.scale.set(0.5, 1.15, 0.9); e.rotation.z = sd * 0.55; head.add(e); });
    const legs = [[-0.06, 0.12], [0.06, 0.12], [-0.06, -0.12], [0.06, -0.12]].map(([x, z]) => { const L = new T.Group(); L.position.set(x, 0.18, z); L.add(cyl(0.026, 0.022, 0.17, W, 0, -0.085, 0, 8)); b.add(L); return L; });
    const tail = new T.Group(); tail.position.set(0, 0.3, -0.19); tail.add(cyl(0.015, 0.022, 0.13, W, 0, 0.06, 0, 6)); tail.rotation.x = -0.6; b.add(tail);
    g.add(blob(0.36, 0.5, 0.013));
    g.traverse(me => { if (me.isMesh && !me.userData.blob) me.castShadow = true; });
    [head, tail, ...legs].forEach(o => { o.userData.keep = true; mergeStatic(o); }); mergeStatic(b);
    g.scale.setScalar(1.3); g.userData = { head, tail, legs, b };
    return g;
  }
  function catModel() {
    const g = new T.Group(), b = new T.Group(); g.add(b);
    const O = std('catO', { color: 0xe39a4a, roughness: 0.85 }), S = std('catS', { color: 0xb8692a, roughness: 0.85 });
    const body = sph(0.12, O, 0, 0.075, 0, 14, 10); body.scale.set(1.15, 0.62, 0.95); b.add(body);
    b.add(sph(0.072, O, 0.1, 0.085, 0.075, 12, 10));
    const mz = sph(0.034, std('catW', { color: 0xfbe9d0, roughness: 0.85 }), 0.15, 0.07, 0.105, 8, 6); b.add(mz);
    [-1, 1].forEach(sd => b.add(cyl(0.001, 0.03, 0.05, O, 0.1 + sd * 0.035, 0.155, 0.065, 4)));
    const tail = new T.Mesh(new T.TorusGeometry(0.12, 0.022, 6, 16, Math.PI * 1.1), O); tail.rotation.set(-Math.PI / 2, 0, 0.5); tail.position.y = 0.03; b.add(tail);
    [-0.06, 0.0, 0.06].forEach(x => { const st = sph(0.05, S, x - 0.02, 0.125, -0.01, 8, 6); st.scale.set(0.32, 0.25, 1.35); b.add(st); });
    g.add(blob(0.38, 0.34, 0.013));
    g.traverse(me => { if (me.isMesh && !me.userData.blob) me.castShadow = true; });
    mergeStatic(b);
    g.scale.setScalar(1.25); g.userData = { b };
    return g;
  }
  const onPathTile = (c, r) => (bridge.PATHS || []).some(p => c >= p.c && c < p.c + p.w && r >= p.r && r < p.r + p.h);
  function catSpot(k) {
    // en fri græsplet op ad en hal (læ og sol), ikke på en sti
    const ok = (c, r) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => { const z = bridge.zoneAt(c + dc, r + dr); return z && z !== 'yard' && bridge.zoneInfo(z).built; });
    const tiles = freeTiles((c, r, z) => z === 'yard' && !onPathTile(c, r) && ok(c, r));
    const tt = tiles.length ? tiles[Math.floor(rand() * tiles.length)] : null; if (!tt) { k.g.visible = false; return; }
    k.c = tt[0]; k.r = tt[1]; k.g.visible = true;
    let ox = 0, oz = 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dr]) => { const z = bridge.zoneAt(k.c + dc, k.r + dr); if (z && z !== 'yard') { ox += dc * 0.22; oz += dr * 0.22; } });
    k.g.position.set(wx(k.c) + 0.5 + ox, 0, wz(k.r) + 0.5 + oz); k.g.rotation.y = rand() * 6.28;
  }
  function spawnPets() {
    const yard = freeTiles((c, r, z) => z === 'yard' && !onPathTile(c, r)); if (!yard.length) return;
    const [c, r] = yard[Math.floor(rand() * yard.length)], dog = dogModel(); dog.position.set(wx(c) + 0.5, 0, wz(r) + 0.5); groups.critters.add(dog);
    critters.push({ kind: 'dog', g: dog, c, r, path: [], wait: 2, happy: false });
    const cat = catModel(); groups.critters.add(cat); const ck = { kind: 'cat', g: cat, c: 0, r: 0, chk: 4 }; critters.push(ck); catSpot(ck);
  }
  function duckModel() {
    const g = new T.Group();
    const bd = sph(0.13, std('duck', { color: 0xf3efe6, roughness: 0.7 }, OUT), 0, 0.05, 0, 14, 10); bd.scale.set(0.8, 0.6, 1.15); g.add(bd);
    g.add(sph(0.075, std('duckH', { color: 0x2f8a4a, roughness: 0.5 }, OUT), 0, 0.17, 0.11, 12, 10));
    const bk = box(0.05, 0.02, 0.08, std('duckB', { color: 0xf5a623, roughness: 0.6 }, OUT), 0, 0.15, 0.2); g.add(bk);
    const tl = cyl(0.001, 0.05, 0.08, std('duck', {}), 0, 0.1, -0.15, 6); tl.rotation.x = -1.1; g.add(tl);
    g.scale.setScalar(1.1);
    return g;
  }
  function butterflyModel(col) {
    const g = new T.Group();
    const mat = new T.MeshBasicMaterial({ color: col, side: T.DoubleSide });
    const wing = s => { const w = new T.Mesh(new T.CircleGeometry(0.07, 10), mat); w.position.x = s * 0.06; w.scale.set(1, 1.3, 1); const piv = new T.Group(); piv.add(w); g.add(piv); return piv; };
    const L = wing(-1), R = wing(1);
    g.add(new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.1, 5), new T.MeshBasicMaterial({ color: 0x2b2b2b })));
    g.children[g.children.length - 1].rotation.x = Math.PI / 2;
    g.userData = { L, R };
    return g;
  }
  function truckModel() {
    const kt = kReady && kModel('car/truck', { l: 1.9 });
    if (kt) {
      const g = new T.Group(); kt.rotation.y = Math.PI / 2; g.add(kt);
      const wheels = []; kt.traverse(o => { if (/^wheel/.test(o.name)) wheels.push(o); });
      g.add(blob(2.0, 1.0, 0.02));
      const sz = kt.userData.size, b = bridge.brand ? bridge.brand() : { name: 'DESTILLERI', logo: '🥃', bg: '#1f2a44', fg: '#e8c77a' }, labels = [];
      [-1, 1].forEach(sd => { const mt = new T.MeshBasicMaterial({ map: brandTex(b) }); const pl = mesh(new T.PlaneGeometry(0.95, 0.24), mt, -0.28, sz.y * 0.62, sd * (sz.x / 2 + 0.012)); pl.rotation.y = sd > 0 ? 0 : Math.PI; pl.castShadow = false; g.add(pl); labels.push(mt); });
      g.userData.wheels = wheels; g.userData.kenney = true; g.userData.labels = labels;
      return g;
    }
    const g = new T.Group();
    g.add(box(1.5, 0.12, 0.62, m.dark(), 0, 0.2, 0));
    const cab = box(0.46, 0.46, 0.6, m.red(), 0.55, 0.49, 0); g.add(cab);
    g.add(box(0.47, 0.18, 0.5, m.win(), 0.56, 0.6, 0));
    g.add(box(0.02, 0.2, 0.44, m.win(), 0.785, 0.6, 0));
    g.add(box(0.95, 0.66, 0.64, m.cream(), -0.22, 0.59, 0));
    [-1, 1].forEach(s => g.add(mesh(new T.PlaneGeometry(0.85, 0.4), new T.MeshBasicMaterial({ map: signTex(['DESTILLERI'], { h: 124, size: 64, top: '#2b3a55', bot: '#1b2233', edge: '#c9a24a', fg: '#f0cf7e' }) }), -0.22, 0.6, s * 0.325)));
    g.children.slice(-2).forEach((me, i) => { me.rotation.y = i ? 0 : Math.PI; });
    g.add(box(0.06, 0.08, 0.5, m.steelD(), 0.8, 0.26, 0));
    [-0.2, 0.2].forEach(z => g.add(sph(0.045, m.bulb(), 0.79, 0.36, z, 8, 6)));
    const wheels = [];
    [[-0.45, -0.3], [-0.45, 0.3], [0.5, -0.3], [0.5, 0.3]].forEach(([x, z]) => { const w = new T.Group(); w.position.set(x, 0.14, z); const tire = cyl(0.14, 0.14, 0.1, m.black(), 0, 0, 0, 16); tire.rotation.x = Math.PI / 2; w.add(tire); const hub = cyl(0.06, 0.06, 0.11, m.steel(), 0, 0, 0, 10); hub.rotation.x = Math.PI / 2; w.add(hub); g.add(w); wheels.push(w); });
    g.traverse(me => { if (me.isMesh) me.castShadow = true; });
    wheels.forEach(w => { w.userData.keep = true; });
    mergeStatic(g);
    g.add(blob(1.8, 0.9, 0.02));
    g.userData.wheels = wheels;
    return g;
  }
  // ------------------------------------------------------------------ lastbiler ved levering, eksport og grossistsalg (3D-grafikeren 3)
  // game.js kalder Scene3D.truck('delivery' | 'export' | 'grossist'). Der er højst én af disse lastbiler på gården ad gangen.
  // Kald tæt efter hinanden lægges i en kort kø med én plads pr. slags (altså højst 3 ture), og flere kald af samme slags
  // bliver til én tur med flere kasser. Turen: ad vejen fra vest, ind ad indkørslen (hovedstien), op til krydset, bak ind på
  // tværstien til en hal-dør (helst destilleriets), kasserne hopper fra døren op på ladet, og lastbilen kører ud mod øst.
  // Køen virker også, mens 3D-visningen er skjult (fx i Salg), så lastbilen kommer, når man vender tilbage.
  const TRK = { q: [], cur: null, models: {}, crates: null, necks: null, puffs: [], m4: new T.Matrix4(), m4b: new T.Matrix4(), q4: new T.Quaternion(), v3: new T.Vector3(), s3: new T.Vector3() };
  const TRK_KINDS = {
    delivery: { crates: 3, max: 6, emoji: '📦', crateCol: null },
    grossist: { crates: 3, max: 6, emoji: '🏷️', crateCol: 0xc99d63, cab: 0x93a197, acc: 0xf1ede2, label: ['🚚 GROSSIST'] },
    export: { crates: 4, max: 8, emoji: '🌍', crateCol: 0xa8743f, box: true, long: true },
    kampagne: { crates: 2, max: 4, emoji: '📣', crateCol: 0xf6c630, cab: 0xd9463b, acc: 0xf6c630, label: ['📣 REKLAME'] }   // F22-MARK3D: kampagnebilen kører ud med plakater
  };
  const trkBrandNow = () => (bridge && bridge.brand && bridge.brand()) || { name: 'DESTILLERI', logo: '🥃', bg: '#1f2a44', fg: '#e8c77a' };
  const trkLabelTex = (K, b) => K.label ? signTex(K.label, { h: 124, size: 60, top: '#f1ede2', bot: '#d3ccb8', edge: '#5d6b61', fg: '#e9efe9' }) : brandTex(b);
  function truckCall(kind) {
    const k = TRK_KINDS[kind] ? kind : 'delivery', now = performance.now();
    TRK.q = TRK.q.filter(e => now - e.t < 180000);                                   // gamle kald (over 3 min.) glemmes
    const c = TRK.cur;
    if (c && c.kind === k && c.state !== 'load' && !c.loaded) { c.n++; return; }   // samme slags på vej ind: flere kasser
    const same = TRK.q.find(e => e.kind === k);
    if (same) { same.n++; same.t = now; return; }
    TRK.q.push({ kind: k, n: 1, t: now });
  }
  // Model: fremad er +x, midten i origo. Chassis og karrosseri bages hver for sig (få draw calls); karrosseriet gynger på fjedrene
  function truckBuild(kind) {
    const K = TRK_KINDS[kind], b = trkBrandNow(), L = K.long ? 2.5 : 1.8, half = L / 2, W = 0.66;
    const g = new T.Group(), chassis = new T.Group(), body = new T.Group(); g.add(chassis, body);
    const cabM = std('trkCab_' + kind, { color: K.cab || b.bg, roughness: 0.42, metalness: 0.12 });
    const accM = std('trkAcc_' + kind, { color: K.acc || b.fg, roughness: 0.38, metalness: 0.35 });
    chassis.add(box(L - 0.14, 0.09, 0.46, m.dark(), 0, 0.2, 0));
    const axles = K.long ? [half - 0.36, -half + 0.66, -half + 0.34] : [half - 0.36, -half + 0.42];
    axles.forEach(x => [-1, 1].forEach(sd => {
      const tire = cyl(0.135, 0.135, 0.11, m.black(), x, 0.135, sd * 0.29, 14); tire.rotation.x = Math.PI / 2; chassis.add(tire);
      const hub = cyl(0.062, 0.062, 0.115, m.steel(), x, 0.135, sd * 0.29, 10); hub.rotation.x = Math.PI / 2; chassis.add(hub);
    }));
    [-1, 1].forEach(sd => chassis.add(box(0.03, 0.07, 0.1, m.red(), -half + 0.04, 0.27, sd * 0.25)));   // baglygter
    // førerhus (cab-over, runde kanter) i brandets farve med en stribe i accentfarven
    const cx = half - 0.27;
    body.add(box(0.52, 0.5, W, cabM, cx, 0.52, 0));
    body.add(box(0.53, 0.06, W + 0.012, accM, cx, 0.33, 0));
    body.add(box(0.025, 0.2, W - 0.14, m.win(), cx + 0.255, 0.62, 0));
    body.add(box(0.3, 0.17, W + 0.014, m.win(), cx - 0.03, 0.63, 0));
    body.add(box(0.05, 0.1, W - 0.08, m.dark(), cx + 0.265, 0.4, 0));
    body.add(box(0.07, 0.07, W + 0.04, m.steel(), cx + 0.27, 0.24, 0));
    [-1, 1].forEach(sd => { body.add(sph(0.038, m.bulb(), cx + 0.262, 0.31, sd * 0.24, 8, 6)); body.add(box(0.03, 0.1, 0.035, m.dark(), cx + 0.17, 0.62, sd * (W / 2 + 0.03))); });
    body.add(cyl(0.024, 0.024, 0.46, m.steelD(), cx - 0.3, 0.63, -W / 2 + 0.05, 8));                // udstødning (røgen kommer herfra)
    body.add(cyl(0.032, 0.026, 0.05, m.dark(), cx - 0.3, 0.88, -W / 2 + 0.05, 8));
    const labelM = new T.MeshBasicMaterial({ map: trkLabelTex(K, b) });
    const rearX = -half + 0.02;
    let doors = null, slots = [];
    if (K.box) {
      // eksport: stor, lys container med brand-skilt på siderne og bagdøre, der åbner, når der læsses
      const bl = L - 0.6, bx = -half + bl / 2 + 0.02, ch = 0.68;
      body.add(box(bl, 0.06, W + 0.04, m.dark(), bx, 0.27, 0));
      [-1, 1].forEach(sd => body.add(box(bl, ch, 0.03, m.cream(), bx, 0.3 + ch / 2, sd * (W / 2 + 0.005))));
      body.add(box(bl + 0.02, 0.05, W + 0.06, cabM, bx, 0.3 + ch + 0.02, 0));
      body.add(box(0.03, ch, W + 0.04, m.cream(), bx + bl / 2 - 0.015, 0.3 + ch / 2, 0));
      [-1, 1].forEach(sd => { const p = plane(bl - 0.24, 0.42, labelM, bx + 0.02, 0.3 + ch / 2 + 0.02, sd * (W / 2 + 0.024)); p.rotation.y = sd > 0 ? 0 : Math.PI; body.add(p); });
      [-1, 1].forEach(sd => body.add(box(bl, 0.035, 0.035, accM, bx, 0.3 + 0.05, sd * (W / 2 + 0.02))));
      doors = [-1, 1].map(sd => {
        const dg = new T.Group(); dg.position.set(bx - bl / 2 + 0.02, 0.3 + ch / 2, sd * (W / 2 + 0.02)); dg.userData.keep = true; dg.userData.sd = sd;
        dg.add(box(0.03, ch - 0.02, W / 2 + 0.01, m.cream(), -0.015, 0, -sd * (W / 4 + 0.005)));
        dg.add(box(0.035, ch - 0.1, 0.02, m.steelD(), -0.03, 0, -sd * (W / 2 - 0.04)));
        body.add(dg); return dg;
      });
      const x0 = bx + bl / 2 - 0.2; for (let i = 0; i < 8; i++) slots.push([x0 - Math.floor(i / 2) * 0.32, 0.3, (i % 2 ? -1 : 1) * 0.14]);
    } else {
      // åbent lad med træsider og brand-skilt; ølkasserne står synligt på ladet (som en gammel dansk bryggeri-lastbil)
      const bl = L - 0.6, bx = -half + bl / 2 + 0.02;
      body.add(box(bl, 0.06, W, m.woodD(), bx, 0.29, 0));
      [-1, 1].forEach(sd => body.add(box(bl, 0.22, 0.04, m.wood(), bx, 0.43, sd * (W / 2 - 0.02))));
      body.add(box(0.04, 0.32, W, cabM, bx + bl / 2 - 0.02, 0.47, 0));
      body.add(box(0.04, 0.22, W, m.wood(), bx - bl / 2 + 0.02, 0.43, 0));
      [-1, 1].forEach(sd => { const p = plane(bl - 0.14, 0.2, labelM, bx, 0.43, sd * (W / 2 + 0.003)); p.rotation.y = sd > 0 ? 0 : Math.PI; body.add(p); });
      const x0 = bx + bl / 2 - 0.2; for (let i = 0; i < 6; i++) slots.push([x0 - Math.floor(i / 2) * 0.33, 0.32, (i % 2 ? -1 : 1) * 0.135]);
    }
    g.traverse(me => { if (me.isMesh) me.castShadow = true; });
    if (doors) doors.forEach(dg => mergeStatic(dg));
    mergeStatic(chassis); mergeStatic(body);
    shadowBySize(g, 0.12);
    g.add(blob(L + 0.35, 0.95, 0.018));
    // blink (bak og læsning) og en lille boble med varens emoji over lastbilen
    const haz = [-1, 1].map(sd => { const s = glowSprite(0xffa020, 0.34, 0.9); s.position.set(rearX, 0.3, sd * 0.27); s.visible = false; body.add(s); return s; });
    const bub = new T.Sprite(new T.SpriteMaterial({ map: emojiTex(K.emoji), depthTest: false, transparent: true })); bub.scale.set(0.5, 0.5, 1); bub.renderOrder = 12; bub.visible = false; g.add(bub);
    g.visible = false; groups.critters.add(g);
    Object.assign(g.userData, { body, doors, slots, haz, bub, labelM, half, L, exhaust: [cx - 0.3, 0.92, -W / 2 + 0.05], rearX });
    return g;
  }
  function trkBrand() {   // brandet er ændret: nye farver og skilte
    const b = trkBrandNow();
    Object.keys(TRK.models).forEach(k => { const K = TRK_KINDS[k], g = TRK.models[k]; if (!K.label) { g.userData.labelM.map = brandTex(b); g.userData.labelM.needsUpdate = true; } });
    if (MAT.trkCab_delivery) MAT.trkCab_delivery.color.set(b.bg); if (MAT.trkCab_export) MAT.trkCab_export.color.set(b.bg);
    if (MAT.trkAcc_delivery) MAT.trkAcc_delivery.color.set(b.fg); if (MAT.trkAcc_export) MAT.trkAcc_export.color.set(b.fg);
  }
  // Ruten består af ben (frem eller bak) af linjer og kvartcirkler. Ruten beregnes ved hver tur (haller og døre kan ændre sig)
  const trkL = (a, b, v) => ({ k: 'L', a, b, v, len: Math.hypot(b[0] - a[0], b[1] - a[1]) });
  const trkA = (c, r, a0, a1, v) => ({ k: 'A', c, r, a0, a1, v, len: r * Math.abs(a1 - a0) });
  function trkLeg(dir, prims, after, v) { let s = 0; prims.forEach(p => { p.s0 = s; s += p.len; }); return { dir, prims, after, v, len: s }; }
  function trkEval(leg, d, out) {
    let p = leg.prims[leg.prims.length - 1];
    for (const q of leg.prims) if (d <= q.s0 + q.len) { p = q; break; }
    const u = Math.max(0, Math.min(1, (d - p.s0) / (p.len || 1)));
    if (p.k === 'L') { out.x = p.a[0] + (p.b[0] - p.a[0]) * u; out.z = p.a[1] + (p.b[1] - p.a[1]) * u; out.mx = (p.b[0] - p.a[0]) / (p.len || 1); out.mz = (p.b[1] - p.a[1]) / (p.len || 1); }
    else { const a = p.a0 + (p.a1 - p.a0) * u, sg = Math.sign(p.a1 - p.a0); out.x = p.c[0] + p.r * Math.cos(a); out.z = p.c[1] + p.r * Math.sin(a); out.mx = -Math.sin(a) * sg; out.mz = Math.cos(a) * sg; }
    out.p = p; return out;
  }
  function trkRoute(kind) {
    // Lastbilen bakker ind i indkørslens munding (synlig fra alle kameravinkler; længere inde skjules den af hallernes høje
    // bagvægge) og læsser fra den nærmeste hal-dør ved hovedstien. Ligger dørene langt inde, bakker den længere ind (højst til tværstien)
    const K = TRK_KINDS[kind], half = (K.long ? 2.5 : 1.8) / 2, P = bridge.PATHS || [], roadZ = wz(ROWS - 1) + 0.5, lane = roadZ - 0.1, R2 = 0.9;
    const xs = -COLS / 2 - 6, xe = COLS / 2 + 6;
    const main = P.filter(p => p.h >= 6 && p.w >= 1 && p.r + p.h >= ROWS - 1).sort((a, b) => Math.abs(wx(a.c) + a.w / 2) - Math.abs(wx(b.c) + b.w / 2))[0];
    if (!main) {   // reserve: lastbilen holder på vejen
      const sx = 1.2;
      return { legs: [trkLeg(1, [trkL([xs, lane], [sx, lane], 5.5)], 'load', 5.5), trkLeg(1, [trkL([sx, lane], [xe, lane], 6.5)], 'end', 6.5)], src: V3(sx - half - 0.3, 0.1, lane - 1.3) };
    }
    const jx = wx(main.c) + main.w / 2, z0 = wz(main.r) + 0.5, cross = P.find(q => q !== main && q.h >= 1 && wx(q.c) <= jx - 1 && wx(q.c + q.w) >= jx + 1 && wz(q.r + q.h) <= lane - 3);
    const zMin = cross ? wz(cross.r + cross.h) + 0.3 : Math.max(z0, lane - 9);
    const doors = (bridge.doors ? bridge.doors() : []).filter(d => (d.side === 'E' || d.side === 'W') && d.out[0] >= main.c - 1 && d.out[0] < main.c + main.w + 1)
      .map(d => ({ d, x: wx(d.side === 'E' ? d.in[0] + 1 : d.in[0]) + (d.side === 'E' ? 0.08 : -0.08), z: wz(d.out[1]) + 0.5 }))
      .sort((a, b) => (b.z - a.z) || ((a.d.side === 'E') ? -1 : 1));   // nærmest vejen; ved lige afstand døren på venstre side (lav forvæg i standardvinklen)
    const dz = doors.length ? doors[0].z : lane - 6;
    // normalt kun 0,3 ind (ladet står foran hallernes hjørner og kan ses); ligger døren langt væk (tidligt i spillet), bakker den op til 3,5 længere ind
    let zc = lane - R2 - 0.3; if (zc - half - dz > 4.5) zc = Math.max(zMin + half, lane - R2 - 3.5, dz + 2.1 + half);
    const Lx = Math.max(0.25, lane - R2 - zc);
    const src = doors.length ? V3(doors[0].x, FLOOR + 0.12, doors[0].z) : V3(jx - 1.2, 0.1, zc - half);
    const legs = [
      trkLeg(1, [trkL([xs, lane], [jx + R2, lane], 5.5)], 'pause', 5.5),
      trkLeg(-1, [trkA([jx + R2, lane - R2], R2, Math.PI / 2, Math.PI, 1.2), trkL([jx, lane - R2], [jx, lane - R2 - Lx], 1.1)], 'load', 1.2),
      trkLeg(1, [trkL([jx, lane - R2 - Lx], [jx, lane - R2], 1.6), trkA([jx + R2, lane - R2], R2, Math.PI, Math.PI / 2, 1.8), trkL([jx + R2, lane], [xe, lane], 6.5)], 'end', 6.5)
    ];
    return { legs, src };
  }
  function trkModel(kind) { return TRK.models[kind] || (TRK.models[kind] = truckBuild(kind)); }
  function trkPool() {
    if (TRK.crates) return;
    const cg = new T.BoxGeometry(0.27, 0.13, 0.2); cg.translate(0, 0.065, 0);
    TRK.crates = new T.InstancedMesh(cg, std('trkCrate', { color: 0xffffff, roughness: 0.62 }, { ao: false }), 8);
    const ng = mergeGeos([-0.08, 0, 0.08].flatMap(x => [-0.05, 0.05].map(z => new T.CylinderGeometry(0.021, 0.021, 0.07, 7).translate(x, 0.15, z))));
    TRK.necks = new T.InstancedMesh(ng, std('trkNeck', { color: 0xffffff, roughness: 0.3, metalness: 0.2 }, { ao: false }), 8);
    [TRK.crates, TRK.necks].forEach(im => { for (let i = 0; i < 8; i++) { im.setMatrixAt(i, TRK.m4.identity()); im.setColorAt(i, new T.Color(0xffffff)); } im.count = 0; im.frustumCulled = false; im.castShadow = im === TRK.crates; im.receiveShadow = true; groups.critters.add(im); });
    for (let i = 0; i < 6; i++) { const s = new T.Sprite(new T.SpriteMaterial({ map: puffTex(), color: 0xcfcac2, transparent: true, opacity: 0, depthWrite: false })); s.visible = false; groups.critters.add(s); TRK.puffs.push({ s, t0: -9, x: 0, y: 0, z: 0 }); }
  }
  function trkPuff(t, g, big) {
    if (QA.lv >= 2) return;
    const pf = TRK.puffs.reduce((a, b) => (a.t0 < b.t0 ? a : b));
    const e = g.userData.exhaust; TRK.v3.set(e[0], e[1], e[2]); g.userData.body.localToWorld(TRK.v3);
    Object.assign(pf, { t0: t, x: TRK.v3.x, y: TRK.v3.y, z: TRK.v3.z, big: big ? 1.4 : 1 }); pf.s.visible = true;
  }
  function tickTrucks(t, dt) {
    if (TRK.puffs.length) TRK.puffs.forEach(pf => { const u = (t - pf.t0) / 1.1; if (u >= 1) { pf.s.visible = false; return; } pf.s.position.set(pf.x + u * 0.25, pf.y + u * 0.55, pf.z - u * 0.1); pf.s.scale.setScalar((0.16 + u * 0.42) * pf.big); pf.s.material.opacity = (1 - u) * Math.min(1, u * 6) * 0.7; });
    let c = TRK.cur;
    if (!c) {
      if (!TRK.q.length || !bridge || !occGrid) return;
      const amb = critters.find(k => k.kind === 'truck');
      if (amb && !(amb.state === 'wait' || (amb.state === 'out' && amb.x > 5))) return;   // den forbikørende lastbil skal først væk
      const e = TRK.q.shift(); if (performance.now() - e.t > 180000) return;
      trkPool();
      const route = trkRoute(e.kind), g = trkModel(e.kind);
      c = TRK.cur = { kind: e.kind, n: e.n, route, leg: 0, d: 0, v: 5.5, g, state: 'drive', crates: [], pitch: 0, roll: 0, yaw: null, emitT: t, dipT: -9, pos: {}, loaded: false };
      g.visible = true; g.scale.setScalar(1); g.userData.bub.visible = false; TRK.crates.count = TRK.necks.count = 0;
      if (g.userData.doors) g.userData.doors.forEach(dg => { dg.rotation.y = 0; });
      const W = TRK.wait; TRK.wait = null;   // ventede den i køen, kører den videre derfra
      if (W && W.g === g && route.legs.length === 3) { const L0 = route.legs[0], p0 = L0.prims[0]; route.legs[0] = trkLeg(1, [trkL([W.x, p0.a[1]], p0.b, p0.v)], L0.after, L0.v); c.v = W.v; }
      else if (W) W.g.visible = false;
    }
    const g = c.g, ud = g.userData, K = TRK_KINDS[c.kind];
    let acc = 0;
    if (c.state === 'drive') {
      const L = c.route.legs[c.leg], DEC = 3.0, ACC = 2.6;
      let vt = L.v;
      L.prims.forEach(p => { if (p.s0 + p.len > c.d) vt = Math.min(vt, Math.sqrt(p.v * p.v + 2 * DEC * Math.max(0, p.s0 - c.d))); });
      if (L.after !== 'end') vt = Math.min(vt, Math.sqrt(2 * DEC * Math.max(0, L.len - c.d)) + 0.15);
      const v0 = c.v; c.v += Math.max(-DEC * 1.7 * dt, Math.min(ACC * dt, vt - c.v)); acc = (c.v - v0) / Math.max(dt, 1e-3);
      c.d = Math.min(L.len, c.d + c.v * dt);
      if (c.v > 0.6 && acc > 0.3 && t - c.emitT > 0.45) { c.emitT = t; trkPuff(t, g, false); }
      if (c.d >= L.len - 1e-3) {
        if (L.after === 'pause') { c.state = 'pause'; c.wt = 0.45; c.v = 0; }
        else if (L.after === 'load') { c.state = 'load'; c.lt = 0; c.v = 0; trkLoadStart(c); }
        else { g.visible = false; TRK.crates.count = TRK.necks.count = 0; TRK.cur = null; return; }
      }
    } else if (c.state === 'pause') {
      if ((c.wt -= dt) <= 0) { c.state = 'drive'; c.leg++; c.d = 0; c.v = 0; }
    } else if (c.state === 'load') {
      c.lt += dt;
      if (c.lt > c.lEnd) { c.state = 'drive'; c.leg++; c.d = 0; c.v = 0; c.loaded = true; ud.bub.visible = false; trkPuff(t, g, true); c.emitT = t; }
    }
    // placering og retning (bak: næsen peger modsat bevægelsen)
    const L = c.route.legs[Math.min(c.leg, c.route.legs.length - 1)], P = trkEval(L, c.d, c.pos);
    const hx = P.mx * L.dir, hz = P.mz * L.dir, yaw = Math.atan2(-hz, hx);
    let yr = 0; if (c.yaw !== null) { let dy = yaw - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yr = dy / Math.max(dt, 1e-3); }
    c.yaw = yaw; g.position.set(P.x, 0, P.z); g.rotation.y = yaw;
    // fjedre: næsen løfter sig ved speeder og dykker ved bremse, karrosseriet læner sig ud i sving og gynger, når kasser lander
    const vSigned = c.v * L.dir;
    c.pitch += (Math.max(-0.07, Math.min(0.07, acc * L.dir * 0.022)) - c.pitch) * Math.min(1, dt * 7);
    c.roll += (Math.max(-0.07, Math.min(0.07, yr * vSigned * 0.045)) - c.roll) * Math.min(1, dt * 7);
    const dip = t - c.dipT < 1 ? -0.035 * Math.exp(-(t - c.dipT) * 6) * Math.cos((t - c.dipT) * 17) : 0;
    ud.body.rotation.set(c.roll, 0, c.pitch);
    ud.body.position.y = (c.v > 0.2 ? Math.sin(t * 23) * 0.006 : Math.sin(t * 37) * 0.0025) + dip;
    const blink = (c.state === 'load' || c.state === 'pause' || L.dir < 0) && Math.sin(t * 9) > 0;
    ud.haz.forEach(s => { s.visible = blink; });
    if (c.state === 'load') { const zs = Math.max(1, 1.15 / view.zoom); ud.bub.visible = true; ud.bub.position.set(0, 1.3 + 0.15 * zs + Math.abs(Math.sin(t * 3.5)) * 0.12 * zs, 0); const k = Math.min(1, c.lt / 0.25) * 0.5 * zs; ud.bub.scale.set(k, k, 1); }   // boblen holder sin størrelse på skærmen, også i "Vis alt"
    if (ud.doors) { const open = c.state === 'load' ? Math.min(1, c.lt / 0.4) * Math.min(1, Math.max(0, (c.lEnd - c.lt) / 0.4)) : 0; ud.doors.forEach(dg => { dg.rotation.y = dg.userData.sd * open * 2.5; }); }
    g.updateMatrixWorld(true);
    trkCratesTick(c, t);
  }
  // Kø (3D-grafikeren 4): står næste ordre i kø, mens en lastbil læsser, kører dens lastbil frem og venter på vejen vest for
  // indkørslen med blinklys og motoren i tomgang. Når indkørslen er fri, kører den videre derfra (ingen ekstra draw calls, når der ikke er kø)
  function tickTruckWait(t, dt) {
    const c = TRK.cur, nx = TRK.q[0], W = TRK.wait;
    if (!c) { if (W && (!nx || nx.kind !== W.kind)) { W.g.visible = false; TRK.wait = null; } return; }
    if (!(nx && nx.kind !== c.kind && c.leg >= 1 && c.route.legs.length === 3)) { if (W && W.g !== c.g) { W.g.visible = false; TRK.wait = null; } return; }
    let w = W;
    if (!w || w.kind !== nx.kind) {
      if (w) w.g.visible = false;
      const g = trkModel(nx.kind), p0 = c.route.legs[0].prims[0], half = (TRK_KINDS[nx.kind].long ? 2.5 : 1.8) / 2;
      w = TRK.wait = { kind: nx.kind, g, x: p0.a[0], v: 4.5, stop: p0.b[0] - 0.9 - 2.9 - half, z: p0.a[1] };
      g.visible = true; g.scale.setScalar(1); g.rotation.y = 0; g.userData.bub.visible = false;
      if (g.userData.doors) g.userData.doors.forEach(dg => { dg.rotation.y = 0; });
    }
    const g = w.g, ud = g.userData, rem = w.stop - w.x;
    const vt = rem > 0 ? Math.min(4.5, Math.sqrt(2 * 3.0 * rem) + 0.05) : 0;
    w.v += Math.max(-5 * dt, Math.min(2.6 * dt, vt - w.v));
    if (rem <= 0.003) { w.v = 0; w.x = w.stop; } else w.x = Math.min(w.stop, w.x + Math.max(0, w.v) * dt);
    g.position.set(w.x, 0, w.z);
    ud.body.rotation.set(0, 0, w.v > 0.3 ? 0 : -0.012);
    ud.body.position.y = w.v > 0.2 ? Math.sin(t * 23) * 0.006 : Math.sin(t * 37) * 0.0025;
    const blink = w.v < 0.2 && Math.sin(t * 9 + 1.3) > 0; ud.haz.forEach(s => { s.visible = blink; });
  }
  function trkLoadStart(c) {
    const K = TRK_KINDS[c.kind], ud = c.g.userData, n = Math.min(K.max, K.crates + c.n - 1), b = trkBrandNow();
    const col = new T.Color(K.crateCol || b.bg), ncol = new T.Color(b.fg);
    if (!K.crateCol) { const hsl = {}; col.getHSL(hsl); if (hsl.l < 0.3) col.setHSL(hsl.h, Math.min(0.75, hsl.s * 1.1), 0.34); }   // mørke brandfarver gøres lidt lysere, så kasserne kan ses
    c.crates = [];
    for (let i = 0; i < n; i++) c.crates.push({ t0: 0.3 + i * 0.3, slot: ud.slots[i], jit: (Math.random() - 0.5) * 0.3, spin: (Math.random() - 0.5) * 3, landed: false });
    c.lEnd = 0.3 + n * 0.3 + 0.75 + (K.box ? 0.45 : 0.15);
    for (let i = 0; i < n; i++) { TRK.crates.setColorAt(i, col); TRK.necks.setColorAt(i, ncol); }
    TRK.crates.instanceColor.needsUpdate = true; TRK.necks.instanceColor.needsUpdate = true;
    TRK.crates.count = TRK.necks.count = n;
  }
  function trkCratesTick(c, t) {
    if (!c.crates.length) return;
    const ud = c.g.userData, K = TRK_KINDS[c.kind], body = ud.body, src = c.route.src, M = TRK.m4, Q = TRK.q4, P = TRK.v3, S = TRK.s3;
    const lt = c.state === 'load' ? c.lt : 99;
    c.crates.forEach((cr, i) => {
      const u = (lt - cr.t0) / 0.55;
      if (u < 0) { M.makeScale(0, 0, 0); }
      else if (u >= 1) {
        if (!cr.landed) { cr.landed = true; c.dipT = t; }
        const k = Math.min(1, (u - 1) * 0.55 / 0.18), sq = 1 - Math.sin(k * Math.PI) * 0.18;
        M.compose(P.set(cr.slot[0], cr.slot[1], cr.slot[2]), Q.identity(), S.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)));
        M.premultiply(body.matrixWorld);
      } else {
        // kassen popper frem i døren og hopper i en bue op på ladet (eller ind ad bagdørene på eksportlastbilen)
        const tgt = TRK.v3.set(K.box ? ud.rearX - 0.15 : cr.slot[0], cr.slot[1] + (K.box ? 0.12 : 0), cr.slot[2]); body.localToWorld(tgt);
        const tx = tgt.x, ty = tgt.y, tz = tgt.z, sx = src.x + (Math.abs(src.z - tz) > Math.abs(src.x - tx) ? cr.jit : 0), sz = src.z + (Math.abs(src.z - tz) > Math.abs(src.x - tx) ? 0 : cr.jit);
        const e = u < 0.25 ? 0 : (u - 0.25) / 0.75, h = 0.55 + Math.hypot(tx - sx, tz - sz) * 0.22;
        const pop = Math.min(1, u / 0.22), s0 = pop < 1 ? pop * (1 + Math.sin(pop * Math.PI) * 0.35) : 1;
        P.set(sx + (tx - sx) * e, src.y + (ty - src.y) * e + 4 * h * e * (1 - e), sz + (tz - sz) * e);
        Q.setFromAxisAngle(TRK.s3.set(0, 1, 0), c.yaw + (1 - e) * cr.spin);
        M.compose(P, Q, S.set(s0, s0, s0));
      }
      if (K.box && cr.landed && c.state !== 'load') M.makeScale(0, 0, 0);   // eksport: kasserne står inde i containeren
      TRK.crates.setMatrixAt(i, M);
      if (K.crateCol) M.makeScale(0, 0, 0);   // kun ølkasserne har flaskehalse
      TRK.necks.setMatrixAt(i, M);
    });
    TRK.crates.instanceMatrix.needsUpdate = true; TRK.necks.instanceMatrix.needsUpdate = true;
  }
  function initLife() {
    // ænder i dammen
    const pond = V3(COLS / 2 + 4.5, -0.6, -ROWS / 2 + 3);
    for (let i = 0; i < 3; i++) { const d = duckModel(); groups.critters.add(d); critters.push({ kind: 'duck', g: d, a: i * 2.1, sp: 0.25 + i * 0.07, rx: 1.9 - i * 0.35, rz: 1.1 - i * 0.2, c0: pond }); }
    // sommerfugle
    [0xffd84a, 0xff8fb0, 0xffffff, 0x8fd3ff, 0xffa24a].forEach((col, i) => { const b = butterflyModel(col); groups.critters.add(b); critters.push({ kind: 'fly', g: b, p: V3((rand() - .5) * COLS, 0.6, (rand() - .5) * ROWS), to: null, ph: i }); });
    // fugleflok (3D-grafikeren): én InstancedMesh = ét draw call; vingespidserne flapper via skala-y
    const bgeo = new T.BufferGeometry();
    bgeo.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0.13, 0, 0, -0.07, -0.32, 1, -0.1, 0, 0, 0.13, 0.32, 1, -0.1, 0, 0, -0.07], 3));
    bgeo.computeVertexNormals();
    const birds = new T.InstancedMesh(bgeo, new T.MeshBasicMaterial({ color: 0x3a3634, side: T.DoubleSide }), 7);
    birds.castShadow = true; birds.frustumCulled = false; groups.critters.add(birds);
    critters.push({ kind: 'birds', g: birds, offs: [...Array(7)].map((_, i) => [(i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.6 + (rand() - .5) * 0.2, (rand() - .5) * 0.5, -Math.ceil(i / 2) * 0.55, rand() * 6]), m4: new T.Matrix4(), q: new T.Quaternion(), e: new T.Euler() });
    // lastbil
    const tr = truckModel(); groups.critters.add(tr);
    critters.push({ kind: 'truck', g: tr, state: 'wait', t: 4, x: -COLS / 2 - 18 });
    tr.position.set(-COLS / 2 - 18, 0, wz(ROWS - 1) + 0.4); tr.visible = false;
  }
  function tickLife(t, dt) {
    if (occGrid && !critters.some(k => k.kind === 'dog')) spawnPets();
    critters.forEach(k => {
      if (k.kind === 'hen') {
        const g = k.g, ud = g.userData;
        if (!k.target) {
          k.wait -= dt;
          const peck = Math.max(0, Math.sin(t * 7 + k.c)) > 0.6 ? 0.9 : 0.1;
          ud.head.rotation.x += (peck - ud.head.rotation.x) * Math.min(1, dt * 14);
          ud.head.position.z = 0.1 + ud.head.rotation.x * 0.04;
          if (k.wait <= 0 && occGrid) {
            const tiles = freeTiles((c, r, z) => z === 'yard' && Math.abs(c - k.c) + Math.abs(r - k.r) <= 4);
            const tt = tiles[Math.floor(rand() * tiles.length)];
            if (tt) { k.path = bfs([k.c, k.r], [tt[0], tt[1]], (c, r) => bridge.zoneAt(c, r) === 'yard'); k.target = k.path.length ? true : null; }
            k.wait = 2 + rand() * 4;
          }
          return;
        }
        ud.head.rotation.x *= 0.8;
        const [nc, nr] = k.path[0], tx = wx(nc) + 0.5, tz = wz(nr) + 0.5;
        const dx = tx - g.position.x, dz = tz - g.position.z, d = Math.hypot(dx, dz), sp = 0.7 * dt;
        if (d <= sp) { g.position.x = tx; g.position.z = tz; k.c = nc; k.r = nr; k.path.shift(); if (!k.path.length) k.target = null; }
        else { g.position.x += dx / d * sp; g.position.z += dz / d * sp; g.rotation.y = Math.atan2(dx, dz); }
        ud.b.position.y = Math.abs(Math.sin(t * 16)) * 0.025;
      } else if (k.kind === 'dog') {
        const g = k.g, ud = g.userData;
        if (!k.path.length) {
          k.wait -= dt;
          ud.tail.rotation.z = Math.sin(t * (k.happy ? 15 : 5)) * (k.happy ? 0.7 : 0.4);
          ud.head.rotation.y = k.happy ? Math.sin(t * 2.2) * 0.15 : Math.sin(t * 0.7 + 1) * 0.55;
          ud.legs.forEach(L => { L.rotation.x *= 0.8; }); ud.b.position.y *= 0.8;
          const fo = k.toTruck && TRK.cur ? TRK.cur.g.position : hero && hero.position;
          if (k.happy && fo) { let da = Math.atan2(fo.x - g.position.x, fo.z - g.position.z) - g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); g.rotation.y += da * Math.min(1, dt * 6); }
          if (k.wait <= 0 && occGrid) {
            let tt = null;
            const yardOk = (c, r) => bridge.zoneAt(c, r) === 'yard';
            const tk = TRK.cur && (TRK.cur.state === 'load' || TRK.cur.state === 'pause') ? TRK.cur.g.position : null;   // lastbilen holder: hunden løber hen og hilser
            if (tk && rand() < 0.75) { const hc = Math.floor(tk.x + COLS / 2), hr = Math.floor(tk.z + ROWS / 2); const near = freeTiles((c, r, z) => z === 'yard' && Math.abs(c - hc) + Math.abs(r - hr) <= 3 && Math.abs(c - hc) + Math.abs(r - hr) >= 2); tt = near[Math.floor(rand() * near.length)] || null; k.toTruck = !!tt; }
            else k.toTruck = false;
            if (!tt && hero && rand() < 0.45) { const hc = Math.floor(hero.position.x + COLS / 2), hr = Math.floor(hero.position.z + ROWS / 2); const near = freeTiles((c, r, z) => z === 'yard' && Math.abs(c - hc) + Math.abs(r - hr) <= 2 && (c !== hc || r !== hr)); tt = near[Math.floor(rand() * near.length)] || null; }
            k.happy = !!tt;
            if (!tt) { const tiles = freeTiles((c, r, z) => z === 'yard' && Math.abs(c - k.c) + Math.abs(r - k.r) <= 6); tt = tiles[Math.floor(rand() * tiles.length)]; }
            if (tt) k.path = bfs([k.c, k.r], [tt[0], tt[1]], yardOk);
            k.wait = 2.5 + rand() * 4.5;
          }
        } else {
          const [nc, nr] = k.path[0], tx = wx(nc) + 0.5, tz = wz(nr) + 0.5, dx = tx - g.position.x, dz = tz - g.position.z, d = Math.hypot(dx, dz), sp = (k.happy ? 1.9 : 1.2) * dt;
          if (d <= sp) { g.position.x = tx; g.position.z = tz; k.c = nc; k.r = nr; k.path.shift(); }
          else { g.position.x += dx / d * sp; g.position.z += dz / d * sp; let da = Math.atan2(dx, dz) - g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); g.rotation.y += da * Math.min(1, dt * 12); }
          const ph = t * (k.happy ? 17 : 12); ud.legs.forEach((L, i) => { L.rotation.x = Math.sin(ph + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.65; });
          ud.b.position.y = Math.abs(Math.sin(ph)) * 0.025; ud.tail.rotation.z = Math.sin(t * 10) * 0.35; ud.head.rotation.y *= 0.9;
        }
      } else if (k.kind === 'cat') {
        k.g.userData.b.scale.set(1, 1 + Math.sin(t * 1.7) * 0.045, 1 + Math.sin(t * 1.7) * 0.02);
        if ((k.chk -= dt) <= 0) { k.chk = 3; if (!occGrid || !k.g.visible || occGrid[k.c][k.r] || bridge.zoneAt(k.c, k.r) !== 'yard') catSpot(k); }
      } else if (k.kind === 'duck') {
        k.a += dt * k.sp;
        const x = k.c0.x + Math.cos(k.a) * k.rx * 1.2, z = k.c0.z + Math.sin(k.a) * k.rz;
        k.g.position.set(x, k.c0.y + 0.02 + Math.sin(t * 2 + k.a) * 0.01, z);
        k.g.rotation.y = Math.atan2(-Math.sin(k.a) * k.rx, Math.cos(k.a) * k.rz);
      } else if (k.kind === 'fly') {
        if (!k.to || k.p.distanceTo(k.to) < 0.2) k.to = V3((rand() - .5) * COLS * 0.9, 0.35 + rand() * 0.6, (rand() - .5) * (ROWS - 2));
        const dir = k.to.clone().sub(k.p).normalize();
        k.p.addScaledVector(dir, dt * 0.6);
        k.g.position.set(k.p.x + Math.sin(t * 3 + k.ph) * 0.1, k.p.y + Math.sin(t * 5 + k.ph) * 0.08, k.p.z);
        k.g.rotation.y = Math.atan2(dir.x, dir.z);
        const f = Math.sin(t * 22 + k.ph) * 1.1; k.g.userData.L.rotation.z = f; k.g.userData.R.rotation.z = -f;
      } else if (k.kind === 'birds') {
        const P = 38, u = ((t + 6) % P) / P, A = V3(-COLS / 2 - 12, 4.4, -ROWS / 2 - 8), B = V3(COLS / 2 + 12, 4.4, ROWS / 2 + 8);
        const dir = B.clone().sub(A), head = Math.atan2(dir.x, dir.z), c = A.clone().addScaledVector(dir, u), cs = Math.cos(head), sn = Math.sin(head);
        k.g.visible = u < 0.98;
        k.offs.forEach(([ox, oy, oz, ph], i) => {
          const glide = Math.sin(t * 0.8 + ph) > 0.2 ? 0.35 : 1;
          const flap = Math.sin(t * 10 + ph) * 0.17 * glide + 0.03;
          k.e.set(0, head + Math.sin(t * 0.6 + ph) * 0.15, Math.sin(t * 1.3 + ph) * 0.12); k.q.setFromEuler(k.e);
          k.m4.compose(V3(c.x + ox * cs + oz * sn, c.y + oy + Math.sin(t * 2 + ph) * 0.08, c.z - ox * sn + oz * cs), k.q, V3(1, flap, 1));
          k.g.setMatrixAt(i, k.m4);
        });
        k.g.instanceMatrix.needsUpdate = true;
      } else if (k.kind === 'truck') {
        const g = k.g, stopX = wx((bridge.GATE || 14) + 5), endX = COLS / 2 + 18;
        let v = 0;
        const busyT = !!(TRK.cur || TRK.q.length);   // ordre-lastbilerne har vejen (3D-grafikeren 3)
        if (k.state === 'wait') { k.t -= dt; if (busyT) k.t = Math.max(k.t, 10); if (k.t <= 0) { k.state = 'in'; k.x = -COLS / 2 - 18; g.visible = true; } }
        else if (k.state === 'in' && busyT && k.x < -COLS / 2 - 6) { k.state = 'wait'; k.t = 12; g.visible = false; }
        else if (k.state === 'in') { v = Math.min(3.2, 0.6 + Math.abs(stopX - k.x) * 0.9); k.x += v * dt; if (k.x >= stopX - 0.02) { k.x = stopX; k.state = 'stop'; k.t = 5; } }
        else if (k.state === 'stop') { if (busyT) k.t = Math.min(k.t, 0.25); k.t -= dt; g.position.y = Math.sin(t * 30) * 0.004; if (k.t <= 0) k.state = 'out'; }
        else if (k.state === 'out') { v = Math.min(3.2, 0.4 + Math.abs(k.x - stopX) * 0.8); k.x += v * dt; if (k.x > endX) { k.state = 'wait'; k.t = 22 + rand() * 20; g.visible = false; } }
        g.position.x = k.x;
        g.userData.wheels.forEach(w => { if (g.userData.kenney) w.rotation.x += v * dt / 0.18; else w.rotation.z -= v * dt / 0.14; });
      }
    });
  }

  // ------------------------------------------------------------------ kamera
  function applyCam() {
    if (!container || !camera) return;
    const w = container.clientWidth || 800, h = container.clientHeight || 500, aspect = w / h;
    const vh = 12 / view.zoom;
    camera.left = -vh * aspect / 2; camera.right = vh * aspect / 2; camera.top = vh / 2; camera.bottom = -vh / 2;
    const az = Math.PI / 4 + rotQ * Math.PI / 2, el = 0.68, d = 40;
    camera.position.set(view.tx + d * Math.cos(el) * Math.sin(az), d * Math.sin(el), view.tz + d * Math.cos(el) * Math.cos(az));
    camera.lookAt(view.tx, 0, view.tz);
    camera.updateProjectionMatrix();
    // Skyggekortet følger kameraet og strammes ind, når man zoomer ind (3D-grafikeren): skarpere skygger uden ekstra pris.
    // Midten låses til skyggekortets pixelgitter, så skyggerne ikke flimrer, når man panorerer.
    if (sunL) {
      const sc = sunL.shadow.camera, half = Math.max(7, Math.min(22, 12.5 / view.zoom + 3)), texel = 2 * half / sunL.shadow.mapSize.x;
      const cx = Math.round(view.tx / texel) * texel, cz = Math.round(view.tz / texel) * texel;
      if (sc.right !== half) { sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.updateProjectionMatrix(); }
      sunL.target.position.set(cx, 0, cz); sunL.position.set(cx - 12, 19, cz + 10); sunL.target.updateMatrixWorld();
    }
    // saveCam skriver kun til G().cam3d i hukommelsen (ikke localStorage); under en tween gemmes målet, så en gemning midt i ikke fanger en mellemstilling
    if (bridge) { const g = camGoal; savedCam.tx = g ? g.tx : view.tx; savedCam.tz = g ? g.tz : view.tz; savedCam.zoom = g ? g.zoom : view.zoom; savedCam.rot = view.rot; bridge.saveCam({ ...savedCam }); }
  }
  const savedCam = { tx: 0, tz: 0, zoom: 1, rot: 0 };
  const clampZ = z => Math.max(0.22, Math.min(3.2, z));   // telefon på højkant skal kunne se hele grunden
  // soft: tillad EDGE felter ud over grænsen (under træk og knib; trækkes tilbage ved slip)
  function clampView(soft) {
    view.zoom = clampZ(view.zoom);
    const ex = soft ? EDGE : 0;
    view.tx = Math.max(-COLS / 2 - 2 - ex, Math.min(COLS / 2 + 2 + ex, view.tx));
    view.tz = Math.max(-ROWS / 2 - 2 - ex, Math.min(ROWS / 2 + 2 + ex, view.tz));
  }
  const limX = () => COLS / 2 + 2, limZ = () => ROWS / 2 + 2;
  const outside = () => Math.abs(view.tx) > limX() + 1e-4 || Math.abs(view.tz) > limZ() + 1e-4;
  // gummibånd: rå position ud over grænsen -> højst EDGE felter, med aftagende fart
  const rubber = (v, lim) => { const a = Math.abs(v); if (a <= lim) return v; return Math.sign(v) * (lim + EDGE * (1 - Math.exp(-(a - lim) / EDGE))); };
  // Sæt et mål for kameraet (blødt), eller hop med snap / reduced-motion
  function camTo(g, opt) {
    glide = null;
    // 2.2: et ugyldigt tal (NaN) må aldrig nå kameraet; så bliver skærmen beige, til man trykker på ⤢
    const ok = v => typeof v === 'number' && isFinite(v);
    g = { tx: ok(g.tx) ? g.tx : undefined, tz: ok(g.tz) ? g.tz : undefined, zoom: ok(g.zoom) ? g.zoom : undefined };
    if (camGoal && !(ok(camGoal.tx) && ok(camGoal.tz) && ok(camGoal.zoom))) camGoal = null;
    if (!ok(view.zoom)) view.zoom = 1; if (!ok(view.tx)) view.tx = 0; if (!ok(view.tz)) view.tz = 0;
    const goal = { tx: g.tx !== undefined ? g.tx : (camGoal ? camGoal.tx : view.tx), tz: g.tz !== undefined ? g.tz : (camGoal ? camGoal.tz : view.tz), zoom: clampZ(g.zoom !== undefined ? g.zoom : (camGoal ? camGoal.zoom : view.zoom)) };
    goal.tx = Math.max(-limX(), Math.min(limX(), goal.tx)); goal.tz = Math.max(-limZ(), Math.min(limZ(), goal.tz));
    if ((opt && opt.snap) || reducedMotion() || !running) { camGoal = null; view.tx = goal.tx; view.tz = goal.tz; view.zoom = goal.zoom; applyCam(); return; }
    camGoal = goal;
  }
  // Ét skridt mod målet (kaldes fra loop)
  function camStep(dt) {
    const g = camGoal, k = 1 - Math.exp(-dt * 10);
    view.zoom *= Math.pow(g.zoom / view.zoom, g.anchor ? 1 - Math.exp(-dt * 14) : k);
    if (g.anchor) {   // musehjul: hold jordpunktet under markøren
      applyCam(); const p = groundAtScreen(g.anchor.sx, g.anchor.sy);
      if (p) { view.tx += g.anchor.x - p.x; view.tz += g.anchor.z - p.z; }
      clampView(true); g.tx = view.tx; g.tz = view.tz;
      if (Math.abs(Math.log(g.zoom / view.zoom)) < 0.002) { view.zoom = g.zoom; camGoal = null; }
    } else {
      view.tx += (g.tx - view.tx) * k; view.tz += (g.tz - view.tz) * k;
      if (Math.abs(Math.log(g.zoom / view.zoom)) < 0.002 && Math.hypot(g.tx - view.tx, g.tz - view.tz) < 0.005) { view.tx = g.tx; view.tz = g.tz; view.zoom = g.zoom; camGoal = null; }
    }
    applyCam();
  }
  function rotStep(now) {
    const p = Math.min(1, (now - rotTw.t0) / 300), e = 1 - Math.pow(1 - p, 3);
    rotQ = rotTw.from + (rotGoalQ - rotTw.from) * e;
    if (p >= 1) { rotQ = rotGoalQ = ((rotGoalQ % 4) + 4) % 4; rotTw = null; }
    const wr = ((Math.round(rotQ) % 4) + 4) % 4;
    applyCam();
    if (wr !== wallRot) { wallRot = wr; updateWalls(); }   // væggene skifter, når drejningen er halvvejs
  }
  const ray = new T.Raycaster(), ndc = new T.Vector2(), ground = new T.Plane(V3(0, 1, 0), 0);
  ray.layers.enable(5);   // F22-YDELSE: maskinernes dele på lag 5 (SAMB) kan stadig trykkes på
  function setNdc(e) { const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
  function groundAtScreen(x, y) { return groundHit({ clientX: x, clientY: y }, 0); }
  function groundHit(e, y = 0) { setNdc(e); ground.constant = -y; const p = new T.Vector3(); return ray.ray.intersectPlane(ground, p) ? p : null; }
  function tileAt(e) {
    let p = groundHit(e, FLOOR);
    if (p) { const c = Math.floor(p.x + COLS / 2), r = Math.floor(p.z + ROWS / 2); if (floorY(c, r) > 0) return [c, r]; }
    p = groundHit(e, 0); if (!p) return [null, null];
    return [Math.floor(p.x + COLS / 2), Math.floor(p.z + ROWS / 2)];
  }

  function attach(el) {
    let down = null, moved = false, pinch = null, drag = null, lp = 0;
    const pts = new Map();
    const startDrag = (uid, e) => { if (!bridge.onPick(uid)) return false; drag = { uid }; down = null; renderer.domElement.style.cursor = 'grabbing'; const [c, r] = tileAt(e); if (c !== null) bridge.onTile(c, r, false); return true; };
    el.addEventListener('pointerdown', e => {
      glide = null; camGoal = null; held = true;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      clearTimeout(lp);
      if (pts.size === 2) {   // knib: jordpunktet under fingrenes midtpunkt holdes fast (giver også flytning med to fingre)
        const [a, b] = [...pts.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: view.zoom, g: groundAtScreen(mx, my) }; down = null; return;
      }
      const hit = groundHit(e, 0);
      const obj = !bridge.isPlacing() ? pickAt(e) : null;
      down = { x: e.clientX, y: e.clientY, tx: view.tx, tz: view.tz, hit, obj: obj && obj.obj ? obj.obj.userData.uid : null };
      moved = false;
      try { el.setPointerCapture(e.pointerId); } catch (er) { /* ok */ }
      // Langt tryk på en maskine samler den op (som i de fleste byggespil)
      if (down.obj && !bridge.isEditing()) { const ev = { clientX: e.clientX, clientY: e.clientY }, uid = down.obj; lp = setTimeout(() => { if (down && !moved && down.obj === uid) { const g = objById.get(uid); if (g) g.userData.bounce = clock.getElapsedTime(); if (navigator.vibrate) navigator.vibrate(20); startDrag(uid, ev); } }, 450); }
    });
    el.addEventListener('pointermove', e => {
      if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        view.zoom = clampZ(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d); applyCam();
        const p = pinch.g && groundAtScreen(mx, my);
        if (p) { view.tx += pinch.g.x - p.x; view.tz += pinch.g.z - p.z; }
        clampView(true); applyCam(); return;
      }
      if (drag) { const [c, r] = tileAt(e); if (c !== null) bridge.onTile(c, r, false); return; }
      if (down) {
        if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 7) { moved = true; clearTimeout(lp); }
        if (moved && down.obj && bridge.isEditing()) { const uid = down.obj; if (startDrag(uid, e)) return; }
        if (moved && down.hit) {
          const cur = { tx: view.tx, tz: view.tz };
          view.tx = down.tx; view.tz = down.tz; applyCam();
          const now = groundHit(e, 0);
          if (now) { view.tx = rubber(down.tx - (now.x - down.hit.x), limX()); view.tz = rubber(down.tz - (now.z - down.hit.z), limZ()); } else { view.tx = cur.tx; view.tz = cur.tz; }
          clampView(true); applyCam();
          const tn = performance.now(), dtm = Math.max(1, tn - (down.lt || tn - 16)), k = Math.min(1, dtm / 60);
          down.vx = (down.vx || 0) * (1 - k) + (view.tx - cur.tx) / dtm * 1000 * k; down.vz = (down.vz || 0) * (1 - k) + (view.tz - cur.tz) / dtm * 1000 * k; down.lt = tn;
        }
      } else if (bridge.isPlacing() && e.pointerType === 'mouse') { const [c, r] = tileAt(e); if (c !== null) bridge.onTile(c, r, false); }
      else if (e.pointerType === 'mouse') hover(e);
    });
    el.addEventListener('pointerup', e => {
      pts.delete(e.pointerId); clearTimeout(lp); held = pts.size > 0;
      if (pts.size < 2) pinch = null;
      if (drag) { drag = null; renderer.domElement.style.cursor = 'grab'; const [c, r] = tileAt(e); bridge.onDrop(c === null ? -1 : c, r === null ? -1 : r); down = null; return; }
      if (down && !moved) tap(e);
      else if (down && moved && down.hit && !pinch && !pts.size && down.lt && performance.now() - down.lt < 90 && Math.hypot(down.vx || 0, down.vz || 0) > 1.5) { const sp = Math.hypot(down.vx, down.vz), cap = Math.min(1, 22 / sp); glide = { vx: down.vx * cap, vz: down.vz * cap }; }
      down = null;
    });
    el.addEventListener('pointercancel', e => { pts.delete(e.pointerId); held = pts.size > 0; clearTimeout(lp); down = null; pinch = null; if (drag) { drag = null; bridge.onDrop(-1, -1); } });
    // Musehjul: zoom mod jordpunktet under markøren (mus: 1,15 pr. hak; touchpad: små trin)
    el.addEventListener('wheel', e => {
      e.preventDefault(); glide = null;
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY, f = Math.pow(1.15, Math.max(-3, Math.min(3, -dy / 100)));
      const z = clampZ((camGoal && camGoal.anchor ? camGoal.zoom : view.zoom) * f), p = groundHit(e, 0);
      if (!p) return;
      camGoal = { tx: view.tx, tz: view.tz, zoom: z, anchor: { sx: e.clientX, sy: e.clientY, x: p.x, z: p.z } };
      if (reducedMotion()) { while (camGoal) camStep(1); }
    }, { passive: false });
  }
  function pickAt(e) {
    setNdc(e);
    const targets = [...objById.values()].filter(g => g.visible);
    const hits = ray.intersectObjects(targets, true);
    for (const h of hits) { if (h.object.userData.blob) continue; let o = h.object; while (o && o.userData.uid === undefined) o = o.parent; if (o) return { obj: o }; }
    const zp = []; zoneById.forEach(g => zp.push(...(g.userData.pick || [])));
    const zh = ray.intersectObjects(zp, false);
    if (zh.length) return { sec: zh[0].object.userData.sec };
    return null;
  }
  let hovered = null;
  function hover(e) {
    const p = pickAt(e);
    const g = p && p.obj ? p.obj : null;
    if (g !== hovered) { if (hovered) hovered.userData.hover = false; hovered = g; if (g) g.userData.hover = true; }
    renderer.domElement.style.cursor = g || (p && p.sec) || kobbiHit(e) || (bridge.onPerson && flPersonHit(e) != null) ? 'pointer' : 'grab';
  }
  function tap(e) {
    if (bridge.isPlacing()) { const [c, r] = tileAt(e); if (c !== null) bridge.onTile(c, r, true); return; }
    if (!bridge.isEditing() && bridge.onPerson) { const sid = flPersonHit(e); if (sid != null) { bridge.onPerson(sid); return; } }   // F22-LIV: tryk på en ansat åbner kortet
    if (!bridge.isEditing() && mktHit(e)) { mktTap(); return; }   // F22-MARK3D: tryk på flaget viser kendskabet
    if (!bridge.isEditing() && bridge.onKobbi && kobbiHit(e)) { if (!reducedMotion()) KB.wave = clock.getElapsedTime(); bridge.onKobbi(); return; }   // 2.2 H2
    const p = pickAt(e);
    if (p && p.obj && bridge.isEditing()) { p.obj.userData.bounce = clock.getElapsedTime(); bridge.onPick(p.obj.userData.uid); return; }
    if (p && p.obj) { p.obj.userData.bounce = clock.getElapsedTime(); bridge.onObject(p.obj.userData.type, p.obj.userData.uid); return; }
    if (p && p.sec) { bridge.onZone(p.sec); return; }
    const [c, r] = tileAt(e);
    if (c !== null) { const z = bridge.zoneAt(c, r); if (z && z !== 'yard' && !bridge.zoneInfo(z).built) bridge.onZone(z); }
  }

  // ------------------------------------------------------------------ badges (bobler over maskinerne)
  function setBadges(list) {
    if (!overlay || !scene) return;
    busySet = new Set(list.filter(b => b.busy).map(b => b.uid));
    doneSet = new Set(list.filter(b => b.items.some(it => it.kind === 'done' || it.kind === 'cask')).map(b => b.uid));   // 2.2 noter 17/11: gul glød under maskiner med en færdig vare
    runMap = new Map(); if (!bridge.liv || bridge.liv()) list.forEach(b => b.items.forEach(it => { if (it.kind === 'busy' && it.e > it.s) { const o = runMap.get(b.uid); if (!o || it.s < o.s) runMap.set(b.uid, { s: it.s, e: it.e }); } }));   // start og slut, så ringen fyldes jævnt mellem opdateringerne   // 2.2 I2
    busyZones = new Set(); if (busySet.size) bridge.objs().forEach(o => { if (busySet.has(o.uid)) busyZones.add(bridge.zoneAt(o.c, o.r)); });
    const live = new Set(), zOf = new Map();
    bridge.objs().forEach(o => zOf.set(o.uid, bridge.zoneAt(o.c, o.r)));   // 2.2 fase D: hvilken bygning boblen hører til (samle-bobler)
    list.forEach(b => {
      b.items.forEach(it => {
        const key = b.uid + ':' + it.kind;
        live.add(key);
        let el = badgeEls.get(key);
        if (!el) {
          el = document.createElement('div');
          el.className = 'b3 b3-' + it.kind;
          el.addEventListener('pointerdown', ev => ev.stopPropagation());
          el.addEventListener('click', ev => { ev.stopPropagation(); const o = el._open || {}; bridge.onObject(o.t, o.uid); });
          overlay.appendChild(el); badgeEls.set(key, el);
          if (it.kind === 'done') { const g0 = objById.get(b.uid); if (g0) g0.userData.bounce = clock.getElapsedTime(); }   // 2.2 fase C: maskinen hopper, når varen er klar
        }
        el._open = it.open || { t: b.type, uid: b.uid };
        el._zone = zOf.get(b.uid); el._kind = it.kind; el._icon = it.icon;
        let html = '';
        if (it.kind === 'busy') { const C = 2 * Math.PI * 13, off = C * (1 - it.p); html = `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" class="rg"/><circle cx="16" cy="16" r="13" class="rf" style="stroke-dasharray:${C};stroke-dashoffset:${off}"/></svg><span>${it.text}</span>`; }
        else if (it.kind === 'ready') html = '▶';
        else if (it.kind === 'done') html = `<span>${it.icon}</span><em>KLAR</em>`;
        else if (it.kind === 'labklar') html = '<span>🔬</span><em>KLAR</em>';   // 2.2 LAB3b: forsøget er færdigt
        else if (it.kind === 'next') html = `<b>➜</b><span>${it.icon}</span>`;
        else if (it.kind === 'brain') html = '🧠';
        else if (it.kind === 'stale') html = '🧠<i>!</i>';
        else if (it.kind === 'full') html = 'LAGER FULDT';
        else if (it.kind === 'cask') html = '🛢️✓';
        else if (it.kind === 'walk') html = '🚶';
        else if (it.kind === 'new') html = 'NY';
        else if (it.kind === 'goal') html = PTR_SVG(38);
        else if (it.kind === 'puds') html = '🧽';   // 2.2 I5: kobberet trænger til pudsning
        else if (it.kind === 'pligt') html = `<span>${it.icon}</span>`;   // 2.2 J2: lille grå pligt-boble
        else if (it.kind === 'quiz') html = '?';   // 2.2 H3: lilla spørgsmålsboble
        if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; el._w = 0; el.title = { ready: 'Klar til start', done: 'Varen er klar', next: 'Næste trin venter her', labklar: 'Forsøget er færdigt', quiz: 'Et spørgsmål, mens du venter', puds: 'Kobberet er blevet mat. Tryk for at pudse det' }[it.kind] || it.title || ''; }
        el.dataset.uid = b.uid;
      });
    });
    badgeEls.forEach((el, key) => { if (!live.has(key)) { el.remove(); badgeEls.delete(key); } });
  }
  const tmpV = new T.Vector3();
  // 2.2 fase D: boblerne følger zoom.
  // · skala = clamp(zoom / 0,9, 0,6, 1): fuld størrelse ved normal zoom, aldrig under 60 % (så ▶ stadig kan rammes med en finger)
  // · zoom < 0,5 eller "vis alt" (⤢): én samle-boble pr. bygning med den vigtigste slags (kobberpil = mål > gul vare > blå næste trin > grøn ▶) og et tal;
  //   tryk zoomer blødt ind på bygningen. Maskiner i gården beholder deres egen boble (kun den vigtigste)
  // · bobler ved samme maskine ligger side om side; rammer en gruppe en anden gruppe, flyttes den mindst muligt (op/til siden)
  // · bobler må ikke ligge under missionslinjen/chips (.hud-top), zoomknapperne eller knaprækken (.dock): de skubbes fri eller skjules
  const clusterEls = new Map();
  let fitZ = 0, obst = [], obstT = -1e9;
  const PRI = { goal: 7, labklar: 6, done: 6, cask: 5, next: 4, ready: 3, stale: 2, brain: 2, full: 2, quiz: 1.5, puds: 1.5, walk: 1, busy: 1, new: 0, pligt: -1 };   // 2.2 J2: pligter har lavest prioritet   // 2.2 H3: ? blokerer aldrig indsamling
  const CL_KIND = { goal: 'goal', labklar: 'ready', done: 'done', cask: 'done', next: 'next', ready: 'ready', stale: 'brain', brain: 'brain', full: 'full', walk: 'busy', busy: 'busy', new: 'busy' };
  const CL_TIP = { goal: 'Her skal du hen', done: 'Vare klar her', next: 'Næste trin venter her', ready: 'Klar til start', brain: 'Genopfrisk', full: 'Lageret er fuldt', busy: 'I gang' };
  function measureObst(now) {
    obstT = now; obst = [];
    const wrap = container.parentElement; if (!wrap) return;
    const cr = container.getBoundingClientRect();
    wrap.querySelectorAll('.hud-top > *, .zoom-ctl, .dock, .place-banner').forEach(e => {
      const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
      obst.push({ x0: r.left - cr.left - 4, y0: r.top - cr.top - 4, x1: r.right - cr.left + 4, y1: r.bottom - cr.top + 4, ob: true });
    });
  }
  function clusterEl(zn) {
    let el = clusterEls.get(zn);
    if (!el) {
      el = document.createElement('div'); el.className = 'b3 b3c';
      el.addEventListener('pointerdown', ev => ev.stopPropagation());
      el.addEventListener('click', ev => { ev.stopPropagation(); const f = el._focus; if (f) camTo({ tx: f[0], tz: f[1], zoom: Math.max(camGoal ? camGoal.zoom : view.zoom, 0.95) }); });   // fase B's bløde mål-kamera
      overlay.appendChild(el); clusterEls.set(zn, el);
    }
    return el;
  }
  const hideEl = el => { if (el.style.display !== 'none') el.style.display = 'none'; };
  const hit = (a, b) => a.x0 < b.x1 + 3 && a.x1 > b.x0 - 3 && a.y0 < b.y1 + 3 && a.y1 > b.y0 - 3;
  function placeBadges() {
    if (!overlay) return;
    const w = container.clientWidth, h = container.clientHeight, now = performance.now();
    if (now - obstT > 400) measureObst(now);
    const z = view.zoom, s = Math.round(Math.max(0.6, Math.min(1, z / 0.9)) * 50) / 50;
    const clus = z < 0.5 || (fitZ > 0 && fitZ < 0.8 && z <= fitZ * 1.05);
    const byUid = new Map();
    badgeEls.forEach((el, key) => { const uid = +key.slice(0, key.indexOf(':')); let a = byUid.get(uid); if (!a) byUid.set(uid, a = []); a.push(el); });
    const groups = [], zones = new Map();
    byUid.forEach((els, uid) => {
      const g = objById.get(uid);
      if (!g || !g.visible) { els.forEach(hideEl); return; }
      if (clus) { els = els.filter(el => el._kind !== 'pligt' || (hideEl(el), false)); if (!els.length) return; }   // 2.2 J2: pligter skjules, når man zoomer langt ud
      if (clus) {
        const zn = els[0]._zone;
        if (zn && zn !== 'yard') {
          let Z = zones.get(zn); if (!Z) zones.set(zn, Z = { x: 0, z: 0, y: 0, n: 0, top: null, cnt: 0, busy: 0 });
          Z.x += g.position.x; Z.z += g.position.z; Z.n++; Z.y = Math.max(Z.y, g.position.y + (g.userData.h || 1.5));
          els.forEach(el => { hideEl(el); const k = el._kind; if (!Z.top || PRI[k] > PRI[Z.top._kind]) Z.top = el; if (PRI[k] >= 2) Z.cnt++; else if (k === 'busy' || k === 'walk') Z.busy++; });
          return;
        }
        let best = els[0]; els.forEach(el => { if (PRI[el._kind] > PRI[best._kind]) best = el; });
        els.forEach(el => { if (el !== best) hideEl(el); }); els = [best];
      }
      tmpV.set(g.position.x, g.position.y + (g.userData.h || 1.5) + 0.25, g.position.z).project(camera);
      groups.push({ x: (tmpV.x * 0.5 + 0.5) * w, y: (-tmpV.y * 0.5 + 0.5) * h, els, s });
    });
    clusterEls.forEach((el, zn) => { if (!zones.has(zn)) hideEl(el); });
    zones.forEach((Z, zn) => {
      const el = clusterEl(zn), k = CL_KIND[Z.top._kind] || 'busy', n = Z.cnt || Z.busy;
      const ic = k === 'done' ? (Z.top._kind === 'cask' ? '🛢️' : Z.top._icon || '📦') : k === 'next' ? '<b>➜</b>' + (Z.top._icon || '') : { goal: PTR_SVG(26), ready: '▶', brain: '🧠', full: '📦', busy: '⚙️', quiz: '?' }[k];
      const html = `<span>${ic}</span>${k === 'done' ? '<em>KLAR</em>' : ''}${n > 1 ? `<i>${n}</i>` : ''}`;
      if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; el._w = 0; el.className = 'b3 b3c b3c-' + k; el.title = (CL_TIP[k] || '') + ' · tryk for at zoome ind'; }
      const cx = Z.x / Z.n, cz = Z.z / Z.n; el._focus = [cx, cz];
      tmpV.set(cx, Z.y + 0.35, cz).project(camera);
      groups.push({ x: (tmpV.x * 0.5 + 0.5) * w, y: (-tmpV.y * 0.5 + 0.5) * h, els: [el], s: Math.max(s, 0.8) });
    });
    // mål og læg grupperne ud; de nederste (tættest på kameraet) først, så de står fast
    groups.sort((a, b) => b.y - a.y);
    const placed = [];
    groups.forEach(G0 => {
      if (G0.x < -80 || G0.x > w + 80 || G0.y < -30 || G0.y > h + 90) { G0.els.forEach(hideEl); return; }
      let tot = 0, hh = 0;
      G0.els.forEach(el => { if (el.style.display) el.style.display = ''; if (!el._w) { el._w = el.offsetWidth || 38; el._h = el.offsetHeight || 38; } tot += el._w * G0.s; hh = Math.max(hh, el._h * G0.s); });
      tot += (G0.els.length - 1) * 6;
      const b = { x0: G0.x - tot / 2, x1: G0.x + tot / 2, y0: G0.y - hh - 4, y1: G0.y + 5 }, lim = 34 + hh * 1.5;
      let dx = 0, dy = 0, bad = null;
      for (let it = 0; it < 8; it++) {
        bad = null;
        for (const o of obst) if (hit(b, o)) { bad = o; break; }
        if (!bad) for (const o of placed) if (hit(b, o)) { bad = o; break; }
        if (!bad) break;
        const c = [[0, bad.y0 - 3 - b.y1], [0, bad.y1 + 3 - b.y0], [bad.x0 - 3 - b.x1, 0], [bad.x1 + 3 - b.x0, 0]]
          .filter(([mx, my]) => Math.abs(dx + mx) + Math.abs(dy + my) <= (bad.ob ? lim * 3 : lim) && b.x0 + mx > -10 && b.x1 + mx < w + 10 && b.y0 + my > 0)
          .sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) * (bad.ob ? 1 : 0.8) - Math.abs(q[0]) - Math.abs(q[1]) * (bad.ob ? 1 : 0.8))[0];
        if (!c) break;
        dx += c[0]; dy += c[1]; b.x0 += c[0]; b.x1 += c[0]; b.y0 += c[1]; b.y1 += c[1];
      }
      if (bad && bad.ob) { G0.els.forEach(hideEl); return; }   // kan ikke komme fri af HUD'en: skjul (man kan zoome/panorere)
      placed.push(b);
      let x = b.x0;
      G0.els.forEach(el => {
        const ew = el._w * G0.s, tf = `translate(${Math.round(x + ew / 2)}px, ${Math.round(G0.y + dy)}px) translate(-50%, -100%) scale(${G0.s})`;
        if (el._tf !== tf) { el._tf = tf; el.style.transform = tf; }   // skriv kun til DOM'en, når boblen flytter sig (3D-grafikeren 4)
        x += ew + 6;
      });
    });
  }

  // ------------------------------------------------------------------ automatisk kvalitet (3D-grafikeren 2)
  // Måler tiden mellem billederne. Ligger den over 25 ms (under 40 fps) i to målinger à 2,5 sek. i træk, sænkes kvaliteten ét trin:
  // 1: skyggekortet tegnes hvert 2. billede og pixeltætheden × 0,8 · 2: hvert 3. billede og pixeltæthed × 0,62 (min. 1)
  // 3: skyggekort 1024 og hvert 4. billede. Ingen trin kræver, at shaderne kompileres om (ingen hak). Kvaliteten går aldrig op igen.
  // Testes med ?q=0-3 (fast trin, ingen måling).
  // 3D-grafikeren 4: på telefoner (lite) tegnes skyggekortet hvert 2. billede allerede på trin 0 (forsinkelsen på 1 billede ses ikke),
  // og kvaliteten kan gå OP igen: holder telefonen 54+ fps med lav CPU-tid i 10 sek., hæves den ét trin. Falder den så igen
  // inden for 20 sek., låses trinnet i 1 min. (derefter 2, 4 ... højst 10 min.), så den ikke svinger frem og tilbage.
  const QA = { lv: 0, t0: 0, n: 0, sum: 0, cpu: 0, lastCpu: 0, last: 0, cool: 0, bad: 0, good: 0, frame: 0, base: 1, fixed: false, lite: false, mapSize: 2048, upT: -1e9, upLock: 0, backoff: 60000, ups: 0 };
  const shadowEvery = () => [QA.lite ? 2 : 1, 2, 3, 4][QA.lv];
  function setQuality(lv) {
    QA.lv = Math.max(0, Math.min(3, lv));
    renderer.setPixelRatio(QA.lv === 0 ? QA.base : Math.max(Math.min(1, QA.base), QA.base * (QA.lv === 1 ? 0.8 : 0.62)));
    resize();
    renderer.shadowMap.autoUpdate = shadowEvery() === 1; renderer.shadowMap.needsUpdate = true;
    const ms = QA.lv >= 3 ? Math.min(1024, QA.mapSize) : QA.mapSize;
    if (sunL && sunL.shadow.mapSize.x !== ms) { sunL.shadow.mapSize.set(ms, ms); if (sunL.shadow.map) { sunL.shadow.map.dispose(); sunL.shadow.map = null; } applyCam(); }
  }
  function qualityTick(now) {
    if (!QA.fixed) {
      const dt = now - QA.last; QA.last = now;
      if (dt <= 0 || dt > 250 || document.hidden || now < QA.cool) { QA.n = 0; QA.sum = 0; QA.cpu = 0; QA.t0 = now; }
      else {
        QA.n++; QA.sum += dt; QA.cpu += QA.lastCpu;
        if (now - QA.t0 > 2500) {
          const avg = QA.sum / QA.n, cpu = QA.cpu / QA.n; QA.n = 0; QA.sum = 0; QA.cpu = 0; QA.t0 = now;
          if (avg > 25 && QA.lv < 3) { QA.good = 0; if (++QA.bad >= 2) { QA.bad = 0; if (now - QA.upT < 20000) { QA.upLock = now + QA.backoff; QA.backoff = Math.min(QA.backoff * 2, 600000); } setQuality(QA.lv + 1); QA.cool = now + 1500; } }
          else { QA.bad = 0; if (QA.lv > 0 && avg < 18.5 && cpu < 9 && now > QA.upLock) { if (++QA.good >= 4) { QA.good = 0; QA.upT = now; QA.ups++; setQuality(QA.lv - 1); QA.cool = now + 1500; } } else QA.good = 0; }
        }
      }
    }
    const ev = shadowEvery(); if (ev > 1 && ++QA.frame % ev === 0) renderer.shadowMap.needsUpdate = true;
  }

  // ------------------------------------------------------------------ 2.2 I2: maskinerne lever
  // Damp, bobler, bånd og glød under kedlen findes i modellerne (steamEmitter, bubbleEmitter, heatGlow) og kører, når maskinen er i gang.
  // LIV lægger to ting ovenpå: en ring på gulvet, der fyldes med fremdriften (userData.run 0-1), og et låg, der vipper 3°.
  // Kun maskiner i billedet; ingen nye lys. Laveste kvalitetstrin og prefers-reduced-motion: kun ringen (tilstand, ingen bevægelse).
  const LIV = { maeskekar: { damp: 1, laag: 1 }, urtkedel: { damp: 2, glod: 1 }, gaerkar: { bobler: 1, laag: 1 }, romkar: { bobler: 1 }, aftapning: { baand: 1 },
    washstill: { damp: 1, glod: 1 }, spiritstill: { damp: 1, glod: 1 }, kolonne: { damp: 1, glod: 1 }, hybrid: { damp: 1, glod: 1 }, blendetank: {} };
  let runMap = new Map();
  // 2.2 noter 17/11: maskiner med en færdig vare får en blød gul glød og en gul ring på gulvet, så man ser dem på afstand.
  // Billigt: to delte materialer (ingen nye lys), en langsom puls; prefers-reduced-motion og laveste kvalitetstrin: stille glød.
  let doneSet = new Set();
  const KL = { any: false };
  function klarGlow(g) {
    if (g.userData.klarG) return g.userData.klarG;
    if (!KL.mat) {
      KL.geo = new T.PlaneGeometry(2, 2); KL.geo.rotateX(-Math.PI / 2); KL.geo.userData.shared = true;
      KL.mat = new T.MeshBasicMaterial({ map: dotTex(), color: 0xffb800, transparent: true, opacity: 0.5, depthWrite: false });
      KL.rGeo = new T.RingGeometry(0.8, 1, 48, 1); KL.rGeo.rotateX(-Math.PI / 2); KL.rGeo.userData.shared = true;
      KL.rMat = new T.MeshBasicMaterial({ color: 0xffb300, transparent: true, opacity: 0.9, depthWrite: false });
    }
    const f = (bridge && bridge.fp(g.userData.type)) || { w: 1, h: 1 }, R = Math.max(f.w, f.h) * 0.5 + 0.12, k = new T.Group();
    const glow = new T.Mesh(KL.geo, KL.mat), ring = new T.Mesh(KL.rGeo, KL.rMat);
    glow.scale.set(R * 1.7, 1, R * 1.7); ring.scale.set(R, 1, R); ring.position.y = 0.006;
    [glow, ring].forEach(me => { me.renderOrder = 2; me.castShadow = me.receiveShadow = false; me.raycast = () => {}; k.add(me); });
    k.position.y = 0.035; g.add(k); g.userData.klarG = k; return k;
  }
  function tickKlar(t) {
    if (!doneSet.size && !KL.any) return;
    KL.any = doneSet.size > 0;
    if (KL.mat) { const p = reducedMotion() || QA.lv >= 3 ? 0.6 : 0.5 + 0.5 * Math.sin(t * 2.2); KL.mat.opacity = 0.4 + 0.25 * p; KL.rMat.opacity = 0.7 + 0.3 * p; }
    objById.forEach(g => { const on = doneSet.has(g.userData.uid); if (on) klarGlow(g).visible = true; else if (g.userData.klarG) g.userData.klarG.visible = false; });
  }
  const LV = { fr: null, pm: null, sp: null, seg: 40, any: false };
  function livRing(g) {
    if (g.userData.livRing) return g.userData.livRing;
    if (!LV.bg) {
      LV.bgGeo = new T.RingGeometry(0.84, 1, LV.seg, 1); LV.bgGeo.rotateX(-Math.PI / 2); LV.bgGeo.userData.shared = true;
      LV.bg = new T.MeshBasicMaterial({ color: 0x1f2a44, transparent: true, opacity: 0.45, depthWrite: false });
      LV.fg = new T.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 1, depthWrite: false });
      LV.ok = new T.MeshBasicMaterial({ color: 0x58cc02, transparent: true, opacity: 0.95, depthWrite: false });
    }
    const f = (bridge && bridge.fp(g.userData.type)) || { w: 1, h: 1 }, r = new T.Group();
    const bg = new T.Mesh(LV.bgGeo, LV.bg), geo = new T.RingGeometry(0.74, 1.06, LV.seg, 1, -Math.PI / 4); geo.rotateX(-Math.PI / 2);
    const fg = new T.Mesh(geo, LV.fg); fg.position.y = 0.004;   // fyldet starter forrest (mod kameraet)
    [bg, fg].forEach(me => { me.renderOrder = 2; me.castShadow = me.receiveShadow = false; me.raycast = () => {}; r.add(me); });
    const R = Math.max(f.w, f.h) * 0.5 + 0.05; r.position.y = 0.03; r.scale.set(R, 1, R); r.userData.fg = fg; r.userData.n = -1;   // rund ring, der når uden om maskinen
    g.add(r); g.userData.livRing = r; return r;
  }
  function tickLiv(t) {
    if (!runMap.size && !LV.any) return;
    LV.any = runMap.size > 0;
    if (!LV.fr) { LV.fr = new T.Frustum(); LV.pm = new T.Matrix4(); LV.sp = new T.Sphere(); }
    LV.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); LV.fr.setFromProjectionMatrix(LV.pm);
    const still = reducedMotion() || QA.lv >= 3;
    const nu = bridge.now ? bridge.now() : Date.now();
    objById.forEach(g => {
      const L = LIV[g.userData.type]; if (!L) return;
      const se = runMap.get(g.userData.uid), ud = g.userData, lid = L.laag && ud.lid, run = se && Math.min(1, Math.max(0, (nu - se.s) / (se.e - se.s)));
      ud.run = run;
      if (run === undefined) { if (ud.livRing) ud.livRing.visible = false; if (lid && lid.rotation.z) lid.rotation.z = 0; return; }
      LV.sp.center.copy(g.position); LV.sp.center.y += 0.8; LV.sp.radius = 2.2;
      if (!LV.fr.intersectsSphere(LV.sp)) return;
      const r = livRing(g), n = Math.max(1, Math.round(run * LV.seg));
      r.visible = true;
      if (r.userData.n !== n) { r.userData.n = n; r.userData.fg.geometry.setDrawRange(0, n * 6); r.userData.fg.material = n >= LV.seg ? LV.ok : LV.fg; }
      if (lid) lid.rotation.z = still ? 0 : Math.max(0, Math.sin(t * 7 + ud.uid)) * 0.052;   // 3°
    });
  }

  // ------------------------------------------------------------------ 2.2 I3: døgnrytme
  // dagslys(t) blander mellem fire nøglepunkter ud fra klokken (lokal tid). Opdateres hvert minut, ikke hvert billede.
  // Solens retning holdes fast (skygger og de bagte solpletter passer så stadig); farve og styrke skifter.
  // Natten er mindst ca. 60 % af dagens lys (sol + himmel + fyld: 3,0 mod 4,25; miljølys 62 %), og lamper og vinduer lyser.
  const DL_KEY = {
    nat:    { sun: 0xa9bcff, sI: 1.6, sky: 0x9fb0dc, gnd: 0x5a5066, hI: 1.05, fill: 0x9fb0ea, fI: 0.35, bg: 0x5b6684, lamp: 1, eI: 0.62, eT: 0x9fb2ff },
    morgen: { sun: 0xffc898, sI: 2.25, sky: 0xdfe4f5, gnd: 0xa08a60, hI: 1.1, fill: 0xc4d8ff, fI: 0.45, bg: 0xefe0cc, lamp: 0.25, eI: 0.88, eT: 0xffe2c4 },
    dag:    { sun: 0xffdcae, sI: 2.55, sky: 0xd6e6ff, gnd: 0xa08a55, hI: 1.2, fill: 0xc4d8ff, fI: 0.5, bg: 0xe6e6d2, lamp: 0, eI: 1, eT: 0xffffff },
    aften:  { sun: 0xff9d60, sI: 2.0, sky: 0xc9bad8, gnd: 0x8a6a48, hI: 1.05, fill: 0xb0b8ff, fI: 0.4, bg: 0xe3b48e, lamp: 0.75, eI: 0.7, eT: 0xffc08e }
  };
  const DL_T = [[0, 'nat'], [5.5, 'nat'], [8, 'morgen'], [10.5, 'dag'], [16.5, 'dag'], [19, 'aften'], [21.5, 'nat'], [24, 'nat']];
  const DL = { hemi: null, fill: null, timer: 0, lamp: 0, glows: new Set(), tid: null, c1: new T.Color(), c2: new T.Color() };
  const INDE_GULV = new Set();   // 2.2: bygningernes gulve lyses varmt op indefra om aftenen og natten
  function dagslysTid() {
    if (DL.tid !== null) return DL.tid;
    const d = new Date(); return d.getHours() + d.getMinutes() / 60;
  }
  function dagslys(tt) {
    if (!scene || !sunL || !DL.hemi) return;
    const on = !bridge || !bridge.dogn || bridge.dogn(), altid = !!(window.DA && DA.S && DA.S.altidDag);
    let A = DL_KEY.dag, B = A, f = 0;
    if (on && !altid) {
      const h = ((tt % 24) + 24) % 24;
      for (let i = 0; i < DL_T.length - 1; i++) if (h >= DL_T[i][0] && h <= DL_T[i + 1][0]) { A = DL_KEY[DL_T[i][1]]; B = DL_KEY[DL_T[i + 1][1]]; const u = (h - DL_T[i][0]) / (DL_T[i + 1][0] - DL_T[i][0]); f = u * u * (3 - 2 * u); break; }
    }
    const mix = (k, tgt) => tgt.copy(DL.c1.setHex(A[k])).lerp(DL.c2.setHex(B[k]), f), num = k => A[k] + (B[k] - A[k]) * f;
    mix('sun', sunL.color); sunL.intensity = num('sI');
    mix('sky', DL.hemi.color); mix('gnd', DL.hemi.groundColor); DL.hemi.intensity = num('hI');
    if (DL.fill) { mix('fill', DL.fill.color); DL.fill.intensity = num('fI'); }
    mix('bg', scene.background); if (scene.fog) scene.fog.color.copy(scene.background);
    const L = DL.lamp = num('lamp');
    if (MAT.bulb) MAT.bulb.emissiveIntensity = 1.3 + L * 1.5;
    if (MAT.win) { MAT.win.emissive.setHex(0xffffff).lerp(DL.c1.setHex(0xffc47a), L); MAT.win.emissiveIntensity = 0.35 + L * 0.6; }
    if (MAT.lampWash) MAT.lampWash.opacity = 0.78 + L * 0.22;
    if (MAT.sunPatch) { MAT.sunPatch.opacity = 0.58 * Math.max(0, 1 - L) + 0.5 * L; MAT.sunPatch.color.setHex(0xffc47e).lerp(DL.c1.setHex(0xffa860), L); }   /* 2.2: om natten varmt lampelys på gulvet i stedet for ingenting */
    INDE_GULV.forEach(mt => { mt.emissiveIntensity = 0.32 * L; });   /* 2.2 (ejeren 17/11): godt belyst indenfor, når det er mørkt ude */
    DL.glows.forEach(mt => { mt.opacity = Math.min(1, mt.userData.op0 * (1 + L * 0.8)); });
    // miljøkortet laves kun om, når lyset har ændret sig mærkbart (højst én gang i minuttet, ca. 2-5 ms)
    if (DL.env && DL.pmrem) {
      const eI = num('eI'), tone = mix('eT', new T.Color()), key = eI.toFixed(2) + tone.getHexString();
      if (key !== DL.envKey) {
        DL.envKey = key;
        DL.env.traverse(n => { if (n.material) [].concat(n.material).forEach(mt => { if (mt.userData.c0) mt.color.copy(mt.userData.c0).multiply(tone).multiplyScalar(eI); }); });
        const old = DL.envRT; DL.envRT = DL.pmrem.fromScene(DL.env, 0.03); scene.environment = DL.envRT.texture; if (old) old.dispose();
      }
    }
  }
  function dagslysStart() {
    const q = new URLSearchParams(location.search).get('tid');   // test: ?tid=21
    if (q !== null && q !== '' && isFinite(+q)) DL.tid = +q;
    dagslys(dagslysTid());
    if (!DL.timer) DL.timer = setInterval(() => dagslys(dagslysTid()), 60000);
  }

  // ------------------------------------------------------------------ 2.2 I4: destilleriet vokser synligt
  // Pynt på faste ankerpunkter rundt om bryghuset, efter spillerens niveau. Hver pynt bages (mergeStatic) til få draw calls.
  const PYNT_NIVEAU = [
    { niv: 2, hvad: 'skilt', navn: 'skilt' },   /* 2.2 XP: niveauerne følger den stejlere kurve (før 3-12) */
    { niv: 3, hvad: 'efeu', navn: 'efeu' },
    { niv: 4, hvad: 'blomster', navn: 'blomsterkasser' },
    { niv: 5, hvad: 'flag', navn: 'flag' },
    { niv: 6, hvad: 'baenk', navn: 'bænk' },
    { niv: 7, hvad: 'lanterne', navn: 'lanterne' }
  ];
  const PY = { sig: null, grp: null, pop: new Set(), anchor: {} };
  function pyntRect() {
    if (!bridge || !bridge.zoneInfo) return null;
    const inf = bridge.zoneInfo('bryghus'); if (!inf || !inf.built) return null;
    const R = inf.rect; return { x0: wx(R.c), x1: wx(R.c + R.w), z0: wz(R.r), z1: wz(R.r + R.h), R };
  }
  // ankerpunkt (x, z, drejning) pr. pynt; kameraet ser fra +x/+z, så det meste står ved den forreste gavl og det højre hjørne
  function pyntAnker(hvad, b) {
    const mx = (b.x0 + b.x1) / 2;
    return { skilt: [b.x1 + 0.55, b.z1 + 0.55, Math.PI / 4], efeu: [b.x1 + 0.08, b.z0 + 0.1, 0], blomster: [b.x0 + 1.1, b.z1 + 0.32, 0],
      flag: [b.x0 - 0.4, b.z0 - 0.4, 0], baenk: [b.x1 + 0.45, b.z1 - 1.3, Math.PI / 2], lanterne: [b.x1 + 0.4, mx > b.x1 ? b.z0 : b.z0 + 2.2, 0] }[hvad];
  }
  function pyntModel(hvad) {
    const g = new T.Group();
    if (hvad === 'skilt') {
      g.add(cyl(0.04, 0.05, 1.3, m.woodD(), -0.38, 0.65, 0, 8)); g.add(cyl(0.04, 0.05, 1.3, m.woodD(), 0.38, 0.65, 0, 8));
      g.add(box(0.86, 0.06, 0.08, m.woodD(), 0, 1.28, 0));
      g.add(mesh(new T.PlaneGeometry(0.7, 0.3), new T.MeshBasicMaterial({ map: signTex(['BRYGHUS'], { h: 160, size: 60 }), side: T.DoubleSide }), 0, 1.05, 0.03));
    } else if (hvad === 'efeu') {
      const L = [m.leaf1(), m.leaf3(), m.leaf2()];
      for (let i = 0; i < 26; i++) { const y = 0.1 + (i / 26) * (WALL_H + 0.1), w = 0.12 + Math.sin(i * 1.7) * 0.05; g.add(sph(w, L[i % 3], 0.02, y, Math.sin(i * 2.3) * 0.18 + 0.12 + (i % 2) * 0.12, 7, 5)); }
    } else if (hvad === 'blomster') {
      const fl = [m.red(), m.yellow(), m.white(), std('flowerPink', { color: 0xe86fa8, roughness: 0.8 })];
      [-0.45, 0.45].forEach((x, k) => { g.add(box(0.7, 0.22, 0.26, m.wood(), x, 0.11, 0)); g.add(box(0.64, 0.05, 0.2, std('soil', { color: 0x4a3322, roughness: 1 }), x, 0.23, 0));
        for (let i = 0; i < 6; i++) { g.add(sph(0.06, m.leaf2(), x - 0.25 + i * 0.1, 0.28, (i % 2) * 0.06 - 0.03, 6, 5)); g.add(sph(0.045, fl[(i + k) % 4], x - 0.25 + i * 0.1, 0.34, (i % 2) * 0.06 - 0.03, 6, 5)); } });
    } else if (hvad === 'flag') {
      g.add(cyl(0.035, 0.05, 3.4, m.white(), 0, 1.7, 0, 10)); g.add(sph(0.06, m.brass(), 0, 3.43, 0, 10, 8));
      const fg = mesh(new T.PlaneGeometry(0.9, 0.55, 6, 1), std('flagCloth', { color: 0xc8102e, roughness: 0.9, side: T.DoubleSide }, { ao: false }), 0.47, 3.08, 0);
      const p = fg.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + 0.45) * 5) * 0.05 * (p.getX(i) + 0.45)); fg.geometry.computeVertexNormals();
      g.add(fg); g.add(box(0.9, 0.1, 0.012, m.white(), 0.47, 3.08, 0)); g.add(box(0.1, 0.55, 0.012, m.white(), 0.32, 3.08, 0));
    } else if (hvad === 'baenk') {
      g.add(box(1.0, 0.06, 0.3, m.wood(), 0, 0.42, 0)); g.add(box(1.0, 0.24, 0.05, m.wood(), 0, 0.62, -0.14));
      [-0.42, 0.42].forEach(x => { g.add(box(0.05, 0.42, 0.28, m.dark(), x, 0.21, 0)); });
    } else if (hvad === 'lanterne') {
      g.add(cyl(0.04, 0.06, 1.7, m.dark(), 0, 0.85, 0, 8)); g.add(box(0.2, 0.26, 0.2, m.dark(), 0, 1.82, 0));
      g.add(box(0.15, 0.2, 0.15, m.bulb(), 0, 1.82, 0)); g.add(cyl(0.001, 0.17, 0.12, m.copperD(), 0, 2.01, 0, 4));
      const gl = glowSprite(0xffd27a, 0.8, 0.45); gl.position.set(0, 1.82, 0); gl.userData.keep = true; g.add(gl);
    }
    return g;
  }
  function pyntSync() {
    if (!scene || !bridge) return;
    const n = bridge.pynt ? bridge.pynt() : 0, b = pyntRect();
    const sig = b ? n + ':' + b.x0 + ':' + b.x1 + ':' + b.z0 + ':' + b.z1 : 'x';
    if (sig === PY.sig) return;
    PY.sig = sig;
    if (PY.grp) { scene.remove(PY.grp); disposeTree(PY.grp); PY.grp = null; }
    if (!b || !n) return;
    const grp = PY.grp = new T.Group(); scene.add(grp);
    const t = clock.getElapsedTime();
    PYNT_NIVEAU.forEach(p => {
      if (p.niv > n) return;
      const a = pyntAnker(p.hvad, b), sub = pyntModel(p.hvad);
      sub.position.set(a[0], 0, a[1]); sub.rotation.y = a[2]; grp.add(sub); mergeStatic(sub);
      PY.anchor[p.hvad] = a;
      if (PY.pop.has(p.hvad)) { PY.pop.delete(p.hvad); if (!reducedMotion()) { sub.userData.spawn = t + 0.8; sub.scale.setScalar(0.001); } }
    });
  }
  function tickPynt(t) {
    if (!PY.grp) return;
    PY.grp.children.forEach(c => {
      const sp = c.userData.spawn; if (sp === undefined) return;
      const p = (t - sp) / 0.55; let s;
      if (p < 0) s = 0.001; else if (p < 1) s = Math.min(1.12, 1 - Math.pow(1 - p, 3) + Math.sin(p * Math.PI) * 0.18); else { s = 1; delete c.userData.spawn; }
      c.scale.setScalar(Math.max(0.001, s));
    });
  }
  // Kaldes ved niveauskift: kameraet glider blødt hen til pynten (ingen snap), og den popper frem
  function pyntVis(list) {
    if (!scene) return;
    list.forEach(h => PY.pop.add(h)); PY.sig = null; pyntSync();
    const a = PY.anchor[list[list.length - 1]]; if (!a) return;
    const z = camGoal ? camGoal.zoom : view.zoom;
    camTo({ tx: a[0], tz: a[1], zoom: Math.max(z, 1.1) });
  }

  // ------------------------------------------------------------------ 2.2 I5: kobber, der ældes
  // obj.pat 0-1 trinvis (0, 1/4 … 1): mørkere, mere mat kobber med grønligt skær. Varianterne ligger i en cache
  // (2 kobbermaterialer × 4 trin = 8 materialer), så maskinerne stadig deler materialer.
  const PAT = { cache: new Map(), steps: 4, dark: new T.Color(0x6e5a40), green: new T.Color(0x4f8a72) };
  function patMat(base, k) {
    const key = base + k; let mt = PAT.cache.get(key); if (mt) return mt;
    const src = MAT[base]; if (!src) return null;
    const c = src.clone(); mt = c.userData.enh ? enhance(c, c.userData.enh) : c;
    const f = k / PAT.steps;
    mt.color.lerp(PAT.dark, f * 0.5).lerp(PAT.green, f * 0.42);
    mt.roughness = Math.min(1, src.roughness + f * 0.3); mt.metalness = Math.max(0, src.metalness - f * 0.32); mt.envMapIntensity = src.envMapIntensity * (1 - f * 0.45);
    PAT.cache.set(key, mt); return mt;
  }
  function patina(g, p) {
    const k = Math.max(0, Math.min(PAT.steps, Math.round(p * PAT.steps)));
    if (g.userData.patK === k) return;
    if (g.userData.patK === undefined) g.traverse(n => { if (n.isMesh && !Array.isArray(n.material)) { const b = n.material === MAT.copper ? 'copper' : n.material === MAT.copperD ? 'copperD' : null; if (b) n.userData.patB = b; } });
    g.userData.patK = k;
    g.traverse(n => {
      const b = n.userData.patB; if (!b) return;
      const tg = k ? patMat(b, k) : MAT[b]; if (!tg) return;
      if (n.material.userData.glow) { n.material.color.copy(tg.color); n.material.roughness = tg.roughness; n.material.metalness = tg.metalness; n.material.envMapIntensity = tg.envMapIntensity; }   // glødende dele har eget materiale
      else n.material = tg;
    });
  }
  // Pudsning: små glimt rundt om maskinen i ms millisekunder (ingen ved prefers-reduced-motion)
  function pudsGlimt(uid, ms) {
    const g = objById.get(uid); if (!g || !scene || reducedMotion()) return;
    const h = g.userData.h || 1.5, grp = new T.Group(), parts = [];
    const sted = s => s.position.set((Math.random() - 0.5) * 1.1, 0.3 + Math.random() * h * 0.8, (Math.random() - 0.5) * 1.1);
    for (let i = 0; i < 8; i++) { const s = new T.Sprite(new T.SpriteMaterial({ map: dotTex(), color: 0xfff1c8, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending })); s.userData = { ph: Math.random() * 6.28, sp: 3 + Math.random() * 4, on: false }; sted(s); grp.add(s); parts.push(s); }
    grp.position.copy(g.position); scene.add(grp);
    const t0 = performance.now();
    const step = now => {
      const u = (now - t0) / ms;
      parts.forEach(s => { const v = Math.sin(now / 1000 * s.userData.sp + s.userData.ph); if (v < 0 && s.userData.on) sted(s); s.userData.on = v > 0; const a = Math.max(0, v); s.material.opacity = a * 0.95 * Math.min(1, (1 - u) * 5); s.scale.setScalar(0.06 + a * 0.2); });
      if (u < 1 && grp.parent) requestAnimationFrame(step);
      else { scene.remove(grp); parts.forEach(s => s.material.dispose()); }
    };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------------ F22-MARK3D: marketing i 3D (kun visning)
  // Kontor i butikken, kampagnebanner over butikkens dør, kendskabsflag ved porten og et ikon over kampagnegæsterne.
  // Læser bridge.mkt() (kendskab og den aktive kampagne). Få draw calls: de faste dele bages (mergeStatic); skilte er én plan hver.
  const MK = { g: null, sig: '', spot: null, poster: null, bannerM: null, flag: null, flagG: null, flagY: 0, lbl: null, lblEnd: 0, kSig: null, kSigB: null, poll: 0, info: null, gate: null, say: 0, icM: {} };
  const MK_BAN = { some: ['Følg os online', '#3f78c0'], presse: ['Ny batch ude nu', '#2b3a55'], smagning: ['Smag os i vinhandlen', '#8b2a3a'], bartender: ['Nu i cocktailbaren', '#1f6f6a'], festival: ['Mød os på festivalen', '#c23b30'], ev_smag: ['Smagning i dag', '#a8672f'], ev_tour: ['Rundvisning i dag', '#3f8a2a'], ev_rel: ['Releasefest i dag', '#7a4fd6'] };
  const mkBanTex = (icon, text, bg) => tex('mkban' + icon + text + bg, 512, 192, (g, w, h) => {
    rr(g, 6, 6, w - 12, h - 12, 22); g.fillStyle = bg; g.fill();
    g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, 10, w, 10); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, h - 26, w, 20); g.restore();
    rr(g, 6, 6, w - 12, h - 12, 22); g.lineWidth = 9; g.strokeStyle = '#f3e6c4'; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '96px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'; g.fillText(icon, 92, h / 2 + 6);
    const words = text.toUpperCase().split(' '), half = Math.ceil(words.length / 2), lines = words.length > 2 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [words.join(' ')];
    g.fillStyle = '#fff8e6'; g.lineJoin = 'round';
    lines.forEach((ln, i) => { fitFont(g, ln, lines.length > 1 ? 50 : 60, w - 210); const y = lines.length > 1 ? h / 2 - 28 + i * 58 : h / 2 + 4; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeText(ln, 330, y); g.fillText(ln, 330, y); });
  });
  const mkFlagTex = b => tex('mkflag' + b.bg + b.fg + b.logo, 192, 128, (g, w, h) => {
    g.fillStyle = b.bg; g.fillRect(0, 0, w, h); g.fillStyle = b.fg; g.fillRect(0, h * 0.78, w, h * 0.1);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '70px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'; g.fillText(b.logo || '📣', w / 2, h * 0.42);
  });
  function mkLblTex(k) {
    return canvasTex(256, 96, g => { rr(g, 4, 4, 248, 88, 22); g.fillStyle = '#fffaf0'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#7a4a26'; g.stroke(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#3a2410'; fitFont(g, `📣 Kendskab ${k}`, 40, 230); g.fillText(`📣 Kendskab ${k}`, 128, 50); });
  }
  // Kontorets felt: et frit hjørne ved butikkens bagvæg (nord), ikke ved en dør og med et frit felt foran
  function mktSpotCalc() {
    const zi = bridge.zoneInfo('butikhus'); if (!zi || !zi.built) return null;
    const R = zi.rect, doors = bridge.doors ? bridge.doors() : [], objs = bridge.objs();
    const isDoor = (c, r) => doors.some(d => (d.in[0] === c && d.in[1] === r));
    const occ = (c, r) => objs.some(o => { const f = bridge.fpo(o); return c >= o.c && c < o.c + f.w && r >= o.r && r < o.r + f.h; });
    const ok = (c, r) => c >= R.c && c < R.c + R.w && r >= R.r && r < R.r + R.h && !isDoor(c, r) && !occ(c, r);
    const cand = [];
    for (let c = R.c; c < R.c + R.w; c++) if (ok(c, R.r) && ok(c, R.r + 1)) cand.push([c, R.r]);
    if (!cand.length) for (let r = R.r; r < R.r + R.h; r++) if (ok(R.c, r) && ok(R.c + 1, r)) cand.push([R.c, r]);
    if (!cand.length) return null;
    return { c: cand[0][0], r: cand[0][1], north: cand[0][1] === R.r };
  }
  function mktOffice(sp) {
    const g = new T.Group(), cork = std('mktCork', { color: 0xc49a6c, roughness: 0.95 }), scr = std('mktScreen', { color: 0x9fd4ff, emissive: 0x4f98d8, emissiveIntensity: 0.55, roughness: 0.3 }, { ao: false });
    // skrivebord med skærm, tastatur og kaffekop, en kontorstol og en opslagstavle med sedler
    g.add(box(0.86, 0.05, 0.42, m.wood(), 0, 0.72, -0.22));
    [[-0.39, -0.39], [0.39, -0.39], [-0.39, -0.05], [0.39, -0.05]].forEach(([x, z]) => g.add(box(0.04, 0.7, 0.04, m.dark(), x, 0.35, z)));
    g.add(box(0.4, 0.26, 0.03, m.dark(), 0.06, 0.96, -0.33)); g.add(box(0.35, 0.21, 0.01, scr, 0.06, 0.96, -0.313)); g.add(box(0.05, 0.12, 0.05, m.dark(), 0.06, 0.8, -0.35));
    g.add(box(0.3, 0.02, 0.1, m.dark(), 0.06, 0.755, -0.16)); g.add(cyl(0.035, 0.03, 0.07, m.cream(), -0.3, 0.78, -0.2, 10));
    g.add(box(0.36, 0.05, 0.36, m.dark(), 0.06, 0.46, 0.14)); g.add(box(0.36, 0.38, 0.05, m.dark(), 0.06, 0.68, 0.31)); g.add(cyl(0.03, 0.03, 0.4, m.dark(), 0.06, 0.22, 0.14, 8)); g.add(box(0.4, 0.03, 0.06, m.dark(), 0.06, 0.03, 0.14));
    g.add(box(0.98, 0.62, 0.03, m.woodD(), -0.02, 1.25, -0.41)); g.add(box(0.9, 0.54, 0.02, cork, -0.02, 1.25, -0.395));
    [[-0.36, 1.38, 0], [-0.2, 1.12, 1], [0.3, 1.4, 1], [0.34, 1.12, 0]].forEach(([x, y, k]) => g.add(box(0.13, 0.15, 0.008, k ? m.yellow() : m.cream(), x, y, -0.38)));
    // lille skilt over tavlen
    const sg = new T.Mesh(new T.PlaneGeometry(0.7, 0.17), new T.MeshBasicMaterial({ map: signTex(['MARKETING'], { h: 124, size: 62, top: '#2b3a55', bot: '#1b2233', edge: '#c9a24a', fg: '#f0cf7e' }), transparent: true }));
    sg.position.set(-0.02, 1.68, -0.4); g.add(sg);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    mergeStatic(g);
    // plakaten for kampagnen hænger midt på tavlen, mens kampagnen kører
    MK.poster = new T.Mesh(new T.PlaneGeometry(0.52, 0.2), new T.MeshBasicMaterial({ map: mkBanTex('📣', 'Kampagne', '#2b3a55') }));
    MK.poster.position.set(0.0, 1.25, -0.375); MK.poster.visible = false; MK.poster.userData.keep = true; g.add(MK.poster);
    g.position.set(wx(sp.c) + 0.5, FLOOR, wz(sp.r) + 0.5);
    if (!sp.north) g.rotation.y = -Math.PI / 2;   // reserve: mod vestvæggen
    return g;
  }
  function mktBanner(R, d) {
    const g = new T.Group(), post = std('signPost', { color: 0x23262b, roughness: 0.5, metalness: 0.3 }), y0 = FLOOR + WALL_H + 0.08;
    [-0.68, 0.68].forEach(x => g.add(box(0.05, 1.0, 0.05, post, x, y0 + 0.5, 0)));
    g.add(box(1.44, 0.04, 0.05, post, 0, y0 + 0.98, 0));
    mergeStatic(g);
    MK.bannerM = new T.MeshBasicMaterial({ map: mkBanTex('🛍️', 'Butikken er åben', '#a8672f') });
    [1, -1].forEach(sd => { const p = new T.Mesh(new T.PlaneGeometry(1.3, 0.49), MK.bannerM); p.position.set(0, y0 + 0.68, sd * 0.03); if (sd < 0) p.rotation.y = Math.PI; p.userData.keep = true; g.add(p); });
    const vert = d.side === 'N' || d.side === 'S';
    const x = vert ? wx(d.in[0]) + 0.5 : wx(d.side === 'W' ? R.c : R.c + R.w), z = vert ? wz(d.side === 'N' ? R.r : R.r + R.h) : wz(d.in[1]) + 0.5;
    g.position.set(x, 0, z); if (!vert) g.rotation.y = Math.PI / 2;
    return g;
  }
  function mktFlag() {
    const g = new T.Group(), G0 = MK.gate; if (!G0) return null;
    const stone = std('stone', { color: 0xcfc6b8, roughness: 0.9 });
    g.add(box(0.36, 0.12, 0.36, stone, 0, 0.06, 0)); g.add(cyl(0.035, 0.045, 3.1, m.steel(), 0, 1.6, 0, 10)); g.add(sph(0.06, m.steel(), 0, 3.18, 0, 10, 8));
    mergeStatic(g);
    const b = trkBrandNow();
    const fg = new T.Group(); fg.userData.keep = true;
    const fl = new T.Mesh(new T.PlaneGeometry(0.8, 0.53), new T.MeshBasicMaterial({ map: mkFlagTex(b), side: T.DoubleSide })); fl.position.x = 0.43; fg.add(fl);
    g.add(fg); MK.flag = fg;
    const lbl = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false })); lbl.scale.set(0.9, 0.34, 1); lbl.position.set(0.45, 0.6, 0); lbl.renderOrder = 14; lbl.visible = false; lbl.userData.keep = true; fg.add(lbl); MK.lbl = lbl;
    g.position.set(G0.x, 0, G0.z);
    MK.flagG = g;
    return g;
  }
  function mktSync() {
    const zi = bridge.zoneInfo('butikhus'), sp = mktSpotCalc(), b = trkBrandNow();
    const doors = (bridge.doors ? bridge.doors() : []).filter(d => d.id === 'butikhus');
    const sig = JSON.stringify([zi && zi.built, zi && zi.rect, sp, doors.map(d => [d.side, d.in]), MK.gate, b.bg, b.fg, b.logo]);
    MK.spot = sp ? { c: sp.c, r: sp.r, o: { mkt: true, uid: '__mkt', c: sp.c, r: sp.r } } : null;
    if (sig === MK.sig) return;
    MK.sig = sig; MK.kSig = null; MK.kSigB = null; MK.flagY = 0;
    if (MK.g) { scene.remove(MK.g); disposeTree(MK.g); }
    MK.g = new T.Group(); scene.add(MK.g); MK.poster = null; MK.bannerM = null; MK.flag = null; MK.flagG = null; MK.lbl = null;
    if (zi && zi.built && sp) MK.g.add(mktOffice(sp));
    if (zi && zi.built && doors.length) MK.g.add(mktBanner(zi.rect, doors.find(d => d.side === 'N') || doors[0]));
    const f = mktFlag(); if (f) MK.g.add(f);
  }
  function mktHit(e) { if (!MK.flagG) return false; setNdc(e); return ray.intersectObject(MK.flagG, true).length > 0; }
  function mktTap() { if (!MK.lbl) return; const k = Math.round((MK.info && MK.info.kend) || 0); if (MK.lbl.material.map) MK.lbl.material.map.dispose(); MK.lbl.material.map = mkLblTex(k); MK.lbl.material.needsUpdate = true; MK.lbl.visible = true; MK.lblEnd = clock.getElapsedTime() + 4; }
  function tickMkt(t) {
    if (!bridge || !bridge.mkt || !MK.g) return;
    if (t >= MK.poll) { MK.poll = t + 0.5; MK.info = bridge.mkt(); MK.ids = new Set(bridge.staff().filter(s => s.mkt).map(s => s.id)); }
    const I = MK.info; if (!I) return;
    const K = I.kamp, ks = K ? K.id + ':' + K.t0 : '';
    // banner og plakat skifter efter kampagnen
    if (ks !== MK.kSig) {
      const prev = MK.kSig; MK.kSig = ks;
      const B = K ? (MK_BAN[K.id] || ['Kampagne', '#2b3a55']) : null;
      if (MK.bannerM) { MK.bannerM.map = K ? mkBanTex(K.icon, B[0], B[1]) : mkBanTex('🛍️', 'Butikken er åben', '#a8672f'); MK.bannerM.needsUpdate = true; }
      if (MK.poster) { MK.poster.visible = !!K; if (K) { MK.poster.material.map = mkBanTex(K.icon, B[0], B[1]); MK.poster.material.needsUpdate = true; } }
      if (prev !== null && !!prev !== !!K && occGrid) buildOcc();   // flere eller færre gæster
    }
    // flaget hejses efter kendskabet (0-100) og vajer lidt
    if (MK.flag) {
      const goal = 0.7 + Math.max(0, Math.min(100, I.kend)) / 100 * 2.15;
      MK.flagY = MK.flagY ? MK.flagY + (goal - MK.flagY) * Math.min(1, 0.03) : goal;
      MK.flag.position.y = MK.flagY;
      if (!reducedMotion()) MK.flag.rotation.y = Math.sin(t * 2.1) * 0.18;
      if (MK.lbl && MK.lbl.visible && t > MK.lblEnd) MK.lbl.visible = false;
    }
    // marketingmedarbejderen: mærke over hovedet, og under en kampagne en boble med kampagnens ikon
    people.forEach(p => {
      if (p.staffId == null || p.zone !== 'butikhus') return;
      const ud = p.g.userData;
      if (!MK.ids || !MK.ids.has(p.staffId)) { if (ud.mkBadge) ud.mkBadge.visible = false; return; }
      if (!ud.mkBadge) { ud.mkBadge = new T.Sprite(mkIcM('📣')); ud.mkBadge.scale.set(0.24, 0.24, 1); ud.mkBadge.position.y = 1.18; ud.mkBadge.renderOrder = 12; p.g.add(ud.mkBadge); }
      ud.mkBadge.visible = !(ud.react && ud.react.visible);
      if (K && t > MK.say && !p.path.length) { MK.say = t + 6; sayIcon(p, t, K.icon); }
    });
    // kampagnegæster: de sidst ankomne gæster får kampagnens ikon over hovedet
    const vis = people.filter(p => p.visitor && !p.holdP && !p.wish && !p.bar), n = K ? Math.min(I.gaester || 0, vis.length) : 0;
    vis.forEach((p, i) => {
      const on = i >= vis.length - n, ud = p.g.userData;
      if (on && !ud.mkIc) { ud.mkIc = new T.Sprite(mkIcM(K.icon)); ud.mkIc.scale.set(0.26, 0.26, 1); ud.mkIc.position.y = 1.2; ud.mkIc.renderOrder = 12; p.g.add(ud.mkIc); }
      if (ud.mkIc) { if (on && ud.mkIc.material !== mkIcM(K.icon)) ud.mkIc.material = mkIcM(K.icon); ud.mkIc.visible = on && !(ud.react && ud.react.visible); if (on) ud.mkIc.position.y = 1.2 + (reducedMotion() ? 0 : Math.sin(t * 3 + i) * 0.04); }
    });
  }
  const mkIcM = ic => MK.icM[ic] || (MK.icM[ic] = new T.SpriteMaterial({ map: emojiTex(ic), depthTest: false, transparent: true }));

  // ------------------------------------------------------------------ F22-LIV: rollemærker, tryk på ansatte, liv i maskinerne og pynt i rummene
  // Alt her er kun visning. Rollemærkerne er én instans-mesh (1 draw call) med et ikonark; pynten er én instans-mesh pr. slags.
  const FL = { badge: null, atlas: null, idx: {}, poll: 0, info: new Map(), bm: new Map(), sig: null, grp: null, tb: null };
  const FL_IC = ['🍺', '⚗️', '🌴', '🛢️', '🥂', '📣', '🛍️', '🍸', '🕯️', '👷'];
  function flAtlas() {
    if (FL.atlas) return FL.atlas;
    FL.atlas = canvasTex(512, 512, g => {
      FL_IC.forEach((ic, i) => {
        const x = (i % 4) * 128 + 64, y = Math.floor(i / 4) * 128 + 64; FL.idx[ic] = i;
        g.beginPath(); g.arc(x, y, 54, 0, Math.PI * 2); g.fillStyle = '#fff8e8'; g.fill(); g.lineWidth = 7; g.strokeStyle = '#7a4a26'; g.stroke();
        g.font = '62px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#3a2410'; g.fillText(ic, x, y + 4);
      });
    });
    return FL.atlas;
  }
  function flBadgeMesh() {
    if (FL.badge) return FL.badge;
    const geo = new T.PlaneGeometry(1, 1), N = 24;
    const tile = new T.InstancedBufferAttribute(new Float32Array(N * 2), 2); geo.setAttribute('aTile', tile);
    const mat = new T.MeshBasicMaterial({ map: flAtlas(), transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute vec2 aTile;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vMapUv * 0.25 + aTile;\n#endif');
    };
    const im = new T.InstancedMesh(geo, mat, N); im.count = 0; im.frustumCulled = false; im.renderOrder = 11; im.castShadow = false; im.userData.keep = true;
    scene.add(im); FL.badge = im; return im;
  }
  // tryk på en ansat (ikke gæster): nærmeste figur inden for figurens omrids på skærmen
  function flPersonHit(e) {
    if (!camera || !container) return null;
    const rc = renderer.domElement.getBoundingClientRect(), mx = e.clientX - rc.left, my = e.clientY - rc.top;
    let best = null;
    people.forEach(p => {
      if (p.staffId == null || !p.g.visible) return;
      const P = p.g.position, f = wishScreen(P.x, P.y, P.z), h = wishScreen(P.x, P.y + 1.3, P.z), hp = Math.max(24, f[1] - h[1]), w = Math.max(16, hp * 0.3);
      const dx = Math.abs(mx - f[0]), d = dx / w;
      if (dx < w && my < f[1] + 8 && my > h[1] - 6 && (!best || d < best.d)) best = { d, id: p.staffId };
    });
    return best ? best.id : null;
  }
  // hvilke maskintyper kører lige nu (genberegnes kun, når badges skifter)
  const FLB = { ref: null, types: new Set() };
  function flBusy(types) {
    if (FLB.ref !== busySet) { FLB.ref = busySet; FLB.types = new Set(); if (busySet.size && bridge) bridge.objs().forEach(o => { if (busySet.has(o.uid)) FLB.types.add(o.type); }); }
    return types.some(x => FLB.types.has(x));
  }
  const FLG = {};
  function flInst(parent, geo, mat, n) { const im = new T.InstancedMesh(geo, mat, n); im.castShadow = false; im.userData.keep = true; im.userData.live = true; im.userData.fl = true; im.frustumCulled = false; im.visible = false; parent.add(im); return im; }
  // spirit safe: spritstråle i begge glas, farven skifter hoved → hjerte → hale
  function flSafe(g, api) {
    const geo = FLG.stream || (FLG.stream = Object.assign(new T.CylinderGeometry(0.012, 0.012, 1, 6), { userData: { shared: true } }));
    const mat = FLG.streamM || (FLG.streamM = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
    const im = flInst(g, geo, mat, 4), m4 = new T.Matrix4(), col = new T.Color(), CC = [0xdff4ff, 0xffc844, 0xc98a3a];
    api.tick((t, busy) => {
      const on = busy || flBusy(['spiritstill', 'washstill']); im.visible = on; if (!on) return;
      const still = reducedMotion(), ph = Math.floor(t / 6) % 3;
      [0.2, 0.52].forEach((x, i) => {
        const k = still ? 1 : 0.85 + Math.sin(t * 13 + i * 2) * 0.15;
        m4.makeScale(k, 0.2, k).setPosition(x, 0.75, 0.13); im.setMatrixAt(i * 2, m4); im.setColorAt(i * 2, col.setHex(CC[(ph + i) % 3]));
        const gy = still ? 0.58 : 0.57 + ((t * 0.9 + i * 0.5) % 1) * 0.04;   // glimt i opsamlingsglasset
        m4.makeScale(3.6, 0.05, 3.6).setPosition(x, gy, 0.1); im.setMatrixAt(i * 2 + 1, m4); im.setColorAt(i * 2 + 1, col.setHex(0xfff3c0));
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });
  }
  // laboratoriet: kolben bobler, LED-glimt og laboranten står ved bordet, mens en prøve analyseres
  function flLab(g, api) {
    const bub = bubbleEmitter(g, 0.92, 0.03, 0.15, 0.05, 0.6); g.children[g.children.length - 1].userData.fl = true;
    const ledM = FLG.led || (FLG.led = new T.MeshBasicMaterial({ color: 0x7dff8a }));
    const led = mesh(FLG.ledG || (FLG.ledG = Object.assign(new T.SphereGeometry(0.022, 8, 6), { userData: { shared: true } })), ledM, 0.26, 0.8, -0.085); led.userData.keep = true; led.userData.live = true; led.userData.fl = true; led.visible = false; g.add(led);
    let lab = null;
    api.tick((t, busy, dt) => {
      bub(t, busy); led.visible = busy && (reducedMotion() || Math.sin(t * 6) > -0.3);
      if (busy && !lab && kReady) { lab = kPerson(false, 1); if (lab) { lab.userData.keep = true; lab.userData.live = true; lab.position.set(0, 0, 0.62); lab.rotation.y = Math.PI; lab.traverse(o => { o.userData.keep = true; }); lab.userData.fl = true; g.add(lab); } }
      if (lab) { lab.visible = busy; if (busy) { kPlay(lab.userData, lab.userData.acts['interact-right'] && !reducedMotion() ? 'interact-right' : 'idle'); lab.userData.mixer.update(dt); } }
    });
  }
  // silo: maltkorn løber ned ad sneglen, og lidt støv, når der males eller fyldes
  function flSilo(g, api) {
    const geo = FLG.korn || (FLG.korn = Object.assign(new T.BoxGeometry(0.05, 0.035, 0.05), { userData: { shared: true } }));
    const im = flInst(g, geo, std('grain', { color: 0xe8bb60, roughness: 0.8 }), 9), m4 = new T.Matrix4();
    const A = [0, 0.7, 0], B = [0, 0.45, 0], C = [0.4, 0.3, 0.1];
    api.tick((t, busy) => {
      const on = busy || flBusy(['molle']); im.visible = on; if (!on) return;
      const still = reducedMotion();
      for (let i = 0; i < 9; i++) {
        const u = still ? i / 9 : (t * 0.6 + i / 9) % 1;
        let x, y, z; if (u < 0.4) { const k = u / 0.4; x = A[0]; y = A[1] + (B[1] - A[1]) * k; z = A[2]; } else { const k = (u - 0.4) / 0.6; x = B[0] + (C[0] - B[0]) * k; y = B[1] + (C[1] - B[1]) * k; z = B[2] + (C[2] - B[2]) * k; }
        const s = i % 3 === 0 ? 0.55 : 1, ry = still ? i : t * 4 + i;
        m4.makeRotationY(ry).scale(V3(s, s, s)).setPosition(x + 0.07, y + 0.05, z + 0.07); im.setMatrixAt(i, m4);
      }
      im.instanceMatrix.needsUpdate = true;
    });
  }
  // melassetanken: tyk melasse drypper fra røret, mens romkarret gærer
  function flMelasse(g, api) {
    const geo = FLG.drop || (FLG.drop = Object.assign(new T.SphereGeometry(0.04, 8, 6), { userData: { shared: true } }));
    const im = flInst(g, geo, m.molasses(), 3), m4 = new T.Matrix4();
    api.tick((t, busy) => {
      const on = busy || flBusy(['romkar']); im.visible = on; if (!on) return;
      const still = reducedMotion();
      for (let i = 0; i < 3; i++) { const u = still ? (i + 0.5) / 3 : (t * 0.18 + i / 3) % 1, a = 0.62 + i * 0.05, rr = 0.385 + 0.02; m4.makeScale(0.8, 1.5 + u * 0.6, 0.8).setPosition(Math.cos(a) * rr, 1.42 - u * 1.25, Math.sin(a) * rr); im.setMatrixAt(i, m4); }
      im.instanceMatrix.needsUpdate = true;
    });
  }

  // ---- pynt langs væggene og i hjørnerne (vokser med bygningens niveau)
  function flGeo(parts) {
    const gs = parts.map(([geo, hex]) => { const g2 = geo.index ? geo.toNonIndexed() : geo, n = g2.attributes.position.count, a = new Float32Array(n * 3), c = new T.Color(hex); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g2.setAttribute('color', new T.BufferAttribute(a, 3)); return g2; });
    const out = new T.BufferGeometry();
    [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]].forEach(([nm, k]) => { const arr = new Float32Array(gs.reduce((s, gg) => s + gg.attributes[nm].array.length, 0)); let off = 0; gs.forEach(gg => { arr.set(gg.attributes[nm].array, off); off += gg.attributes[nm].array.length; }); out.setAttribute(nm, new T.BufferAttribute(arr, k)); });
    out.computeBoundingSphere(); out.userData.shared = true; return out;
  }
  const FL_B = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  const FL_C = (rt, rb, h, x, y, z, s = 10) => new T.CylinderGeometry(rt, rb, h, s).translate(x, y, z);
  const FL_S = (r, x, y, z, sy = 1) => new T.SphereGeometry(r, 8, 6).scale(1, sy, 1).translate(x, y, z);
  const FL_KIND = {   // bagsiden vender mod -z (væggen); højst 0,4 dyb
    saek: () => [[FL_C(0.13, 0.16, 0.3, -0.1, 0.15, 0, 8), 0xd8c49a], [FL_C(0.05, 0.1, 0.06, -0.1, 0.33, 0, 8), 0xc9b281], [FL_C(0.13, 0.16, 0.26, 0.17, 0.13, -0.02, 8), 0xcfb98c], [FL_C(0.05, 0.1, 0.06, 0.17, 0.29, -0.02, 8), 0xbda574]],
    saekpalle: () => [[FL_B(0.66, 0.1, 0.4, 0, 0.05, 0), 0xb08452], [FL_B(0.66, 0.02, 0.4, 0, 0.11, 0), 0x9a6f40], [FL_S(0.15, -0.16, 0.24, 0, 0.75), 0xe2cfa4], [FL_S(0.15, 0.16, 0.24, 0, 0.75), 0xd6c194], [FL_S(0.15, 0, 0.42, -0.02, 0.75), 0xe8d6ad]],
    kasse: () => [[FL_B(0.36, 0.3, 0.32, -0.08, 0.15, 0), 0xc89a5e], [FL_B(0.37, 0.04, 0.33, -0.08, 0.2, 0), 0x9a6f40], [FL_B(0.26, 0.22, 0.26, 0.1, 0.41, -0.02), 0xb7884e], [FL_B(0.27, 0.03, 0.27, 0.1, 0.45, -0.02), 0x8a5f34]],
    tonde: () => [[FL_C(0.17, 0.15, 0.52, 0, 0.26, 0, 12), 0x8a5a30], [FL_C(0.175, 0.175, 0.04, 0, 0.1, 0, 12), 0x3a3634], [FL_C(0.175, 0.175, 0.04, 0, 0.42, 0, 12), 0x3a3634], [FL_C(0.12, 0.12, 0.01, 0, 0.525, 0, 12), 0x6e4524]],
    palle: () => [[FL_B(0.7, 0.1, 0.4, 0, 0.05, 0), 0xb08452], [FL_B(0.7, 0.1, 0.4, 0, 0.15, 0), 0xa47a48], [FL_B(0.3, 0.26, 0.3, -0.18, 0.33, 0), 0xc89a5e], [FL_B(0.3, 0.26, 0.3, 0.17, 0.33, 0), 0xd2a66a]],
    plante: () => [[FL_C(0.14, 0.1, 0.24, 0, 0.12, 0, 10), 0xb5643a], [FL_C(0.13, 0.13, 0.02, 0, 0.24, 0, 10), 0x4a3322], [FL_S(0.13, 0, 0.42, 0, 1.3), 0x4f8f36], [FL_S(0.1, 0.08, 0.56, 0.03), 0x58983a], [FL_S(0.09, -0.07, 0.6, -0.02), 0x3f7a2c]],
    lampe: () => [[FL_C(0.12, 0.14, 0.04, 0, 0.02, 0, 10), 0x2b2b30], [FL_C(0.02, 0.02, 1.05, 0, 0.55, 0, 6), 0x2b2b30], [FL_C(0.07, 0.17, 0.18, 0, 1.12, 0, 12), 0xf0d9a6], [FL_S(0.05, 0, 1.06, 0), 0xfff2c0]],
    tavle: () => [[FL_B(0.04, 1.1, 0.04, -0.3, 0.55, -0.12), 0x6e4524], [FL_B(0.04, 1.1, 0.04, 0.3, 0.55, -0.12), 0x6e4524], [FL_B(0.66, 0.5, 0.03, 0, 0.86, -0.1), 0x8a5f34], [FL_B(0.58, 0.42, 0.01, 0, 0.86, -0.08), 0x2e4a3a], [FL_B(0.4, 0.02, 0.005, -0.02, 0.98, -0.072), 0xf2efe6], [FL_B(0.28, 0.02, 0.005, -0.08, 0.9, -0.072), 0xf2efe6], [FL_B(0.34, 0.02, 0.005, 0.0, 0.82, -0.072), 0xf2efe6], [FL_B(0.12, 0.08, 0.005, 0.18, 0.72, -0.072), 0xf6c630]],
    tondestak: () => { const L = (x, y) => [[new T.CylinderGeometry(0.16, 0.16, 0.46, 12).rotateZ(Math.PI / 2).translate(x, y, 0), 0x8a5a30], [new T.CylinderGeometry(0.165, 0.165, 0.03, 12).rotateZ(Math.PI / 2).translate(x - 0.14, y, 0), 0x3a3634], [new T.CylinderGeometry(0.165, 0.165, 0.03, 12).rotateZ(Math.PI / 2).translate(x + 0.14, y, 0), 0x3a3634]]; return [[FL_B(0.08, 0.08, 0.36, -0.36, 0.04, 0), 0x6e4524], [FL_B(0.08, 0.08, 0.36, 0.36, 0.04, 0), 0x6e4524], ...L(-0.17, 0.24), ...L(0.17, 0.24), ...L(0, 0.52)]; },
    saekstak: () => [[FL_B(0.7, 0.1, 0.4, 0, 0.05, 0), 0xb08452], ...[[-0.2, 0.2], [0.2, 0.2], [0, 0.36]].map(([x, y], i) => [FL_S(0.17, x, y, 0, 0.6).scale(1, 1, 0.9), [0xe2cfa4, 0xd6c194, 0xe8d6ad][i]]), ...[[-0.2, 0.2], [0.2, 0.2]].map(([x, y]) => [FL_S(0.15, x * 0.9, y + 0.28, -0.04, 0.6), 0xdcc79b])],
    vaerktoej: () => [[FL_B(0.7, 0.6, 0.03, 0, 0.9, -0.15), 0xb08452], [FL_B(0.05, 0.6, 0.05, -0.3, 0.3, -0.14), 0x8a5f34], [FL_B(0.05, 0.6, 0.05, 0.3, 0.3, -0.14), 0x8a5f34], [FL_B(0.04, 0.3, 0.02, -0.2, 0.92, -0.125), 0x6a6e75], [FL_B(0.12, 0.05, 0.025, -0.2, 1.06, -0.125), 0x3a3634], [FL_B(0.03, 0.34, 0.02, 0, 0.9, -0.125), 0xd9463b], [FL_B(0.1, 0.1, 0.02, 0.18, 0.98, -0.125), 0x6a6e75], [FL_B(0.04, 0.22, 0.02, 0.18, 0.83, -0.125), 0x6e4524], [FL_B(0.66, 0.05, 0.2, 0, 0.6, -0.06), 0x9a6f40]]
  };
  const FL_ZONE = {
    bryghus: ['saekstak', 'vaerktoej', 'saek', 'saekpalle', 'kasse', 'lampe', 'tavle', 'saek', 'tonde', 'plante', 'kasse', 'saekpalle', 'lampe'],
    destil: ['tonde', 'vaerktoej', 'kasse', 'tavle', 'lampe', 'palle', 'tonde', 'plante', 'kasse', 'tonde', 'lampe'],
    romhal: ['saekstak', 'tonde', 'tondestak', 'plante', 'kasse', 'lampe', 'tavle', 'tonde', 'saek', 'plante', 'palle'],
    fadlager: ['tondestak', 'palle', 'lampe', 'tonde', 'tondestak', 'vaerktoej', 'kasse', 'tondestak', 'tonde', 'tavle', 'lampe', 'palle', 'tondestak', 'kasse'],
    smagehus: ['plante', 'lampe', 'tonde', 'plante', 'tavle', 'lampe', 'plante', 'tonde', 'plante', 'lampe'],
    butikhus: ['plante', 'kasse', 'lampe', 'palle', 'plante', 'tavle', 'kasse', 'lampe', 'plante'],
    bar: ['plante', 'lampe', 'tonde', 'plante', 'lampe', 'tonde']
  };
  function fyldSync() {
    if (!scene || !bridge || !bridge.SECTIONS) return;
    const objs = bridge.objs(), doors = bridge.doors ? bridge.doors() : [];
    const zones = bridge.SECTIONS.map(s => ({ id: s.id, zi: bridge.zoneInfo(s.id) })).filter(z => z.zi && z.zi.built && z.id !== 'yard');
    const occ = new Set(); objs.forEach(o => { const f = bridge.fpo(o); for (let i = 0; i < f.w; i++) for (let j = 0; j < f.h; j++) occ.add((o.c + i) + ',' + (o.r + j)); });
    if (MK.spot) { occ.add(MK.spot.c + ',' + MK.spot.r); occ.add(MK.spot.c + ',' + (MK.spot.r + 1)); occ.add((MK.spot.c + 1) + ',' + MK.spot.r); }
    const sig = JSON.stringify([zones.map(z => [z.id, z.zi.lv, z.zi.rect]), [...occ].sort(), doors.map(d => d.in)]);
    if (sig === FL.sig) return;
    FL.sig = sig;
    if (FL.grp) { scene.remove(FL.grp); disposeTree(FL.grp); }
    const grp = FL.grp = new T.Group(); grp.userData.keep = true; scene.add(grp);
    const nearDoor = (c, r) => doors.some(d => Math.abs(d.in[0] - c) + Math.abs(d.in[1] - r) <= 1 || (d.out && Math.abs(d.out[0] - c) + Math.abs(d.out[1] - r) <= 1));
    const use = {};   // slags → [[x, y, z, ry]]
    zones.forEach(({ id, zi }) => {
      const R = zi.rect, list = FL_ZONE[id] || ['kasse', 'plante', 'lampe'], n = 2 + (zi.lv || 1) * 2 + Math.floor((R.w + R.h) / 4);
      const ok = (c, r) => !occ.has(c + ',' + r) && !nearDoor(c, r);
      const slots = [], E = 0.27, c1 = R.c + R.w - 1, r1 = R.r + R.h - 1;
      // hjørner først, derefter hvert 2. felt langs væggene (bagvæggen mod nord og vest først)
      [[R.c, R.r, -E, -E, 0], [c1, R.r, E, -E, -Math.PI / 2], [R.c, r1, -E, E, Math.PI / 2], [c1, r1, E, E, Math.PI]].forEach(s => slots.push(s));
      for (let c = R.c + 2; c < c1 - 1; c += 2) slots.push([c, R.r, 0, -E, 0]);
      for (let r = R.r + 2; r < r1 - 1; r += 2) slots.push([R.c, r, -E, 0, Math.PI / 2]);
      for (let r = R.r + 2; r < r1 - 1; r += 2) slots.push([c1, r, E, 0, -Math.PI / 2]);
      for (let c = R.c + 2; c < c1 - 1; c += 2) slots.push([c, r1, 0, E, Math.PI]);
      let k = 0;
      slots.forEach(([c, r, ox, oz, ry]) => {
        if (k >= n || !ok(c, r)) return;
        const kind = list[k++ % list.length], corner = ox && oz, jit = ((c * 7 + r * 13) % 5 - 2) * 0.06;
        (use[kind] = use[kind] || []).push([wx(c) + 0.5 + ox * (corner ? 0.75 : 1), floorY(c, r), wz(r) + 0.5 + oz * (corner ? 0.75 : 1), ry + (corner ? (ry === 0 || ry === Math.PI ? 0.4 : -0.4) * (ry === Math.PI ? -1 : 1) : jit)]);
      });
    });
    const mat = MAT.flPynt || (MAT.flPynt = enhance(new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85 }), { ao: false }));
    const m4 = new T.Matrix4(), q = new T.Quaternion(), up = V3(0, 1, 0);
    Object.entries(use).forEach(([kind, pts]) => {
      const geo = FLG['k' + kind] || (FLG['k' + kind] = flGeo(FL_KIND[kind]()));
      const im = new T.InstancedMesh(geo, mat, pts.length); im.castShadow = true; im.receiveShadow = true; im.userData.keep = true;
      pts.forEach(([x, y, z, ry], i) => { q.setFromAxisAngle(up, ry); im.setMatrixAt(i, m4.compose(V3(x, y, z), q, V3(1.15, 1.15, 1.15))); });
      im.computeBoundingSphere(); grp.add(im);
    });
  }
  // pr. billede: rollemærker over de ansatte og et kort ✅, når en ansat er nået hen til sin nye opgave
  function tickFL(t) {
    if (!bridge || !scene) return;
    if (FL.grp) FL.grp.visible = !(bridge.isPlacing && bridge.isPlacing());
    if (t >= FL.poll && bridge.staff) {
      FL.poll = t + 0.5;
      const prev = FL.info; FL.info = new Map(bridge.staff().map(s => [s.id, s]));
      people.forEach(p => {
        if (p.staffId == null) return;
        const a = prev.get(p.staffId), b = FL.info.get(p.staffId);
        if (a && b && (a.w !== b.w || a.task !== b.task)) { p.flGo = { t0: t, walk: false }; p.path = []; p.wait = 0; p.face = null; }   // ny arbejdsplads/opgave: gå straks
      });
    }
    const im = flBadgeMesh(), m4 = new T.Matrix4(), tile = im.geometry.attributes.aTile, zm = view.zoom || 1, s = Math.max(0.3, Math.min(0.55, 0.42 / Math.sqrt(zm)));
    let n = 0;
    people.forEach(p => {
      if (p.staffId == null) return;
      const ud = p.g.userData, G0 = p.flGo;
      if (G0) {
        if (p.path.length) G0.walk = true;
        else if (G0.walk || t - G0.t0 > 2.5) { sayIcon(p, t, '✅'); p.flGo = null; }
        if (p.flGo && t - G0.t0 > 30) p.flGo = null;
      }
      if (n >= 24 || !p.g.visible || (ud.react && ud.react.visible) || (ud.mkIc && ud.mkIc.visible)) return;
      const inf = FL.info.get(p.staffId), i = FL.idx[inf && inf.ic] != null ? FL.idx[inf.ic] : FL_IC.length - 1;
      tile.setXY(n, (i % 4) * 0.25, 0.75 - Math.floor(i / 4) * 0.25);
      m4.compose(V3(p.g.position.x, p.g.position.y + 1.38, p.g.position.z), camera.quaternion, V3(s, s, s)); im.setMatrixAt(n, m4); n++;
    });
    im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; tile.needsUpdate = true;
  }

  // ------------------------------------------------------------------ løkke
  function loop() {
    if (!running) return;
    if (!container || !document.body.contains(container)) { running = false; return; }
    const c0 = performance.now();
    const rawDt = clock.getDelta(), dt = Math.min(0.05, rawDt), t = clock.getElapsedTime();
    if (++QA.pc % 120 === 0) proxyCheck();
    if (frozenNew > 0 || QA.pc % 30 === 0) { freezeCheck(QA.pc % 300 === 0); if (frozenNew > 0) frozenNew--; }
    uTime.value = t;
    objById.forEach(g => {
      const busy = busySet.has(g.userData.uid);
      (g.userData.ticks || []).forEach(f => f(t, busy, dt));
      let s = 1, sy = 1;
      if (g.userData.spawn !== undefined) { const p = (t - g.userData.spawn) / 0.55; if (p < 1) { s = Math.min(1.12, 1 - Math.pow(1 - p, 3) + Math.sin(p * Math.PI) * 0.18); sy = s; } else delete g.userData.spawn; }
      if (g.userData.bounce !== undefined) { const p = (t - g.userData.bounce) / 0.35; if (p < 1) { sy *= 1 - Math.sin(p * Math.PI) * 0.12; s *= 1 + Math.sin(p * Math.PI) * 0.06; } else delete g.userData.bounce; }
      if (busy) sy *= 1 + Math.sin(t * 6) * 0.012;
      if (g.userData.hover) { s *= 1.03; sy *= 1.03; }
      const zz = g.userData.sz || 1; g.scale.set(s * zz, sy * zz, s * zz);
    });
    if (MAT.anchor) MAT.anchor.opacity = 0.8 + Math.sin(t * 4) * 0.15;
    zoneById.forEach(z => { (z.userData.ticks || []).forEach(f => f(t, dt)); const ar = z.userData.arrow; if (ar) { ar.position.y = 2.0 + Math.abs(Math.sin(t * 3.2)) * 0.28; ar.scale.set(0.6, 0.6 - Math.max(0, -Math.sin(t * 3.2 + 0.25)) * 0.05, 1); } });
    if (ghost && ghost.userData.bob) ghost.children[1] && (ghost.children[1].position.y = 0.06 + Math.sin(t * 5) * 0.04);
    animators.forEach(f => f(t, dt));
    if (glide) { view.tx += glide.vx * dt; view.tz += glide.vz * dt; const d = Math.exp(-dt * (outside() ? 22 : 5.5)); glide.vx *= d; glide.vz *= d; clampView(true); applyCam(); if (Math.hypot(glide.vx, glide.vz) < 0.08) glide = null; }
    if (rotTw) rotStep(performance.now());
    if (camGoal) camStep(dt);
    else if (!held && !glide && outside()) camTo({ tx: Math.max(-limX(), Math.min(limX(), view.tx)), tz: Math.max(-limZ(), Math.min(limZ(), view.tz)), zoom: view.zoom });   // blød kant: tilbage ved slip
    tickPeople(t, Math.min(1, rawDt));   // 2.2 N10e: figurerne går i rigtig tid, også ved lav billedrate (bar.js og ventetider regner i sekunder)
    tickSmag(t, dt);
    tickHero(t, dt);
    tickKobbi(t, dt);   // 2.2 H2
    tickFejl(t);   // 2.2 H4
    tickPynt(t);   // 2.2 I4
    { const l0 = performance.now(); tickLiv(t); tickKlar(t); LV.ms = performance.now() - l0; }   // 2.2 I2 (LV.ms: tidsforbrug til måling)
    tickLife(t, dt);
    tickTrucks(t, dt); tickTruckWait(t, dt);
    tickMkt(t);   // F22-MARK3D
    tickFL(t);   // F22-LIV
    qualityTick(performance.now());
    sambTick(performance.now());   // F22-YDELSE
    instTick();   // F22-YDELSE
    renderer.render(scene, camera);
    placeBadges();
    QA.lastCpu = performance.now() - c0;
    raf = requestAnimationFrame(loop);
  }

  function resize() { if (!container || !renderer) return; const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); applyCam(); }

  function init() {
    renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    const lite = (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 820) || /[?&]lite\b/.test(location.search);
    renderer.setPixelRatio(QA.base = Math.min(lite ? 1.6 : 2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    // 2.2 fase F (fund 12, ejerens valg 16/11): ACES-tone mapping med eksponering 0,6 overalt, så kobberet ser ens ud i
    // hovedscenen, kravspec-modellen og byggemenuens billeder. ?tm=0 viser de gamle farver; ?tme=… prøver en anden eksponering.
    const TMQ = new URLSearchParams(location.search);
    if (TMQ.get('tm') === '0') renderer.toneMapping = T.NoToneMapping;
    else { renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = parseFloat(TMQ.get('tme')) || TM_EXP; }
    renderer.domElement.className = 'gl3d';
    scene = new T.Scene();
    // Varm eftermiddagsdis: forreste del af scenen er skarp, horisonten bliver lys og luftig (dybde)
    scene.background = new T.Color(0xe6e6d2);
    scene.fog = new T.Fog(0xe6e6d2, 42, 90);
    camera = new T.OrthographicCamera(-10, 10, 6, -6, 0.1, 200);
    // miljø til bløde refleksioner i kobber og stål
    const pmrem = new T.PMREMGenerator(renderer);
    const env = new T.Scene();
    const cols = [0xf2f7ff, 0xdbe9ff, 0xffffff, 0x7fb052, 0xeaf3ff, 0xd9e8ff];
    env.add(new T.Mesh(new T.BoxGeometry(10, 10, 10), cols.map(c => new T.MeshBasicMaterial({ color: c, side: T.BackSide }))));
    const sunBox = new T.Mesh(new T.BoxGeometry(2, 0.5, 2), new T.MeshBasicMaterial({ color: 0xffffff })); sunBox.position.set(-2, 4.6, 1); env.add(sunBox);
    DL.envRT = pmrem.fromScene(env, 0.03); scene.environment = DL.envRT.texture;
    DL.pmrem = pmrem; DL.env = env; env.traverse(n => { if (n.material) [].concat(n.material).forEach(mt => { mt.userData.c0 = mt.color.clone(); }); });   // 2.2 I3: himmellyset i refleksionerne følger døgnet
    // Varmt værksted til kobberets refleksioner: ravgule vægge, mørkt trægulv, lyse vinduer
    const wenv = new T.Scene();
    wenv.add(new T.Mesh(new T.BoxGeometry(10, 10, 10), [0xf2bf94, 0xc48a62, 0xfff4e6, 0x24170e, 0xe9ad80, 0x8f6244].map(c => new T.MeshBasicMaterial({ color: c, side: T.BackSide }))));
    [[-4.7, 1.6, 1, 0.3, 3.2, 2.6, 0xffffff], [1.4, 1.2, 4.7, 2.6, 2.2, 0.3, 0xfff1d2], [0, 4.7, 0, 3, 0.3, 3, 0xfffaf0]].forEach(([x, y, z, w, h, d, c]) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: c })); b.position.set(x, y, z); wenv.add(b); });
    warmEnv = pmrem.fromScene(wenv, 0.02).texture;
    ['copper', 'copperD', 'brass'].forEach(k => { if (MAT[k]) { MAT[k].envMap = warmEnv; MAT[k].needsUpdate = true; } });
    // Lys (3D-grafikeren): gyldent sollys lidt lavere på himlen (længere, blødere skygger),
    // køligt himmellys og varmt genskin fra jorden, så skyggerne bliver blålige og solsiden varm
    scene.add(DL.hemi = new T.HemisphereLight(0xd6e6ff, 0xa08a55, 1.2));
    const sun = new T.DirectionalLight(0xffdcae, 2.55);
    sun.position.set(-12, 19, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(QA.mapSize = lite ? 1024 : 2048, QA.mapSize);
    Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 1, far: 80 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    scene.add(sun); scene.add(sun.target); sunL = sun; sun.shadow.camera.layers.enable(1);   // lag 1 = skygge-stedfortrædere (3D-grafikeren 4)
    const fill = new T.DirectionalLight(0xc4d8ff, 0.5); fill.position.set(14, 9, 2); scene.add(fill); DL.fill = fill;
    ['static', 'zones', 'objs', 'pipes', 'place', 'people', 'critters', 'brand', 'samb'].forEach(k => { groups[k] = new T.Group(); scene.add(groups[k]); });   // samb: F22-YDELSE
    groups.static.add(freezeTree(proxyShadows(buildStatic())));
    initLife();
    dagslysStart();   // 2.2 I3
    attach(renderer.domElement);
    window.addEventListener('resize', resize);
    QA.lite = lite; QA.pc = 0; renderer.shadowMap.autoUpdate = shadowEvery() === 1;
    const qm = /[?&]q=([0-3])/.exec(location.search); if (qm) { QA.fixed = true; setQuality(+qm[1]); }
  }

  // ------------------------------------------------------------------ 2.2 fase E: billeder til byggemenuen og landing
  // Én lille, delt renderer tegner hver model én gang (gennemsigtig baggrund) og gemmer billedet pr. type og signatur.
  // Højst 2 billeder pr. skærmbillede, så menuen ikke hakker. Rendereren frigives, når køen har været tom lidt.
  const TH = { R: null, sc: null, cam: null, env: null, cache: new Map(), pend: new Map(), q: [], run: false, idle: 0, S: 256, kGeo: null };
  const thumbKey = (type, o) => type + '|' + modelSig(Object.assign({ type }, o || {}));
  const hasModel = type => !!(MODELS[type] || KDECOR[type]);
  function thumbSetup() {
    if (TH.R) return true;
    try {
      const R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      R.setPixelRatio(1); R.setSize(TH.S, TH.S, false); R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 0.95;   /* 2.2 fase F: kobber som i hovedscenen (ACES 0,6 dér, andet lys her) */ R.setClearColor(0x000000, 0);
      const sc = new T.Scene(); sc.add(new T.HemisphereLight(0xfff1dc, 0x4a3a2c, 1.25));
      const dl = new T.DirectionalLight(0xffffff, 1.6); dl.position.set(3, 5, 4); sc.add(dl);
      const rim = new T.DirectionalLight(0xffc98a, 0.8); rim.position.set(-4, 3, -3); sc.add(rim);
      // eget varmt miljøkort (hovedscenens kort hører til en anden WebGL-kontekst og kan ikke bruges her)
      const wenv = new T.Scene();
      wenv.add(new T.Mesh(new T.BoxGeometry(10, 10, 10), [0xf2bf94, 0xc48a62, 0xfff4e6, 0x24170e, 0xe9ad80, 0x8f6244].map(c => new T.MeshBasicMaterial({ color: c, side: T.BackSide }))));
      [[-4.7, 1.6, 1, 0.3, 3.2, 2.6, 0xffffff], [1.4, 1.2, 4.7, 2.6, 2.2, 0.3, 0xfff1d2], [0, 4.7, 0, 3, 0.3, 3, 0xfffaf0]].forEach(([x, y, z, w, h, d, c]) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: c })); b.position.set(x, y, z); wenv.add(b); });
      const pm = new T.PMREMGenerator(R); TH.envRT = pm.fromScene(wenv, 0.02); TH.env = TH.envRT.texture; pm.dispose();
      wenv.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) [].concat(n.material).forEach(x => x.dispose()); });
      sc.environment = TH.env;
      TH.R = R; TH.sc = sc; TH.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
      return true;
    } catch (e) { console.warn('Miniaturer:', e); return false; }
  }
  function thumbFree() {
    if (TH.q.length || TH.run || !TH.R) return;
    try { if (TH.envRT) TH.envRT.dispose(); TH.R.dispose(); TH.R.forceContextLoss(); } catch (e) { /* ok */ }
    TH.R = TH.sc = TH.cam = TH.env = TH.envRT = null;
  }
  function thumbMake(type, o) {
    if (!thumbSetup()) return null;
    const g = new T.Group(), ticks = [], api = { tick: f => ticks.push(f) }, oo = Object.assign({ type }, o || {});
    if (!(kReady && KDECOR[type] && KDECOR[type](g))) MODELS[type](g, api, oo);
    ticks.forEach(f => { try { f(0, false, 0); } catch (e) { /* kun til billedet */ } });
    g.updateMatrixWorld(true);
    const bb = new T.Box3(), b1 = new T.Box3();
    g.traverseVisible(n => { if (!n.isMesh || n.isSprite || !n.geometry || n.userData.blob) return; const ge = n.geometry; if (!ge.boundingBox) ge.computeBoundingBox(); b1.copy(ge.boundingBox).applyMatrix4(n.matrixWorld); bb.union(b1); });
    if (bb.isEmpty()) return null;
    const sz = bb.getSize(V3()), ctr = bb.getCenter(V3());
    const sh = blob(Math.max(0.5, sz.x * 1.15), Math.max(0.5, sz.z * 1.15), bb.min.y + 0.01); sh.position.x = ctr.x; sh.position.z = ctr.z; g.add(sh);
    // kameraet ser skråt ned som i spillet og beskærer tæt om modellen
    const az = Math.PI / 4, el = 0.6, cam = TH.cam, D = 20;
    cam.position.set(ctr.x + Math.sin(az) * Math.cos(el) * D, ctr.y + Math.sin(el) * D, ctr.z + Math.cos(az) * Math.cos(el) * D); cam.lookAt(ctr); cam.updateMatrixWorld(true);
    const inv = cam.matrixWorldInverse, v = V3();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < 8; i++) { v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(inv); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
    const half = Math.max(x1 - x0, y1 - y0) / 2 * 1.08, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    Object.assign(cam, { left: cx - half, right: cx + half, top: cy + half, bottom: cy - half, near: Math.max(0.01, -z1 - 2), far: -z0 + 2 }); cam.updateProjectionMatrix();
    // materialer med hovedscenens miljøkort får billedets eget kort, mens der tegnes (og det gamle bagefter)
    const swap = [];
    g.traverse(n => { if (n.material) [].concat(n.material).forEach(mt => { if (mt.envMap && mt.envMap !== TH.env && mt.envMap.isRenderTargetTexture) { swap.push([mt, mt.envMap]); mt.envMap = TH.env; } }); });
    // F22-FX8 (C25): lysskær (sprites, additiv blending) og næsten usynligt glas gav en bleg, hvid dis på den gennemsigtige baggrund
    // (Vitrine, Lyskæde, Gulvlampe). De skjules, mens billedet tegnes; pærerne selv står stadig.
    const hid = [];
    g.traverse(n => { if (n.visible && (n.isSprite || (n.isMesh && n.material && !Array.isArray(n.material) && n.material.transparent && n.material.opacity < 0.3))) { hid.push(n); n.visible = false; } });
    TH.sc.add(g);
    let url = null;
    try { TH.R.render(TH.sc, cam); url = TH.R.domElement.toDataURL('image/png'); }
    finally {
      hid.forEach(n => { n.visible = true; });
      swap.forEach(([mt, e]) => { mt.envMap = e; });
      TH.sc.remove(g);
      // kun billedets egne geometrier og materialer frigives; delte (MAT, std-cache, Kenney) må ikke røres
      if (!TH.kGeo) { TH.kGeo = new Set(); Object.values(KM).forEach(k => k.scene.traverse(n => { if (n.geometry) TH.kGeo.add(n.geometry); })); }
      const shared = new Set(Object.values(MAT));
      g.traverse(n => {
        if (n.geometry && !n.isSprite && !n.geometry.userData.shared && !TH.kGeo.has(n.geometry)) n.geometry.dispose();
        if (n.material) [].concat(n.material).forEach(mt => { if (!shared.has(mt)) mt.dispose(); });
      });
    }
    return url;
  }
  function thumbPump() {
    if (TH.run) return; TH.run = true; clearTimeout(TH.idle);
    const step = () => {
      const t0 = performance.now(); let n = 0;
      while (TH.q.length && n < 2 && (n === 0 || performance.now() - t0 < 12)) {
        const j = TH.q.shift(); let url = null;
        try { url = thumbMake(j.type, j.o); } catch (e) { console.warn('Miniature', j.type, e); }
        TH.cache.set(j.k, url); TH.pend.delete(j.k); j.res(url); n++;
      }
      if (TH.q.length) requestAnimationFrame(step);
      else { TH.run = false; TH.idle = setTimeout(thumbFree, 4000); }
    };
    kLoad.then(() => requestAnimationFrame(step));   // Kenney-modeller (glTF) skal være indlæst først
  }
  function thumb(type, o) {
    if (!hasModel(type)) return Promise.resolve(null);
    const k = thumbKey(type, o);
    if (TH.cache.has(k)) return Promise.resolve(TH.cache.get(k));
    if (TH.pend.has(k)) return TH.pend.get(k);
    const p = new Promise(res => TH.q.push({ type, o, k, res }));
    TH.pend.set(k, p); thumbPump();
    return p;
  }
  // Landing: en lille støvsky rundt om foden, når en ny maskine sættes ned
  const reduceMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function landPuff(g) {
    if (!scene || reduceMotion() || QA.lv >= 3) return;
    const f = (bridge && bridge.fp(g.userData.type)) || { w: 1, h: 1 }, R0 = Math.max(f.w, f.h) * 0.45, N = 9, grp = new T.Group(), parts = [];
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 + Math.random() * 0.4, s = new T.Sprite(new T.SpriteMaterial({ map: puffTex(), color: 0xd9cfbf, transparent: true, opacity: 0, depthWrite: false })); s.userData = { a, d: R0 * (0.8 + Math.random() * 0.3), k: 0.8 + Math.random() * 0.5 }; grp.add(s); parts.push(s); }
    grp.position.copy(g.position); scene.add(grp);
    const t0 = performance.now(), dur = 900;
    const step = now => {
      const u = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - u, 3);
      parts.forEach(s => { const ud = s.userData, d = ud.d + e * 0.55 * ud.k; s.position.set(Math.cos(ud.a) * d, 0.08 + e * 0.25, Math.sin(ud.a) * d); s.scale.setScalar((0.22 + e * 0.5) * ud.k); s.material.opacity = (1 - u) * Math.min(1, u * 8) * 0.75; });
      if (u < 1 && grp.parent) requestAnimationFrame(step);
      else { scene.remove(grp); parts.forEach(s => s.material.dispose()); }
    };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------------ offentligt API
  window.Scene3D = {
    ok: true,
    // 2.1 (ejeren): levende 3D-model af hybridanlægget i kravspecifikationen. Modulerne kommer på, når man vælger dem.
    preview(el) {
      const R = new T.WebGLRenderer({ antialias: true, alpha: true }), w = el.clientWidth || 320, h = Math.round(Math.min(260, Math.max(180, w * 0.6)));
      R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); R.setSize(w, h); R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.35;   /* 2.2 fase F: allerede ACES; mørkere rum med eget lys, så eksponeringen er højere end i hovedscenen */ el.appendChild(R.domElement);
      const sc = new T.Scene(); sc.add(new T.HemisphereLight(0xfff1dc, 0x4a3a2c, 1.25)); const dl = new T.DirectionalLight(0xffffff, 1.6); dl.position.set(3, 5, 4); sc.add(dl);
      const rim = new T.DirectionalLight(0xffc98a, 0.8); rim.position.set(-4, 3, -3); sc.add(rim);
      if (warmEnv) sc.environment = warmEnv;
      const cam = new T.PerspectiveCamera(32, w / h, 0.1, 50); cam.position.set(3.7, 2.7, 4.9); cam.lookAt(0, 1.55, 0);
      const floor = new T.Mesh(new T.CircleGeometry(1.6, 40), new T.MeshStandardMaterial({ color: 0x7a5a3e, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; sc.add(floor);
      const pivot = new T.Group(); sc.add(pivot);
      let cur = null, pop = 0, run = true, sig = '';
      const stop = () => { run = false; try { R.dispose(); } catch (e) { /* ok */ } if (R.domElement.parentNode) R.domElement.remove(); };
      const set = hyb => {
        const s2 = JSON.stringify(hyb); if (s2 === sig) return; sig = s2;
        if (cur) { pivot.remove(cur); cur.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
        const g = new T.Group(); MODELS.hybrid(g, { tick() {} }, { hyb }); g.scale.setScalar({ lille: 0.9, stor: 1.06 }[hyb && hyb.size] || 1); cur = g; pivot.add(g); pop = 1;   // 2.2: hele anlægget lidt mindre/større, kedlen mest
      };
      let lastT = performance.now();
      const loop = now => {
        if (!run) return;
        if (!document.body.contains(R.domElement)) { requestAnimationFrame(t2 => { if (!document.body.contains(R.domElement)) stop(); else loop(t2); }); return; }
        const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
        pivot.rotation.y += dt * 0.45;
        if (pop > 0) { pop = Math.max(0, pop - dt * 2.5); pivot.scale.setScalar(1 + 0.07 * Math.sin(pop * Math.PI)); }
        R.render(sc, cam); requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      return { set, stop };
    },
    mount(el, br) {
      bridge = br; COLS = br.COLS; ROWS = br.ROWS;
      if (!kDone && !renderer) {
        container = el;
        el.innerHTML = '<div class="s3-loading"><span>🛠️</span>Bygger destilleriet …</div>';
        kLoad.then(() => { if (container === el && document.body.contains(el)) { el.innerHTML = ''; window.Scene3D.mount(el, br); } });
        return;
      }
      if (!renderer) { init(); const c = br.getCam(); if (c) { view.tx = +c.tx || 0; view.tz = +c.tz || 0; view.zoom = +c.zoom || 1.3; view.rot = ((c.rot | 0) % 4 + 4) % 4; } else if (el.clientWidth < 500) view.zoom = 1.0; }
      if (!rotTw) { rotQ = rotGoalQ = view.rot; wallRot = view.rot; }
      container = el;
      if (renderer.domElement.parentNode !== el) el.appendChild(renderer.domElement);
      overlay = document.createElement('div'); overlay.className = 'b3-layer'; el.appendChild(overlay);
      badgeEls.clear(); clusterEls.clear(); obstT = -1e9;
      resize();
      sync();
      updateWalls();
      if (!running) { running = true; clock.getDelta(); QA.last = 0; QA.cool = performance.now() + 2500; raf = requestAnimationFrame(loop); }   // opvarmning: de første sekunder (shader-kompilering) tæller ikke
    },
    sync,
    setBadges,
    resize: () => resize(),   // 2.2 fase A: kaldes, når scenens ramme ændrer størrelse uden window.resize
    showGhost, clearGhost: () => clearGhost(),
    // 2.2 fase E: miniaturebilleder (dataURL eller null) og felt under et skærmpunkt (til træk fra byggemenuen)
    thumb, hasModel, thumbCached: (type, o) => { const k = thumbKey(type, o); return TH.cache.has(k) ? TH.cache.get(k) : undefined; },
    tileAtXY(x, y) { if (!renderer || !camera) return [null, null]; return tileAt({ clientX: x, clientY: y }); },
    sync2: () => sync(),
    // 2.2 fase B: zoom/fit/frame/focus/rotate er bløde; {snap:true} hopper (tests). prefers-reduced-motion hopper altid.
    zoom(f, opt) { camTo({ zoom: (camGoal ? camGoal.zoom : view.zoom) * f }, opt); },
    rotate(d, opt) {
      rotGoalQ += d; view.rot = ((rotGoalQ % 4) + 4) % 4;   // heltallet gemmes; flere hurtige tryk lægges sammen
      if ((opt && opt.snap) || reducedMotion() || !running) { rotTw = null; rotQ = rotGoalQ = view.rot; wallRot = view.rot; applyCam(); updateWalls(); return; }
      rotTw = { from: rotQ, t0: performance.now() };
    },
    // Vis alt: zoom ud til en kasse om alle bygninger og maskiner (set fra kameraets vinkel)
    fit(opt) {
      const w = container ? container.clientWidth : 800, h = container ? container.clientHeight : 500, aspect = w / h;
      const pts = [];
      bridge.SECTIONS.forEach(s0 => { const i = bridge.zoneInfo(s0.id); if (!i.built) return; const R = i.rect; pts.push([R.c, R.r], [R.c + R.w, R.r + R.h], [R.c + R.w, R.r], [R.c, R.r + R.h]); });
      bridge.objs().forEach(o => { const f = bridge.fpo(o); pts.push([o.c, o.r], [o.c + f.w, o.r + f.h]); });
      if (!pts.length) { camTo({ zoom: Math.max(0.6, Math.min(0.9, 0.62 * (h / w) / 0.55)), tx: 0.5, tz: 0.5 }, opt); return; }
      const az = Math.PI / 4 + view.rot * Math.PI / 2, el = 0.68;
      const rx = [Math.cos(az), 0, -Math.sin(az)], up = [-Math.sin(el) * Math.sin(az), Math.cos(el), -Math.sin(el) * Math.cos(az)];
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      pts.forEach(([c, r]) => { x0 = Math.min(x0, wx(c)); x1 = Math.max(x1, wx(c)); z0 = Math.min(z0, wz(r)); z1 = Math.max(z1, wz(r)); });
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      let sx = 0, sy = 0;
      [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(([x, z]) => [0, 3.2].forEach(y => {
        const dx = x - cx, dz = z - cz;
        sx = Math.max(sx, Math.abs(dx * rx[0] + dz * rx[2]));
        sy = Math.max(sy, Math.abs(dx * up[0] + y * up[1] + dz * up[2]));
      }));
      const vh = Math.max(2 * sy, 2 * sx / aspect) * 1.12;
      fitZ = clampZ(Math.max(0.22, Math.min(1.6, 12 / vh)));   // 2.2 fase D
      camTo({ zoom: fitZ, tx: cx, tz: cz }, opt);
    },
    // Vis et helt område (fx bygningen, man placerer i), også på en smal telefon. Ekstra luft på mobil, fordi placeringslinjen dækker en del af scenen
    frame(c, r, w, h, opt) {
      const W = container ? container.clientWidth : 800, H = container ? container.clientHeight : 500, aspect = W / H;
      const az = Math.PI / 4 + view.rot * Math.PI / 2, el = 0.68;
      const rx = [Math.cos(az), 0, -Math.sin(az)], up = [-Math.sin(el) * Math.sin(az), Math.cos(el), -Math.sin(el) * Math.cos(az)];
      const x0 = wx(c), x1 = wx(c + w), z0 = wz(r), z1 = wz(r + h), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      let sx = 0, sy = 0;
      [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(([x, z]) => [0, 3.2].forEach(y => { const dx = x - cx, dz = z - cz; sx = Math.max(sx, Math.abs(dx * rx[0] + dz * rx[2])); sy = Math.max(sy, Math.abs(dx * up[0] + y * up[1] + dz * up[2])); }));
      const vh = Math.max(2 * sy, 2 * sx / aspect) * (W < 600 ? 1.3 : 1.12);
      camTo({ zoom: Math.max(0.22, Math.min(1.6, 12 / vh)), tx: cx, tz: cz }, opt);
    },
    focus(c, r, minZoom, opt) { const z = camGoal ? camGoal.zoom : view.zoom; camTo({ tx: wx(c), tz: wz(r), zoom: minZoom ? Math.max(z, minZoom) : z }, opt); },
    tasteInfo: () => people.filter(p => p.visitor || p.guide || p.zone === 'smagehus').map(p => ({ c: p.c, r: p.r, hold: p.holdP || 0, host: !!(p.guide || (!p.visitor && p.zone === 'smagehus')), roam: p.roamTo || null, seat: !!p.seat, taste: !!p.taste, stage: p.stage, path: p.path.length, wait: +p.wait.toFixed(1) })),   /* test (2.2 smagehus) */
    drawInfo(skjul) { if (!renderer) return null;
      // F22-VAEG: hovedpas og skyggepas måles hver for sig (ét billede uden og ét med skyggekort)
      const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; renderer.render(scene, camera); const mainC = renderer.info.render.calls, mainT = renderer.info.render.triangles;
      renderer.shadowMap.needsUpdate = true; renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, camera); const SHC = { calls: renderer.info.render.calls - mainC }; renderer.info.autoReset = true; renderer.shadowMap.autoUpdate = au; if (skjul !== undefined && groups.pipes) groups.pipes.visible = !skjul; const ri = renderer.info.render; let pm = 0; const vis = groups.pipes && (groups.pipes.userData.sets || []).find(S => S.visible); vis && vis.traverse(o => { if (o.isMesh && o.layers.mask === 1) pm++; }); const bb = vis ? new T.Box3().setFromObject(vis) : null; return { calls: mainC, tris: mainT, shadowCalls: SHC.calls, zoneMs: groups.zoneMs, pipeMeshes: pm, bb: bb && !bb.isEmpty() ? [bb.min.toArray().map(v => +v.toFixed(2)), bb.max.toArray().map(v => +v.toFixed(2))] : null }; },   // 2.2 RB: test af draw calls (rørbro)
    badgeBench(n = 500) { const t0 = performance.now(); for (let i = 0; i < n; i++) placeBadges(); return (performance.now() - t0) / n; },   // test (2.2 fase D): ms pr. placering af boblerne
    // F22-VAEG: test af bagte vægge. vaegBag(false) viser de enkelte vægge (som før), vaegBag(true) de bagte; uden argument kun status
    vaegBag(on) { if (on !== undefined) { WALL_BAKE = !!on; zoneById.forEach(bakeSync); } const st = []; zoneById.forEach((g, id) => { const C = g.userData.bkCache || {}; st.push([id, Object.keys(C).length, Object.values(C).some(b => b.visible), (g.userData.bakeW || []).filter(w => wallAnim.has(w)).length]); }); return { on: WALL_BAKE, anim: wallAnim.size, zones: st }; },
    get camBusy() { return !!(camGoal || rotTw || glide); },   // test: kameraet bevæger sig stadig
    // Holdet og brygmesteren jubler (store øjeblikke som et stjernemål)
    cheer(sec = 2.5) { cheerUntil = lastPeopleT + sec; },
    // Lastbil ved levering ('delivery'), eksport ('export') og grossistsalg ('grossist'). Kø med loft, så mange kald ikke giver kaos (3D-grafikeren 3)
    truck(kind) { truckCall(kind); },
    livInfo() { if (!renderer) return null; const r = () => { renderer.render(scene, camera); return [renderer.info.render.calls, renderer.info.render.triangles]; }, L = []; scene.traverse(o => { if (o.userData.fl && o.visible) L.push(o); }); const med = r(); L.forEach(o => { o.visible = false; }); const vB = FL.badge && FL.badge.visible, vG = FL.grp && FL.grp.visible; if (FL.badge) FL.badge.visible = false; if (FL.grp) FL.grp.visible = false; const uden = r(); L.forEach(o => { o.visible = true; }); if (FL.badge) FL.badge.visible = vB; if (FL.grp) FL.grp.visible = vG; return { med, uden, maskinliv: L.length, maerker: FL.badge ? FL.badge.count : 0, pynt: FL.grp ? FL.grp.children.map(c => c.count) : [] }; },   // F22-LIV: test (draw calls med/uden)
    mkInfo() { if (!renderer || !MK.g) return null; const r = () => { renderer.render(scene, camera); return [renderer.info.render.calls, renderer.info.render.triangles]; }, med = r(); MK.g.visible = false; const uden = r(); MK.g.visible = true; return { spot: MK.spot && [MK.spot.c, MK.spot.r], gate: MK.gate, info: MK.info, flagY: MK.flagY, med, uden, plakat: !!(MK.poster && MK.poster.visible), label: !!(MK.lbl && MK.lbl.visible) }; },   // F22-MARK3D: test (draw calls med/uden marketing-pynten)
    // F22-YDELSE: samlet tegning af maskinerne. samb(false) slår den fra (som før), samb(true) til; uden argument kun status
    samb(on) { if (on !== undefined) { SAMB.on = !!on; SAMB.dirty = true; SAMB.t = -1e9; if (!on) sambClear(); } return { on: SAMB.on, meshes: SAMB.meshes.length, roots: SAMB.roots.length, ude: SAMB.roots.filter(R => !R.on).length, dele: SAMB.roots.reduce((a, R) => a + R.src.length, 0), ms: SAMB.ms }; },
    inst(on) { if (on !== undefined) { INSTG.on = !!on; INSTG.n = 0; instTick(); } return { on: INSTG.on, blobs: INSTG.bl.length, gloed: INSTG.gl.length }; },   // F22-YDELSE
    get quality() { return QA.lv; },
    get cpu() { return QA.lastCpu; }, get livMs() { return LV.ms || 0; },   // 2.2 I2: billedtid i ms (til måling før/efter)
    get renderer() { return renderer; },
    get scene() { return scene; },
    get camera() { return camera; },
    get view() { return view; },
    // testhjælpere: skærmkoordinater for en maskine eller et felt
    screenOf(uid) { const g = objById.get(uid); if (!g) return null; const v = g.position.clone(); v.y += 0.4; v.project(camera); const r = renderer.domElement.getBoundingClientRect(); return [r.left + (v.x * 0.5 + 0.5) * r.width, r.top + (-v.y * 0.5 + 0.5) * r.height]; },
    // 2.2 H2: hvor Kobbi står på skærmen (over hovedet), og hans felt/mål (til test)
    fejlDamp(uid, sek) { FEJLD.set(uid, Date.now() + (sek || 20) * 1000); },   // 2.2 H4
    fejlInfo() { return [...FEJLD.keys()]; },
    kobbiScreen() { if (!kobbi || !kobbi.visible || !renderer) return null; const v = kobbi.position.clone(); v.y += 0.65; v.project(camera); const r = renderer.domElement.getBoundingClientRect(); return [r.left + (v.x * 0.5 + 0.5) * r.width, r.top + (-v.y * 0.5 + 0.5) * r.height]; },
    dagslys(h) { if (h !== undefined) DL.tid = h === null ? null : +h; dagslys(dagslysTid()); return { tid: dagslysTid(), lamp: Math.round(DL.lamp * 100) / 100, sol: sunL && +sunL.intensity.toFixed(2), himmel: DL.hemi && +DL.hemi.intensity.toFixed(2), bg: scene && '#' + scene.background.getHexString() }; },   // 2.2 I3
    PYNT: PYNT_NIVEAU, pyntVis(list) { pyntVis(list); },   // 2.2 I4
    puds(uid, ms) { pudsGlimt(uid, ms || 3000); },
    // 2.2 J1: gæster med ønsker. gaester([{id}]) = hvem der skal være her; gaestGlad(id) = smil, før gæsten går; gaestPos() = skærmpunkter i scenens ramme
    gaester(list) { wishList = (list || []).map(w => ({ id: w.id })); },
    // 2.2 BAR: barGaester([{id, wish, glas}]) = hvem der er i baren. En gæst med ønske (wish = gæstens id i fasej) bliver til en bargæst med det samme,
    // så figuren går fra butikken til baren i stedet for ud. barPos() = skærmpunkter til boblerne; barSat(id) = sidder gæsten på sin barstol?
    barGaester(list) {
      barList = (list || []).map(e => ({ id: e.id, wish: e.wish || null, glas: !!e.glas, sid: !!e.sid }));
      barList.forEach(e => { if (!e.wish || people.some(p => p.bar && p.bar.id === e.id)) return; const p = people.find(q => q.wish && q.wish.id === e.wish); wishList = wishList.filter(w => w.id !== e.wish); if (!p) return;
        p.wish = null; p.bar = { id: e.id }; p.wait = 0.3; p.tasteNext = false; p.seatNext = null; if (p.path.length > 1) p.path = p.path.slice(0, 1); sayIcon(p, clock.getElapsedTime(), '🍸'); });
    },
    barPos() { if (!camera || !container) return []; return people.filter(p => p.bar && !p.bar.leave).map(p => { const s = wishScreen(p.g.position.x, p.g.position.y + (p.bar.sat ? 1.05 : 1.25), p.g.position.z); return { id: p.bar.id, x: s[0], y: s[1], sat: !!p.bar.sat }; }).filter(q => q.x > -50); },
    barSat(id) { return people.some(p => p.bar && p.bar.id === id && p.bar.sat); },
    barDbg() { return people.filter(p => p.bar).map(p => ({ id: p.bar.id, c: p.c, r: p.r, path: p.path.length, wait: +(p.wait || 0).toFixed(1), spot: p.bar.spot ? [p.bar.spot.c, p.bar.spot.r] : null, sat: !!p.bar.sat, leave: !!p.bar.leave, x: +p.g.position.x.toFixed(1), z: +p.g.position.z.toFixed(1) })); },   // til test (læser kun)
    gaestGlad(id, ic) { const p = people.find(q => q.wish && q.wish.id === id); if (p) { p.wish.glad = true; sayIcon(p, clock.getElapsedTime(), ic || '😊'); } },
    gaestPos() { if (!camera || !container) return []; return people.filter(p => p.wish && !p.wish.leave).map(p => { const s = wishScreen(p.g.position.x, p.g.position.y + 1.25, p.g.position.z); return { id: p.wish.id, x: s[0], y: s[1], at: !p.path.length && !!p.wish.spot && p.c === p.wish.spot[0] && p.r === p.wish.spot[1] }; }); },
    skiltPos() { if (!camera || !container || !jSign) return null; const s = wishScreen(jSign.x, jSign.y, jSign.z); return s[2] < 1 ? s : null; },
    get zoomNu() { return view.zoom; }, patInfo() { return { varianter: PAT.cache.size }; },   // 2.2 I5
    kobbiInfo() { return { visible: !!(kobbi && kobbi.visible), spot: KB.spot, key: KB.key, kind: KB.tgt && KB.tgt.kind, hopping: !!KB.hop }; },
    tileScreen(c, r0) { const v = V3(wx(c) + 0.5, floorY(c, r0), wz(r0) + 0.5).project(camera); const r = renderer.domElement.getBoundingClientRect(); return [r.left + (v.x * 0.5 + 0.5) * r.width, r.top + (-v.y * 0.5 + 0.5) * r.height]; }
  };
})();
