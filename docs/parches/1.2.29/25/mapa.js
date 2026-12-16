// ⚙ Ajustes › «Mapa de conexiones»: el mapa de la cabina (MeDios, Samsung y Sony, ATEM, PC Laptop,
// consola, switch…). Solo es el dibujo: no revisa si algo está conectado; todas las líneas van con flujo.
// Cada cuadro se puede arrastrar (mouse o dedo) y sus cables se vuelven a trazar buscando el mejor
// camino. Las posiciones se guardan en esta PC; «Acomodar como estaba» las devuelve.
(() => {
  const box = document.getElementById('mapaVivo');
  if (!box) return;
  const NS = 'http://www.w3.org/2000/svg';
  const VB = { w: 1220, h: 730 };
  const CLAVE = 'medios-mapa-posiciones-v1';
  const TIPOS = ['hdmi', 'net', 'usb', 'aud', 'new'];
  const ver = window.NOVEDADES && window.NOVEDADES[0] ? 'MeDios ' + window.NOVEDADES[0].v : 'MeDios';

  const t = (x, y, txt, cls, extra = '') => `<text class="${cls}" x="${x}" y="${y}"${extra}>${txt}</text>`;
  const titulo = (w, y, txt, size) => t(w / 2, y, txt, 'mv-dt', size ? ` style="font-size:${size}px"` : '');
  const sub = (w, y, txt) => t(w / 2, y, txt, 'mv-ds');
  const pin = (y, n, txt, nuevo) => `<circle class="mv-pin${nuevo ? ' mv-nuevo' : ''}" cx="32" cy="${y}" r="12"/>${t(32, y + 4, n, 'mv-pn')}${t(54, y + 4, txt, 'mv-dl')}`;

  // ---- Equipos (posición original = la del mapa de la presentación) ----
  const NODOS = [
    { id: 'mon', x: 40, y: 50, w: 200, h: 60, html: (w) => titulo(w, 27, 'Monitor principal') + sub(w, 46, 'donde se maneja MeDios') },
    { id: 'sam', x: 40, y: 150, w: 200, h: 60, html: (w) => titulo(w, 27, 'Samsung') + sub(w, 46, 'pantalla del templo') },
    { id: 'sony', x: 40, y: 250, w: 200, h: 60, html: (w) => titulo(w, 27, 'Sony') + sub(w, 46, 'pantalla del templo') },
    { id: 'medios', x: 380, y: 140, w: 300, h: 190, cls: 'mv-main', html: (w) => titulo(w, 36, 'PC de MeDios', 20) + sub(w, 58, ver)
      + t(24, 96, '• Letras, Biblia, videos, temporizador', 'mv-dl') + t(24, 120, '• Decide qué sale en cada pantalla', 'mv-dl')
      + t(24, 144, '• Recibe la imagen del ATEM', 'mv-dl') + t(24, 168, '• OBS para la transmisión', 'mv-dl') },
    { id: 'cam', x: 860, y: 20, w: 300, h: 64, html: (w) => titulo(w, 29, 'Cámaras') + sub(w, 48, 'salida HDMI') },
    { id: 'atem', x: 860, y: 140, w: 300, h: 200, html: (w) => titulo(w, 32, 'ATEM Mini', 20) + sub(w, 53, 'mezclador de video · sin red')
      + pin(92, '·', 'Cámaras') + pin(128, '6', 'Pantalla BDMI · MeDios') + pin(158, '4', 'PC Laptop · 2º arte', true) },
    { id: 'sw', x: 400, y: 460, w: 200, h: 60, html: (w) => titulo(w, 27, 'Switch de red') + sub(w, 46, 'MeDios y PC Laptop') },
    { id: 'router', x: 400, y: 610, w: 200, h: 60, html: (w) => titulo(w, 27, 'Router Wi-Fi') + sub(w, 46, 'internet') },
    { id: 'intf', x: 560, y: 380, w: 170, h: 54, html: (w) => titulo(w, 24, 'Interfaz de audio', 15) + sub(w, 42, 'USB-C') },
    { id: 'laptop', x: 40, y: 430, w: 240, h: 120, cls: 'mv-nuevo', html: (w) => titulo(w, 32, 'PC Laptop', 19) + sub(w, 53, 'Letras remoto')
      + t(20, 82, '• Maneja las letras', 'mv-dl') + t(20, 104, '• Su HDMI es salida de MeDios', 'mv-dl') },
    { id: 'consola', x: 860, y: 520, w: 300, h: 100, html: (w) => titulo(w, 32, 'Consola de audio') + sub(w, 55, 'micrófonos e instrumentos') + sub(w, 80, 'salida principal → bocinas') },
  ];
  // ---- Cables: de → a, tipo, etiqueta (líneas), si va en las dos direcciones, y su dibujo a mano ----
  const CABLES = [
    { de: 'medios', a: 'mon', t: 'hdmi', lb: ['HDMI'], orig: ['M430 140V80H244', [[330, 70, 'middle']]] },
    { de: 'medios', a: 'sam', t: 'hdmi', lb: ['HDMI'], grupo: 'pant', orig: ['M380 230H300V180H244', [[342, 220, 'middle']]] },
    { de: 'medios', a: 'sony', t: 'hdmi', grupo: 'pant', orig: ['M380 230H300V280H244', []] },
    { de: 'medios', a: 'atem', t: 'hdmi', lb: ['HDMI · Pantalla BDMI'], orig: ['M680 268H856', [[768, 258, 'middle']]] },
    { de: 'atem', a: 'medios', t: 'usb', lb: ['USB-C · imagen del ATEM'], orig: ['M860 196H684', [[770, 186, 'middle']]] },
    { de: 'cam', a: 'atem', t: 'hdmi', lb: ['HDMI'], orig: ['M950 84V136', [[1010, 116, 'middle']]] },
    { de: 'cam', a: 'atem', t: 'hdmi', orig: ['M1070 84V136', []] },
    { de: 'laptop', a: 'atem', t: 'new', lb: ['HDMI · 2º arte: lo elige MeDios en «Enviar a» y llega por la red'], orig: ['M160 550V705H1190V298H1166', [[675, 694, 'middle']]] },
    { de: 'sw', a: 'medios', t: 'net', ambos: true, lb: ['Ethernet'], orig: ['M500 456V330', [[488, 398, 'end']]] },
    { de: 'laptop', a: 'sw', t: 'net', ambos: true, lb: ['Ethernet'], orig: ['M280 490H396', [[338, 480, 'middle']]] },
    { de: 'router', a: 'sw', t: 'net', ambos: true, lb: ['Ethernet · internet'], orig: ['M500 606V520', [[512, 568, 'start']]] },
    { de: 'medios', a: 'consola', t: 'aud', lb: ['Audio 3.5 mm', '(solo MeDios)'], orig: ['M680 312H760V560H856', [[772, 420, 'start'], [772, 436, 'start']]] },
    { de: 'consola', a: 'intf', t: 'aud', lb: ['Mezcla de', 'la consola', 'cable XLR'], orig: ['M860 592H700V434', [[690, 512, 'end'], [690, 528, 'end'], [690, 544, 'end']]] },
    { de: 'intf', a: 'medios', t: 'usb', lb: ['USB-C'], orig: ['M640 380V334', [[652, 362, 'start']]] },
  ];
  const porId = Object.fromEntries(NODOS.map((n) => [n.id, n]));
  const ORIGINAL = Object.fromEntries(NODOS.map((n) => [n.id, { x: n.x, y: n.y }]));
  const movido = () => NODOS.some((n) => n.x !== ORIGINAL[n.id].x || n.y !== ORIGINAL[n.id].y);
  try { const g = JSON.parse(localStorage.getItem(CLAVE) || '{}'); for (const [id, p] of Object.entries(g)) if (porId[id] && p) Object.assign(porId[id], { x: +p.x, y: +p.y }); } catch {}

  // ---- Dibujo: cables abajo, etiquetas encima de las líneas, cuadros arriba de todo ----
  box.innerHTML = `<svg viewBox="0 0 ${VB.w} ${VB.h}" role="img" aria-label="Mapa de conexiones">
    <defs>${TIPOS.map((x) => `<marker id="mv-a-${x}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="${x === 'new' ? 4 : 5}" markerHeight="${x === 'new' ? 4 : 5}" orient="auto-start-reverse"><path class="mv-ah-${x}" d="M0 0L10 5L0 10z"/></marker>`).join('')}</defs>
    <g class="mv-capa-cables"></g><g class="mv-capa-etq"></g><g class="mv-capa-nodos"></g></svg>`;
  const svg = box.querySelector('svg');
  const [capaCab, capaEtq, capaNod] = svg.querySelectorAll(':scope > g');
  const mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  for (const c of CABLES) {
    const g = mk('g', { class: 'mv-ln', 'data-t': c.t });
    c.cab = mk('path', { class: 'mv-cab', 'marker-end': `url(#mv-a-${c.t})` });
    if (c.ambos) c.cab.setAttribute('marker-start', `url(#mv-a-${c.t})`);
    c.flow = mk('path', { class: 'mv-flow' });
    g.append(c.cab, c.flow); capaCab.appendChild(g);
    const ge = mk('g', { class: 'mv-ln', 'data-t': c.t });
    c.textos = (c.lb || []).map((txt) => { const e = mk('text', { class: 'mv-lb' }); e.textContent = txt; ge.appendChild(e); return e; });
    capaEtq.appendChild(ge);
  }
  const nudo = mk('circle', { r: '5.5', class: 'mv-nudo' }); capaCab.appendChild(nudo);
  const unidas = mk('text', { class: 'mv-lb mv-hdmi', 'text-anchor': 'middle' }); unidas.textContent = 'unidas: muestran lo mismo';
  for (const n of NODOS) {
    const g = mk('g', { class: 'mv-nodo' }); g.dataset.id = n.id;
    g.innerHTML = `<rect class="mv-dev${n.cls ? ' ' + n.cls : ''}" width="${n.w}" height="${n.h}" rx="${n.h > 90 ? 18 : 14}"/>` + n.html(n.w);
    n.g = g; capaNod.appendChild(g);
  }
  capaNod.appendChild(unidas);

  // ---- Trazado de cables (líneas rectas en ángulo, sin pasar por encima de otros cuadros) ----
  const LADOS = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] };
  const STUB = 24, GAP = 4, PAD = 10;
  const puerto = (n, s, f) => s === 'L' ? [n.x - GAP, n.y + f * n.h] : s === 'R' ? [n.x + n.w + GAP, n.y + f * n.h] : s === 'T' ? [n.x + f * n.w, n.y - GAP] : [n.x + f * n.w, n.y + n.h + GAP];
  const cajaCorta = (n) => ({ l: n.x - PAD, t: n.y - PAD, r: n.x + n.w + PAD, b: n.y + n.h + PAD });
  const cruza = ([x1, y1], [x2, y2], c) => {
    if (y1 === y2) return y1 > c.t && y1 < c.b && Math.max(x1, x2) > c.l && Math.min(x1, x2) < c.r;
    return x1 > c.l && x1 < c.r && Math.max(y1, y2) > c.t && Math.min(y1, y2) < c.b;
  };
  const limpia = (pts) => {
    const r = [];
    for (const p of pts) {
      const q = r[r.length - 1];
      if (q && Math.abs(q[0] - p[0]) < 0.5 && Math.abs(q[1] - p[1]) < 0.5) continue;
      r.push([Math.round(p[0] * 2) / 2, Math.round(p[1] * 2) / 2]);
    }
    for (let i = r.length - 2; i > 0; i--) { const [a, b, c] = [r[i - 1], r[i], r[i + 1]]; if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) r.splice(i, 1); }
    return r;
  };
  let usados = [];
  function puntaje(pts, A, B, grupo) {
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      s += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
      for (const n of NODOS) {
        if ((n === A && i === 0) || (n === B && i === pts.length - 2)) continue;
        if (cruza(p, q, cajaCorta(n))) s += 1400;
      }
      for (const u of usados) {
        if (grupo && u.grupo === grupo) continue;
        const [a, b] = u.seg;
        if (p[1] === q[1] && a[1] === b[1] && Math.abs(p[1] - a[1]) < 7) { const o = Math.min(Math.max(p[0], q[0]), Math.max(a[0], b[0])) - Math.max(Math.min(p[0], q[0]), Math.min(a[0], b[0])); if (o > 8) s += 220 + o; }
        if (p[1] === q[1] && a[0] === b[0] && a[0] > Math.min(p[0], q[0]) + 2 && a[0] < Math.max(p[0], q[0]) - 2 && p[1] > Math.min(a[1], b[1]) + 2 && p[1] < Math.max(a[1], b[1]) - 2) s += 280;
        if (p[0] === q[0] && a[1] === b[1] && a[1] > Math.min(p[1], q[1]) + 2 && a[1] < Math.max(p[1], q[1]) - 2 && p[0] > Math.min(a[0], b[0]) + 2 && p[0] < Math.max(a[0], b[0]) - 2) s += 280;
        if (p[0] === q[0] && a[0] === b[0] && Math.abs(p[0] - a[0]) < 7) { const o = Math.min(Math.max(p[1], q[1]), Math.max(a[1], b[1])) - Math.max(Math.min(p[1], q[1]), Math.min(a[1], b[1])); if (o > 8) s += 220 + o; }
      }
    }
    for (const p of pts) if (p[0] < 8 || p[0] > VB.w - 8 || p[1] < 8 || p[1] > VB.h - 8) s += 2000;
    return s + (pts.length - 2) * 28;
  }
  function candidatos(p0, s0, p1, s1, fijoX, fijoY) {
    const [dx0, dy0] = LADOS[s0], [dx1, dy1] = LADOS[s1];
    const a = [p0[0] + dx0 * STUB, p0[1] + dy0 * STUB], b = [p1[0] + dx1 * STUB, p1[1] + dy1 * STUB];
    const xs = new Set([(a[0] + b[0]) / 2]), ys = new Set([(a[1] + b[1]) / 2]);
    if (fijoX != null) { xs.clear(); xs.add(fijoX); }
    if (fijoY != null) { ys.clear(); ys.add(fijoY); }
    if (fijoX == null && fijoY == null) for (const n of NODOS) { xs.add(n.x - PAD - 14); xs.add(n.x + n.w + PAD + 14); ys.add(n.y - PAD - 14); ys.add(n.y + n.h + PAD + 14); }
    const medios = [];
    if (fijoX == null && fijoY == null) medios.push([[b[0], a[1]]], [[a[0], b[1]]]);
    if (fijoY == null) for (const x of xs) medios.push([[x, a[1]], [x, b[1]]]);
    if (fijoX == null) for (const y of ys) medios.push([[a[0], y], [b[0], y]]);
    return medios.map((m) => limpia([p0, a, ...m, b, p1]));
  }
  function mejor(c, lados, fs) {
    const A = porId[c.de], B = porId[c.a];
    let best = null;
    const pares = lados ? [lados] : Object.keys(LADOS).flatMap((s0) => Object.keys(LADOS).map((s1) => [s0, s1]));
    for (const [s0, s1] of pares) {
      const p0 = puerto(A, s0, fs ? fs[0] : 0.5), p1 = puerto(B, s1, fs ? fs[1] : 0.5);
      const fx = c.fijoX != null && (s0 === 'L' || s0 === 'R') ? c.fijoX : null;
      const fy = c.fijoY != null && (s0 === 'T' || s0 === 'B') ? c.fijoY : null;
      for (const pts of candidatos(p0, s0, p1, s1, fx, fy)) {
        const v0 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]], d0 = LADOS[s0];
        if (v0[0] * d0[0] + v0[1] * d0[1] <= 0) continue;
        const k = pts.length, v1 = [pts[k - 2][0] - pts[k - 1][0], pts[k - 2][1] - pts[k - 1][1]], d1 = LADOS[s1];
        if (v1[0] * d1[0] + v1[1] * d1[1] <= 0) continue;
        const ca = [A.x + A.w / 2, A.y + A.h / 2], cb = [B.x + B.w / 2, B.y + B.h / 2];
        const mira = (d0[0] * (cb[0] - ca[0]) + d0[1] * (cb[1] - ca[1]) < 0 ? 160 : 0) + (d1[0] * (ca[0] - cb[0]) + d1[1] * (ca[1] - cb[1]) < 0 ? 160 : 0);
        const sc = puntaje(pts, A, B, c.grupo) + mira;
        if (!best || sc < best.sc) best = { sc, pts, s0, s1 };
      }
    }
    return best;
  }
  // Convierte un recorrido «M x y H x V y…» en puntos.
  function leeRuta(d) {
    const pts = []; let x = 0, y = 0;
    for (const [, cmd, a, b] of d.matchAll(/([MHV])\s*(-?[\d.]+)(?:[ ,](-?[\d.]+))?/g)) {
      if (cmd === 'M') { x = +a; y = +b; } else if (cmd === 'H') x = +a; else y = +a;
      pts.push([x, y]);
    }
    return pts;
  }
  function trazar() {
    if (!movido()) { pintarOriginal(); return; }
    // Solo se vuelven a trazar los cables de los cuadros que se movieron (o los que un cuadro movido tapa).
    const mov = new Set(NODOS.filter((n) => n.x !== ORIGINAL[n.id].x || n.y !== ORIGINAL[n.id].y).map((n) => n.id));
    for (const c of CABLES) {
      c.fijoX = c.fijoY = null;
      c.op = c.op || leeRuta(c.orig[0]);
      c.usaOrig = !mov.has(c.de) && !mov.has(c.a) && !c.op.some((p, i) => i > 0 && NODOS.some((n) => mov.has(n.id) && cruza(c.op[i - 1], p, cajaCorta(n))));
    }
    for (const c of CABLES) if (c.grupo && CABLES.some((o) => o.grupo === c.grupo && !o.usaOrig)) c.usaOrig = false;
    const AUTO = CABLES.filter((c) => !c.usaOrig);
    const fijos = () => CABLES.filter((c) => c.usaOrig).flatMap((c) => c.op.slice(1).map((p, i) => ({ seg: [c.op[i], p], grupo: c.grupo })));
    // 1) Lados de cada cable.
    usados = fijos();
    for (const c of AUTO) { const r = mejor(c); c.s0 = r.s0; c.s1 = r.s1; c.pts = r.pts; }
    const grupos = {};
    for (const c of AUTO) if (c.grupo) (grupos[c.grupo] = grupos[c.grupo] || []).push(c);
    for (const lista of Object.values(grupos)) { const s = lista[0].s0; for (const c of lista) { c.s0 = s; const r = mejor(c, [s, c.s1]); c.s1 = r.s1; } }
    // 2) Repartir los puertos a lo largo de cada lado, ordenados según hacia dónde van.
    const enLado = {};
    const anota = (n, s, c, fin) => { const k = n + s; (enLado[k] = enLado[k] || []).push({ c, fin }); };
    for (const c of AUTO) { anota(c.de, c.s0, c, 0); anota(c.a, c.s1, c, 1); }
    for (const [k, lista] of Object.entries(enLado)) {
      const s = k.slice(-1), vertical = s === 'L' || s === 'R';
      const otro = (e) => { const n = porId[e.fin ? e.c.de : e.c.a]; return vertical ? n.y + n.h / 2 : n.x + n.w / 2; };
      const items = [];
      for (const e of lista) { const g = e.c.grupo && !e.fin ? items.find((i) => i.grupo === e.c.grupo) : null; if (g) g.es.push(e); else items.push({ grupo: e.fin ? null : e.c.grupo, es: [e] }); }
      for (const it of items) it.o = it.es.reduce((sum, e) => sum + otro(e), 0) / it.es.length;
      items.sort((a, b) => a.o - b.o);
      items.forEach((it, i) => { const f = items.length === 1 ? 0.5 : 0.2 + 0.6 * i / (items.length - 1); for (const e of it.es) e.c[e.fin ? 'f1' : 'f0'] = f; });
    }
    // 3) Los cables de un grupo (Samsung y Sony) se separan en un mismo punto.
    for (const lista of Object.values(grupos)) {
      const A = porId[lista[0].de], s = lista[0].s0, p0 = puerto(A, s, lista[0].f0), d = LADOS[s];
      if (d[0]) { const fin = lista.map((c) => { const B = porId[c.a]; return d[0] > 0 ? B.x - STUB : B.x + B.w + STUB; }); const lim = d[0] > 0 ? Math.min(...fin) : Math.max(...fin); const x = (p0[0] + d[0] * STUB + lim) / 2; for (const c of lista) c.fijoX = Math.abs(lim - p0[0]) > STUB * 2 ? x : null; }
      else { const fin = lista.map((c) => { const B = porId[c.a]; return d[1] > 0 ? B.y - STUB : B.y + B.h + STUB; }); const lim = d[1] > 0 ? Math.min(...fin) : Math.max(...fin); const y = (p0[1] + d[1] * STUB + lim) / 2; for (const c of lista) c.fijoY = Math.abs(lim - p0[1]) > STUB * 2 ? y : null; }
    }
    // Si los dos extremos están casi alineados y se miran de frente: línea recta sin escalón.
    for (const c of AUTO) {
      if (c.grupo) continue;
      const A = porId[c.de], B = porId[c.a], h0 = c.s0 === 'L' || c.s0 === 'R', h1 = c.s1 === 'L' || c.s1 === 'R';
      if (h0 !== h1 || LADOS[c.s0][0] + LADOS[c.s1][0] !== 0 || LADOS[c.s0][1] + LADOS[c.s1][1] !== 0) continue;
      const p0 = puerto(A, c.s0, c.f0), p1 = puerto(B, c.s1, c.f1), i = h0 ? 1 : 0;
      if (Math.abs(p0[i] - p1[i]) > 26) continue;
      const v = (p0[i] + p1[i]) / 2, fa = h0 ? (v - A.y) / A.h : (v - A.x) / A.w, fb = h0 ? (v - B.y) / B.h : (v - B.x) / B.w;
      if (fa > 0.1 && fa < 0.9 && fb > 0.1 && fb < 0.9) { c.f0 = fa; c.f1 = fb; }
    }
    // 4) Recorrido final (los largos primero) y una segunda vuelta conociendo a todos los demás.
    const largo = (c) => { const A = porId[c.de], B = porId[c.a]; return Math.abs(A.x - B.x) + Math.abs(A.y - B.y); };
    const orden = [...AUTO].sort((a, b) => largo(b) - largo(a));
    const ruta = (c) => { const r = mejor(c, [c.s0, c.s1], [c.f0, c.f1]) || mejor(c); c.pts = r.pts; };
    const anotaSegs = (c) => { for (let i = 0; i < c.pts.length - 1; i++) usados.push({ seg: [c.pts[i], c.pts[i + 1]], grupo: c.grupo, c }); };
    usados = fijos();
    for (const c of orden) { ruta(c); anotaSegs(c); }
    for (const c of orden) { usados = usados.filter((u) => u.c !== c); ruta(c); anotaSegs(c); }
    pintar();
  }
  const ponTexto = (tx, x, y, an) => { tx.setAttribute('x', x); tx.setAttribute('y', y); tx.setAttribute('text-anchor', an); };
  function pintarOriginal() {
    for (const c of CABLES) {
      c.cab.setAttribute('d', c.orig[0]); c.flow.setAttribute('d', c.orig[0]);
      c.textos.forEach((tx, i) => ponTexto(tx, ...c.orig[1][i]));
    }
    nudo.style.display = ''; nudo.setAttribute('cx', 300); nudo.setAttribute('cy', 230);
    unidas.setAttribute('x', 140); unidas.setAttribute('y', 235);
    for (const n of NODOS) n.g.setAttribute('transform', `translate(${n.x} ${n.y})`);
  }
  const ancho = (txt) => txt.length * 6.9;
  const cajaEtiqueta = (x, y, an, w, k) => { const l = an === 'middle' ? x - w / 2 : an === 'end' ? x - w : x; return { l: l - 3, r: l + w + 3, t: y - 12 - (k - 1) * 16, b: y + 4 }; };
  function pintar() {
    const ocupadas = NODOS.map((n) => ({ l: n.x - 4, r: n.x + n.w + 4, t: n.y - 4, b: n.y + n.h + 4 }));
    for (const c of CABLES) {
      if (!c.usaOrig) continue;
      c.pts = c.op;
      c.cab.setAttribute('d', c.orig[0]); c.flow.setAttribute('d', c.orig[0]);
      c.textos.forEach((tx, i) => { const [x, y, an] = c.orig[1][i]; ponTexto(tx, x, y, an); ocupadas.push(cajaEtiqueta(x, y, an, ancho(tx.textContent), 1)); });
    }
    const lineas = [];
    for (const c of CABLES) {
      if (!c.usaOrig) { const d = 'M' + c.pts.map((p) => p.join(' ')).join('L'); c.cab.setAttribute('d', d); c.flow.setAttribute('d', d); }
      for (let i = 0; i < c.pts.length - 1; i++) { const p = c.pts[i], q = c.pts[i + 1]; lineas.push({ c, l: Math.min(p[0], q[0]) - 2, r: Math.max(p[0], q[0]) + 2, t: Math.min(p[1], q[1]) - 2, b: Math.max(p[1], q[1]) + 2 }); }
    }
    // Cada etiqueta busca el lugar donde menos estorba (las más largas escogen primero).
    const anchoDe = (c) => Math.max(0, ...c.textos.map((x) => ancho(x.textContent))) * c.textos.length;
    for (const c of CABLES.filter((x) => !x.usaOrig).sort((a, b) => anchoDe(b) - anchoDe(a))) {
      if (!c.textos.length) continue;
      const segs = [];
      for (let i = 0; i < c.pts.length - 1; i++) { const p = c.pts[i], q = c.pts[i + 1]; segs.push({ p, q, h: p[1] === q[1], len: Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) }); }
      const w = Math.max(...c.textos.map((x) => ancho(x.textContent)));
      const k = c.textos.length;
      const cabe = (s) => s.h && s.len >= w + 16;
      const lugar = (s, lado) => s.h
        ? { x: (s.p[0] + s.q[0]) / 2, y: lado ? s.p[1] + 18 + (k - 1) * 16 : s.p[1] - 9, an: 'middle' }
        : { x: lado ? s.p[0] - 11 : s.p[0] + 11, y: (s.p[1] + s.q[1]) / 2 + 4 + (k - 1) * 8, an: lado ? 'end' : 'start' };
      const opciones = [...segs].sort((a, b) => cabe(b) - cabe(a) || b.len - a.len);
      const estorba = (B) => {
        let a = 0;
        for (const o of ocupadas) { const x = Math.min(o.r, B.r) - Math.max(o.l, B.l), y = Math.min(o.b, B.b) - Math.max(o.t, B.t); if (x > 0 && y > 0) a += x * y; }
        for (const o of lineas) { if (o.c === c) continue; const x = Math.min(o.r, B.r) - Math.max(o.l, B.l), y = Math.min(o.b, B.b) - Math.max(o.t, B.t); if (x > 0 && y > 0) a += x * y * 0.15 + 12; }
        return a;
      };
      let elegido = null, nota = Infinity;
      opciones.forEach((s, orden) => {
        for (const lado of [0, 1]) {
          const base = lugar(s, lado);
          const xs = [base.x];
          if (s.h) { const a = Math.min(s.p[0], s.q[0]) + w / 2 + 6, b = Math.max(s.p[0], s.q[0]) - w / 2 - 6; for (let f = 0; f <= 1; f += 0.125) xs.push(a <= b ? a + (b - a) * f : base.x + (f - 0.5) * w); }
          for (const x of xs) {
            const B = cajaEtiqueta(x, base.y, base.an, w, k);
            const fuera = Math.max(0, 4 - B.l) + Math.max(0, B.r - VB.w + 4) + Math.max(0, 4 - B.t) + Math.max(0, B.b - VB.h + 4);
            const sobra = s.h ? Math.max(0, w + 16 - s.len) : 40;
            const n = estorba(B) * 4 + fuera * 400 + sobra * 3 + orden * 6 + lado * 2 + Math.abs(x - base.x) * 0.05;
            if (n < nota) { nota = n; elegido = { ...base, x }; }
          }
        }
      });
      { const B = cajaEtiqueta(elegido.x, elegido.y, elegido.an, w, k); if (B.l < 4) elegido.x += 4 - B.l; if (B.r > VB.w - 4) elegido.x -= B.r - VB.w + 4; }
      ocupadas.push(cajaEtiqueta(elegido.x, elegido.y, elegido.an, w, k));
      c.textos.forEach((tx, i) => ponTexto(tx, elegido.x, elegido.y - (k - 1 - i) * 16, elegido.an));
    }
    // Punto donde se separan Samsung y Sony.
    const g = CABLES.filter((c) => c.grupo === 'pant');
    let punto = null;
    const [a, b] = g.map((c) => c.pts);
    for (let i = 1; i < Math.min(a.length, b.length); i++) if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) { punto = a[i - 1]; break; }
    nudo.style.display = punto && (punto[0] !== a[0][0] || punto[1] !== a[0][1]) ? '' : 'none';
    if (punto) { nudo.setAttribute('cx', punto[0]); nudo.setAttribute('cy', punto[1]); }
    const S = porId.sam, Y = porId.sony;
    unidas.setAttribute('x', (S.x + S.w / 2 + Y.x + Y.w / 2) / 2);
    unidas.setAttribute('y', (Math.min(S.y + S.h, Y.y + Y.h) + Math.max(S.y, Y.y)) / 2 + 5);
    for (const n of NODOS) n.g.setAttribute('transform', `translate(${n.x} ${n.y})`);
  }

  // ---- Botones: «Acomodar como estaba» (arriba) y pantalla completa (abajo a la derecha) ----
  const orden = document.createElement('button');
  orden.type = 'button'; orden.className = 'mapa-orden'; orden.hidden = true;
  orden.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/></svg><span>Acomodar como estaba</span>';
  box.appendChild(orden);
  const ICON_ABRIR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  const ICON_CERRAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'mapa-full';
  box.appendChild(btn);
  const enGrande = () => document.fullscreenElement === box;
  const marcar = () => {
    const g = enGrande();
    btn.innerHTML = (g ? ICON_CERRAR : ICON_ABRIR) + '<span>' + (g ? 'Salir' : 'Pantalla completa') + '</span>';
    btn.title = g ? 'Salir de pantalla completa (Esc)' : 'Ver el mapa en pantalla completa';
  };
  btn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (enGrande()) document.exitFullscreen().catch(() => {});
    else box.requestFullscreen().catch(() => {});
  });
  document.addEventListener('fullscreenchange', marcar);
  marcar();

  // ---- Arrastrar ----
  const enSvg = (e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
  const encima = (n) => NODOS.some((o) => o !== n && n.x < o.x + o.w + 12 && n.x + n.w + 12 > o.x && n.y < o.y + o.h + 12 && n.y + n.h + 12 > o.y);
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(Object.fromEntries(NODOS.map((n) => [n.id, { x: n.x, y: n.y }])))); } catch {} orden.hidden = !movido(); };
  // Ir a otras posiciones con una animación suave (los cables siguen a los cuadros).
  function animarA(dest, ms = 420) {
    const ini = Object.fromEntries(NODOS.map((n) => [n.id, { x: n.x, y: n.y }]));
    const t0 = performance.now();
    const paso = (now) => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      for (const n of NODOS) { const d = dest[n.id] || ini[n.id]; n.x = k >= 1 ? d.x : ini[n.id].x + (d.x - ini[n.id].x) * e; n.y = k >= 1 ? d.y : ini[n.id].y + (d.y - ini[n.id].y) * e; }
      trazar();
      if (k < 1) requestAnimationFrame(paso); else guardar();
    };
    requestAnimationFrame(paso);
  }
  let arr = null;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const g = e.target.closest('.mv-nodo'); if (!g) return;
    const n = porId[g.dataset.id], p = enSvg(e);
    arr = { n, dx: p.x - n.x, dy: p.y - n.y, ini: { x: n.x, y: n.y }, id: e.pointerId };
    try { svg.setPointerCapture(e.pointerId); } catch {}
    for (const o of NODOS) o.g.classList.toggle('sel', o === n);
    g.classList.add('arrastrando');
    capaNod.appendChild(g); capaNod.appendChild(unidas); // el que se mueve queda encima
    e.preventDefault();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!arr || e.pointerId !== arr.id) return;
    const p = enSvg(e), n = arr.n;
    const x = Math.max(4, Math.min(VB.w - n.w - 4, Math.round((p.x - arr.dx) / 10) * 10));
    const y = Math.max(4, Math.min(VB.h - n.h - 4, Math.round((p.y - arr.dy) / 10) * 10));
    if (x === n.x && y === n.y) return;
    n.x = x; n.y = y;
    n.g.classList.toggle('choca', encima(n));
    trazar();
  });
  const soltar = (e) => {
    if (!arr || e.pointerId !== arr.id) return;
    const { n, ini } = arr; arr = null;
    n.g.classList.remove('arrastrando', 'choca');
    // Si quedó encima de otro cuadro, vuelve a donde estaba.
    if (encima(n)) animarA({ [n.id]: ini }, 320); else guardar();
  };
  svg.addEventListener('pointerup', soltar);
  svg.addEventListener('pointercancel', soltar);
  svg.addEventListener('click', (e) => { if (!e.target.closest('.mv-nodo')) for (const o of NODOS) o.g.classList.remove('sel'); });
  orden.addEventListener('click', (e) => { e.currentTarget.blur(); for (const o of NODOS) o.g.classList.remove('sel'); animarA(ORIGINAL); });

  trazar();
  orden.hidden = !movido();
})();
