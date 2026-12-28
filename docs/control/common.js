// Lógica compartida entre la pantalla y el control: sincronización con el servidor,
// cálculo del tiempo y acciones que modifican el estado.
//
// Estado: { rev, mode: 'up'|'down', phases: [s1, s2, s3] (segundos),
//           status: 'idle'|'running'|'paused', startedAt (ms del servidor), accumulated (ms),
//           message (texto que se muestra en la pantalla), scenes (escenas guardadas),
//           screen: { mode: 'timer'|'lyrics'|'black'|'media', songId, index, text, bg, media, audio } (qué muestra la pantalla) }
// Los cambios se envían al servidor como { patch: {campos} } y el servidor numera cada cambio (rev).

// Colores pastel: color base + dos tonos para las manchas difuminadas de la pantalla.
const PHASES = [
  { name: 'Verde', color: '#63c58e', tint1: '#8bd9ab', tint2: '#51ba95' },
  { name: 'Naranja', color: '#f4a259', tint1: '#fabb7c', tint2: '#f1925f' },
  { name: 'Rojo', color: '#ec6f73', tint1: '#f38c98', tint2: '#df5f6d' },
];
const IDLE_COLOR = '#0b0b0d';
const IDLE_LOOK = { color: IDLE_COLOR, tint1: '#1d1d26', tint2: '#121217' };
const BLACK_LOOK = { color: '#000000', tint1: '#000000', tint2: '#000000' };
// Fondos disponibles para las letras de cantos.
const BACKGROUNDS = {
  oscuro: { name: 'Oscuro', color: '#12121a', tint1: '#2d2d4a', tint2: '#1b1b2c' },
  verde: { ...PHASES[0], name: 'Verde' },
  naranja: { ...PHASES[1], name: 'Naranja' },
  rojo: { ...PHASES[2], name: 'Rojo' },
  // Sin fondo: solo se ve la letra (transparente, como un PNG; útil para transmisiones).
  transparente: { name: 'Sin fondo', color: 'transparent', tint1: 'transparent', tint2: 'transparent', transparent: true },
};

// Dos «pantallas de letra» con estilo propio que muestran siempre la misma diapositiva.
// pos: 'top' | 'center' | 'bottom'; size y width en % (tamaño del texto y ancho del bloque).
// next: muestra la siguiente diapositiva abajo, más pequeña (como carrusel al cambiar).
const LYRIC_DEFAULTS = [
  { bg: 'oscuro', pos: 'center', size: 100, width: 88, next: true },
  { bg: 'transparente', pos: 'bottom', size: 70, width: 90, next: false },
];
// Ajustes generales de la letra de los cantos (Letras de cantos › ⚙ Ajustes). Valen para todos
// los cantos y todas las salidas; la fuente elegida en «Aa» para un canto va por encima.
const LETRA_AJUSTES = {
  // General
  lineas: 0,              // máximo de líneas por diapositiva (0 = como está escrita)
  sinRepeticiones: false, // quita «//», «x2», «(bis)»… en las pantallas
  mayusculas: false,      // toda la letra en mayúsculas en las pantallas
  autocorregir: true,     // autocorrección al guardar un canto nuevo
  seguir: true,           // al pasar de la última diapositiva sigue el canto siguiente
  alElegir: 'esperar',    // (retirada)
  alCambiar: 'mostrar',   // con → al pasar al canto siguiente: 'mostrar' su primera diapositiva | 'esperar' (sin letra)
  sinLetra: 'fondo',      // sin letra en pantalla: 'fondo' | 'negro'
  // Apariencia
  fuente: '',             // tipografía predeterminada ('' = la de MeDios)
  tamano: 100,            // % del tamaño de cada salida
  grosor: 700,            // 400 | 600 | 700
  interlineado: 122,      // % (1.22)
  color: '#ffffff',
  contorno: 'sombra',     // 'ninguno' | 'sombra' | 'fuerte' | 'contorno'
  posicion: '',           // '' = la de cada salida | 'top' | 'center' | 'bottom'
  franja: false,          // franja oscura de lado a lado detrás de la letra
  oscurecer: 0,           // % de oscuridad sobre el fondo mientras hay letra (0-70)
  desenfocar: false,      // desenfoca el fondo mientras hay letra
  titulo: 'no',           // título y autor: 'no' | 'inicio' (primera diapositiva) | 'esquina'
};
function limpiarLetraAjustes(a) {
  const d = LETRA_AJUSTES, o = { ...d, ...(a && typeof a === 'object' ? a : {}) };
  const num = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };
  const uno = (v, lista, def) => (lista.includes(v) ? v : def);
  return {
    lineas: uno(num(o.lineas, 0, 6, 0), [0, 2, 3, 4], 0),
    sinRepeticiones: false, mayusculas: false, /* opciones retiradas */ autocorregir: o.autocorregir !== false, seguir: o.seguir !== false,
    alElegir: 'esperar', // (opción retirada)
    alCambiar: uno(o.alCambiar, ['mostrar', 'esperar'], 'mostrar'), sinLetra: uno(o.sinLetra, ['fondo', 'negro'], d.sinLetra),
    fuente: String(o.fuente || '').replace(/["<>]/g, '').slice(0, 80),
    tamano: 100, /* ahora el tamaño va en cada salida */ grosor: uno(num(o.grosor, 400, 700, 700), [400, 500, 600, 700], 700),
    interlineado: num(o.interlineado, 95, 170, 122),
    color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : d.color,
    contorno: 'sombra', // (opción retirada)
    posicion: '', // (ahora la posición va en cada salida)
    franja: !!o.franja, oscurecer: num(o.oscurecer, 0, 70, 0), desenfocar: !!o.desenfocar,
    titulo: 'no', // (opción retirada)
  };
}
const letraAjustes = (s) => limpiarLetraAjustes(s && s.letraAjustes);
// Texto de una diapositiva tal como sale a las pantallas: sin marcas de repetición y/o en mayúsculas.
function letraEnPantalla(text, aj) {
  let t = String(text || '');
  if (aj.sinRepeticiones) {
    t = t.split('\n').map((l) => l
      .replace(/\(\s*(?:[x×]\s*\d+|\d+\s*[x×]|bis)\s*\)/gi, '')
      .replace(/(^|\s)(?:[x×]\s?\d+|\d+\s?[x×]|bis)(?=\s|$|[.,;:!?])/gi, '$1')
      .replace(/\/{2,}|\|{2,}/g, '')
      .replace(/\s{2,}/g, ' ').trim()).filter(Boolean).join('\n').trim();
  }
  if (aj.mayusculas) t = t.toLocaleUpperCase('es');
  return t;
}
// Fondo de letra: uno de BACKGROUNDS, un color sólido elegido («#rrggbb», sin degradado)
// o uno de los fondos animados («motion:0» a «motion:2»).
// ---- Atajos de teclado: todos en un solo lugar (se cambian en la vista Editor › Atajos) ----
// Cada atajo tiene una o más combinaciones («Ctrl+1», «ArrowRight», «Espacio»…). Lo cambiado se
// guarda en state.atajos = { id: [combos] } y viaja con «Enviar cambios».
const ATAJOS = [
  { id: 'seccion-sig', grupo: 'General', nombre: 'Siguiente sección', def: ['Ctrl+Tab'] },
  { id: 'seccion-ant', grupo: 'General', nombre: 'Sección anterior', def: ['Ctrl+Shift+Tab'] },
  { id: 'letra-sig', grupo: 'Letras de cantos', nombre: 'Diapositiva siguiente', def: ['ArrowRight', 'ArrowDown', 'PageDown', 'Espacio'] },
  { id: 'letra-ant', grupo: 'Letras de cantos', nombre: 'Diapositiva anterior', def: ['ArrowLeft', 'ArrowUp', 'PageUp'] },
  { id: 'letra-quitar', grupo: 'Letras de cantos', nombre: 'Quitar la letra', def: ['Escape'] },
  { id: 'parte:Verso 1', grupo: 'Partes del canto', nombre: 'Verso 1', def: ['Ctrl+1'] },
  { id: 'parte:Pre-coro', grupo: 'Partes del canto', nombre: 'Pre-coro', def: ['Ctrl+2'] },
  { id: 'parte:Coro', grupo: 'Partes del canto', nombre: 'Coro', def: ['Ctrl+3'] },
  { id: 'parte:Puente', grupo: 'Partes del canto', nombre: 'Puente', def: ['Ctrl+4'] },
  { id: 'parte:Final', grupo: 'Partes del canto', nombre: 'Final', def: ['Ctrl+5'] },
  { id: 'biblia-sig', grupo: 'Biblia', nombre: 'Versículo siguiente', def: ['ArrowRight', 'ArrowDown', 'PageDown', 'Espacio'] },
  { id: 'biblia-ant', grupo: 'Biblia', nombre: 'Versículo anterior', def: ['ArrowLeft', 'ArrowUp', 'PageUp'] },
  { id: 'biblia-quitar', grupo: 'Biblia', nombre: 'Quitar el versículo', def: ['Escape', 'Ctrl+Q'] },
  { id: 'biblia-enviar', grupo: 'Biblia', nombre: 'Enviar el versículo a las pantallas (encima de la presentación)', def: ['Ctrl+Enter'] },
  { id: 'biblia-copiar', grupo: 'Biblia', nombre: 'Copiar el versículo', def: ['Ctrl+C'] },
  { id: 'estudio-envivo', grupo: 'Estudio', nombre: 'Pasar en vivo', def: ['Ctrl+Enter'] },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ id: 'escena-' + n, grupo: 'Output', nombre: `Escena ${n}`, def: [`Ctrl+${n}`, `Ctrl+Num ${n}`] })),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ id: 'salida-' + n, grupo: 'Output', nombre: `Elegir salida ${n}`, def: [`Alt+${n}`, `Alt+Num ${n}`] })),
  { id: 'salida-stop', grupo: 'Output', nombre: 'Dejar la salida sin señal', def: ['Ctrl+0', 'Ctrl+Num 0'] },
  { id: 'anuncio-quitar', grupo: 'Output', nombre: 'Quitar anuncio', def: ['Ctrl+Q'] },
  { id: 'anuncio-enviar', grupo: 'Output', nombre: 'Enviar anuncio', def: ['Enter'] },
  { id: 'anuncio-aire', grupo: 'Output', nombre: 'Reproducir / pausar el video', def: ['Espacio'] },
];
const ATAJO_MODS = ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock'];
// Nombre de la tecla sin depender de Shift ni del idioma del teclado (Shift+1 sigue siendo «1»).
function atajoTecla(e) {
  const c = e.code || '';
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^Digit\d$/.test(c)) return c.slice(5);
  if (/^Numpad\d$/.test(c)) return 'Num ' + c.slice(6);
  if (e.key === ' ') return 'Espacio';
  return e.key && e.key.length === 1 ? e.key.toUpperCase() : e.key;
}
function atajoCombo(e) {
  if (!e || ATAJO_MODS.includes(e.key)) return '';
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', atajoTecla(e)].filter(Boolean).join('+');
}
// Las combinaciones de un atajo (las cambiadas o las de siempre). Antes de esto, las partes del
// canto se guardaban en este equipo: si no hay nada nuevo, se usan esas.
function atajoCombos(id, s) {
  const st = s || (typeof Timer !== 'undefined' ? Timer.state : {}) || {};
  const saved = st.atajos && typeof st.atajos === 'object' ? st.atajos[id] : undefined;
  if (Array.isArray(saved)) return saved.filter((x) => typeof x === 'string');
  if (id.startsWith('parte:')) {
    try {
      const old = JSON.parse(localStorage.getItem('medios-atajos-teclas') || '{}') || {};
      const v = old[id.slice(6)];
      if (typeof v === 'string') return v ? [v] : [];
    } catch { /* sin almacenamiento */ }
  }
  const d = ATAJOS.find((a) => a.id === id);
  return d ? d.def.slice() : [];
}
// ¿Esta tecla es el atajo «id»?
const atajoEs = (e, id) => { const c = atajoCombo(e); return !!c && atajoCombos(id).includes(c); };

// Fondos propios (imagen o video subidos en Letras › Fondos › Mis fondos): 'file:<id>'.
function userBgOf(s, key) {
  const m = /^file:(.+)$/.exec(key || '');
  if (!m) return null;
  return (Array.isArray(s && s.userBgs) ? s.userBgs : []).find((b) => b && b.id === m[1]) || null;
}
function lyricBackground(bg, s) {
  if (/^#[0-9a-f]{6}$/i.test(bg || '')) return { name: bg, color: bg, tint1: bg, tint2: bg };
  if (/^file:/.test(bg || '')) return { name: bg, color: '#000000', tint1: '#000000', tint2: '#000000', file: userBgOf(s, bg) };
  const m = motionIndex(bg);
  if (m >= 0) { const c = motionBg(s, m).c1; return { name: bg, color: c, tint1: c, tint2: c, motion: m }; }
  return BACKGROUNDS[bg] || BACKGROUNDS.oscuro;
}

// ---- Fondos animados para las letras (al estilo de los «motion backgrounds» de ProPresenter) ----
// Se dibujan en vivo en cada pantalla con el reloj del servidor: todas van a la par.
// c1: color de fondo; c2 y c3: las dos luces; speed y light: 10 a 150 y 10 a 100.
const MOTION_DEFAULTS = [
  { kind: 'bokeh', name: 'Luces', c1: '#0a1430', c2: '#ffc56b', c3: '#7fb4ff', speed: 50, light: 60 },
  { kind: 'aurora', name: 'Aurora', c1: '#060d1f', c2: '#29d3c2', c3: '#7a5cff', speed: 50, light: 60 },
  { kind: 'rays', name: 'Rayos', c1: '#120b22', c2: '#ffd9a1', c3: '#ffffff', speed: 50, light: 60 },
  { kind: 'clouds', name: 'Nubes', c1: '#0c1a33', c2: '#9fc3ff', c3: '#ffffff', speed: 50, light: 60 },
  { kind: 'stars', name: 'Estrellas', c1: '#03040c', c2: '#ffffff', c3: '#7fa8ff', speed: 50, light: 60 },
  { kind: 'lines', name: 'Ondas', c1: '#0b0718', c2: '#ff7ad9', c3: '#6ad1ff', speed: 50, light: 60 },
  { kind: 'sunset', name: 'Atardecer', c1: '#1a0b2e', c2: '#ff7a45', c3: '#ffd166', speed: 50, light: 60 },
  { kind: 'glow', name: 'Resplandor', c1: '#05060d', c2: '#f5e6b8', c3: '#ffb347', speed: 50, light: 60 },
  // Alabanza: con instrumentos y ritmo.
  { kind: 'instruments', group: 'alabanza', name: 'Instrumentos', c1: '#1a0b2e', c2: '#ffb347', c3: '#ff6fa8', speed: 50, light: 60 },
  { kind: 'notes', group: 'alabanza', name: 'Notas', c1: '#08122e', c2: '#ffd36b', c3: '#7ad7ff', speed: 50, light: 60 },
  { kind: 'piano', group: 'alabanza', name: 'Piano', c1: '#05060f', c2: '#7aa8ff', c3: '#ffffff', speed: 50, light: 60 },
  { kind: 'eq', group: 'alabanza', name: 'Ecualizador', c1: '#0a0618', c2: '#ff4fd8', c3: '#4fd8ff', speed: 50, light: 60 },
  // Adoración: calmados y reverentes.
  // Quitados de las listas (hidden): se conservan para no cambiar los números de los demás.
  { kind: 'cross', group: 'adoracion', name: 'Cruz de luz', c1: '#05070f', c2: '#ffe2a8', c3: '#ffffff', speed: 50, light: 60, hidden: true },
  { kind: 'candles', group: 'adoracion', name: 'Velas', c1: '#0b0604', c2: '#ffb35c', c3: '#ffd9a0', speed: 50, light: 60, hidden: true },
  { kind: 'heaven', group: 'adoracion', name: 'Cielo abierto', c1: '#0b1430', c2: '#fff1c9', c3: '#9cc4ff', speed: 50, light: 60 },
  { kind: 'lightrain', group: 'adoracion', name: 'Lluvia de luz', c1: '#050913', c2: '#bfe3ff', c3: '#ffffff', speed: 50, light: 60 },
  // Nuevos (se agregan al final para no cambiar los ya elegidos: motion:16 en adelante).
  { kind: 'gradient', name: 'Degradado', c1: '#0d0a24', c2: '#5b8cff', c3: '#c56bff', speed: 50, light: 60 },
  { kind: 'constellation', name: 'Constelación', c1: '#040814', c2: '#8fd0ff', c3: '#ffffff', speed: 50, light: 60 },
  { kind: 'sea', name: 'Mar', c1: '#031326', c2: '#2fa7d8', c3: '#7ff0e0', speed: 50, light: 60 },
  { kind: 'spotlights', group: 'alabanza', name: 'Reflectores', c1: '#07040f', c2: '#ffd36b', c3: '#9a6bff', speed: 50, light: 60 },
  { kind: 'confetti', group: 'alabanza', name: 'Fiesta', c1: '#120a24', c2: '#ffcf4a', c3: '#ff5fa2', speed: 50, light: 60 },
  { kind: 'pulse', group: 'alabanza', name: 'Pulso', c1: '#0a0618', c2: '#ff6b6b', c3: '#ffd36b', speed: 50, light: 60 },
  { kind: 'dove', group: 'adoracion', name: 'Paloma', c1: '#0b1430', c2: '#ffffff', c3: '#ffe6a8', speed: 50, light: 60 },
  { kind: 'water', group: 'adoracion', name: 'Agua viva', c1: '#021018', c2: '#5fd3ff', c3: '#c9f6ff', speed: 50, light: 60 },
  { kind: 'mountains', group: 'adoracion', name: 'Amanecer', c1: '#140a26', c2: '#ff9a5c', c3: '#ffd27a', speed: 50, light: 60 },
  // Adoración con profundidad (luz, bruma, agua, tela y espacio; sin figuras ni símbolos).
  { kind: 'veil', group: 'adoracion', name: 'Velo de luz', c1: '#070b14', c2: '#ffe3b0', c3: '#9cc6ff', speed: 50, light: 60 },
  { kind: 'depth', group: 'adoracion', name: 'Profundidad', c1: '#05070f', c2: '#ffd59a', c3: '#7fb8ff', speed: 50, light: 60 },
  { kind: 'silk', group: 'adoracion', name: 'Seda', c1: '#0a0714', c2: '#c9a7ff', c3: '#ffd3e6', speed: 50, light: 60 },
  { kind: 'nebula', group: 'adoracion', name: 'Nebulosa', c1: '#03040b', c2: '#6f8dff', c3: '#d38bff', speed: 50, light: 60 },
  { kind: 'glass', group: 'adoracion', name: 'Mar de cristal', c1: '#040a14', c2: '#ffe1b0', c3: '#7cc4ff', speed: 50, light: 60 },
  // Naturaleza dibujada (río, cascada, cielo, sobre las nubes): ocultos; el usuario prefirió videos reales. Desde motion:30.
  { kind: 'river', group: 'adoracion', name: 'Río', c1: '#0b1a2e', c2: '#9fd8ff', c3: '#ffe2b3', speed: 50, light: 60, hidden: true },
  { kind: 'waterfall', group: 'adoracion', name: 'Cascada', c1: '#06141c', c2: '#8fe3ff', c3: '#ffffff', speed: 50, light: 60, hidden: true },
  { kind: 'sky', group: 'adoracion', name: 'Cielo', c1: '#1f5fa8', c2: '#ffd9a0', c3: '#fff6e0', speed: 50, light: 60, hidden: true },
  { kind: 'cloudsea', group: 'adoracion', name: 'Sobre las nubes', c1: '#122a55', c2: '#ffb27a', c3: '#fff1dc', speed: 50, light: 60, hidden: true },
];
const MOTION_GROUPS = [['general', 'Generales'], ['alabanza', 'Alabanza'], ['adoracion', 'Adoración']];

// Siluetas de un solo color (instrumentos y notas), a partir de los íconos del sistema.
const glyphCache = new Map();
function glyph(ch, px, rgb) {
  const size = Math.max(8, Math.round(px / 6) * 6);
  const key = ch + size + rgb.join();
  let c = glyphCache.get(key);
  if (c) return c;
  if (glyphCache.size > 160) glyphCache.clear();
  c = document.createElement('canvas');
  const s = Math.ceil(size * 1.5);
  c.width = s;
  c.height = s;
  const g = c.getContext('2d');
  g.font = `${size}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", "Segoe UI Symbol", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, s / 2, s / 2);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = rgba(rgb, 1);
  g.fillRect(0, 0, s, s);
  glyphCache.set(key, c);
  return c;
}
function drawGlyph(ctx, ch, x, y, px, rgb, alpha, rot = 0) {
  const c = glyph(ch, px, rgb);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.drawImage(c, -c.width / 2, -c.height / 2);
  ctx.restore();
}
// ¿El fondo animado i se muestra en las listas para elegir? (no si es de los viejos ocultos o si
// lo quitaron con ✕; el que está puesto ahora siempre se muestra para no perderlo de vista)
const motionListed = (s, i, current) => current === 'motion:' + i || (!MOTION_DEFAULTS[i].hidden && !(s && Array.isArray(s.motionHidden) && s.motionHidden.includes(i)));
const motionIndex = (bg) => {
  const m = /^motion:(\d+)$/.exec(bg || '');
  return m && Number(m[1]) < MOTION_DEFAULTS.length ? Number(m[1]) : -1;
};
function motionBg(s, i) {
  const list = Array.isArray(s && s.motionBgs) ? s.motionBgs : [];
  return { ...MOTION_DEFAULTS[i], ...(list[i] && typeof list[i] === 'object' ? list[i] : {}) };
}
const hexRgb = (hex) => { const n = parseInt(String(hex).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
// Números fijos por elemento (posición, tamaño, fase) para que todas las pantallas dibujen igual.
const motionSeed = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

// ---- Fondos de naturaleza para adoración: Río, Cascada, Cielo y Sobre las nubes ----
// Todo se dibuja con el mismo reloj, así todas las pantallas se ven iguales. c1 = el cielo o la
// noche, c2 = el agua o la luz del horizonte, c3 = el sol y los brillos (se cambian en Fondos).
function drawNaturaleza(ctx, w, h, cfg, T, li, base, l1, l2) {
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const esc = (c, k) => c.map((v) => Math.min(255, v * k));
  const BLANCO = [255, 255, 255];
  const u = w / 1280; // unidad: así se ve igual en una TV y en un cuadrito
  const mancha = (x, y, r, col, a) => {
    if (r <= 0 || a <= 0) return;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, rgba(col, a));
    rg.addColorStop(0.5, rgba(col, a * 0.6));
    rg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const ovalo = (x, y, rx, ry, col, a) => { ctx.save(); ctx.translate(x, y); ctx.scale(rx / ry, 1); mancha(0, 0, ry, col, a); ctx.restore(); };
  const degradado = (y0, y1, paradas) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    paradas.forEach(([p, col, a = 1]) => g.addColorStop(p, rgba(col, a)));
    return g;
  };
  // Silueta (montes o árboles) con picos suaves; alto(p) da la altura en cada punto (0–1 de ancho).
  const silueta = (yBase, alto, col, x0 = 0, x1 = w) => {
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath();
    ctx.moveTo(x0, yBase + 2);
    for (let x = x0; x <= x1 + 1; x += Math.max(2, w / 220)) ctx.lineTo(x, yBase - alto(x / w));
    ctx.lineTo(x1, yBase + 2);
    ctx.closePath();
    ctx.fillStyle = rgba(col, 1);
    ctx.fill();
  };
  // Una capa de nubes como una franja continua de «coliflor»: muchas manchas que se tocan, con la
  // parte de arriba iluminada y la de abajo en sombra. Se mueve hacia un lado (dx en px).
  const banco = (y, s, luz, sombra, a, semilla, dx, densidad = 0.55, alto = 0.5) => {
    ctx.globalCompositeOperation = 'source-over';
    const paso = s * densidad;
    const n = Math.ceil(w / paso) + 4;
    const off = ((dx % paso) + paso) % paso;
    const k0 = Math.floor(dx / paso);
    for (let i = -2; i < n; i++) {
      const id = i - k0; // cada mancha conserva su forma mientras avanza
      const q1 = motionSeed(id * 1.31 + semilla), q2 = motionSeed(id * 2.17 + semilla + 5), q3 = motionSeed(id * 3.7 + semilla + 9);
      const x = i * paso + off - paso;
      const r = s * (0.55 + q1 * 0.6);
      const yy = y - q2 * s * alto;
      mancha(x, yy + r * 0.35, r * 1.1, sombra, a * 0.6);
      mancha(x, yy, r, luz, a * (0.75 + q3 * 0.25));
    }
  };

  if (cfg.kind === 'sky') {
    // Cielo de día: el sol respira, luz suave alrededor y nubes en tres capas que pasan a
    // distinta velocidad (las cercanas más rápido: da profundidad).
    const azul = base, horizonte = l1, sol = l2;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = degradado(0, h, [[0, esc(azul, 0.62)], [0.42, azul], [0.8, mix(azul, horizonte, 0.6)], [1, horizonte]]);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const sx = w * 0.72, sy = h * 0.22;
    const respira = 0.92 + 0.08 * Math.sin(T * 0.25);
    mancha(sx, sy, w * 0.7, sol, 0.2 * li * respira);
    mancha(sx, sy, h * 0.22, sol, 0.35 * li * respira);
    mancha(sx, sy, h * 0.07, BLANCO, 0.85 * li);
    // Rayos muy suaves (casi solo una insinuación de luz).
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + T * 0.01;
      const len = w * 0.9, abre = 0.05 + motionSeed(i + 9100) * 0.05;
      const gr = ctx.createLinearGradient(sx, sy, sx + Math.cos(a) * len, sy + Math.sin(a) * len);
      gr.addColorStop(0, rgba(sol, 0.05 * li * (0.6 + 0.4 * Math.sin(T * 0.3 + i * 1.7))));
      gr.addColorStop(1, rgba(sol, 0));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a - abre) * len, sy + Math.sin(a - abre) * len);
      ctx.lineTo(sx + Math.cos(a + abre) * len, sy + Math.sin(a + abre) * len);
      ctx.fill();
    }
    // Nubes sueltas: cada una son 14 manchas con la base más plana.
    const capas = [[9, 0.045, 0.0035, 0.58, 0.8, 0.34], [7, 0.08, 0.007, 0.36, 0.76, 0.5], [5, 0.13, 0.012, 0.18, 0.92, 0.62]];
    capas.forEach(([n, tam, vel, y0, y1, a], c) => {
      for (let i = 0; i < n; i++) {
        const s1 = motionSeed(i * 3 + c * 97 + 9200), s2 = motionSeed(i * 5 + c * 31 + 9300), s3 = motionSeed(i * 7 + c * 13 + 9400);
        const cx = (((s1 + T * vel * (0.7 + s3 * 0.6)) % 1.6) - 0.3) * w;
        const cy = (y0 + s2 * (y1 - y0)) * h;
        const s = h * tam * (0.75 + s3 * 0.5);
        const cerca = Math.max(0, 1 - Math.hypot(cx - sx, cy - sy) / (w * 0.55));
        const luz = mix(BLANCO, sol, 0.15 + cerca * 0.45);
        const sombra = mix(azul, [205, 215, 232], 0.6);
        ctx.globalCompositeOperation = 'source-over';
        for (let k = 0; k < 14; k++) {
          const q = motionSeed(i * 13 + k + c * 211 + 9500);
          const ox = (q - 0.5) * s * 3.2;
          const lado = 1 - Math.min(1, Math.abs(ox) / (s * 1.7));
          const oy = -motionSeed(i * 17 + k + c * 37 + 9600) * s * 0.75 * lado;
          const r = s * (0.38 + motionSeed(i * 19 + k + c * 53 + 9700) * 0.45) * (0.45 + 0.55 * lado);
          mancha(cx + ox, cy + oy + r * 0.3, r * 1.08, sombra, a * li * 0.55);
          mancha(cx + ox, cy + oy, r, luz, a * li);
        }
      }
    });
  } else if (cfg.kind === 'cloudsea') {
    // Sobre las nubes al amanecer: el sol en el horizonte y un mar de nubes continuo, en capas
    // que se mueven despacio (las de adelante un poco más rápido).
    const noche = base, alba = l1, sol = l2;
    const hz = h * 0.55;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = degradado(0, h, [[0, esc(noche, 0.55)], [0.28, noche], [0.46, mix(noche, alba, 0.6)], [0.56, mix(alba, sol, 0.35)], [1, mix(alba, noche, 0.35)]]);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const respira = 0.93 + 0.07 * Math.sin(T * 0.2);
    mancha(w * 0.5, hz, w * 0.8, alba, 0.28 * li * respira);
    mancha(w * 0.5, hz, h * 0.25, sol, 0.5 * li * respira);
    mancha(w * 0.5, hz, h * 0.075, BLANCO, 0.95 * li);
    // Nubes altas, finas y alargadas.
    for (let i = 0; i < 7; i++) {
      const x = (((motionSeed(i + 9800) + T * 0.0025) % 1.5) - 0.25) * w, y = h * (0.08 + motionSeed(i + 9850) * 0.3);
      ovalo(x, y, w * (0.16 + motionSeed(i + 9870) * 0.14), h * 0.025, mix(alba, BLANCO, 0.45), 0.2 * li);
    }
    // El mar de nubes: de lejos (pequeño, dorado, con bruma) a cerca (grande, claro).
    for (let k = 0; k < 7; k++) {
      const p = k / 6;
      const y = hz + h * 0.02 + Math.pow(p, 1.4) * h * 0.55;
      const s = h * (0.035 + p * 0.16);
      const luz = mix(mix(sol, BLANCO, 0.45), mix(BLANCO, noche, 0.1), Math.min(1, p * 1.3));
      const sombra = mix(mix(alba, noche, 0.55), noche, 0.25 + p * 0.45);
      banco(y, s, luz, sombra, (0.7 + p * 0.28) * li, k * 101 + 9900, T * w * (0.0015 + p * 0.006), 0.78, 0.85);
      // Bruma dorada entre capas lejanas (las funde con el horizonte).
      if (p < 0.5) { ctx.globalCompositeOperation = 'lighter'; ovalo(w * 0.5, y, w * 0.7, s * 1.2, alba, 0.06 * li); }
    }
    ctx.globalCompositeOperation = 'lighter';
    ovalo(w * 0.5, hz + h * 0.04, w * 0.4, h * 0.08, sol, 0.18 * li); // el sol brilla sobre las nubes
  } else if (cfg.kind === 'river') {
    // Un río al amanecer que viene hacia ti entre dos orillas con bosque: el cielo se refleja en el
    // agua, el reflejo del sol tiembla y los destellos bajan con la corriente; bruma encima.
    const noche = base, agua = l1, sol = l2;
    const hz = h * 0.44;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = degradado(0, hz, [[0, esc(noche, 0.75)], [0.55, mix(noche, agua, 0.35)], [0.88, mix(agua, sol, 0.55)], [1, mix(sol, BLANCO, 0.25)]]);
    ctx.fillRect(0, 0, w, hz);
    // El agua refleja el cielo (al revés): clara junto al horizonte, más honda cerca.
    ctx.fillStyle = degradado(hz, h, [[0, mix(sol, agua, 0.35)], [0.25, mix(agua, noche, 0.25)], [1, mix(agua, noche, 0.7)]]);
    ctx.fillRect(0, hz, w, h - hz);
    ctx.globalCompositeOperation = 'lighter';
    const respira = 0.93 + 0.07 * Math.sin(T * 0.2);
    mancha(w * 0.5, hz, w * 0.55, sol, 0.32 * li * respira);
    mancha(w * 0.5, hz - h * 0.01, h * 0.05, BLANCO, 0.75 * li);
    // Montes lejanos (con bruma) y la línea de árboles.
    silueta(hz, (p) => h * (0.06 + 0.035 * Math.sin(p * 7 + 1) + 0.02 * Math.sin(p * 19)), mix(noche, sol, 0.22));
    silueta(hz, (p) => h * (0.018 + 0.012 * Math.abs(Math.sin(p * 140)) + 0.01 * Math.abs(Math.sin(p * 47))), esc(noche, 0.45));
    // Orillas: tierra con árboles a los lados, que se abren hacia ti.
    const orilla = (y) => { const q = (y - hz) / (h - hz); return w * (0.47 - 0.7 * Math.pow(q, 0.75)); }; // dónde empieza el agua (lado izquierdo)
    [-1, 1].forEach((lado) => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
      const X = (x) => (lado < 0 ? x : w - x);
      ctx.moveTo(X(-2), hz);
      for (let y = hz; y <= h + 2; y += h / 50) ctx.lineTo(X(orilla(y) + Math.sin(y * 0.09 / u) * 3 * u), y);
      ctx.lineTo(X(-2), h + 2);
      ctx.closePath();
      ctx.fillStyle = rgba(mix(esc(noche, 0.4), agua, 0.06), 1);
      ctx.fill();
      // Árboles sobre la orilla (más altos cuanto más cerca).
      ctx.beginPath();
      ctx.moveTo(X(-2), hz);
      for (let x = 0; x <= w * 0.42; x += Math.max(2, w / 260)) {
        const p = x / (w * 0.42);
        const alto = h * (0.02 + Math.pow(1 - p, 1.6) * 0.32) * (0.6 + 0.4 * Math.abs(Math.sin(x * 0.16 / u + lado * 3)) + 0.15 * Math.sin(x * 0.045 / u));
        ctx.lineTo(X(x), hz - alto + Math.pow(1 - p, 2) * h * 0.1);
      }
      ctx.lineTo(X(w * 0.42), hz + 2);
      ctx.lineTo(X(-2), hz + 2);
      ctx.closePath();
      ctx.fill();
    });
    // El reflejo del sol: una columna de luz que tiembla sobre el agua.
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) {
      const p = motionSeed(i + 10050);
      const y = hz + Math.pow(p, 1.4) * (h - hz) * 0.9;
      const ancho = (0.01 + p * 0.09) * w;
      const x = w * 0.5 + (motionSeed(i + 10060) - 0.5) * ancho + Math.sin(T * 1.6 + i) * 4 * u;
      const largo = (6 + p * 40) * u * (0.5 + motionSeed(i + 10070));
      const a = (0.25 + 0.35 * Math.max(0, Math.sin(T * 2.4 + i * 1.9))) * (1 - p * 0.6) * li;
      ctx.strokeStyle = rgba(mix(sol, BLANCO, 0.35), a);
      ctx.lineWidth = Math.max(1, (1 + p * 2) * u);
      ctx.beginPath(); ctx.moveTo(x - largo / 2, y); ctx.lineTo(x + largo / 2, y); ctx.stroke();
    }
    // Destellos que bajan con la corriente (en perspectiva: lejos pequeños, cerca más largos).
    for (let i = 0; i < 150; i++) {
      const s1 = motionSeed(i + 9800), s2 = motionSeed(i + 9900), s3 = motionSeed(i + 10000);
      const p = (s1 + T * 0.03 * (0.6 + s3 * 0.8)) % 1;
      const pe = Math.pow(p, 1.8);
      const y = hz + pe * (h - hz);
      const izq = Math.max(0, orilla(y)), der = w - Math.max(0, orilla(y));
      const x = izq + (0.04 + s2 * 0.92) * (der - izq);
      const largo = (3 + pe * 40) * u * (0.6 + s3 * 0.8);
      const a = Math.sin(p * Math.PI) * (0.18 + 0.22 * Math.sin(T * 2 + i * 1.3)) * li;
      ctx.strokeStyle = rgba(mix(agua, BLANCO, 0.5), Math.max(0, a));
      ctx.lineWidth = Math.max(1, (0.7 + pe * 1.8) * u);
      ctx.beginPath(); ctx.moveTo(x - largo / 2, y); ctx.lineTo(x + largo / 2, y); ctx.stroke();
    }
    // Bruma que se mueve sobre el agua, junto al horizonte.
    for (let i = 0; i < 8; i++) {
      const x = (((motionSeed(i + 10100) + T * 0.005 * (0.5 + motionSeed(i + 10150))) % 1.5) - 0.25) * w;
      ovalo(x, hz + h * (0.01 + motionSeed(i + 10200) * 0.08), w * 0.22, h * 0.05, mix(sol, BLANCO, 0.5), 0.08 * li);
    }
  } else if (cfg.kind === 'waterfall') {
    // Cascada de noche entre rocas: una cortina de agua que cae con hilos de luz, la bruma y la
    // espuma suben al chocar y el estanque refleja la caída.
    const noche = base, agua = l1, brillo = l2;
    const yT = h * 0.16, yB = h * 0.7;
    const xL = (y) => w * (0.42 - 0.05 * Math.max(0, (y - yT) / (yB - yT)));
    const xR = (y) => w * (0.58 + 0.05 * Math.max(0, (y - yT) / (yB - yT)));
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = degradado(0, h, [[0, esc(noche, 0.8)], [0.6, mix(noche, agua, 0.12)], [1, esc(noche, 0.6)]]);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    mancha(w * 0.3, h * 0.05, w * 0.5, brillo, 0.07 * li); // luz de luna
    for (let i = 0; i < 40; i++) { // estrellas
      const x = motionSeed(i + 11200) * w, y = motionSeed(i + 11300) * yT * 1.2;
      mancha(x, y, Math.max(1, 2 * u), brillo, (0.3 + 0.4 * Math.abs(Math.sin(T * 0.7 + i))) * li);
    }
    // La cortina de agua (cuerpo claro) y su resplandor.
    mancha(w * 0.5, (yT + yB) / 2, w * 0.3, agua, 0.12 * li);
    for (let k = 0; k < 28; k++) { // la cortina en franjas: más clara al centro, suave en los bordes
      const f0 = k / 28, f1 = (k + 1) / 28;
      const borde = Math.sin(((f0 + f1) / 2) * Math.PI);
      ctx.fillStyle = degradado(yT, yB, [[0, agua, 0.2 * li * borde], [0.6, mix(agua, BLANCO, 0.3), 0.28 * li * borde], [1, mix(agua, BLANCO, 0.6), 0.42 * li * borde]]);
      ctx.beginPath();
      ctx.moveTo(xL(yT) + f0 * (xR(yT) - xL(yT)), yT); ctx.lineTo(xL(yT) + f1 * (xR(yT) - xL(yT)) + 1, yT);
      ctx.lineTo(xL(yB) + f1 * (xR(yB) - xL(yB)) + 1, yB); ctx.lineTo(xL(yB) + f0 * (xR(yB) - xL(yB)), yB);
      ctx.closePath();
      ctx.fill();
    }
    // Hilos de agua que caen, más juntos y suaves.
    for (let i = 0; i < 260; i++) {
      const s1 = motionSeed(i + 10300), s2 = motionSeed(i + 10400), s3 = motionSeed(i + 10500);
      const p = (s2 + T * 0.38 * (0.8 + s3 * 0.4)) % 1;
      const y = yT + p * (yB - yT);
      const x = xL(y) + s1 * (xR(y) - xL(y));
      const largo = h * (0.05 + s3 * 0.12);
      const gr = ctx.createLinearGradient(0, y - largo, 0, y);
      const col = i % 3 ? mix(agua, BLANCO, 0.45) : BLANCO;
      const a = (0.08 + s3 * 0.22) * li * Math.min(1, p * 6);
      gr.addColorStop(0, rgba(col, 0));
      gr.addColorStop(1, rgba(col, a));
      ctx.strokeStyle = gr;
      ctx.lineWidth = Math.max(1, (0.8 + s3 * 2.6) * u);
      ctx.beginPath(); ctx.moveTo(x, y - largo); ctx.lineTo(x, y); ctx.stroke();
    }
    ovalo(w * 0.5, yT, (xR(yT) - xL(yT)) * 0.6, h * 0.012, BLANCO, 0.4 * li); // donde empieza a caer
    // Estanque: reflejo de la caída que tiembla y ondas que se abren.
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 50; i++) {
      const p = motionSeed(i + 10600);
      const y = yB + h * 0.03 + p * (h - yB) * 0.85;
      const x = w * 0.5 + (motionSeed(i + 10650) - 0.5) * w * (0.14 + p * 0.3) + Math.sin(T * 1.8 + i) * 5 * u;
      const largo = (10 + p * 50) * u;
      ctx.strokeStyle = rgba(mix(agua, BLANCO, 0.4), (0.12 + 0.2 * Math.max(0, Math.sin(T * 2.1 + i * 1.7))) * (1 - p * 0.7) * li);
      ctx.lineWidth = Math.max(1, (1 + p * 2) * u);
      ctx.beginPath(); ctx.moveTo(x - largo / 2, y); ctx.lineTo(x + largo / 2, y); ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const ph = (T * 0.12 + i / 5) % 1;
      ctx.save(); ctx.translate(w * 0.5, yB + h * 0.02); ctx.scale(1, 0.14);
      ctx.strokeStyle = rgba(mix(agua, BLANCO, 0.3), (1 - ph) * 0.22 * li);
      ctx.lineWidth = Math.max(1, 2 * u);
      ctx.beginPath(); ctx.arc(0, 0, w * (0.08 + ph * 0.2), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // Rocas a los lados (siluetas), encima del estanque.
    ctx.globalCompositeOperation = 'source-over';
    [-1, 1].forEach((lado) => {
      const X = (x) => (lado < 0 ? x : w - x);
      const borde = (y) => (y < yT ? w * 0.42 - (yT - y) * 0.6 : xL(Math.min(y, yB))) - w * 0.006;
      ctx.beginPath();
      ctx.moveTo(X(-2), -2);
      for (let y = -2; y <= h + 2; y += h / 60) {
        const r = (Math.sin(y * 0.045 / u + lado * 2) * 0.55 + Math.sin(y * 0.012 / u + lado) * 0.45) * w * 0.02;
        const abajo = y > yB ? Math.pow((y - yB) / (h - yB), 0.8) * w * 0.22 : 0;
        ctx.lineTo(X(borde(y) - Math.abs(r) - abajo), y);
      }
      ctx.lineTo(X(-2), h + 2);
      ctx.closePath();
      ctx.fillStyle = rgba(esc(noche, 0.42), 1);
      ctx.fill();
    });
    ctx.globalCompositeOperation = 'lighter';
    // Bruma blanca que sube donde cae el agua (tapa la unión y da sensación de fuerza).
    for (let i = 0; i < 16; i++) {
      const ph = (T * 0.045 * (0.6 + motionSeed(i + 10800)) + motionSeed(i + 10850)) % 1;
      const x = w * 0.5 + (motionSeed(i + 10900) - 0.5) * w * 0.4 * (0.6 + ph);
      const y = yB + h * 0.02 - ph * h * 0.26;
      mancha(x, y, h * (0.08 + ph * 0.16), mix(agua, BLANCO, 0.7), (1 - ph) * 0.16 * li);
    }
    ovalo(w * 0.5, yB + h * 0.01, w * 0.16, h * 0.05, BLANCO, 0.35 * li);
    for (let i = 0; i < 80; i++) { // gotitas de la espuma
      const ph = (T * 0.45 * (0.6 + motionSeed(i + 11000)) + motionSeed(i + 11050)) % 1;
      const ang = (motionSeed(i + 11100) - 0.5) * 2.6;
      const x = w * 0.5 + Math.sin(ang) * ph * w * 0.18;
      const y = yB - Math.cos(ang) * ph * h * 0.16 + ph * ph * h * 0.15;
      mancha(x, y, Math.max(1, 2.5 * u), BLANCO, (1 - ph) * 0.55 * li);
    }
  }
}

// Dibuja un cuadro del fondo animado en el lienzo (t: segundos).
function drawMotion(ctx, w, h, cfg, t) {
  const sp = (Number(cfg.speed) || 50) / 50;
  const li = (Number(cfg.light) || 60) / 60;
  const base = hexRgb(cfg.c1);
  const l1 = hexRgb(cfg.c2);
  const l2 = hexRgb(cfg.c3);
  const T = t * sp;
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, rgba(base.map((v) => v * 1.25), 1));
  g.addColorStop(1, rgba(base.map((v) => v * 0.55), 1));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  const orb = (x, y, r, col, a) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, rgba(col, a));
    rg.addColorStop(0.45, rgba(col, a * 0.45));
    rg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  if (cfg.kind === 'bokeh') {
    // Círculos de luz desenfocados que suben despacio y titilan.
    for (let i = 0; i < 26; i++) {
      const s1 = motionSeed(i), s2 = motionSeed(i + 50), s3 = motionSeed(i + 100);
      const r = h * (0.04 + s3 * 0.11);
      const y = ((s2 + 1.2 - ((T * 0.018 * (0.4 + s3)) % 1.2)) % 1.2 - 0.1) * h;
      const x = (s1 + Math.sin(T * 0.12 + i) * 0.04) * w;
      const tw = 0.55 + 0.45 * Math.sin(T * 0.6 + i * 1.7);
      orb(x, y, r, i % 3 ? l1 : l2, (0.16 + s2 * 0.22) * tw * li);
    }
  } else if (cfg.kind === 'aurora') {
    // Manchas grandes de color que fluyen y se mezclan, con ondas suaves de luz.
    for (let i = 0; i < 5; i++) {
      const x = w * (0.5 + 0.42 * Math.sin(T * 0.07 * (1 + i * 0.3) + i * 2.1));
      const y = h * (0.5 + 0.38 * Math.cos(T * 0.06 * (1 + i * 0.25) + i * 1.3));
      orb(x, y, w * (0.38 + motionSeed(i) * 0.2), i % 2 ? l2 : l1, 0.32 * li);
    }
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += w / 48) {
        const y = h * (0.42 + k * 0.12 + 0.09 * Math.sin((x / w) * 6.2 + T * 0.35 + k * 2) + 0.04 * Math.sin((x / w) * 13 - T * 0.5 + k));
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rgba(k % 2 ? l1 : l2, 0.1 * li);
      ctx.lineWidth = h * 0.05;
      ctx.stroke();
    }
  } else if (cfg.kind === 'clouds') {
    // Nubes o niebla suave que pasa despacio de lado a lado.
    for (let i = 0; i < 16; i++) {
      const s1 = motionSeed(i + 400), s2 = motionSeed(i + 450), s3 = motionSeed(i + 500);
      const x = (((s1 + T * 0.008 * (0.5 + s3)) % 1.4) - 0.2) * w;
      const y = (0.12 + s2 * 0.8) * h + Math.sin(T * 0.1 + i) * h * 0.02;
      orb(x, y, h * (0.22 + s3 * 0.3), i % 3 ? l1 : l2, 0.09 * li);
    }
  } else if (cfg.kind === 'stars') {
    // Cielo de estrellas que titilan, con una nebulosa suave al fondo.
    orb(w * (0.3 + 0.05 * Math.sin(T * 0.03)), h * 0.4, w * 0.5, l2, 0.12 * li);
    orb(w * 0.75, h * (0.65 + 0.04 * Math.cos(T * 0.04)), w * 0.4, l1, 0.06 * li);
    for (let i = 0; i < 160; i++) {
      const x = ((motionSeed(i + 600) + T * 0.002) % 1) * w;
      const y = motionSeed(i + 800) * h;
      const big = motionSeed(i + 1000);
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(T * (0.5 + big) + i * 3.1));
      orb(x, y, h * (0.002 + big * big * 0.008), i % 7 ? l1 : l2, tw * (0.5 + big * 0.5) * li);
    }
  } else if (cfg.kind === 'lines') {
    // Líneas finas de luz que ondulan como seda.
    for (let k = 0; k < 16; k++) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += w / 64) {
        const p = x / w;
        const y = h * (0.5 + 0.22 * Math.sin(p * 5 + T * 0.3 + k * 0.18) * Math.cos(p * 2.2 - T * 0.15 + k * 0.05) + (k - 8) * 0.012);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      const lg = ctx.createLinearGradient(0, 0, w, 0);
      lg.addColorStop(0, rgba(l1, 0));
      lg.addColorStop(0.5, rgba(k % 2 ? l1 : l2, 0.45 * li));
      lg.addColorStop(1, rgba(l2, 0));
      ctx.strokeStyle = lg;
      ctx.lineWidth = Math.max(1, h * 0.003);
      ctx.stroke();
    }
    orb(w * 0.5, h * 0.5, w * 0.45, l1, 0.08 * li);
  } else if (cfg.kind === 'sunset') {
    // Cielo cálido con un sol que respira en el horizonte y nubes de color.
    orb(w * 0.5, h * 1.02, w * 0.65, l2, (0.45 + 0.08 * Math.sin(T * 0.4)) * li);
    orb(w * 0.5, h * 1.0, w * 0.3, l2, 0.4 * li);
    for (let i = 0; i < 4; i++) {
      const x = w * (0.5 + 0.45 * Math.sin(T * 0.05 * (1 + i * 0.4) + i * 1.7));
      const y = h * (0.25 + 0.2 * Math.cos(T * 0.04 * (1 + i * 0.3) + i));
      orb(x, y, w * 0.35, i % 2 ? l1 : l2, 0.22 * li);
    }
  } else if (cfg.kind === 'glow') {
    // Luz al centro que respira, con haces suaves que giran muy despacio.
    const cx = w / 2, cy = h / 2;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + T * 0.03;
      const len = w * 0.8;
      const grad = ctx.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      grad.addColorStop(0, rgba(l2, 0.06 * li));
      grad.addColorStop(1, rgba(l2, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a - 0.13) * len, cy + Math.sin(a - 0.13) * len);
      ctx.lineTo(cx + Math.cos(a + 0.13) * len, cy + Math.sin(a + 0.13) * len);
      ctx.fill();
    }
    orb(cx, cy, h * (0.6 + 0.08 * Math.sin(T * 0.5)), l1, (0.45 + 0.15 * Math.sin(T * 0.5)) * li);
  } else if (cfg.kind === 'instruments') {
    // Siluetas de instrumentos que suben despacio y se mecen, con notas y luces cálidas.
    orb(w * 0.2, h * 0.3, w * 0.45, l1, 0.16 * li);
    orb(w * 0.85, h * 0.75, w * 0.4, l2, 0.14 * li);
    const items = ['🎸', '🎹', '🥁', '🎺', '🎷', '🎻', '🎤', '♫', '🎸', '♪', '🥁', '🎹'];
    ctx.globalCompositeOperation = 'source-over';
    items.forEach((ch, i) => {
      const s1 = motionSeed(i + 1200), s2 = motionSeed(i + 1300), s3 = motionSeed(i + 1400);
      const x = (0.06 + s1 * 0.88 + Math.sin(T * 0.08 + i) * 0.02) * w;
      const y = ((s2 + 1.2 - ((T * 0.012 * (0.5 + s3)) % 1.2)) % 1.2 - 0.1) * h;
      drawGlyph(ctx, ch, x, y, h * (0.08 + s3 * 0.09), i % 2 ? l2 : l1, (0.13 + s2 * 0.12) * li, Math.sin(T * 0.25 + i) * 0.25);
    });
    ctx.globalCompositeOperation = 'lighter';
  } else if (cfg.kind === 'notes') {
    // Un pentagrama que ondula y notas que lo recorren; más notas suben al fondo.
    const staff = (k, x) => h * (0.6 + k * 0.028) + h * 0.07 * Math.sin((x / w) * 4.2 + T * 0.35);
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += w / 60) { if (x === 0) ctx.moveTo(x, staff(k, x)); else ctx.lineTo(x, staff(k, x)); }
      ctx.strokeStyle = rgba(l2, 0.22 * li);
      ctx.lineWidth = Math.max(1, h * 0.0025);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    const marks = ['♪', '♫', '♬', '♩'];
    for (let i = 0; i < 12; i++) {
      const x = (((motionSeed(i + 1500) + T * 0.025) % 1.1) - 0.05) * w;
      const k = Math.floor(motionSeed(i + 1600) * 5);
      drawGlyph(ctx, marks[i % 4], x, staff(k, x) - h * 0.03, h * 0.07, l1, 0.65 * li);
    }
    for (let i = 0; i < 16; i++) {
      const s3 = motionSeed(i + 1700);
      const x = (motionSeed(i + 1800) + Math.sin(T * 0.2 + i) * 0.02) * w;
      const y = ((motionSeed(i + 1900) + 1.2 - ((T * 0.02 * (0.4 + s3)) % 1.2)) % 1.2 - 0.1) * h * 0.55;
      drawGlyph(ctx, marks[i % 4], x, y, h * (0.03 + s3 * 0.04), i % 2 ? l1 : l2, (0.15 + s3 * 0.2) * li, Math.sin(T * 0.4 + i) * 0.3);
    }
    ctx.globalCompositeOperation = 'lighter';
    orb(w * 0.5, h * 0.65, w * 0.5, l1, 0.08 * li);
  } else if (cfg.kind === 'piano') {
    // Un teclado abajo cuyas teclas se iluminan como un arpegio, con luz que sube de ellas.
    const top = h * 0.76, keys = 22, kw = w / keys;
    ctx.globalCompositeOperation = 'source-over';
    for (let k = 0; k < keys; k++) {
      const on = Math.pow(Math.max(0, Math.sin(T * 1.5 - k * 0.42)), 10) + Math.pow(Math.max(0, Math.sin(T * 1.1 + k * 0.6 + 2)), 14) * 0.7;
      const g2 = ctx.createLinearGradient(0, top, 0, h);
      g2.addColorStop(0, rgba(l2, 0.16 + on * 0.5 * li));
      g2.addColorStop(1, rgba(l2, 0.04));
      ctx.fillStyle = g2;
      ctx.fillRect(k * kw + kw * 0.06, top, kw * 0.88, h - top);
      if (on > 0.05) { ctx.globalCompositeOperation = 'lighter'; orb(k * kw + kw / 2, top, h * 0.25, l1, on * 0.35 * li); ctx.globalCompositeOperation = 'source-over'; }
    }
    for (let k = 0; k < keys - 1; k++) {
      if ([2, 6].includes(k % 7)) continue;
      ctx.fillStyle = rgba(base.map((v) => v * 0.4), 0.92);
      ctx.fillRect((k + 1) * kw - kw * 0.3, top, kw * 0.6, (h - top) * 0.6);
    }
    ctx.globalCompositeOperation = 'lighter';
    orb(w * 0.5, top, w * 0.55, l1, 0.12 * li);
  } else if (cfg.kind === 'eq') {
    // Barras de sonido que laten como un ecualizador, con su reflejo.
    const n = 40, bw = w / n, floor = h * 0.86;
    for (let i = 0; i < n; i++) {
      const c = Math.abs(i - (n - 1) / 2) / (n / 2);
      const a = 0.12 + 0.88 * Math.abs(0.55 * Math.sin(T * 2.2 + i * 0.35) + 0.3 * Math.sin(T * 3.7 + i * 0.9) + 0.35 * Math.sin(T * 1.3 - i * 0.2)) / 1.2;
      const bh = h * 0.32 * a * (1 - c * 0.45);
      const g2 = ctx.createLinearGradient(0, floor - bh, 0, floor);
      g2.addColorStop(0, rgba(l1, 0.55 * li));
      g2.addColorStop(1, rgba(l2, 0.35 * li));
      ctx.fillStyle = g2;
      ctx.fillRect(i * bw + bw * 0.18, floor - bh, bw * 0.64, bh);
      ctx.fillStyle = rgba(l2, 0.08 * li);
      ctx.fillRect(i * bw + bw * 0.18, floor + h * 0.01, bw * 0.64, bh * 0.35);
    }
    orb(w * 0.5, floor, w * 0.5, l1, 0.12 * li);
  } else if (cfg.kind === 'cross') {
    // Una cruz de luz que respira, con un halo y haces que giran muy despacio.
    const cx = w / 2, cy = h * 0.45;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + T * 0.02;
      const len = w * 0.75;
      const grad = ctx.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      grad.addColorStop(0, rgba(l1, 0.07 * li));
      grad.addColorStop(1, rgba(l1, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a - 0.11) * len, cy + Math.sin(a - 0.11) * len);
      ctx.lineTo(cx + Math.cos(a + 0.11) * len, cy + Math.sin(a + 0.11) * len);
      ctx.fill();
    }
    const breath = 0.85 + 0.15 * Math.sin(T * 0.5);
    orb(cx, cy - h * 0.08, h * 0.65 * breath, l1, 0.32 * li);
    ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.shadowColor = rgba(l1, 0.9);
    ctx.shadowBlur = h * 0.06;
    ctx.fillStyle = rgba(l2, 0.42 * li * breath);
    const bw = h * 0.045;
    ctx.fillRect(cx - bw / 2, cy - h * 0.36, bw, h * 0.66);
    ctx.fillRect(cx - h * 0.2, cy - h * 0.22, h * 0.4, bw);
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 40; i++) {
      const x = ((motionSeed(i + 2000) + T * 0.004) % 1) * w;
      const y = ((motionSeed(i + 2100) + 1 - ((T * 0.008 * (0.3 + motionSeed(i + 2200))) % 1)) % 1) * h;
      orb(x, y, h * 0.005, l2, (0.4 + 0.6 * Math.sin(T * 1.2 + i)) * 0.5 * li);
    }
  } else if (cfg.kind === 'candles') {
    // Velas encendidas abajo con llamas que titilan y luz cálida.
    orb(w * 0.5, h * 1.05, w * 0.7, l1, 0.25 * li);
    for (let i = 0; i < 7; i++) {
      const s = motionSeed(i + 2300);
      const x = w * (0.11 + i * 0.13);
      const ch = h * (0.13 + s * 0.13), cw = h * 0.055;
      const top = h - ch;
      ctx.globalCompositeOperation = 'source-over';
      const body = ctx.createLinearGradient(x - cw / 2, 0, x + cw / 2, 0);
      body.addColorStop(0, rgba(l2.map((v) => v * 0.35), 0.95));
      body.addColorStop(0.5, rgba(l2.map((v) => v * 0.6), 0.95));
      body.addColorStop(1, rgba(l2.map((v) => v * 0.3), 0.95));
      ctx.fillStyle = body;
      ctx.fillRect(x - cw / 2, top, cw, ch);
      ctx.globalCompositeOperation = 'lighter';
      const f = 1 + 0.1 * Math.sin(T * 9 + i * 3) + 0.06 * Math.sin(T * 13.7 + i);
      const sway = Math.sin(T * 2.3 + i) * h * 0.004;
      orb(x + sway, top - h * 0.03, h * 0.12 * f, l1, 0.3 * li);
      ctx.save();
      ctx.translate(x + sway, top - h * 0.032 * f);
      ctx.scale(1, 2.1 * f);
      const fl = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.016);
      fl.addColorStop(0, rgba(l2, 0.95));
      fl.addColorStop(0.5, rgba(l1, 0.7));
      fl.addColorStop(1, rgba(l1, 0));
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.arc(0, 0, h * 0.016, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < 12; i++) {
      const y = ((motionSeed(i + 2400) + 1 - ((T * 0.01 * (0.4 + motionSeed(i + 2500))) % 1)) % 1) * h * 0.7;
      orb(motionSeed(i + 2600) * w, y, h * (0.03 + motionSeed(i) * 0.05), l1, 0.08 * li);
    }
  } else if (cfg.kind === 'heaven') {
    // Un haz de luz que baja desde arriba entre nubes, con destellos que caen suaves.
    const cx = w * 0.5;
    const beam = ctx.createLinearGradient(0, 0, 0, h);
    beam.addColorStop(0, rgba(l1, 0.42 * li));
    beam.addColorStop(1, rgba(l1, 0));
    ctx.fillStyle = beam;
    ctx.beginPath();
    const sway = Math.sin(T * 0.1) * w * 0.02;
    ctx.moveTo(cx - w * 0.08 + sway, 0);
    ctx.lineTo(cx + w * 0.08 + sway, 0);
    ctx.lineTo(cx + w * 0.32, h);
    ctx.lineTo(cx - w * 0.32, h);
    ctx.fill();
    orb(cx + sway, 0, w * 0.35, l1, 0.4 * li);
    for (let i = 0; i < 14; i++) {
      const s1 = motionSeed(i + 2700), s2 = motionSeed(i + 2800);
      const x = (((s1 + T * 0.006 * (0.5 + s2)) % 1.3) - 0.15) * w;
      const y = h * (0.78 + s2 * 0.25) + Math.sin(T * 0.15 + i) * h * 0.015;
      orb(x, y, h * (0.18 + s2 * 0.2), i % 3 ? l2 : l1, 0.1 * li);
    }
    for (let i = 0; i < 40; i++) {
      const x = cx + (motionSeed(i + 2900) - 0.5) * w * 0.5;
      const y = ((motionSeed(i + 3000) + T * 0.015 * (0.4 + motionSeed(i + 3100))) % 1) * h;
      orb(x, y, h * 0.005, l1, (0.5 + 0.5 * Math.sin(T * 1.5 + i)) * 0.6 * li);
    }
  } else if (cfg.kind === 'lightrain') {
    // Gotas de luz que caen lentas, con una estela suave.
    orb(w * 0.3, h * 0.2, w * 0.5, l1, 0.08 * li);
    orb(w * 0.75, h * 0.8, w * 0.45, l2, 0.05 * li);
    for (let i = 0; i < 70; i++) {
      const s3 = motionSeed(i + 3200);
      const x = (motionSeed(i + 3300) + Math.sin(T * 0.15 + i) * 0.01) * w;
      const y = ((motionSeed(i + 3400) + T * 0.025 * (0.3 + s3)) % 1.15 - 0.1) * h;
      const len = h * (0.04 + s3 * 0.08);
      const g2 = ctx.createLinearGradient(x, y - len, x, y);
      g2.addColorStop(0, rgba(l1, 0));
      g2.addColorStop(1, rgba(l1, (0.25 + s3 * 0.35) * li));
      ctx.strokeStyle = g2;
      ctx.lineWidth = Math.max(1, h * 0.002 * (0.5 + s3));
      ctx.beginPath();
      ctx.moveTo(x, y - len);
      ctx.lineTo(x, y);
      ctx.stroke();
      orb(x, y, h * 0.006 * (0.5 + s3), l2, 0.5 * li);
    }
  } else if (cfg.kind === 'gradient') {
    // Degradado suave que gira despacio entre los dos colores, con dos luces grandes.
    const a = T * 0.06;
    const gx = Math.cos(a) * w * 0.6, gy = Math.sin(a) * h * 0.6;
    const lg = ctx.createLinearGradient(w / 2 - gx, h / 2 - gy, w / 2 + gx, h / 2 + gy);
    lg.addColorStop(0, rgba(l1, 0.38 * li));
    lg.addColorStop(0.5, rgba(base, 0));
    lg.addColorStop(1, rgba(l2, 0.38 * li));
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, w, h);
    orb(w * (0.5 + 0.35 * Math.sin(T * 0.09)), h * (0.4 + 0.25 * Math.cos(T * 0.07)), w * 0.45, l1, 0.18 * li);
    orb(w * (0.5 + 0.35 * Math.cos(T * 0.08 + 2)), h * (0.6 + 0.25 * Math.sin(T * 0.06 + 1)), w * 0.4, l2, 0.16 * li);
  } else if (cfg.kind === 'constellation') {
    // Puntos de luz que flotan y se unen con líneas finas cuando se acercan.
    const n = 42, pts = [];
    for (let i = 0; i < n; i++) {
      const s1 = motionSeed(i + 3500), s2 = motionSeed(i + 3600), s3 = motionSeed(i + 3700);
      pts.push([(s1 + 0.06 * Math.sin(T * 0.12 * (0.5 + s3) + i)) * w, (s2 + 0.06 * Math.cos(T * 0.1 * (0.5 + s1) + i * 1.3)) * h]);
    }
    const maxD = w * 0.15;
    ctx.lineWidth = Math.max(1, h * 0.0018);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pts[i][0] - pts[j][0], dy = pts[i][1] - pts[j][1];
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > maxD) continue;
        ctx.strokeStyle = rgba(l1, (1 - d / maxD) * 0.35 * li);
        ctx.beginPath();
        ctx.moveTo(pts[i][0], pts[i][1]);
        ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.stroke();
      }
    }
    pts.forEach(([x, y], i) => orb(x, y, h * 0.012, i % 4 ? l2 : l1, (0.5 + 0.4 * Math.sin(T * 1.1 + i)) * li));
    orb(w * 0.5, h * 0.5, w * 0.5, l1, 0.06 * li);
  } else if (cfg.kind === 'sea') {
    // Olas en capas que suben y bajan, con la luz de la luna arriba.
    orb(w * 0.72, h * 0.2, h * 0.5, l2, 0.22 * li);
    orb(w * 0.72, h * 0.2, h * 0.08, l2, 0.6 * li);
    for (let k = 0; k < 5; k++) {
      const y0 = h * (0.55 + k * 0.09);
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 40) {
        const p = x / w;
        ctx.lineTo(x, y0 + h * 0.025 * Math.sin(p * (6 + k) + T * (0.5 + k * 0.12) + k) + h * 0.012 * Math.sin(p * 17 - T * 0.9 + k));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = rgba(k % 2 ? l2 : l1, (0.1 + k * 0.025) * li);
      ctx.fill();
    }
  } else if (cfg.kind === 'spotlights') {
    // Reflectores de escenario que barren desde abajo, con humo de luz.
    for (let i = 0; i < 5; i++) {
      const x0 = w * (0.1 + i * 0.2);
      const a = -Math.PI / 2 + Math.sin(T * 0.45 * (0.6 + motionSeed(i + 3800)) + i * 1.3) * 0.5;
      const len = h * 1.4, spread = 0.1;
      const col = i % 2 ? l2 : l1;
      const grad = ctx.createLinearGradient(x0, h, x0 + Math.cos(a) * len, h + Math.sin(a) * len);
      grad.addColorStop(0, rgba(col, 0.32 * li));
      grad.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x0, h);
      ctx.lineTo(x0 + Math.cos(a - spread) * len, h + Math.sin(a - spread) * len);
      ctx.lineTo(x0 + Math.cos(a + spread) * len, h + Math.sin(a + spread) * len);
      ctx.fill();
      orb(x0, h, h * 0.12, col, 0.5 * li);
    }
    for (let i = 0; i < 6; i++) orb(((motionSeed(i + 3900) + T * 0.01) % 1) * w, h * (0.55 + motionSeed(i + 3950) * 0.4), h * 0.3, l1, 0.05 * li);
  } else if (cfg.kind === 'confetti') {
    // Confeti de colores que cae girando, con luces de fiesta.
    orb(w * 0.25, h * 0.3, w * 0.4, l1, 0.12 * li);
    orb(w * 0.8, h * 0.7, w * 0.4, l2, 0.12 * li);
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 60; i++) {
      const s1 = motionSeed(i + 4000), s2 = motionSeed(i + 4100), s3 = motionSeed(i + 4200);
      const x = (s1 + Math.sin(T * 0.6 + i) * 0.02) * w;
      const y = (((s2 + T * 0.045 * (0.4 + s3)) % 1.1) - 0.05) * h;
      const sz = h * (0.01 + s3 * 0.012);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(T * (1 + s3 * 2) + i);
      ctx.scale(Math.cos(T * (2 + s1 * 2) + i), 1);
      ctx.fillStyle = rgba(i % 3 === 0 ? [255, 255, 255] : i % 3 === 1 ? l1 : l2, (0.55 + s2 * 0.3) * li);
      ctx.fillRect(-sz / 2, -sz, sz, sz * 2);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
  } else if (cfg.kind === 'pulse') {
    // Anillos de luz que salen del centro al ritmo, como un latido.
    const cx = w / 2, cy = h / 2;
    for (let k = 0; k < 6; k++) {
      const ph = (T * 0.32 + k / 6) % 1;
      ctx.strokeStyle = rgba(k % 2 ? l2 : l1, (1 - ph) * 0.4 * li);
      ctx.lineWidth = h * (0.004 + (1 - ph) * 0.012);
      ctx.beginPath();
      ctx.arc(cx, cy, ph * w * 0.65, 0, Math.PI * 2);
      ctx.stroke();
    }
    const beat = Math.pow(Math.max(0, Math.sin(T * 2.4)), 8);
    orb(cx, cy, h * (0.35 + beat * 0.1), l1, (0.25 + beat * 0.25) * li);
    orb(cx, cy, w * 0.6, l2, 0.06 * li);
  } else if (cfg.kind === 'dove') {
    // Palomas que planean despacio de lado a lado, con luz suave desde arriba.
    orb(w * 0.5, 0, w * 0.55, l2, 0.3 * li);
    for (let i = 0; i < 18; i++) orb(motionSeed(i + 4300) * w, ((motionSeed(i + 4350) + T * 0.01) % 1) * h, h * 0.005, l1, 0.5 * li);
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 6; i++) {
      const s1 = motionSeed(i + 4400), s3 = motionSeed(i + 4500);
      const x = (((s1 + T * 0.012 * (0.5 + s3)) % 1.3) - 0.15) * w;
      const y = h * (0.16 + motionSeed(i + 4600) * 0.55) + Math.sin(T * 0.7 + i * 2) * h * 0.03;
      // Ave planeando: dos alas curvas que suben y bajan despacio, con el cuerpo al centro.
      const sz = h * (0.05 + s3 * 0.05);
      const flap = Math.sin(T * (1.6 + s3) + i * 1.7);
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = rgba(l1, (0.3 + s3 * 0.2) * li);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-sz * 0.55, -sz * (0.15 + flap * 0.45), -sz * 1.25, -sz * (0.05 + flap * 0.55));
      ctx.quadraticCurveTo(-sz * 0.6, sz * 0.05, -sz * 0.08, sz * 0.14);
      ctx.quadraticCurveTo(sz * 0.18, sz * 0.22, sz * 0.38, sz * 0.08);
      ctx.quadraticCurveTo(sz * 0.08, sz * 0.05, sz * 0.08, sz * 0.14);
      ctx.quadraticCurveTo(sz * 0.6, sz * 0.05, sz * 1.25, -sz * (0.05 + flap * 0.55));
      ctx.quadraticCurveTo(sz * 0.55, -sz * (0.15 + flap * 0.45), 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
  } else if (cfg.kind === 'water') {
    // Agua tranquila: ondas que se abren despacio y luz que entra desde arriba.
    const top = ctx.createLinearGradient(0, 0, 0, h * 0.7);
    top.addColorStop(0, rgba(l2, 0.16 * li));
    top.addColorStop(1, rgba(l2, 0));
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      const s1 = motionSeed(i + 4700), s2 = motionSeed(i + 4800);
      const ph = (T * 0.12 * (0.6 + s2 * 0.6) + s1) % 1;
      const cx = s1 * w, cy = h * (0.3 + s2 * 0.65);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, 0.35);
      for (let r = 0; r < 3; r++) {
        const rr = (ph * 0.35 + r * 0.04) * h;
        ctx.strokeStyle = rgba(r % 2 ? l2 : l1, (1 - ph) * 0.3 * li);
        ctx.lineWidth = Math.max(1, h * 0.004);
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    orb(w * 0.5, h * 0.55, w * 0.5, l1, 0.07 * li);
  } else if (cfg.kind === 'mountains') {
    // Amanecer: un sol que sube y respira detrás de montañas en capas.
    const sunY = h * (0.62 - 0.06 * Math.sin(T * 0.05));
    orb(w * 0.5, sunY, w * 0.6, l1, 0.3 * li);
    orb(w * 0.5, sunY, h * 0.13, l2, 0.8 * li);
    orb(w * 0.5, sunY, h * 0.3, l2, 0.25 * (0.85 + 0.15 * Math.sin(T * 0.6)) * li);
    ctx.globalCompositeOperation = 'source-over';
    for (let k = 0; k < 3; k++) {
      const shift = T * 0.004 * (k + 1);
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 50) {
        const p = x / w + shift;
        const y = h * (0.6 + k * 0.1) - h * (0.12 - k * 0.02) * (0.6 * Math.sin(p * 5.3 + k * 2) + 0.3 * Math.sin(p * 11.7 + k) + 0.1 * Math.sin(p * 23 + k * 3));
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = rgba(base.map((v) => v * (0.75 - k * 0.22)), 1);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
  } else if (cfg.kind === 'veil') {
    // Velo de luz: haces que entran en diagonal a través de una bruma en tres capas (la lejana
    // casi quieta, la cercana más rápida y grande), con polvo que brilla solo dentro de la luz.
    const sx = w * (0.22 + 0.04 * Math.sin(T * 0.03)), sy = -h * 0.25;
    const dir = 0.95 + 0.04 * Math.sin(T * 0.05);
    const beams = [];
    for (let i = 0; i < 7; i++) {
      const a = dir + (i - 3) * 0.085 + Math.sin(T * 0.06 + i * 2.3) * 0.02;
      const breathe = 0.55 + 0.45 * Math.sin(T * 0.22 + i * 1.7);
      const al = (0.11 + motionSeed(i + 5000) * 0.11) * breathe * li;
      const len = h * 1.9, spread = 0.018 + motionSeed(i + 5050) * 0.03;
      beams.push(a);
      // Cada haz con bordes suaves: tres capas, más ancha y tenue por fuera.
      for (const [k, f] of [[2.2, 0.35], [1.4, 0.6], [0.7, 1]]) {
        const grad = ctx.createLinearGradient(sx, sy, sx + Math.cos(a) * len, sy + Math.sin(a) * len);
        grad.addColorStop(0, rgba(l1, al * f));
        grad.addColorStop(0.55, rgba(l1, al * f * 0.45));
        grad.addColorStop(1, rgba(l1, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(a - spread * k) * len, sy + Math.sin(a - spread * k) * len);
        ctx.lineTo(sx + Math.cos(a + spread * k) * len, sy + Math.sin(a + spread * k) * len);
        ctx.fill();
      }
    }
    orb(sx, 0, h * 0.75, l1, 0.34 * li);
    // Bruma en capas (lejos → cerca): más grande, más baja y más rápida cuanto más cerca.
    for (let layer = 0; layer < 3; layer++) {
      const n = 7 - layer * 2;
      for (let i = 0; i < n; i++) {
        const s1 = motionSeed(i + 5100 + layer * 40), s2 = motionSeed(i + 5200 + layer * 40);
        const x = (((s1 + T * 0.004 * (1 + layer * 1.6)) % 1.5) - 0.25) * w;
        const y = h * (0.45 + layer * 0.17 + s2 * 0.12);
        const r = h * (0.22 + layer * 0.16);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(2.2, 0.55);
        orb(0, 0, r, layer === 1 ? l2 : l1, (0.085 - layer * 0.012) * li);
        ctx.restore();
      }
    }
    // Polvo en el aire: brilla más dentro de los haces; el cercano es grande y desenfocado.
    for (let i = 0; i < 70; i++) {
      const d = motionSeed(i + 5300); // 0 lejos … 1 cerca
      const x = ((motionSeed(i + 5400) + T * 0.003 * (0.4 + d * 2)) % 1) * w;
      const y = ((motionSeed(i + 5500) + T * 0.004 * (0.3 + d)) % 1) * h;
      const ang = Math.atan2(y - sy, x - sx);
      const inBeam = beams.reduce((m, a) => Math.max(m, 1 - Math.min(1, Math.abs(ang - a) / 0.07)), 0);
      const tw = 0.6 + 0.4 * Math.sin(T * (0.8 + d) + i);
      orb(x, y, h * (0.003 + d * d * 0.016), l2, (0.12 + inBeam * 0.7) * (1 - d * 0.55) * tw * li);
    }
    // Sombra: el suelo y las esquinas más oscuros dan la sensación de espacio.
    ctx.globalCompositeOperation = 'source-over';
    const floor = ctx.createLinearGradient(0, h * 0.55, 0, h);
    floor.addColorStop(0, 'rgba(0,0,0,0)');
    floor.addColorStop(1, 'rgba(0,0,0,.45)');
    ctx.fillStyle = floor;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
  } else if (cfg.kind === 'depth') {
    // Profundidad: luces como vistas por una cámara. Las lejanas son puntos pequeños y nítidos;
    // las cercanas, discos grandes desenfocados con su borde un poco más brillante (como un lente).
    // La cámara se mueve muy despacio: lo cercano se desplaza más (paralaje).
    const camX = Math.sin(T * 0.045) * w * 0.05, camY = Math.cos(T * 0.037) * h * 0.03;
    orb(w * 0.5 + camX * 0.2, h * 0.75, w * 0.6, l1, 0.13 * li);
    const disc = (x, y, r, col, a) => {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, rgba(col, a * 0.55));
      rg.addColorStop(0.78, rgba(col, a * 0.7));
      rg.addColorStop(0.9, rgba(col, a));
      rg.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    // Lejos: muchos puntos pequeños y nítidos.
    for (let i = 0; i < 90; i++) {
      const x = ((motionSeed(i + 5600) + T * 0.0015) % 1) * w + camX * 0.15;
      const y = motionSeed(i + 5700) * h * 0.85 + camY * 0.15;
      const tw = 0.5 + 0.5 * Math.sin(T * (0.6 + motionSeed(i)) + i * 2.3);
      orb(x, y, h * 0.005, i % 3 ? l1 : l2, (0.45 + 0.45 * tw) * li);
    }
    // Medio: discos medianos.
    for (let i = 0; i < 14; i++) {
      const s1 = motionSeed(i + 5800), s2 = motionSeed(i + 5900);
      const x = (((s1 + T * 0.005) % 1.2) - 0.1) * w + camX * 0.5;
      const y = (0.15 + s2 * 0.7) * h + Math.sin(T * 0.1 + i) * h * 0.02 + camY * 0.5;
      disc(x, y, h * (0.035 + s2 * 0.025), i % 2 ? l2 : l1, (0.14 + s1 * 0.1) * li);
    }
    // Cerca: pocos discos muy grandes y tenues (los que más se mueven).
    for (let i = 0; i < 6; i++) {
      const s1 = motionSeed(i + 6000), s2 = motionSeed(i + 6100);
      const x = (((s1 + T * 0.012) % 1.5) - 0.25) * w + camX * 1.6;
      const y = (0.1 + s2 * 0.85) * h + camY * 1.6;
      disc(x, y, h * (0.13 + s2 * 0.1), i % 2 ? l1 : l2, (0.07 + s2 * 0.05) * li);
    }
    ctx.globalCompositeOperation = 'source-over';
    const fl = ctx.createLinearGradient(0, 0, 0, h);
    fl.addColorStop(0, 'rgba(0,0,0,.25)');
    fl.addColorStop(0.45, 'rgba(0,0,0,0)');
    fl.addColorStop(1, 'rgba(0,0,0,.35)');
    ctx.fillStyle = fl;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
  } else if (cfg.kind === 'silk') {
    // Seda: telas que ondulan despacio, cada una con su brillo arriba y su sombra abajo,
    // una sobre otra (las de atrás más oscuras), como luz sobre una tela de verdad.
    ctx.globalCompositeOperation = 'source-over';
    for (let k = 0; k < 5; k++) {
      const depthK = k / 4; // 0 atrás … 1 delante
      const yc = h * (0.18 + k * 0.17);
      const th = h * (0.16 + depthK * 0.08);
      const sp2 = T * (0.12 + k * 0.03);
      const curve = (x, off) => yc + off + h * 0.08 * Math.sin((x / w) * (2.4 + k * 0.35) + sp2 + k * 1.3) + h * 0.03 * Math.sin((x / w) * 6.1 - sp2 * 1.4 + k);
      ctx.beginPath();
      for (let x = 0; x <= w; x += w / 60) { const y = curve(x, 0); if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      for (let x = w; x >= 0; x -= w / 60) ctx.lineTo(x, curve(x, th) + h * 0.04 * Math.sin((x / w) * 3.3 + sp2 * 1.2 + k * 2));
      ctx.closePath();
      const col = k % 2 ? l2 : l1;
      const dim = 0.35 + depthK * 0.65;
      const sg = ctx.createLinearGradient(0, yc - h * 0.1, 0, yc + th + h * 0.1);
      sg.addColorStop(0, rgba(col.map((v) => v * dim), 0.62 * li));
      sg.addColorStop(0.3, rgba(col.map((v) => v * dim * 0.7), 0.45 * li));
      sg.addColorStop(0.7, rgba(base.map((v) => v * 0.6), 0.55));
      sg.addColorStop(1, 'rgba(0,0,0,.6)');
      ctx.fillStyle = sg;
      ctx.fill();
      // Brillo fino en el borde de arriba (donde la tela recibe la luz).
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      for (let x = 0; x <= w; x += w / 60) { const y = curve(x, h * 0.006); if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.strokeStyle = rgba(col, (0.16 + depthK * 0.22) * li);
      ctx.lineWidth = h * (0.006 + depthK * 0.008);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalCompositeOperation = 'lighter';
    orb(w * (0.3 + 0.1 * Math.sin(T * 0.05)), h * 0.1, w * 0.5, l1, 0.2 * li);
  } else if (cfg.kind === 'nebula') {
    // Nebulosa: nubes de gas de colores con franjas de polvo oscuro que les dan volumen, y
    // estrellas en tres capas que se mueven a distinta velocidad (las cercanas, más).
    const camX = T * w * 0.004, rot = T * 0.01;
    for (let i = 0; i < 18; i++) {
      const s1 = motionSeed(i + 6200), s2 = motionSeed(i + 6300), s3 = motionSeed(i + 6400);
      const a = s1 * Math.PI * 2 + rot * (0.5 + s3);
      const rr = w * (0.08 + s2 * 0.32);
      const x = w * 0.55 + Math.cos(a) * rr * 1.3;
      const y = h * 0.48 + Math.sin(a) * rr * 0.55;
      orb(x, y, h * (0.22 + s3 * 0.35), i % 3 === 0 ? l2 : l1, (0.09 + s3 * 0.1) * li);
    }
    orb(w * 0.55, h * 0.48, h * 0.2, l2, 0.3 * li);
    // Polvo oscuro delante del brillo (sombra = volumen).
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 9; i++) {
      const s1 = motionSeed(i + 6500), s2 = motionSeed(i + 6600);
      const x = w * (0.2 + s1 * 0.7) + Math.sin(T * 0.02 + i) * w * 0.02;
      const y = h * (0.3 + s2 * 0.4);
      const r = h * (0.12 + s2 * 0.15);
      const dg = ctx.createRadialGradient(x, y, 0, x, y, r);
      dg.addColorStop(0, rgba(base.map((v) => v * 0.4), 0.55));
      dg.addColorStop(1, rgba(base, 0));
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(2.4, 0.5);
      ctx.translate(-x, -y);
      ctx.fillStyle = dg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < 70 - layer * 20; i++) {
        const big = layer === 2;
        const x = (((motionSeed(i + 6700 + layer * 100) * w - camX * (0.3 + layer * 0.8)) % w) + w) % w;
        const y = motionSeed(i + 6800 + layer * 100) * h;
        const tw = 0.55 + 0.45 * Math.sin(T * (0.7 + layer * 0.3) + i * 2.1);
        orb(x, y, h * (0.002 + layer * 0.0025 + (big ? motionSeed(i) * 0.004 : 0)), i % 5 ? [255, 255, 255] : l2, (0.35 + layer * 0.2) * tw * li);
      }
    }
  } else if (cfg.kind === 'glass') {
    // Mar de cristal: un mar en calma visto en perspectiva. La luz del horizonte se refleja en un
    // camino que brilla sobre el agua; las ondas se juntan a lo lejos y se separan cerca.
    const hz = h * 0.5;
    const lx = w * (0.5 + 0.03 * Math.sin(T * 0.03));
    // Cielo: luz detrás del horizonte y bruma baja.
    orb(lx, hz, w * 0.6, l1, 0.3 * li);
    orb(lx, hz, h * 0.12, l1, 0.5 * li);
    ctx.save();
    ctx.translate(lx, hz);
    ctx.scale(3.5, 0.25);
    orb(0, 0, h * 0.35, l2, 0.18 * li);
    ctx.restore();
    // Agua: más oscura que el cielo, con su propio degradado (profundidad).
    ctx.globalCompositeOperation = 'source-over';
    const wg = ctx.createLinearGradient(0, hz, 0, h);
    wg.addColorStop(0, rgba(base.map((v) => v * 1.4), 0.6));
    wg.addColorStop(1, rgba(base.map((v) => v * 0.4), 0.95));
    ctx.fillStyle = wg;
    ctx.fillRect(0, hz, w, h - hz);
    ctx.globalCompositeOperation = 'lighter';
    // Ondas: líneas que se separan hacia abajo (perspectiva); brillan más bajo la luz.
    for (let i = 1; i < 34; i++) {
      const p = i / 34;
      const y = hz + (h - hz) * p * p + Math.sin(T * 0.6 + i * 1.7) * h * 0.002 * (1 + p * 4);
      const segs = 14;
      for (let s = 0; s < segs; s++) {
        const s1 = motionSeed(i * 31 + s);
        const cx = ((s + s1 + T * 0.01 * (0.5 + p)) % segs) / segs * w;
        const len = w * (0.03 + p * 0.08) * (0.5 + s1);
        const near = 1 - Math.min(1, Math.abs(cx - lx) / (w * (0.08 + p * 0.22)));
        const al = (0.04 + near * 0.5) * (0.4 + p * 0.6) * (0.6 + 0.4 * Math.sin(T * 1.2 + i + s * 2)) * li;
        if (al < 0.01) continue;
        ctx.strokeStyle = rgba(near > 0.2 ? l1 : l2, al);
        ctx.lineWidth = Math.max(1, h * (0.0015 + p * 0.004));
        ctx.beginPath();
        ctx.moveTo(cx - len / 2, y);
        ctx.lineTo(cx + len / 2, y);
        ctx.stroke();
      }
    }
    // El camino de luz sobre el agua.
    ctx.save();
    ctx.translate(lx, hz + (h - hz) * 0.45);
    ctx.scale(0.35, 1.6);
    orb(0, 0, (h - hz) * 0.35, l1, 0.2 * li);
    ctx.restore();
  } else if (cfg.kind === 'river' || cfg.kind === 'waterfall' || cfg.kind === 'sky' || cfg.kind === 'cloudsea') {
    drawNaturaleza(ctx, w, h, cfg, T, li, base, l1, l2);
  } else {
    // Rayos de luz desde arriba que se mueven lento, con polvo brillante flotando.
    const ox = w * 0.5, oy = -h * 0.15;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI / 2 + (i - 4) * 0.15 + Math.sin(T * 0.08 + i * 1.9) * 0.06;
      const spread = 0.025 + motionSeed(i) * 0.035;
      const len = h * 1.5;
      const grad = ctx.createLinearGradient(ox, oy, ox + Math.cos(a) * len, oy + Math.sin(a) * len);
      const al = (0.13 + motionSeed(i + 7) * 0.12) * (0.6 + 0.4 * Math.sin(T * 0.35 + i)) * li;
      grad.addColorStop(0, rgba(l1, al));
      grad.addColorStop(1, rgba(l1, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(a - spread) * len, oy + Math.sin(a - spread) * len);
      ctx.lineTo(ox + Math.cos(a + spread) * len, oy + Math.sin(a + spread) * len);
      ctx.fill();
    }
    orb(ox, 0, h * 0.55, l1, 0.25 * li);
    for (let i = 0; i < 50; i++) {
      const x = ((motionSeed(i + 200) + T * 0.006 * (0.5 + motionSeed(i))) % 1) * w;
      const y = ((motionSeed(i + 300) + 1 - ((T * 0.01 * (0.3 + motionSeed(i + 9))) % 1)) % 1) * h;
      orb(x, y, h * (0.004 + motionSeed(i + 5) * 0.006), l2, (0.5 + 0.5 * Math.sin(T * 1.3 + i)) * 0.7 * li);
    }
  }
  // Bordes oscuros para que la letra resalte en el centro.
  ctx.globalCompositeOperation = 'source-over';
  const v = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,.45)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}
// Las dos salidas de letra: 0 = «Letra con fondo», 1 = «Solo letra» (siempre sin fondo).
// Cada una tiene su propia posición, tamaño, ancho, recuadro y siguiente letra.
const LYRIC_NAMES = ['Letra con fondo', 'Solo letra'];
function lyricLayout(s, i) {
  const list = Array.isArray(s && s.lyricLayouts) ? s.lyricLayouts : [];
  const base = { ...LYRIC_DEFAULTS[i] };
  // Compatibilidad: antes el fondo de la letra se guardaba en screen.bg.
  if (i === 0 && s && s.screen && s.screen.bg) base.bg = s.screen.bg;
  const l = { ...base, ...(list[i] && typeof list[i] === 'object' ? list[i] : {}) };
  return i === 1 ? { ...l, bg: 'transparente' } : l;
}

const Timer = (() => {
  let offset = 0;          // reloj del servidor - reloj local
  let bestRtt = Infinity;
  let state = {};
  let urls = [];
  let online = false;
  // Cambios propios que el servidor aún no ha confirmado: se reintentan hasta que llegan.
  let pending = null;
  let sending = null;
  // Cada arranque del servidor tiene un id; dentro de un arranque, rev solo crece.
  let bootId;
  let lastRev = 0;
  let listeners = [];

  // Una vista incrustada en la ventana de la app (monitores de Output, Preview, En vivo, Letras,
  // Biblia…) usa la conexión de esa ventana en vez de abrir la suya: el navegador solo permite
  // 6 conexiones a la vez con el servidor y, con varias salidas, las últimas se quedaban sin
  // datos (salían en negro).
  // Una prueba de macro (?ensayo): dibuja una copia (MDEnsayo), no lo que está en vivo, y no guarda nada.
  let ensayo = false;
  try { ensayo = /[?&]ensayo\b/.test(location.search) || (window.parent !== window && !!window.parent.__ensayo); if (ensayo) window.__ensayo = true; } catch { /* sin ventana */ }
  let host = null;
  try {
    const p = window.parent;
    if (p !== window && p.location.origin === location.origin && p.Timer && p.Timer.subscribe) host = (ensayo && p.MDEnsayo) || p.Timer;
  } catch { /* otra página */ }

  const now = () => (host ? host.now() : Date.now() + offset);
  // Si una vista que escuchaba ya no existe (se cerró o se rearmó), se deja de avisarle.
  const notify = () => {
    listeners = listeners.filter((fn) => { try { fn(state); return true; } catch { return false; } });
  };

  // Aplica el estado que llega del servidor (sondeo, respuesta a un cambio o aviso instantáneo).
  function receive(data) {
    // Si la app principal se reinició (o se actualizó), los dispositivos de la red recargan la
    // página para usar siempre la versión nueva (si no, una tablet con la página vieja abierta
    // seguiría con el código anterior y no mostraría bien las salidas).
    if (bootId && data.boot && data.boot !== bootId && remote && !pending && !sending) {
      location.reload();
      return;
    }
    if (data.boot !== bootId) { bootId = data.boot; lastRev = 0; }
    if (Array.isArray(data.urls)) urls = data.urls;
    const incoming = data.state && typeof data.state === 'object' ? data.state : {};
    const rev = Number(incoming.rev) || 0;
    // Una respuesta antigua que llega tarde no deshace un cambio más nuevo.
    if (rev >= lastRev) {
      lastRev = rev;
      state = { ...incoming, ...(peerPatch || {}), ...(sending || {}), ...(pending || {}) };
    }
    online = true;
    notify();
  }

  function apply(data, sentAt, rtt) {
    // Ajusta el reloj usando las respuestas más rápidas (las más precisas).
    if (rtt <= bestRtt * 1.5 + 5) {
      offset = data.now + rtt / 2 - (sentAt + rtt);
      bestRtt = Math.min(bestRtt, rtt);
    }
    bestRtt += 0.5;
    receive(data);
  }

  // ---- Control por internet ----
  // Abierto desde el enlace de internet (/c/<sala>): todo va por un WebSocket con el PC de la
  // iglesia. El PC avisa cada cambio al momento; no se sondea cada 250 ms (ahorra datos).
  const SALA = typeof window !== 'undefined' && window.MEDIOS_SALA ? String(window.MEDIOS_SALA) : '';
  let ws = null;
  let wsSeq = 0;
  const wsWait = new Map();
  let wsHostOn = false;
  function wsOpen() {
    // La app publicada (GitHub Pages) dice en MEDIOS_RELAY dónde está el relé; el enlace /c/… va al mismo sitio.
    const base = window.MEDIOS_RELAY ? String(window.MEDIOS_RELAY).replace(/\/$/, '') : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
    try { ws = new WebSocket(`${base}/ws/${SALA}`); } catch { setTimeout(wsOpen, 3000); return; }
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'res' && wsWait.has(m.id)) { const done = wsWait.get(m.id); wsWait.delete(m.id); done(m); }
      else if (m.t === 'state' && m.data) { receive(m.data); eventsAlive = true; }
      else if (m.t === 'host') {
        wsHostOn = !!m.on;
        if (!m.on) { eventsAlive = false; if (online) { online = false; notify(); } } else request().catch(() => {});
      }
    };
    ws.onclose = () => { eventsAlive = false; if (online) { online = false; notify(); } setTimeout(wsOpen, 2000); };
  }
  function wsRequest(body) {
    return new Promise((resolve, reject) => {
      if (!ws || ws.readyState !== 1 || !wsHostOn) { reject(new Error('sin conexión')); return; }
      const id = ++wsSeq;
      const timer = setTimeout(() => { if (wsWait.delete(id)) reject(new Error('tiempo')); }, 6000);
      wsWait.set(id, (m) => { clearTimeout(timer); if (m.error || !m.data) reject(new Error(m.error || 'vacío')); else resolve(m.data); });
      ws.send(JSON.stringify({ t: 'req', id, body: body || null }));
    });
  }

  async function request(options) {
    const sentAt = Date.now();
    const t0 = performance.now();
    if (SALA) {
      const data = await wsRequest(options && options.body ? JSON.parse(options.body) : null);
      apply(data, sentAt, performance.now() - t0);
      return;
    }
    // Si el servidor no responde en 4 s se considera sin conexión (en vez de esperar indefinidamente).
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 4000);
    try {
      const res = await fetch('/api/state', { cache: 'no-store', signal: abort.signal, ...options });
      if (res.status === 403) throw Object.assign(new Error('Equipo no autorizado'), { sinPermiso: true });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      apply(data, sentAt, performance.now() - t0);
    } finally {
      clearTimeout(timer);
    }
  }

  // Por la red (tablet, móvil, app de letras) el servidor avisa al instante de cada cambio
  // (/api/events). En el propio PC se consulta 4 veces por segundo: es local y no satura.
  const remote = !/^(127\.|localhost$|\[::1\]$)/.test(location.hostname);
  const useEvents = !SALA && remote && window.top === window && !window.desktop && typeof EventSource !== 'undefined';
  let eventsAlive = false;
  if (SALA) wsOpen();
  if (useEvents) {
    const es = new EventSource('/api/events');
    es.onmessage = (e) => { try { receive(JSON.parse(e.data)); eventsAlive = true; } catch { /* mensaje dañado */ } };
    es.onerror = () => { eventsAlive = false; }; // el navegador se reconecta solo
    es.addEventListener('permiso', () => revisarPermiso());
  }

  async function poll() {
    try {
      await request();
    } catch {
      if (online) { online = false; notify(); }
    }
    // Con avisos instantáneos basta un sondeo cada 2 s (mantiene el reloj y sirve de respaldo).
    // Por internet: cada 10 s basta (los cambios llegan solos); sin conexión se reintenta cada 1 s.
    setTimeout(poll, SALA ? (eventsAlive ? 10000 : 1000) : eventsAlive ? 2000 : 250);
  }

  // Envía solo los campos que cambian: el servidor los mezcla con el estado actual, así un
  // dispositivo no deshace lo que otro acaba de cambiar en otro campo. Si falla la red,
  // el cambio queda pendiente y se reintenta hasta que llega (no se pierde).
  function save(patch) {
    if (ensayo) return;
    state = { ...state, ...patch };
    pending = { ...(pending || {}), ...patch };
    if (peers) peers.postMessage(patch);
    notify();
    flush();
  }

  // Dentro del PC, cada cambio llega al instante a las salidas y vistas abiertas, sin esperar
  // al siguiente sondeo. Se mantiene un momento hasta que el servidor lo tenga confirmado.
  const peers = !ensayo && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('temporizador-estado') : null;
  let peerPatch = null;
  let peerTimer;
  if (peers) {
    peers.onmessage = (e) => {
      peerPatch = { ...(peerPatch || {}), ...e.data };
      state = { ...state, ...e.data };
      clearTimeout(peerTimer);
      peerTimer = setTimeout(() => { peerPatch = null; }, 1000);
      notify();
    };
  }

  // «Equipos autorizados» (Ajustes de MeDios): si este equipo ya no puede manejarlo, su página se
  // recarga y MeDios le muestra cómo pedir permiso. Las pantallas (/pantalla) solo miran: siguen igual.
  const soloMira = /^\/pantalla/.test(location.pathname);
  let revisando = false;
  async function revisarPermiso() {
    if (soloMira || SALA || !remote || revisando) return;
    revisando = true;
    try {
      const p = await (await fetch('/api/equipo', { cache: 'no-store' })).json();
      if (p.on && !p.autorizado) { window.top.location.reload(); return; }
    } catch { /* sin conexión: se revisa con el siguiente cambio */ }
    revisando = false;
  }

  let retryMs = 300;
  async function flush() {
    if (sending || !pending) return;
    sending = pending;
    pending = null;
    try {
      await request({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patch: sending }),
      });
      sending = null;
      retryMs = 300;
    } catch (e) {
      // Sin permiso: el cambio se descarta (no se reintenta) y se vuelve a lo que dice MeDios.
      if (e && e.sinPermiso) { sending = null; pending = null; request().catch(() => {}); revisarPermiso(); return; }
      pending = { ...sending, ...(pending || {}) };
      sending = null;
      online = false;
      notify();
      setTimeout(flush, retryMs);
      retryMs = Math.min(retryMs * 2, 3000);
      return;
    }
    if (pending) flush();
  }

  // Cambia lo que muestra la pantalla. Un video se pausa solo al quitarlo de la pantalla
  // y continúa donde iba al volver a mostrarlo.
  // «Letra con fondo» recién enviada a una salida: primero solo el fondo elegido, sin letra; la
  // letra aparece cuando se elige una diapositiva (o un versículo). Si la salida ya mostraba letra
  // (con fondo o solo letra), sigue igual.
  function esperaLetraDe(prev, patch) {
    if (!patch || !('source' in patch)) return {};
    if (patch.source !== 'lyrics') return { esperaLetra: null };
    if (prev && ['lyrics', 'lyrics2'].includes(prev.source)) return {};
    const scr = state.screen || {};
    return { esperaLetra: { vez: Number(scr.letraVez) || 0, clave: letraClave(scr) } };
  }
  function nextScreen(patch) {
    const cur = state.screen || {};
    const next = { ...cur, ...patch };
    // «soltar» solo lo pone el «Quitar» de la Biblia (la TV vuelve a la presentación). Cualquier otro
    // cambio lo borra: quitar la letra de un canto (Esc en Letras) deja el fondo, no suelta la TV.
    if (!('soltar' in patch)) next.soltar = 0;
    // Cada vez que se elige una diapositiva o un versículo (aunque sea el mismo) cuenta una vez más:
    // las salidas que esperan la letra (ver esperaLetra) la muestran desde ese momento.
    if ('text' in patch) next.letraVez = (Number(cur.letraVez) || 0) + 1;
    const m = next.media;
    if (m && m.url && !('media' in patch)) {
      if (cur.mode === 'media' && next.mode !== 'media' && m.playing) {
        next.media = { ...m, playing: false, offset: mediaPosition(m), autoPaused: true };
      } else if (cur.mode !== 'media' && next.mode === 'media' && m.autoPaused) {
        next.media = { ...m, playing: true, startedAt: now(), autoPaused: false };
      }
    }
    return next;
  }

  function compute(s = state, t = now()) {
    if (!s || !Array.isArray(s.phases)) return null;
    const ph = [0, 1, 2].map((i) => Math.max(0, Number(s.phases[i]) || 0) * 1000);
    const total = ph[0] + ph[1] + ph[2];
    const raw = (Number(s.accumulated) || 0) + (s.status === 'running' ? t - (Number(s.startedAt) || t) : 0);
    const elapsed = Math.max(0, Math.min(total, raw));
    const phase = elapsed < ph[0] ? 0 : elapsed < ph[0] + ph[1] ? 1 : 2;
    const finished = total > 0 && elapsed >= total && s.status !== 'idle';
    const secs = s.mode === 'down'
      ? Math.ceil((total - elapsed) / 1000)
      : Math.floor(elapsed / 1000);
    return { total, elapsed, phase, finished, secs, text: formatHMS(secs), bounds: [ph[0], ph[0] + ph[1], total] };
  }

  // Coloca el tiempo transcurrido en un valor concreto, respetando el estado actual.
  function setElapsed(ms) {
    const c = compute();
    if (!c) return;
    const t = now();
    const el = Math.max(0, Math.min(c.total, ms));
    save({ accumulated: el - (state.status === 'running' ? t - (Number(state.startedAt) || t) : 0) });
  }

  // Biblia «Quitar» en curso: lo que hay que devolver a cada salida cuando termine el fundido.
  let bibliaPend = null;
  const actions = {
    // El temporizador va aparte: iniciarlo no cambia lo que muestran las salidas ni los anuncios.
    start(mode, phases, extra = {}) {
      save({ mode, phases, status: 'running', startedAt: now(), accumulated: 0, ...extra });
    },
    setScreen(patch) {
      save({ screen: nextScreen(patch) });
    },
    // Cambia una de las 4 salidas. Elegir un destino que ya usa otra salida lo quita de aquella.
    setSlot(i, patch) {
      const slots = slotsOf(state).map((x) => ({ ...x }));
      // Una pantalla solo puede recibir una salida: si ya la usaba otra, se le quita.
      if (patch.dest) slots.forEach((x, j) => { if (j !== i && x.dest === patch.dest) x.dest = ''; });
      slots[i] = { ...slots[i], ...patch, ...esperaLetraDe(slots[i], patch) };
      save({ slots });
    },
    // Cambia varias salidas a la vez.
    setSlots(updates) {
      const slots = slotsOf(state).map((x) => ({ ...x }));
      Object.entries(updates).forEach(([i, patch]) => { slots[i] = { ...slots[i], ...patch, ...esperaLetraDe(slots[i], patch) }; });
      save({ slots });
    },
    // ANUNCIO: pone lo mismo en varias salidas (sincronizadas) y recuerda lo que tenían antes.
    // Un segundo anuncio seguido conserva lo recordado: «Quitar anuncio» vuelve a lo original.
    anuncio(indices, media) {
      const slots = slotsOf(state).map((x) => ({ ...x }));
      const ant = state.anuncioPrev;
      const saved = { ...((ant && ant.slots) || {}) };
      // Donde hay un versículo enviado, lo que cuenta es lo que esa salida tenía debajo de él.
      const deBiblia = this.bibliaDebajo();
      const bajo = (i) => (slots[i].source === 'lyrics' && deBiblia[i] ? deBiblia[i] : { source: slots[i].source || 'main', media: slots[i].media || null });
      const cubreVersiculo = indices.some((i) => slots[i].source === 'lyrics' && deBiblia[i]);
      indices.forEach((i) => {
        const b = bajo(i);
        // Solo si ahí sigue el archivo anterior vale lo recordado; si no, lo que hay ahora.
        if (!(saved[i] && b.source === 'media' && b.media && ant && b.media.take === ant.take)) saved[i] = { source: b.source, media: b.media || null };
        slots[i] = { ...slots[i], source: 'media', media };
      });
      // Un video lleva su sonido: sale por la primera de esas salidas (solo por una, para que no
      // se duplique) y por el dispositivo elegido en Controles › Audio. «Quitar» lo regresa.
      const prevAudio = state.anuncioPrev && 'audioFrom' in state.anuncioPrev ? state.anuncioPrev.audioFrom : state.audioFrom || 'main';
      const patch = { slots, anuncioPrev: { take: media.take, slots: saved, audioFrom: prevAudio } };
      // Presentación y versículo se turnan: si la presentación vuelve encima del versículo, este se
      // quita y las demás salidas donde estaba regresan también a lo suyo.
      if (media.ppt && cubreVersiculo) {
        if (bibliaPend) { clearTimeout(bibliaPend.t); bibliaPend = null; }
        Object.entries(deBiblia).forEach(([i, old]) => { if (slots[i] && slots[i].source === 'lyrics') slots[i] = { ...slots[i], ...old }; });
        patch.bibliaPrev = null;
        patch.screen = nextScreen({ text: '', next: '', ref: '', index: -1, soltar: Date.now() });
      }
      if (esVideo(media) && indices.length && (state.audioRef || 'auto') === 'auto') patch.audioFrom = 'slot' + indices[0];
      save(patch);
    },
    // Lo que cada salida tiene debajo del versículo enviado (también mientras se está desvaneciendo).
    bibliaDebajo() {
      return { ...((bibliaPend && bibliaPend.slots) || {}), ...((state.bibliaPrev && state.bibliaPrev.slots) || {}) };
    },
    // Devuelve cada salida a lo que tenía. Si en una ya se puso otra cosa, esa se respeta.
    quitarAnuncio() {
      const prev = state.anuncioPrev;
      if (!prev) return;
      const slots = slotsOf(state).map((x) => ({ ...x }));
      Object.entries(prev.slots).forEach(([i, old]) => {
        const x = slots[i];
        if (x.source === 'media' && x.media && x.media.take === prev.take) slots[i] = { ...x, ...old };
      });
      const patch = { slots, anuncioPrev: null };
      // Si un versículo está encima, al quitarlo tampoco debe volver este archivo.
      const sinArchivo = (guardado) => Object.fromEntries(Object.entries(guardado).map(([i, x]) => [i, x.source === 'media' && x.media && x.media.take === prev.take && prev.slots[i] ? prev.slots[i] : x]));
      if (state.bibliaPrev && state.bibliaPrev.slots) patch.bibliaPrev = { slots: sinArchivo(state.bibliaPrev.slots) };
      if (bibliaPend) bibliaPend.slots = sinArchivo(bibliaPend.slots);
      // Con la «Referencia del audio» fija en una pantalla, el sonido se queda en ella.
      if ('audioFrom' in prev && (state.audioRef || 'auto') === 'auto') patch.audioFrom = prev.audioFrom || 'main';
      save(patch);
    },
    // BIBLIA «Enviar»: el versículo sale en esas salidas aunque tengan otra escena (p. ej. «Sin
    // señal» mientras corre el PowerPoint): pasan a «Letra con fondo» y MeDios queda delante de la
    // presentación. Se recuerda lo que tenía cada una para que «Quitar» las devuelva igual.
    // screenPatch: el versículo a poner (si aún no hay uno en pantalla). Todo en un solo cambio.
    bibliaEnviar(indices, screenPatch) {
      const slots = slotsOf(state).map((x) => ({ ...x }));
      // Si se vuelve a enviar mientras se estaba quitando, se sigue recordando lo de antes.
      const pend = bibliaPend;
      if (pend) { clearTimeout(pend.t); bibliaPend = null; }
      const saved = { ...((pend && pend.slots) || {}), ...((state.bibliaPrev && state.bibliaPrev.slots) || {}) };
      indices.forEach((i) => {
        if (!slots[i] || ['lyrics', 'lyrics2'].includes(slots[i].source)) return; // ya muestra la letra
        // Se recuerda lo que muestra AHORA (p. ej. la presentación puesta después de otro versículo).
        saved[i] = { source: slots[i].source || 'none', media: slots[i].media || null };
        slots[i] = { ...slots[i], source: 'lyrics', media: null };
      });
      const patch = { slots, bibliaPrev: { slots: saved } };
      if (screenPatch) patch.screen = nextScreen(screenPatch);
      save(patch);
    },
    // BIBLIA «Quitar»: quita el versículo y, si se había usado «Enviar», cada salida vuelve a lo
    // que tenía (y se vuelve a ver la presentación). Si en una ya se puso otra escena, se respeta.
    // Suave: primero se desvanece el versículo (y la ventana encima de la presentación) y, ya
    // ido, cada salida vuelve a lo que tenía; así no salta de golpe a «Sin señal».
    bibliaQuitar() {
      const prev = state.bibliaPrev && state.bibliaPrev.slots ? { slots: { ...state.bibliaPrev.slots } } : null;
      const patch = { screen: nextScreen({ text: '', next: '', ref: '', index: -1, soltar: Date.now() }), bibliaPrev: null };
      // Donde había una presentación, imagen o video, vuelve a la vez que se va el versículo: un
      // solo fundido de uno a otro, sin pasar por negro. Las demás esperan a que se desvanezca.
      if (prev) {
        const slots = slotsOf(state).map((x) => ({ ...x }));
        Object.entries(prev.slots).forEach(([i, old]) => {
          if (old.source !== 'media' || !slots[i]) return;
          if (slots[i].source === 'lyrics') { slots[i] = { ...slots[i], ...old }; patch.slots = slots; }
          delete prev.slots[i];
        });
      }
      save(patch);
      if (!prev || !Object.keys(prev.slots).length) return;
      if (bibliaPend) clearTimeout(bibliaPend.t);
      const pend = bibliaPend = {
        slots: prev.slots,
        t: setTimeout(() => {
          bibliaPend = null;
          const slots = slotsOf(state).map((x) => ({ ...x }));
          Object.entries(pend.slots).forEach(([i, old]) => { if (slots[i] && slots[i].source === 'lyrics') slots[i] = { ...slots[i], ...old }; });
          save({ slots });
        }, 650),
      };
    },
    setAudioFrom(key) {
      save({ audioFrom: key });
    },
    // Referencia del audio: 'auto' (lo toma la pantalla que muestra el video) o una fija
    // ('slot1', 'slot2'…, 'main' = la tablet), elegida por la persona.
    setAudioRef(ref) {
      save(ref && ref !== 'auto' ? { audioRef: ref, audioFrom: ref } : { audioRef: 'auto' });
    },
    // Nombre propio de una salida; vacío vuelve al nombre original.
    setSlotName(i, name) {
      const slotNames = SLOT_NAMES.slice();
      slotNames[i] = String(name || '').trim().slice(0, 20) || defaultSlotName(i);
      save({ slotNames });
    },
    // Biblia: versión elegida, favoritos e historial.
    // Botones de Output (Prédica, Alabanza): qué escena va a cada salida. { predica: { slot: escena } }
    // Partes de canto propias (las que no están en la barra: «Coro final», «Vamp»…).
    setPartesPropias(list) {
      save({ partesPropias: Array.isArray(list) ? list.map((x) => String(x).trim().slice(0, 30)).filter(Boolean).slice(-16) : [] });
    },
    // Los botones de Output, en orden: [{ id, name, icon, color, fijo }].
    // Deshacer una macro: devuelve los campos como estaban antes de ejecutarla.
    restaurarMacro(foto) {
      if (foto && typeof foto === 'object') save(foto);
    },
    // Macros (macros.js): [{ id, nombre, color, atajo, pasos }].
    setMacros(list) {
      save({ macros: Array.isArray(list) ? list.filter((m) => m && m.id && Array.isArray(m.pasos)).slice(0, 24) : [] });
    },
    // Apartados de Archivos (Anuncio, Mosaico…): [{ id, nombre, file }] — file = id del archivo o null.
    setApartados(list) {
      save({ apartados: Array.isArray(list) ? list.filter((a) => a && a.id).slice(0, 12).map((a) => ({ id: String(a.id), nombre: String(a.nombre || 'Apartado').slice(0, 24), file: a.file || null })) : [] });
    },
    setPresetBtns(list) {
      save({ presetBtns: Array.isArray(list) ? list.filter((b) => b && b.id).slice(0, 24) : [] });
    },
    setPresets(presets) {
      save({ presets: presets && typeof presets === 'object' ? presets : {} });
    },
    // Output: Pantalla 2 muestra lo mismo que Pantalla 1 (antiguo; ahora son los enlaces).
    setMirror12(on) {
      save({ mirror12: !!on });
    },
    // Enlace entre salidas: «i» muestra lo mismo que «from» (null = separarlas). El antiguo botón
    // «Pantalla 2 = Pantalla 1» pasa a ser un enlace más.
    setLink(i, from) {
      const links = slotLinks(state);
      if (from == null) delete links[i]; else links[i] = Number(from);
      save({ links, mirror12: false });
    },
    // Quita los enlaces de esas salidas (cuando reciben una escena propia, p. ej. Prédica/Alabanza).
    clearLinks(indices) {
      const links = slotLinks(state);
      indices.forEach((i) => delete links[i]);
      save({ links, mirror12: false });
    },
    // A qué salidas envía la Biblia el versículo. Si ya está enviado, se aplica al momento:
    // las que se quitan regresan a lo que tenían y las nuevas pasan a mostrar el versículo.
    setBibliaDests(list) {
      const dests = [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => n > 0))];
      const patch = { bibliaDests: dests };
      const prev = state.bibliaPrev;
      if (prev && prev.slots) {
        const slots = slotsOf(state).map((x) => ({ ...x }));
        const saved = { ...prev.slots };
        Object.keys(saved).forEach((k) => {
          const i = Number(k);
          if (dests.includes(i)) return;
          if (slots[i] && slots[i].source === 'lyrics') slots[i] = { ...slots[i], ...saved[k] };
          delete saved[k];
        });
        dests.forEach((i) => {
          if (!slots[i] || ['lyrics', 'lyrics2'].includes(slots[i].source)) return;
          saved[i] = { source: slots[i].source || 'none', media: slots[i].media || null };
          slots[i] = { ...slots[i], source: 'lyrics', media: null };
        });
        patch.slots = slots;
        patch.bibliaPrev = { slots: saved };
      }
      save(patch);
    },
    // A qué salidas van los archivos (Controles: Enviar y ANUNCIO).
    // Lista de videos de YouTube guardada (pestaña «Videos» del control del teléfono).
    // Fuentes agregadas en Output › + Agregar (como en OBS): captura de pantalla, audio, cámara, navegador.
    setFuentes(list) {
      const l = (Array.isArray(list) ? list : []).filter((x) => x && /^[a-z0-9]{4,24}$/.test(x.id) && ['pantalla', 'audio', 'video', 'web', 'archivo'].includes(x.tipo)).slice(0, 60)
        .map((x) => ({ ...x, nombre: String(x.nombre || '').slice(0, 60) }));
      save({ fuentes: l });
    },
    // Audio de cada fuente (Output › mezclador): nivel en dB (-60…0), silencio y ecualizador.
    setAudioFuente(key, patch) {
      const a = { ...(state.audioFuentes || {}) };
      const cur = { db: 0, mute: false, eq: { g: 0, m: 0, a: 0 }, ...(a[key] || {}) };
      const n = { ...cur, ...patch };
      n.db = Math.max(-60, Math.min(0, Number(n.db) || 0));
      n.mute = !!n.mute;
      n.eq = { g: 0, m: 0, a: 0, ...(n.eq || {}) };
      for (const k of ['g', 'm', 'a']) n.eq[k] = Math.max(-12, Math.min(12, Number(n.eq[k]) || 0));
      const plano = n.db === 0 && !n.mute && !n.eq.g && !n.eq.m && !n.eq.a;
      if (plano) delete a[key]; else a[key] = n;
      save({ audioFuentes: a });
    },
    // Tipografía de la letra de cada canto (Letras › Aa): { idDelCanto: 'Nombre de la fuente' }.
    setLetraFuentes(mapa) {
      const m = {};
      for (const [k, v] of Object.entries(mapa && typeof mapa === 'object' ? mapa : {})) if (/^[\w-]{1,40}$/.test(k) && v) m[k] = String(v).slice(0, 80);
      save({ letraFuentes: m });
    },
    // Ajustes generales de la letra (Letras de cantos › ⚙): ver LETRA_AJUSTES.
    // Estado de la transmisión que lee obs.js de OBS (lo ven las otras PCs y el control).
    // { estado: 'vivo'|'lento'|'caida'|'detenida'|'listo'|'cerrado', plataforma, desde }
    setTransmision(t) {
      save({ transmision: t && typeof t === 'object' ? { estado: String(t.estado || ''), plataforma: String(t.plataforma || '').slice(0, 30), desde: Number(t.desde) || 0, at: Date.now() } : null });
    },
    setLetraAjustes(patch) {
      save({ letraAjustes: limpiarLetraAjustes({ ...letraAjustes(state), ...(patch || {}) }) });
    },
    // Nombre propio de una fuente detectada (doble clic en su nombre). '' = el de siempre.
    setNombreFuente(key, nombre) {
      const n = { ...(state.nombresFuentes || {}) };
      nombre = String(nombre || '').trim().slice(0, 60);
      if (nombre) n[key] = nombre; else delete n[key];
      save({ nombresFuentes: n });
    },
    // Presentación de PowerPoint (desde el teléfono): sig, ant, inicio, ir (arg = número), negro,
    // empezar, terminar o ver (solo pedir cómo va). Van en una lista de las últimas órdenes para que
    // dos toques seguidos no se junten en uno; MeDios hace cada una una sola vez (por su id).
    pptOrden(cmd, arg) {
      const o = { id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36), cmd: String(cmd), arg: arg == null ? '' : String(arg), at: now() };
      const l = (Array.isArray(state.pptOrdenes) ? state.pptOrdenes : []).filter((x) => x && now() - (Number(x.at) || 0) < 20000).slice(-9);
      save({ pptOrdenes: [...l, o] });
    },
    setVideoLista(list) {
      const l = (Array.isArray(list) ? list : []).filter((x) => x && /^[\w-]{11}$/.test(x.yt)).slice(0, 200)
        .map((x) => ({ yt: x.yt, name: String(x.name || '').slice(0, 120), dur: Math.max(0, Math.round(Number(x.dur) || 0)) }));
      save({ videoLista: l });
    },
    // Las salidas de audio de este PC (para elegirlas desde el teléfono). Solo si cambiaron.
    setAudioSalidas(list) {
      const l = (Array.isArray(list) ? list : []).slice(0, 20).map((x) => ({ id: String(x.id || ''), label: String(x.label || '').slice(0, 90), limpio: String(x.limpio || '').slice(0, 90) }));
      if (JSON.stringify(l) !== JSON.stringify(state.audioSalidas || [])) save({ audioSalidas: l });
    },
    setFileDests(list) {
      save({ fileDests: [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => n > 0))] });
    },
    // Qué páginas tiene MeDios (ver PAGINAS, al final): las PCs de la red se ponen al día.
    setPaginas(p) { if (/^[\w.·-]{1,30}$/.test(String(p || ''))) save({ paginas: String(p) }); },
    // Salida por la red (la laptop con Letras remoto): avisa por el servidor si ya tiene cargado el
    // video que va a arrancar (las de este PC lo dicen por BroadcastChannel). Ver esperarArranque.
    setArranqueRed(donde, d) {
      if (!/^(pc|tv):[\w.:-]{2,60}$/.test(String(donde || '')) || !d) return;
      save({ ['arranqueRed:' + donde]: { take: Number(d.take) || 0, listo: !!d.listo, at: Date.now() } });
    },
    // Cuánto va la salida que suena respecto del reloj (ms, normalmente unas decenas detrás): las
    // salidas por la red se ponen igual, para que en el ATEM vayan con las demás y con el sonido.
    setVideoDesfase(take, ms) {
      save({ videoDesfase: { take: Number(take) || 0, ms: Math.max(-1000, Math.min(1000, Math.round(Number(ms) || 0))) } });
    },
    // PCs con «Letras remoto» (la laptop): MeDios le pide por cuál de sus pantallas sale la señal
    // (display = id de su pantalla, 0 = HDMI apagado). La laptop lo aplica al verlo (escritorio.html).
    setRemotoHdmi(id, display) {
      if (!/^[a-z0-9]{4,40}$/.test(String(id || ''))) return;
      save({ remotoHdmi: { ...(state.remotoHdmi || {}), [id]: { display: Number(display) || 0, at: Date.now() } } });
    },
    // Lo que cuenta cada laptop de sí misma (nombre, sus pantallas, si su HDMI está encendido y por
    // cuál): así MeDios la recuerda aunque esté apagada y muestra su HDMI en Output.
    setRemotoInfo(id, info) {
      if (!/^[a-z0-9]{4,40}$/.test(String(id || '')) || !info || typeof info !== 'object') return;
      const pantallas = (Array.isArray(info.pantallas) ? info.pantallas : []).slice(0, 8).map((p) => ({
        id: Number(p.id) || 0, n: Number(p.n) || 0, nombre: String(p.nombre || '').slice(0, 60),
        ancho: Number(p.ancho) || 0, alto: Number(p.alto) || 0, control: !!p.control,
      }));
      const limpio = { nombre: String(info.nombre || '').slice(0, 60), pantallas, activa: !!info.activa, display: Number(info.display) || 0 };
      save({ remotoInfo: { ...(state.remotoInfo || {}), [id]: { ...limpio, at: Date.now() } } });
    },
    // Escenas guardadas del estudio de Temporizador: [{ id, name, layers }].
    setCompScenes(list) {
      save({ compScenes: Array.isArray(list) ? list.slice(0, 40) : [] });
    },
    // Fondo de la escena «Fondo» (motion:N o uno de BACKGROUNDS).
    // Escena «Nombres»: quienes comentaron en la transmisión de Facebook (sin repetir).
    setNombres(patch) {
      const cur = state.nombres || {};
      const list = Array.isArray(patch.list) ? patch.list.map((n) => String(n).slice(0, 60)).slice(0, 400) : cur.list || [];
      save({ nombres: { title: 'Gracias por acompañarnos', ...cur, ...patch, list } });
    },
    setFondoBg(bg) {
      save({ fondoBg: String(bg || '') });
    },
    // «Letra que sigue» en el Estudio (un solo interruptor para todo el Estudio).
    setEstudioNext(on) {
      save({ estudioNext: !!on });
    },
    // Aviso «Sigue» del retorno: tamaño (% de la letra) y color.
    setSigueStyle(patch) {
      save({ sigueStyle: { ...sigueStyle(state), ...patch } });
    },
    setBible(patch) {
      save({ bible: { ...(state.bible || {}), ...patch } });
    },
    // «+» en Output: agrega una salida HDMI más (hasta 6 extra).
    addOutput() {
      const n = extraOutputs(state);
      if (n >= MAX_EXTRA) return null;
      save({ extraOutputs: n + 1 });
      return SLOT_COUNT + n;
    },
    // Quita la última salida agregada (y su escena, nombre y pantalla).
    removeOutput() {
      const n = extraOutputs(state);
      if (!n) return;
      const i = SLOT_COUNT + n - 1;
      const slots = slotsOf(state).slice(0, i);
      const slotNames = SLOT_NAMES.slice(0, i);
      save({ extraOutputs: n - 1, slots, slotNames, audioFrom: state.audioFrom === 'slot' + i ? 'main' : state.audioFrom });
    },
    setLyricLayout(i, patch) {
      const list = [0, 1].map((j) => lyricLayout(state, j));
      list[i] = { ...list[i], ...patch };
      save({ lyricLayouts: list });
    },
    // Personalización de la vista Editor (viaja con «Enviar cambios»).
    setAtajos(id, combos) {
      const all = { ...(state.atajos && typeof state.atajos === 'object' ? state.atajos : {}) };
      if (combos == null) delete all[id]; else all[id] = combos.map(String).slice(0, 6);
      save({ atajos: all });
    },
    resetAtajos() { save({ atajos: {} }); },
    // aspecto = { clave: { color, icon, iconFile } } (fuentes, escenas, botones…)
    setAspecto(key, patch) {
      const all = { ...(state.aspecto && typeof state.aspecto === 'object' ? state.aspecto : {}) };
      const next = patch ? { ...(all[key] || {}), ...patch } : null;
      if (!next || !Object.values(next).some(Boolean)) delete all[key]; else all[key] = next;
      save({ aspecto: all });
    },
    resetAspecto() { save({ aspecto: {} }); },
    // textos = { 'clave|original': 'nuevo' } (nombres de títulos y apartados)
    setTexto(key, text) {
      const all = { ...(state.textos && typeof state.textos === 'object' ? state.textos : {}) };
      const t = String(text || '').trim().slice(0, 60);
      if (t) all[key] = t; else delete all[key];
      save({ textos: all });
    },
    resetTextos() { save({ textos: {} }); },
    // animacion = { letra: { estilo, vel }, fondo: { dur, blur }, inicio: { estilo } }
    setAnimacion(part, patch) {
      const cur = state.animacion && typeof state.animacion === 'object' ? state.animacion : {};
      save({ animacion: { ...cur, [part]: { ...(cur[part] || {}), ...patch } } });
    },
    // Logo de la iglesia (imagen en /media): { id, file, name } o null para volver al de MeDios.
    setLogo(item) {
      save({ logo: item && item.file ? { id: String(item.id), file: String(item.file), name: String(item.name || 'Logo').slice(0, 80) } : null });
    },
    // Fondos propios: { id, file, kind: 'image'|'video', name }. El archivo vive en /media.
    addUserBg(item) {
      const list = (Array.isArray(state.userBgs) ? state.userBgs : []).filter((b) => b && b.id !== item.id);
      save({ userBgs: [...list, { id: String(item.id), file: String(item.file), kind: item.kind === 'video' ? 'video' : 'image', name: String(item.name || '').slice(0, 120) }] });
    },
    removeUserBg(id) {
      save({ userBgs: (Array.isArray(state.userBgs) ? state.userBgs : []).filter((b) => b && b.id !== id) });
    },
    // Fondos animados quitados de las listas (índices). No se borran: se pueden recuperar.
    setMotionHidden(list) {
      save({ motionHidden: [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => n >= 0 && n < MOTION_DEFAULTS.length))] });
    },
    // Ajustes de un fondo animado (colores, velocidad, brillo); null vuelve a los de fábrica.
    setMotionBg(i, patch) {
      const list = MOTION_DEFAULTS.map((_, j) => (Array.isArray(state.motionBgs) && state.motionBgs[j]) || {});
      list[i] = patch ? { ...list[i], ...patch } : {};
      save({ motionBgs: list });
    },
    // Escenas: temporizadores guardados { id, name, mode, phases, message } que se inician con un toque.
    saveScene(scene) {
      const scenes = (state.scenes || []).slice();
      const i = scenes.findIndex((x) => x.id === scene.id);
      if (i >= 0) scenes[i] = scene; else scenes.push(scene);
      save({ scenes });
    },
    deleteScene(id) {
      save({ scenes: (state.scenes || []).filter((x) => x.id !== id) });
    },
    startScene(id) {
      const scene = (state.scenes || []).find((x) => x.id === id);
      if (!scene) return;
      actions.start(scene.mode, scene.phases.slice(), scene.message ? { message: scene.message } : {});
    },
    setMessage(text) {
      save({ message: String(text || '').trim().slice(0, 200) });
    },
    pause() {
      const c = compute();
      if (state.status !== 'running' || !c) return;
      save({ status: 'paused', accumulated: c.elapsed });
    },
    resume() {
      if (state.status !== 'paused') return;
      save({ status: 'running', startedAt: now() });
    },
    toggle() {
      if (state.status === 'running') actions.pause();
      else if (state.status === 'paused') actions.resume();
    },
    reset() {
      if (!state.phases) return;
      save({ status: 'idle', accumulated: 0, startedAt: now() });
    },
    // Suma o resta segundos al número que se ve en pantalla.
    adjust(seconds) {
      const c = compute();
      if (!c || state.status === 'idle') return;
      setElapsed(c.elapsed + (state.mode === 'down' ? -seconds : seconds) * 1000);
    },
    nextPhase() {
      const c = compute();
      if (!c || state.status === 'idle') return;
      setElapsed(c.bounds.find((b) => b > c.elapsed) ?? c.total);
    },
  };

  if (host) {
    // Recibe el estado de la ventana de la app (sin conexión propia).
    const fromHost = (s) => {
      if (!s || typeof s !== 'object') return;
      lastRev = Number(s.rev) || lastRev;
      urls = host.urls;
      online = host.online;
      state = { ...s, ...(peerPatch || {}), ...(sending || {}), ...(pending || {}) };
      notify();
    };
    const off = host.subscribe(fromHost);
    addEventListener('pagehide', off);
    if (host.state && Object.keys(host.state).length) fromHost(host.state);
  } else {
    poll();
  }

  return {
    now, compute, actions,
    get state() { return state; },
    get urls() { return urls; },
    get online() { return online; },
    get pendingChanges() { return !!(pending || sending); },
    onChange(fn) { listeners.push(fn); },
    // Para las vistas incrustadas: se suscriben y se pueden dar de baja al cerrarse.
    subscribe(fn) { listeners.push(fn); return () => { listeners = listeners.filter((x) => x !== fn); }; },
  };
})();
try { window.Timer = Timer; } catch { /* sin ventana */ }

// ---- Varias salidas (hasta 4 pantallas con contenido distinto) ----
// state.slots[i] = { dest: id de pantalla HDMI | 'red' (tablet y navegadores) | '', source, media }
//   source: 'main' (solo la Tablet: sigue a la salida principal, state.screen) | 'none' (sin señal) | 'timer' | 'lyrics' | 'black' | 'media'
// state.audioFrom: 'main' o 'slot0'…'slot3': de qué contenido sale el sonido.
// Salidas: 0 = Tablet; 1, 2 y 3 = Pantalla 1, Pantalla 2 y Anexo; 4 = el antiguo «Fondo» (ya no
// se usa); de la 5 en adelante, las salidas que se agregan con «+» (state.extraOutputs).
const SLOT_COUNT = 5;
const MAX_EXTRA = 6;
const SLOT_DEFAULT_NAMES = ['Tablet', 'Pantalla 1', 'Pantalla 2', 'ATEM Mini', 'Fondo'];
// La salida 3 está dedicada al ATEM Mini (la pantalla extendida de Windows que entra al ATEM por
// HDMI): sin señal muestra negro en vez de ocultarse, para que el ATEM nunca reciba el escritorio.
const ATEM_SLOT = 3;
// Las agregadas siguen después de las 3 fijas: la primera es «Pantalla 4».
const defaultSlotName = (i) => SLOT_DEFAULT_NAMES[i] || `Pantalla ${i - 1}`;
const extraOutputs = (s) => Math.max(0, Math.min(MAX_EXTRA, Number(s && s.extraOutputs) || 0));
const slotCountOf = (s) => SLOT_COUNT + extraOutputs(s);
// Las salidas HDMI que se ven en Output y en «Enviar la letra a», en orden.
const outputSlots = (s) => [1, 2, 3, ...Array.from({ length: extraOutputs(s) }, (_, k) => SLOT_COUNT + k)];
const SLOT_NAMES = SLOT_DEFAULT_NAMES.slice(); // state.slotNames: los nombres editados
Timer.onChange((s) => {
  const names = Array.isArray(s.slotNames) ? s.slotNames : [];
  SLOT_NAMES.length = slotCountOf(s);
  for (let i = 0; i < SLOT_NAMES.length; i++) SLOT_NAMES[i] = names[i] || defaultSlotName(i);
  // Los nombres que tenía antes la salida 3 pasan a «ATEM Mini».
  if (['Anexo', 'Pantalla 3'].includes(names[ATEM_SLOT])) SLOT_NAMES[ATEM_SLOT] = defaultSlotName(ATEM_SLOT);
});
const FONDO = 4;
// La salida principal («En pantalla», state.screen) es solo de la Tablet: va a la tablet y nunca
// a un HDMI. Las demás salidas no la siguen: sin escena propia quedan sin señal.
// 'estudio': la salida muestra lo mismo que está En vivo en el estudio de Temporizador.
// Funciones en pausa: apagadas no se ven ni hacen nada (se encienden cambiando a true).
const FUNCIONES = { comentariosFacebook: false };
const SLOT_SOURCES = ['main', 'none', 'timer', 'lyrics', 'lyrics2', 'fondo', 'estudio', 'black', 'media', 'nombres'];
// Enlaces entre salidas: { salida: salida que copia }. El antiguo «Pantalla 2 = Pantalla 1»
// (mirror12) cuenta como el enlace 2 ← 1.
function slotLinks(s) {
  const l = {};
  if (s && s.links && typeof s.links === 'object') for (const [k, v] of Object.entries(s.links)) if (v != null && Number(v) !== Number(k)) l[k] = Number(v);
  if (s && s.mirror12 && l[2] == null) l[2] = 1;
  return l;
}
// De quién toma la señal una salida (siguiendo cadenas: 3 ← 2 ← 1 = 1). null si no está enlazada.
// Solo cuentan salidas que existen; un enlace en círculo se ignora.
function linkedTo(s, i) {
  const l = slotLinks(s);
  const outs = outputSlots(s);
  let j = Number(i);
  const seen = new Set([j]);
  while (l[j] != null && outs.includes(l[j]) && !seen.has(l[j])) { j = l[j]; seen.add(j); }
  return j === Number(i) ? null : j;
}
function slotsOf(s) {
  const a = Array.isArray(s && s.slots) ? s.slots : [];
  return Array.from({ length: slotCountOf(s) }, (_, i) => {
    let x = a[i] && typeof a[i] === 'object' ? a[i] : {};
    if (i === FONDO) return x;
    // Una escena desconocida (p. ej. un nombre guardado por error) se trata como vacía.
    if (x.source && !SLOT_SOURCES.includes(x.source)) x = { ...x, source: '' };
    // PowerPoint (captura) ya no existe: esa salida queda sin señal.
    if (x.source === 'media' && x.media && x.media.kind === 'capture') x = { ...x, source: 'none', media: null };
    // La Tablet siempre muestra la salida principal (state.screen) y solo va a la tablet.
    if (i === 0) return { ...x, dest: 'red', source: 'main', media: null };
    return {
      ...x,
      dest: x.dest === 'red' ? '' : x.dest,
      source: !x.source || x.source === 'main' ? 'none' : x.source,
    };
  });
}
// key: id de la salida ('red', id HDMI) o 'slot:N' (vista previa de una salida concreta).
// Aviso «Sigue» (retorno): size = tamaño en % de la letra (25–80), color del texto.
function sigueStyle(s) {
  const st = (s && s.sigueStyle) || {};
  const size = Math.max(25, Math.min(80, Number(st.size) || 40));
  const color = /^#[0-9a-f]{6}$/i.test(st.color || '') ? st.color : '#ffffff';
  return { size, color };
}
function slotIndexFor(s, key) {
  if (!key) return -1;
  if (String(key).startsWith('slot:')) return Number(String(key).slice(5));
  return slotsOf(s).findIndex((x, i) => i !== FONDO && x.dest === key);
}
function activeSlot(s, key) {
  const i = slotIndexFor(s, key);
  const slot = i >= 0 && i !== FONDO ? slotsOf(s)[i] : null;
  return slot && slot.source && slot.source !== 'main' ? { i, slot } : null;
}
// Contenido de la salida «Fondo»: imagen/video, un color de los fondos, o negro (null si no hay).
function fondoBackground(s) {
  const f = slotsOf(s)[FONDO];
  const src = f.source || '';
  if (src === 'media' && f.media && f.media.url) return { kind: 'media', media: f.media };
  if (src.startsWith('color:') && BACKGROUNDS[src.slice(6)]) return { kind: 'color', key: src.slice(6) };
  if (src === 'black') return { kind: 'black' };
  return null;
}
// Muestran la salida principal: la Tablet, la tablet por la red y el duplicado en ventana ('').
// Un HDMI sin salida asignada no la muestra.
const followsMain = (s, key) => {
  const i = slotIndexFor(s, key);
  return i === 0 || (i < 0 && (!key || key === 'red'));
};
// Lo que debe mostrar una salida: su propio contenido, la salida principal (solo la Tablet) o nada.
// layout: qué estilo de letra (0 o 1) usa; transparent: la salida va sin fondo (para combinar en OBS/vMix);
// background: 2ª fuente que va detrás (la salida «Fondo»), solo en Pantalla 2 y Anexo.
function effectiveScreen(s, key) {
  const main = (s && s.screen) || {};
  if (String(key || '').startsWith('lyrics:')) return { ...main, mode: 'lyrics', layout: Number(String(key).slice(7)) || 0 };
  // «Temporizador completo» (capa del estudio): el temporizador como se ve a pantalla completa.
  if (key === 'timer') return { ...main, mode: 'timer', layout: 0, media: null, transparent: false, background: null };
  // Ventana «Solo versículos»: el versículo con el fondo de «Letra con fondo», sin el siguiente;
  // si en pantalla hay otra cosa (un canto, el temporizador…), solo el fondo.
  if (key === 'biblia') {
    const bib = main.songId === 'biblia' && main.text;
    return { ...main, mode: 'lyrics', layout: 0, media: null, background: null, transparent: false, text: bib ? main.text : '', next: '', ref: bib ? main.ref || '' : '' };
  }
  const i = slotIndexFor(s, key);
  // Salida enlazada (🔗 entre dos salidas de Output): muestra exactamente lo de la otra.
  // Aun copiando, decide por su cuenta si muestra la letra que sigue.
  const L = i > 0 ? linkedTo(s, i) : null;
  if (L != null) {
    const copy = effectiveScreen(s, 'slot:' + L);
    const own = slotsOf(s)[i].nextLyric;
    return copy.mode === 'lyrics' && typeof own === 'boolean' ? { ...copy, nextLyric: own } : copy;
  }
  if (i === FONDO) return { ...main, mode: 'empty', layout: 0, media: null, background: fondoBackground(s), transparent: true };
  // (Una salida agregada con «+» aún no existe mientras llega el estado: vacía, sin fallar.)
  const slot = (i >= 0 && slotsOf(s)[i]) || {};
  // La 2ª fuente («Fondo») ya no existe: el fondo de la letra se elige en Letras.
  const background = null;
  const transparent = !!slot.transparent;
  const a = activeSlot(s, key);
  if (!a) {
    if (followsMain(s, key)) return { ...main, layout: 0, transparent, background };
    return { ...main, mode: 'empty', layout: 0, media: null, transparent, background };
  }
  const src = a.slot.source;
  if (src === 'none') return { ...main, mode: 'empty', layout: 0, media: null, transparent, background };
  // «Estudio»: lo que está En vivo en el estudio de Temporizador (composición, reloj, letra…).
  if (src === 'estudio') return { ...main, layout: 0, transparent: false, background };
  // «Fondo»: solo el fondo elegido (state.fondoBg), sin letra.
  if (src === 'fondo') return { ...main, mode: 'lyrics', layout: 0, media: null, transparent: false, background, text: '', next: '', ref: '', bgKey: s.fondoBg || 'motion:0' };
  // «Nombres»: la lista de quienes comentaron en Facebook, sobre el fondo de la escena «Fondo».
  if (src === 'nombres') return { ...main, mode: 'nombres', layout: 0, media: null, transparent, background, text: '', next: '', ref: '', bgKey: s.fondoBg || 'motion:0' };
  // «Letra con fondo» lleva siempre su fondo, aunque la salida tenga «Sin fondo» encendido;
  // para la letra sin fondo está «Solo letra».
  // nextLyric: esta pantalla muestra (true) u oculta (false) la letra que sigue, aparte del estilo.
  if (src === 'lyrics') {
    const esp = a.slot.esperaLetra;
    // Recién enviada: el fondo elegido sin letra, hasta que se elija una diapositiva.
    const sinLetra = !!esp && typeof esp === 'object' && (Number(main.letraVez) || 0) === esp.vez && letraClave(main) === esp.clave;
    const letra = sinLetra ? { text: '', next: '', nextPart: null, ref: '', bib: null } : {};
    return { ...main, ...letra, mode: 'lyrics', layout: 0, media: null, transparent: false, background, nextLyric: slotShowsNext(s, a.i) };
  }
  if (src === 'lyrics2') return { ...main, mode: 'lyrics', layout: 1, media: null, transparent, background, nextLyric: slotShowsNext(s, a.i) };
  return { ...main, mode: src, layout: 0, media: src === 'media' ? a.slot.media || null : null, transparent, background };
}
// Qué letra está en pantalla (para saber si cambió desde que se envió «Letra con fondo»).
function letraClave(scr) {
  const x = scr || {};
  return JSON.stringify([x.songId == null ? null : x.songId, x.index == null ? null : x.index, x.text || '', x.ref || '']);
}
// «Letra que sigue» de una salida: cada pantalla decide si la muestra debajo de la actual.
// Si nunca se tocó en esa salida, sigue lo elegido en el estilo de letra (Letras › Salidas).
function slotShowsNext(s, i) {
  const slot = slotsOf(s)[i] || {};
  if (typeof slot.nextLyric === 'boolean') return slot.nextLyric;
  // Salida enlazada: si no eligió nada, hace lo mismo que la que copia.
  const L = linkedTo(s, i);
  if (L != null) return slotShowsNext(s, L);
  return lyricLayout(s, slot.source === 'lyrics2' ? 1 : 0).next !== false;
}
// «Letra que sigue» en una salida con el Estudio: apagada salvo que se encienda en Letras.
// Es un solo ajuste para el Estudio: vale en su Preview, su En vivo, la tablet y todas las
// salidas que muestran el Estudio.
function estudioShowsNext(s) {
  return !!(s && s.estudioNext);
}
// Identifica el contenido (para saber si es el que lleva el sonido).
function sourceKey(s, key) {
  const a = activeSlot(s, key);
  return a ? 'slot' + a.i : followsMain(s, key) ? 'main' : 'none';
}

// ---- Aviso: la tablet muestra otra cosa y no el temporizador ----
// Se pregunta al iniciar un temporizador y al abrir su pestaña. Si dicen «No», la pestaña no
// insiste mientras la tablet siga igual (again = true pregunta de todos modos).
let tabletAsked = null;
// Ya no hay tablet (desde la 1.2.12): este aviso ya no se muestra.
const TABLET_ASK = false;
function askTabletTimer(again) {
  if (!TABLET_ASK) return;
  try {
    // Desde el panel incrustado, el aviso se abre en la ventana completa.
    if (window.top !== window && window.top.askTabletTimer) { window.top.askTabletTimer(again); return; }
  } catch { /* otra página */ }
  const s = Timer.state;
  const scr = effectiveScreen(s, 'red');
  if (!scr.mode || scr.mode === 'timer') { tabletAsked = null; return; }
  // Una composición del estudio se maneja ahí: solo se pregunta al iniciar un temporizador, y
  // solo si la composición no lo muestra ya.
  if (scr.mode === 'comp' && (!again || (scr.comp && (scr.comp.layers || []).some((l) => l.kind === 'timer' && !l.hidden)))) return;
  const seen = JSON.stringify([scr.mode, scr.media && scr.media.id]);
  if (document.body.classList.contains('solo-letras') || document.getElementById('tabletAsk') || (!again && seen === tabletAsked)) return;
  tabletAsked = seen;
  const box = document.createElement('div');
  box.id = 'tabletAsk';
  box.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:20;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.5)';
  box.innerHTML = '<div style="max-width:380px;padding:24px;border-radius:18px;text-align:center;background:#1e1e24;color:#fff;border:1px solid rgba(255,255,255,.2);font-family:inherit">' +
    '<div style="font-size:17px;font-weight:600;line-height:1.35;margin-bottom:18px">¿Quieres volver a mostrar el temporizador en la tablet?</div>' +
    '<div style="display:flex;gap:10px;justify-content:center">' +
    '<button type="button" data-a="no" style="flex:1;padding:11px;border:0;border-radius:11px;cursor:pointer;font:600 15px inherit;font-family:inherit;background:rgba(255,255,255,.14);color:#fff">No</button>' +
    '<button type="button" data-a="si" style="flex:1;padding:11px;border:0;border-radius:11px;cursor:pointer;font:600 15px inherit;font-family:inherit;background:#0a84ff;color:#fff">Sí</button>' +
    '</div></div>';
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    box.remove();
    if (b.dataset.a !== 'si') return;
    Timer.actions.setScreen({ mode: 'timer' });
  });
  document.body.appendChild(box);
}

// ---- Videos de anuncios ----
// screen.media = { id, take, url, kind: 'image'|'video', name, fit, loop, playing, startedAt, offset, duration }
// La posición se calcula con el reloj del servidor para que todas las pantallas vayan a la par.
function mediaPosition(m) {
  const offset = Number(m.offset) || 0;
  // startedAt puede estar un instante en el futuro: todas las salidas arrancan a la vez.
  return m.playing ? offset + Math.max(0, Timer.now() - (Number(m.startedAt) || Timer.now())) / 1000 : offset;
}
// Margen para que la orden llegue a todas las salidas antes de que el video arranque.
const PLAY_LEAD_MS = 150;

// ---- Arranque a la par de un video nuevo ----
// Antes el reloj del video empezaba a correr al enviarlo: si las salidas tardaban en cargarlo (4
// pantallas abriendo el mismo archivo a la vez en una PC lenta), al terminar de cargar cada una
// saltaba al segundo en que «debía» ir, y el video empezaba ya avanzado y se trababa con los saltos.
// Ahora un video nuevo llega con «espera»: cada salida lo carga y se queda en el primer cuadro, avisa
// «listo» por este canal, y cuando todas están listas (o pasan ARRANQUE_MAX ms) arrancan juntas.
// Antes se soltaba en cuanto las que ya habían contestado estaban listas: en una macro que pone el
// video salida por salida, las últimas aún no lo tenían y arrancaban tarde. Ahora quien envía sabe
// qué salidas de este PC lo muestran (esperadas) y espera a que cada una diga «listo».
const ARRANQUE_MAX = 10000;
const arranqueCanal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('medios-video-arranque') : null;
const arranqueYo = Math.random().toString(36).slice(2);
// Lo llama cada salida (no las vistas previas) con su video y su nombre (donde = id de su pantalla):
// avisa que lo tiene y cuando ya puede arrancar.
// Una pantalla abierta desde otra PC o una TV (no desde este PC).
const EN_RED = typeof location !== 'undefined' && !/^(127\.|localhost$|\[::1\]$)/.test(location.hostname);
function avisarArranque(v, m, donde) {
  if (!m || !m.espera || !m.playing || Timer.now() >= (Number(m.startedAt) || 0)) return;
  if (!EN_RED && !arranqueCanal) return;
  // Lista: con el primer cuadro en su lugar y datos para seguir (readyState 3). No se pide más:
  // con el video en pausa el navegador deja de cargar en cuanto tiene un poco, y esperar varios
  // segundos cargados hacía que a veces nunca estuviera «lista» (se esperaban los 10 s del límite).
  const listo = v.readyState >= 3 && !v.seeking && Math.abs(v.currentTime - (Number(m.offset) || 0)) < 0.15;
  const firma = m.take + (listo ? ':1' : ':0');
  // Por la red: se avisa por el servidor al cambiar (y se repite cada 1,5 s mientras se espera).
  if (EN_RED) {
    if (v._arranque === firma && Date.now() - (v._arranqueAt || 0) < 1500) return;
    v._arranque = firma; v._arranqueAt = Date.now();
    if (donde && Timer.actions.setArranqueRed) Timer.actions.setArranqueRed(String(donde), { take: m.take, listo });
    return;
  }
  if (v._arranque === firma && Date.now() - (v._arranqueAt || 0) < 700) return;
  v._arranque = firma; v._arranqueAt = Date.now();
  arranqueCanal.postMessage({ take: m.take, quien: arranqueYo, donde: donde ? String(donde) : '', listo });
}
// Lo usa quien envía el video: espera a que todas las salidas que lo muestran digan «listo» y luego
// «suelta» el video (soltar() pone el reloj a correr). esperadas() da las pantallas de este PC que lo
// muestran ahora (en una macro se van sumando paso a paso). Si ninguna contesta ni se espera ninguna,
// lo suelta en un momento; si alguna no llega a estar lista, lo suelta al pasar ARRANQUE_MAX y
// soltar(faltan) recibe cuáles no estaban listas.
function esperarArranque(take, soltar, esperadas) {
  const quienes = new Map();
  const t0 = Date.now();
  let hecho = false;
  const faltanAhora = () => {
    let l = [];
    try { l = esperadas ? (esperadas() || []).map(String) : []; } catch { l = []; }
    // Una pantalla que en 3 s no dijo nada probablemente no tiene la ventana abierta: no se la espera.
    const callada = Date.now() - t0 > 3000;
    // A una salida por la red (la laptop) se la espera hasta 3 s: si su red va lenta, las demás no se
    // retrasan; ella se une al video en cuanto lo tenga (y queda anotado en el registro).
    return l.filter((k) => quienes.get('d:' + k) !== true && !(callada && (!quienes.has('d:' + k) || /^(pc|tv):/.test(k))));
  };
  const fin = () => {
    if (hecho) return;
    hecho = true; clearInterval(iv);
    if (arranqueCanal) arranqueCanal.removeEventListener('message', oir);
    soltar(faltanAhora());
  };
  const oir = (e) => { const d = e.data || {}; if (d.take === take && d.quien) quienes.set(d.donde ? 'd:' + d.donde : d.quien, !!d.listo); };
  if (arranqueCanal) arranqueCanal.addEventListener('message', oir);
  const iv = setInterval(() => {
    const t = Date.now() - t0;
    // Las salidas por la red (la laptop) avisan por el servidor: llega con el estado.
    let l = [];
    try { l = esperadas ? (esperadas() || []).map(String) : []; } catch { l = []; }
    l.filter((k) => /^(pc|tv):/.test(k)).forEach((k) => { const r = Timer.state['arranqueRed:' + k]; if (r && r.take === take) quienes.set('d:' + k, !!r.listo); });
    const faltan = faltanAhora();
    const todas = !faltan.length && [...quienes.values()].every(Boolean);
    if ((t > 350 && todas) || t > ARRANQUE_MAX - 600) fin();
  }, 50);
}

// ---- Todas siguen a la que suena ----
// La salida que tiene el sonido avisa (varias veces por segundo) en qué punto va de verdad. Las
// demás pantallas de este PC se ajustan a ese punto y no a un reloj teórico: así la imagen de todas
// va con el sonido (antes la que sonaba arrancaba ~0,1–0,2 s después que las otras y se quedaba así).
const relojCanal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('medios-video-reloj') : null;
const relojes = new Map(); // take → { t, at }
if (relojCanal) relojCanal.addEventListener('message', (e) => { const d = e.data || {}; if (d.take) { relojes.set(d.take, d); if (relojes.size > 20) relojes.delete(relojes.keys().next().value); } });
// Dónde va de verdad la imagen: el tiempo del último cuadro que salió en pantalla (más lo que pasó
// desde entonces). currentTime, en un video sin sonido, avanza a saltos de un cuadro (33 ms) y así
// las pantallas no se podían igualar con más precisión.
function posReal(v) {
  if (!v.requestVideoFrameCallback) return v.currentTime;
  if (!v._rvfc) {
    v._rvfc = true;
    const f = (now, meta) => { v._mt = meta.mediaTime; v._mtAt = performance.now(); v.requestVideoFrameCallback(f); };
    v.requestVideoFrameCallback(f);
  }
  const hace = performance.now() - (v._mtAt || 0);
  if (v._mtAt == null || v.paused || v.seeking || hace > 250) return v.currentTime;
  return v._mt + (hace / 1000) * v.playbackRate;
}
function avisarReloj(v, m) {
  if (!relojCanal || !m || !m.take || v.paused || v.seeking || v.readyState < 3) return;
  const now = Timer.now();
  if (now - (v._relojAt || 0) < 150) return;
  v._relojAt = now;
  const d = { take: m.take, t: posReal(v), at: now };
  relojes.set(m.take, d);
  relojCanal.postMessage(d);
  // Con salidas por la red: se les dice cuánto va esta detrás del reloj (se guarda solo si cambia).
  if (!Timer.actions.setVideoDesfase || !slotsOf(Timer.state).some((x) => /^(pc|tv):/.test(String(x.dest || '')))) return;
  const lag = (d.t - mediaPosition(m)) * 1000;
  if (Math.abs(lag) > 1000) return;
  if (v._lagTake !== m.take) { v._lagTake = m.take; v._lag = null; v._lagN = 0; }
  v._lag = v._lag == null ? lag : v._lag * 0.8 + lag * 0.2;
  v._lagN = (v._lagN || 0) + 1;
  const ya = Timer.state.videoDesfase;
  if (v._lagN >= 4 && Date.now() - (v._lagAt || 0) > 2000 && (!ya || ya.take !== m.take || Math.abs(ya.ms - v._lag) > 12)) {
    v._lagAt = Date.now();
    Timer.actions.setVideoDesfase(m.take, v._lag);
  }
}
// Ajusta un <video> a lo que indica el estado. sound = null (en silencio) o { volume, deviceId }.
function syncVideo(v, m, sound) {
  // Un play() que nunca respondió no deja la pantalla quieta para siempre.
  if (v._starting && Date.now() - (v._startingAt || 0) > 2500) v._starting = false;
  v.loop = !!m.loop;
  if (!v._blocked) v.muted = !sound;
  if (sound) {
    const vol = Math.max(0, Math.min(1, sound.volume == null ? 1 : sound.volume));
    if (Math.abs(v.volume - vol) > 0.001) v.volume = vol;
    if (!v.preservesPitch) v.preservesPitch = true;
    const dev = sound.deviceId || 'default';
    if (v.setSinkId && v._sink !== dev) { v._sink = dev; v.setSinkId(dev).catch(() => {}); }
  }
  let target = mediaPosition(m);
  let atEnd = false;
  // Si el video no indica su duración (algunos WebM), se usa la que calculó el control.
  const d = isFinite(v.duration) && v.duration > 0 ? v.duration : Number(m.duration) || 0;
  if (d > 0) {
    if (m.loop) target %= d;
    else if (target >= d - 0.05) { target = d - 0.05; atEnd = true; }
  }
  // Por la red: arranca con el mismo retraso que la salida que suena (ver setVideoDesfase).
  const lagRed = EN_RED && !sound && Timer.state.videoDesfase ? Math.max(0, -Number(Timer.state.videoDesfase.ms) || 0) : 0;
  const waiting = m.playing && Timer.now() < (Number(m.startedAt) || 0) + lagRed;
  const moving = m.playing && !atEnd && !waiting;
  // Arranque exacto: cada pantalla programa su play() para el instante acordado (antes arrancaba en
  // su siguiente revisión, cada 50 ms, y cada una salía en un momento distinto).
  if (waiting && !m.espera && v._progTake !== m.take) {
    const falta = (Number(m.startedAt) || 0) - Timer.now() + lagRed;
    if (falta < 400) {
      v._progTake = m.take;
      const take = m.take;
      setTimeout(() => {
        if (v._takeActual !== take || !v.paused || v._starting) return;
        v._starting = true; v._startingAt = Date.now();
        v.play().catch(() => {}).finally(() => { v._starting = false; });
      }, Math.max(0, falta));
    }
  }
  v._takeActual = m.take;
  // La que no suena sigue a la que suena (si en este PC hay una y avisó hace poco).
  if (moving && !sound) {
    const r = relojes.get(m.take);
    const hace = r ? Timer.now() - r.at : Infinity;
    if (hace < 1000) {
      let t = r.t + hace / 1000;
      if (d > 0) { if (m.loop) t %= d; else t = Math.min(t, d - 0.05); }
      target = t;
    } else if (EN_RED) {
      // Por la red no llegan sus avisos: se usa el desfase que publicó (ver avisarReloj).
      const lag = Timer.state.videoDesfase;
      if (lag) {
        let t = target + lag.ms / 1000;
        if (d > 0) { if (m.loop) t = ((t % d) + d) % d; else t = Math.max(0, Math.min(t, d - 0.05)); }
        target = t;
      }
    }
  }
  // Para no trabar el video: después de saltar a un punto se le da tiempo a cargar antes de
  // volver a corregir (antes, si tardaba en cargar, se volvía a saltar una y otra vez y la imagen
  // se congelaba). Mientras le faltan datos (readyState < 3) tampoco se persigue el reloj.
  const now = Date.now();
  // Si una pantalla tuvo que saltar varias veces seguidas (la PC no alcanza a decodificarlo), se le
  // da más tiempo antes de volver a saltar: cada salto congela la imagen un momento y, repetidos,
  // el video se veía trabado.
  const quieto = v._seekAt && now - v._seekAt < ((v._saltos || 0) >= 2 ? 6000 : 1500);
  const seek = (t) => {
    if (moving) v._saltos = v._seekAt && now - v._seekAt < 15000 ? (v._saltos || 0) + 1 : 1;
    v._seekAt = now;
    try { v.currentTime = Math.max(0, t); } catch { /* aún sin datos */ }
  };
  if (v.readyState >= 1 && !v.seeking && !(moving && quieto)) {
    const diff = target - (moving ? posReal(v) : v.currentTime);
    if (!moving) {
      // Detenido: todas las salidas se quedan exactamente en el mismo cuadro.
      if (Math.abs(diff) > 0.04) seek(target);
      if (v.playbackRate !== 1) v.playbackRate = 1;
    } else if (v.readyState < 3) {
      // Cargando: que reproduzca a velocidad normal; se alcanza después.
      if (v.playbackRate !== 1) v.playbackRate = 1;
    } else if (sound) {
      // El video que SUENA va siempre a velocidad normal: acelerarlo o frenarlo un poquito para
      // sincronizarlo estira el audio y deforma los agudos («charrean» o se oyen saturados). Solo
      // si se desfasa mucho (rara vez) se corrige con un salto; las demás pantallas lo siguen a él.
      if (v.playbackRate !== 1) v.playbackRate = 1;
      if (Math.abs(diff) > 0.4) seek(target);
    } else if (Math.abs(diff) > 1.2) {
      seek(target);
      if (v.playbackRate !== 1) v.playbackRate = 1;
    } else {
      // Diferencia pequeña: se corrige acelerando o frenando, sin saltos en la imagen. Esta pantalla
      // va en silencio, así que puede ir algo más rápido o lento sin que se note en el sonido: antes
      // (hasta 6 %) una salida que quedaba 0,3 s atrás tardaba unos 5 s en alcanzar a las demás.
      // Suave: acelerar mucho le pide más a la PC y en 5 pantallas se perdían cuadros.
      // Menos de un cuadro y medio (45 ms) no se nota a la vista: no se toca (cada cambio de velocidad
      // le cuesta cuadros a la PC). Más que eso se corrige despacio, hasta 5 %.
      const rate = Math.abs(diff) > 0.045 ? 1 + Math.max(-0.05, Math.min(0.05, diff * 0.5)) : Math.abs(diff) < 0.015 ? 1 : v.playbackRate;
      if (Math.abs(v.playbackRate - rate) > 0.005) v.playbackRate = rate;
    }
  }
  // Vigilante: si debe avanzar y su tiempo no se mueve en 1,5 s (se quedó trabada), se la reactiva
  // en el punto donde van las demás. v._atascos lo lee la salida para anotarlo en el registro.
  if (moving && !v.paused && !v.seeking && v.readyState >= 2) {
    if (v._vigT !== v.currentTime) { v._vigT = v.currentTime; v._vigAt = now; }
    else if (now - (v._vigAt || now) > 1500) {
      v._vigAt = now;
      v._atascos = (v._atascos || 0) + 1;
      try { v.currentTime = Math.max(0, target); } catch { /* sin datos */ }
      v.play().catch(() => {});
    }
  } else v._vigAt = now;
  if (sound && moving) avisarReloj(v, m);
  const shouldPlay = moving;
  if (shouldPlay && v.paused && !v._starting) {
    v._starting = true; v._startingAt = Date.now();
    v.play().catch((err) => {
      // Solo si el navegador de verdad bloquea el sonido se sigue en silencio y se avisa. Antes
      // cualquier falla (p. ej. «play interrumpido por pause» al cambiar rápido) dejaba el video
      // mudo para siempre: por eso a veces «no sonaba».
      if (err && err.name === 'NotAllowedError' && !v.muted) { v.muted = true; v._blocked = true; v.play().catch(() => {}); if (v.onblocked) v.onblocked(); }
    }).finally(() => { v._starting = false; });
  } else if (!shouldPlay && !v.paused && !v._starting) {
    v.pause();
  }
}

// ---- Video Web (YouTube) ----
// media = { kind: 'youtube', yt: '<id de 11>', url, name, playing, startedAt, offset, duration, loop }
// Se ve con el reproductor oficial de YouTube (sin descargar nada) y va con el mismo reloj que los
// archivos: todas las pantallas a la par, y solo una suena (por la salida de audio elegida).
const esVideo = (m) => !!m && (m.kind === 'video' || m.kind === 'youtube');
function ytIdDe(url) {
  const s = String(url || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/.exec(s);
  return m ? m[1] : '';
}
let ytApi = null;
function cargarYT() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApi) return ytApi;
  ytApi = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) try { prev(); } catch { /* otro */ } resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytApi = null; reject(new Error('Sin internet: no se pudo cargar YouTube')); };
    document.head.appendChild(s);
  });
  return ytApi;
}
// Lleva un reproductor de YouTube al punto que indica el estado. sound = null (en silencio) o
// { volume }. Como el video que suena no se acelera ni frena (eso deforma el audio), solo se
// corrige con un salto cuando se aleja más de 1 s (y después se le da tiempo a cargar).
function ytSync(p, m, sound, tol) {
  if (!p || typeof p.getPlayerState !== 'function') return;
  let st, cur, dur;
  try { st = p.getPlayerState(); cur = p.getCurrentTime() || 0; dur = p.getDuration() || 0; } catch { return; }
  const d = Number(m.duration) || dur || 0;
  let target = mediaPosition(m);
  let atEnd = false;
  if (d > 0) {
    if (m.loop) target %= d;
    else if (target >= d - 0.4) { target = Math.max(0, d - 0.4); atEnd = true; }
  }
  const waiting = m.playing && Timer.now() < (Number(m.startedAt) || 0);
  const moving = m.playing && !atEnd && !waiting;
  const now = Date.now();
  // 1 reproduciendo · 2 en pausa · 3 cargando · 5 listo · 0 terminó · -1 sin empezar
  // SALTAR obliga a YouTube a cargar otra vez (se pausa y sigue: los cortes). Por eso solo se salta
  // si va muy lejos; las diferencias pequeñas las corrigen las pantallas en silencio yendo un poco
  // más rápido o más lento (1.25× / 0.75×) unos segundos, sin cortes. El que suena va siempre a 1×.
  const diff = target - cur;
  if (st !== 3 && !(p._seekAt && now - p._seekAt < 2500) && Math.abs(diff) > (moving ? (sound ? 4 : tol || 2.5) : 0.35)) {
    p._seekAt = now;
    try { p.seekTo(Math.max(0, target), true); } catch { /* aún no listo */ }
  }
  let rate = 1;
  if (moving && !sound && st === 1) {
    const yendo = p._rate && p._rate !== 1 ? (p._rate > 1 ? 1 : -1) : 0;
    if (Math.abs(diff) > 0.35) rate = diff > 0 ? 1.25 : 0.75;
    else if (yendo && Math.abs(diff) > 0.08 && Math.sign(diff) === yendo) rate = p._rate; // termina de alcanzar
  }
  if ((p._rate || 1) !== rate) { p._rate = rate; try { p.setPlaybackRate(rate); } catch { /* ocupado */ } }
  try {
    if (moving && st !== 1 && st !== 3) p.playVideo();
    else if (!moving && (st === 1 || st === 3)) p.pauseVideo();
    if (sound) {
      if (p.isMuted()) p.unMute();
      const v = Math.round(Math.max(0, Math.min(1, sound.volume == null ? 1 : sound.volume)) * 100);
      if (p._vol !== v) { p._vol = v; p.setVolume(v); }
    } else if (!p.isMuted()) p.mute();
  } catch { /* reproductor ocupado */ }
}
// ---- Quitar un video con salida suave ----
// «Quitar» no corta: marca el video con «saliendo» (la hora). Durante SALIDA_VIDEO_MS las pantallas se
// desvanecen y el volumen baja poco a poco; al terminar, MeDios lo quita de verdad (terminarSalidas).
const SALIDA_VIDEO_MS = 2500;
function salidaFactor(m) {
  if (!m || !m.saliendo) return 1;
  const k = Math.min(1, Math.max(0, (Timer.now() - Number(m.saliendo)) / SALIDA_VIDEO_MS));
  return Math.cos(k * Math.PI / 2); // baja suave al principio y se apaga del todo al final
}
function conSalida(sound, m) {
  if (!sound || !m || !m.saliendo) return sound;
  return { ...sound, volume: (sound.volume == null ? 1 : sound.volume) * salidaFactor(m) };
}
// ---- Mezclador (Output): ajustes de audio de cada fuente ----
// La clave de la fuente que suena en una salida: la fuente agregada, la cámara o el archivo.
function claveAudio(m) { return !m ? '' : m.fuenteKey || (m.kind === 'camera' ? 'cam:' + m.deviceId : 'file:' + m.id); }
function ajusteAudio(m) {
  const a = (Timer.state.audioFuentes || {})[claveAudio(m)];
  return { db: 0, mute: false, eq: { g: 0, m: 0, a: 0 }, ...(a || {}), eq: { g: 0, m: 0, a: 0, ...((a && a.eq) || {}) } };
}
// Aplica el nivel y el silencio de la fuente al volumen de la salida.
function conMezcla(sound, m) {
  if (!sound || !m) return sound;
  const a = ajusteAudio(m);
  if (!a.mute && !a.db) return sound;
  return { ...sound, volume: a.mute ? 0 : (sound.volume == null ? 1 : sound.volume) * Math.pow(10, a.db / 20) };
}
// Ecualizador de 3 bandas (graves 120 Hz, medios 1 kHz, agudos 6 kHz) para un elemento o una señal.
// Una vez conectado, el sonido sale por el AudioContext (que sigue la salida de audio elegida).
function ecualizador(origen) {
  const ctx = new AudioContext();
  const src = origen instanceof MediaStream ? ctx.createMediaStreamSource(origen) : ctx.createMediaElementSource(origen);
  const g = ctx.createBiquadFilter(); g.type = 'lowshelf'; g.frequency.value = 120;
  const md = ctx.createBiquadFilter(); md.type = 'peaking'; md.frequency.value = 1000; md.Q.value = 0.9;
  const ag = ctx.createBiquadFilter(); ag.type = 'highshelf'; ag.frequency.value = 6000;
  const vol = ctx.createGain();
  // Limitador al final: si el ecualizador sube graves, medios o agudos, los picos no pasan de -1 dB
  // y el sonido no satura (lo que va por debajo no se toca).
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -1; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.003; lim.release.value = 0.15;
  src.connect(g); g.connect(md); md.connect(ag); ag.connect(vol); vol.connect(lim); lim.connect(ctx.destination);
  return {
    ctx, vol,
    poner(eq) { g.gain.value = eq.g || 0; md.gain.value = eq.m || 0; ag.gain.value = eq.a || 0; },
    salida(deviceId) {
      if (this._sink === deviceId || typeof ctx.setSinkId !== 'function') return;
      this._sink = deviceId;
      ctx.setSinkId(!deviceId || deviceId === 'default' ? '' : deviceId).catch(() => {});
    },
  };
}
function quitarVideoSuave(m) {
  if (!m || m.saliendo) return;
  const updates = {};
  slotsOf(Timer.state).forEach((x, i) => { if (x.source === 'media' && x.media && x.media.take === m.take) updates[i] = { media: { ...x.media, saliendo: Timer.now() } }; });
  if (Object.keys(updates).length) Timer.actions.setSlots(updates);
}
// Lo llama MeDios (y el teléfono de respaldo, con «extra» ms de gracia): quita los videos que ya salieron.
function terminarSalidas(extra) {
  const s = Timer.state;
  const vistos = new Set();
  slotsOf(s).forEach((x) => {
    const m = x && x.source === 'media' && x.media;
    if (!m || !m.saliendo || vistos.has(m.take) || Timer.now() < Number(m.saliendo) + SALIDA_VIDEO_MS + (extra || 0)) return;
    vistos.add(m.take);
    const prev = s.anuncioPrev;
    if (prev && prev.take === m.take) Timer.actions.quitarAnuncio();
    else {
      const updates = {};
      slotsOf(s).forEach((y, i) => { if (y.source === 'media' && y.media && y.media.take === m.take) updates[i] = { media: { ...y.media, playing: false, saliendo: 0, offset: mediaPosition(y.media) } }; });
      Timer.actions.setSlots(updates);
    }
  });
}
// Vigía de un Video Web: si debería avanzar y lleva más de 5 s «cargando» TENIENDO video bajado
// por delante (no es el internet: es YouTube frenando), llama a reparar() — como mucho cada 30 s.
function ytVigia(p, quiere, reparar) {
  if (!p || typeof p.getPlayerState !== 'function') return;
  let st = -1, ade = 0;
  try { st = p.getPlayerState(); ade = (p.getVideoLoadedFraction() || 0) * (p.getDuration() || 0) - (p.getCurrentTime() || 0); } catch { return; }
  const ahora = Date.now();
  if (!quiere || st !== 3 || ade < 4) { p._atoradoDesde = 0; return; }
  if (!p._atoradoDesde) p._atoradoDesde = ahora;
  if (ahora - p._atoradoDesde > 5000 && ahora - (p._reparadoAt || 0) > 30000) { p._reparadoAt = ahora; p._atoradoDesde = 0; try { reparar(); } catch { /* sin reparar */ } }
}
// Vuelve a cargar el video en el mismo punto (después de limpiar la sesión de YouTube).
function ytRecargar(p, m) {
  try { p._prep = null; p._seekAt = Date.now(); p._rate = 1; p.mute(); p.loadVideoById({ videoId: m.yt, startSeconds: Math.max(0, mediaPosition(m)) }); p.mute(); } catch { /* ocupado */ }
}
// Precarga de un Video Web puesto en pausa con «prep» (desde la pestaña Videos del teléfono):
// YouTube no deja bajar el video entero, lo trae mientras se reproduce. Por eso cada reproductor lo
// reproduce en silencio (tapado) hasta tener «seg» segundos listos desde el punto de inicio (o la
// mitad si es corto), y luego vuelve a ese punto en pausa. Devuelve true mientras prepara;
// p._prepPct dice cuánto lleva (0–1). Al darle ▶ antes de terminar, se deja de preparar.
function ytPrep(p, m, seg) {
  if (!p || typeof p.getPlayerState !== 'function') return false;
  if (!m || m.kind !== 'youtube' || m.playing || !m.prep) { p._prep = null; return false; }
  const k = m.take + ':' + m.yt;
  if (p._prepHecho === k) return false;
  const ini = Math.max(0, Number(m.offset) || 0);
  if (!p._prep || p._prep.k !== k) { p._prep = { k, t0: Date.now(), ok: false }; p._prepPct = 0; try { p.mute(); if (ini > 1) p.seekTo(ini, true); } catch { /* cargando */ } }
  let st = -1, frac = 0, dur = 0;
  try { st = p.getPlayerState(); frac = p.getVideoLoadedFraction() || 0; dur = p.getDuration() || 0; } catch { return true; }
  // getVideoLoadedFraction cuenta desde el inicio del video hasta donde ya cargó.
  const quiere = dur ? Math.min(1, (ini + Math.min(seg || 90, Math.max(0, dur - ini) / 2 || 1)) / dur) : 1;
  const base = dur ? ini / dur : 0;
  p._prepPct = dur ? Math.max(0, Math.min(1, (frac - base) / Math.max(0.0001, quiere - base))) : 0;
  const tarda = Date.now() - p._prep.t0 > 75000; // internet lento: no se espera para siempre
  if ((dur && frac >= quiere - 0.002) || tarda) {
    p._prepHecho = k; p._prep = null; p._prepPct = 1;
    try { p.pauseVideo(); p.seekTo(ini, true); p._seekAt = Date.now(); } catch { /* listo */ }
    return true; // este último paso también es de la precarga (no es un movimiento tuyo)
  }
  try { if (!p.isMuted()) p.mute(); if (st !== 1 && st !== 3) p.playVideo(); } catch { /* ocupado */ }
  return true;
}
// Subtítulos de un Video Web: cc = código del idioma ('es', 'en'…) o '' (sin subtítulos). YouTube
// los carga aparte y a veces tarda: se vuelve a pedir el idioma hasta que quede puesto.
function ytSubs(p, cc) {
  if (!p || typeof p.loadModule !== 'function') return;
  cc = cc || '';
  if (p._cc === cc) return;
  p._cc = cc;
  // YouTube no dice bien si están puestos; por eso se dan las órdenes en los dos módulos y se
  // repiten un momento después (el módulo tarda en cargar).
  const aplicar = () => {
    if (p._cc !== cc) return;
    try {
      if (cc) { ['captions', 'cc'].forEach((mod) => { p.loadModule(mod); p.setOption(mod, 'track', { languageCode: cc }); }); }
      else { ['captions', 'cc'].forEach((mod) => { try { p.setOption(mod, 'track', {}); } catch { /* sin módulo */ } p.unloadModule(mod); }); }
    } catch { /* aún cargando */ }
  };
  aplicar();
  setTimeout(aplicar, 900);
  setTimeout(aplicar, 2500);
}
// Opciones del reproductor: sin controles ni sugerencias, para que en la TV se vea solo el video.
const YT_VARS = { controls: 0, rel: 0, modestbranding: 1, playsinline: 1, disablekb: 1, iv_load_policy: 3, fs: 0, cc_load_policy: 0, autoplay: 0 };
// El marco del reproductor lo arma MeDios (no la librería de YouTube) para darle permiso de ver
// los nombres de las salidas de audio: así su sonido puede ir a la salida elegida (el jack).
function ytMarco(id, extra) {
  const f = document.createElement('iframe');
  const q = new URLSearchParams({ ...Object.fromEntries(Object.entries({ ...YT_VARS, ...(extra || {}) }).map(([k, v]) => [k, String(v)])), enablejsapi: '1', origin: location.origin });
  f.allow = 'autoplay; encrypted-media; picture-in-picture; microphone; speaker-selection';
  // YouTube exige saber desde qué sitio se abre (sin eso: «error de configuración»). Solo el dominio.
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.setAttribute('frameborder', '0');
  f.src = `https://www.youtube.com/embed/${encodeURIComponent(id)}?${q}`;
  return f;
}
const YT_ERRORES = { 2: 'el enlace no es válido', 5: 'el video no se puede reproducir aquí', 100: 'el video no existe o es privado', 101: 'el dueño no permite verlo fuera de YouTube', 150: 'el dueño no permite verlo fuera de YouTube', 153: 'YouTube no aceptó el reproductor' };

// Señal en vivo de una cámara o captura HDMI ({ deviceId }). Solo funciona en la app del PC.
// deviceId 'ppt': la ventana de la presentación de PowerPoint.
function liveStream(src) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('sin cámara'));
  if (src.deviceId === PPT_ID) return pptStream();
  if (src.fuente) return fuenteStream(src.fuente);
  return navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: src.deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
}
const PPT_ID = 'ppt';

// ---- Señal en vivo ya abierta (sobre todo el ATEM Mini) ----
// Abrir una cámara o el ATEM por USB tarda (Windows tiene que arrancar el dispositivo: medio segundo
// o más). Cada salida deja la señal abierta y, al ponerla, solo toma una copia: aparece casi al
// instante. Las cámaras se sueltan 2 minutos después de dejar de usarlas.
// El ATEM es distinto porque OBS también lo usa: si MeDios lo toma primero, OBS se queda sin señal
// (al revés sí funcionan los dos). Por eso MeDios solo lo abre por adelantado, y lo deja abierto,
// cuando OBS ya está abierto y conectado; si no, lo toma al ponerlo en una salida y lo suelta al quitarlo.
let obsListo = false; // lo avisa la ventana principal (obs.js)
const obsCanal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('medios-obs') : null;
const senalesAbiertas = new Map(); // clave -> { p: Promise<MediaStream>, usado, atem }
const esAtemNombre = (l) => /blackmagic|atem/i.test(l || '');
function senalClave(src) {
  if (!src || src.deviceId === PPT_ID) return '';
  if (src.fuente) return src.fuente.tipo === 'video' && src.fuente.deviceId ? 'f:' + src.fuente.deviceId + ':' + (Number(src.fuente.alto) || 1080) : '';
  return src.deviceId ? 'c:' + src.deviceId : '';
}
function senalViva(src) {
  const k = senalClave(src);
  if (!k) return liveStream(src);
  let e = senalesAbiertas.get(k);
  const vivo = (s) => s.getVideoTracks().some((t) => t.readyState === 'live');
  if (e) {
    e.usado = Date.now();
    return e.p.then((s) => { if (vivo(s)) return s.clone(); if (senalesAbiertas.get(k) === e) senalesAbiertas.delete(k); return senalViva(src); });
  }
  e = { usado: Date.now(), atem: false };
  e.p = liveStream(src).then((s) => {
    const t = s.getVideoTracks()[0];
    e.atem = esAtemNombre(t && t.label);
    // Si se desconecta, se olvida (la próxima vez se vuelve a abrir).
    if (t) t.addEventListener('ended', () => { if (senalesAbiertas.get(k) === e) senalesAbiertas.delete(k); });
    return s;
  });
  e.p.catch(() => { if (senalesAbiertas.get(k) === e) senalesAbiertas.delete(k); });
  senalesAbiertas.set(k, e);
  return e.p.then((s) => s.clone());
}
// Las cámaras que no son el ATEM se sueltan a los 2 minutos sin usarse en esta ventana.
function soltarSenalesViejas(enUso) {
  for (const [k, e] of senalesAbiertas) {
    if (enUso && enUso.has(k)) { e.usado = Date.now(); continue; }
    if (e.atem ? obsListo : Date.now() - e.usado < 120000) continue;
    senalesAbiertas.delete(k);
    e.p.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
  }
}
// Abre el ATEM por adelantado (cuando OBS ya lo tiene y cada vez que se conecta algo por USB).
async function prepararAtem() {
  if (!obsListo) return;
  try {
    const lista = await navigator.mediaDevices.enumerateDevices();
    for (const d of lista) {
      if (d.kind !== 'videoinput' || !esAtemNombre(d.label) || senalesAbiertas.has('c:' + d.deviceId)) continue;
      senalViva({ deviceId: d.deviceId }).then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
    }
  } catch { /* sin permiso para ver los dispositivos */ }
}
// El puente de la app (también desde las vistas previas, que están dentro de la ventana principal).
function desktopBridge() {
  try { if (window.desktop) return window.desktop; } catch { /* sin puente */ }
  try { if (window.parent && window.parent.desktop) return window.parent.desktop; } catch { /* otro origen */ }
  try { if (window.top && window.top.desktop) return window.top.desktop; } catch { /* otro origen */ }
  return null;
}
// Señal de una fuente agregada (Output › + Agregar).
async function fuenteStream(f) {
  const md = navigator.mediaDevices;
  if (f.tipo === 'video') {
    const alto = Number(f.alto) || 1080;
    return md.getUserMedia({ video: { deviceId: { exact: f.deviceId }, width: { ideal: Math.round(alto * 16 / 9) }, height: { ideal: alto }, frameRate: { ideal: 30 } }, audio: false });
  }
  if (f.tipo === 'pantalla') {
    const b = desktopBridge();
    if (!b || !b.capturas) throw new Error('Solo en el PC');
    // Las ventanas cambian de número al reabrirse: se busca la misma, o una con el mismo nombre.
    const list = await b.capturas(false);
    const nom = (x) => String(x || '').toLowerCase();
    const s = list.find((x) => x.id === f.captura) || (f.esPantalla ? list.find((x) => x.pantalla && x.display === f.display) : null)
      || list.find((x) => nom(x.name) === nom(f.ventana)) || list.find((x) => f.ventana && nom(x.name).includes(nom(f.ventana).split(' - ').pop()));
    if (!s) throw Object.assign(new Error('La ventana no está abierta'), { code: 'nowin' });
    return md.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: s.id, maxWidth: 1920, maxHeight: 1080, maxFrameRate: 30 } } });
  }
  if (f.tipo === 'audio') {
    if (f.entrada === 'sistema') {
      // Todo el sonido de la PC (como «Captura de salida de audio» de OBS). Windows lo da junto con
      // la pantalla: se pide y se descarta la imagen.
      const st = await md.getUserMedia({ audio: { mandatory: { chromeMediaSource: 'desktop' } }, video: { mandatory: { chromeMediaSource: 'desktop', maxWidth: 16, maxHeight: 16, maxFrameRate: 1 } } });
      st.getVideoTracks().forEach((t) => { t.stop(); st.removeTrack(t); });
      return st;
    }
    return md.getUserMedia({ audio: { deviceId: { exact: f.entrada }, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
  }
  throw new Error('Fuente sin señal');
}
async function pptStream() {
  const b = desktopBridge();
  if (!b || !b.pptSource) throw Object.assign(new Error('Solo en el PC'), { code: 'noppt' });
  const src = await b.pptSource();
  if (!src) throw Object.assign(new Error('No hay una presentación de PowerPoint abierta'), { code: 'noppt' });
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.id, maxWidth: 1920, maxHeight: 1080, maxFrameRate: 30 } } });
}

// ---- Marcar una imagen en pantalla (Output › «Marcar / ampliar») ----
// media.ann = { z: { x, y, k }, marks: [...], ptr: { x, y } | null }
//   z: el centro de lo que se ve (en fracción de la imagen, 0–1) y el aumento k (1 = toda).
//   marks (en píxeles de la imagen): r = recuadro, e = círculo, p = lápiz, x = texto.
//   ptr: el puntero (un punto rojo que brilla), en píxeles de la imagen.
// Lo usan la pantalla (pantalla.html) y la ventana para marcar (anuncios.js): se ven igual.
const ANOT_COLORS = ['#ff453a', '#ffd60a', '#32d74b', '#0a84ff', '#ffffff', '#bf5af2'];
const ANOT_MAX = 8;
// Escala base (la imagen entera en la caja) y el aumento ya acomodado para no salirse.
function anotVista(W, H, SW, SH, fit, z) {
  const s0 = fit === 'cover' ? Math.max(SW / W, SH / H) : Math.min(SW / W, SH / H);
  const k = Math.max(1, Math.min(ANOT_MAX, Number(z && z.k) || 1));
  const bw = W * s0, bh = H * s0;
  const lim = (c, dim, box) => {
    const d = dim * k;
    if (d <= box) return 0.5;
    const m = box / (2 * d);
    return Math.max(m, Math.min(1 - m, Number.isFinite(c) ? c : 0.5));
  };
  const cx = lim(z && Number(z.x), bw, SW), cy = lim(z && Number(z.y), bh, SH);
  return { s0, k, bw, bh, cx, cy, tx: k * bw * (0.5 - cx), ty: k * bh * (0.5 - cy) };
}
// La transformación CSS (origen en el centro de la caja) para la imagen y sus marcas.
function anotCss(v) {
  return v.k === 1 && !v.tx && !v.ty ? 'none' : `translate(${v.tx.toFixed(2)}px, ${v.ty.toFixed(2)}px) scale(${v.k.toFixed(4)})`;
}
// Al ampliar una diapositiva: la misma en 4K u 8K (escritorio/presentacion.js) encima de la original,
// para que no se vea pixeleada. La original no se cambia: sigue mandando en el tamaño y en las marcas.
// Solo se carga la que hace falta para los puntos que ocupa aquí, y aparece cuando ya está lista.
function anotNitida(img, v, css, url) {
  const p = /^(\/ppt\/[a-z0-9]+\/\d+)\.jpg$/.exec(url || '');
  let g = img._nitida;
  if (g && g.url !== url) { g.quitar(); g = null; }
  if (!p || !v || css === 'none') { if (g) g.quitar(true); return; }
  if (!g) {
    g = img._nitida = { url, el: null, nivel: 0, pide: 0, faltan: 0, cambio: 0, css: '' };
    g.quitar = (suave) => {
      if (img._nitida === g) img._nitida = null;
      clearTimeout(g.t); g.fin = true;
      const el = g.el;
      if (!el) return;
      if (suave) { el.style.transform = ''; setTimeout(() => el.remove(), 650); } else el.remove();
    };
  }
  if (g.css !== css) { g.css = css; g.cambio = Date.now(); }
  if (g.el) g.el.style.transform = css;
  const puntos = (v.bw * v.k * (window.devicePixelRatio || 1)) / (img.naturalWidth || 1920);
  g.quiere = puntos > 2.2 ? 4 : puntos > 1.1 ? 2 : 0;
  const pedir = () => {
    if (g.fin || g.pide || g.nivel >= g.quiere) return;
    const x = g.nivel ? 4 : 2; // primero la de 4K (llega antes) y luego la de 8K
    g.pide = x;
    const el = new Image();
    el.className = 'nitida';
    el.alt = '';
    el.style.objectFit = getComputedStyle(img).objectFit;
    el.src = `${p[1]}@${x}.jpg`;
    el.decode().then(() => {
      // Se pone cuando la imagen ya está quieta: así las dos coinciden siempre.
      const poner = () => {
        if (g.fin) return;
        if (!img.isConnected) { g.quitar(); return; }
        const falta = g.cambio + 650 - Date.now();
        if (falta > 0) { g.t = setTimeout(poner, falta); return; }
        el.style.transform = g.css;
        (g.el || img).after(el);
        const viejo = g.el;
        g.el = el; g.nivel = x; g.pide = 0;
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('lista')));
        if (viejo) setTimeout(() => viejo.remove(), 400);
        pedir();
      };
      poner();
    }, () => {
      // PowerPoint todavía no la saca: se intenta de nuevo (y si no llega, queda la original).
      g.pide = 0;
      if (!g.fin && ++g.faltan < 40) g.t = setTimeout(pedir, 1500);
    });
  };
  pedir();
}
// De un punto de la caja (px, py) a píxeles de la imagen.
function anotAImagen(px, py, W, H, SW, SH, v) {
  const bx = SW / 2 + (px - SW / 2 - v.tx) / v.k;
  const by = SH / 2 + (py - SH / 2 - v.ty) / v.k;
  return { x: ((bx - (SW - v.bw) / 2) / v.bw) * W, y: ((by - (SH - v.bh) / 2) / v.bh) * H };
}
// El dibujo de las marcas (SVG con viewBox = la imagen). k: el aumento, para que el puntero
// se vea siempre del mismo tamaño.
function anotSvgHtml(ann, W, H, k) {
  const u = Math.max(W, H) / 1000;
  const e = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const col = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : ANOT_COLORS[0]);
  const n = (x) => (Number(x) || 0).toFixed(1);
  const marks = ((ann && ann.marks) || []).map((m) => {
    const c = col(m.c), sw = n(m.sw || 4 * u);
    const id = e(m.id || '');
    if (m.t === 'r') return `<g class="am" data-id="${id}"><rect x="${n(m.x)}" y="${n(m.y)}" width="${n(m.w)}" height="${n(m.h)}" rx="${n(6 * u)}" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="${sw}"/></g>`;
    if (m.t === 'e') return `<g class="am" data-id="${id}"><ellipse cx="${n(m.x + m.w / 2)}" cy="${n(m.y + m.h / 2)}" rx="${n(Math.abs(m.w / 2))}" ry="${n(Math.abs(m.h / 2))}" fill="${c}" fill-opacity=".12" stroke="${c}" stroke-width="${sw}"/></g>`;
    if (m.t === 'p' && Array.isArray(m.pts) && m.pts.length > 1) return `<g class="am" data-id="${id}"><polyline points="${m.pts.map((p) => n(p[0]) + ',' + n(p[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    if (m.t === 'x' && m.txt) {
      const fs = Number(m.s) || 42 * u;
      return `<g class="am" data-id="${id}"><text x="${n(m.x)}" y="${n(m.y)}" font-size="${n(fs)}" fill="${c}" stroke="rgba(0,0,0,.75)" stroke-width="${n(fs * 0.16)}" paint-order="stroke" stroke-linejoin="round" font-weight="800" font-family="Poppins, Segoe UI, system-ui, sans-serif" dominant-baseline="middle">${e(m.txt)}</text></g>`;
    }
    return '';
  }).join('');
  const p = ann && ann.ptr;
  const r = (14 * u) / (k || 1);
  const ptr = p ? `<g class="aptr" transform="translate(${n(p.x)} ${n(p.y)})"><circle r="${n(r * 2.4)}" fill="#ff3b30" fill-opacity=".22"/><circle r="${n(r)}" fill="#ff3b30" stroke="#fff" stroke-width="${n(r * 0.28)}"/></g>` : '';
  return marks + ptr;
}

function formatHMS(totalSecs) {
  const s = Math.max(0, totalSecs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

// ---- Páginas al día en las PCs de la red ----
// Letras remoto (la laptop) y las tablets cargan sus páginas desde MeDios. Cuando MeDios aplica un
// parche, su ventana principal anota aquí qué páginas tiene; las de la red que tengan otras se
// recargan solas (sin cortar un video que esté pasando). publicar-parche.ps1 cambia este número.
const PAGINAS = '1.2.30·2';
(function paginasAlDia() {
  if (typeof window === 'undefined' || typeof location === 'undefined' || window.top !== window || window.MEDIOS_SALA) return;
  const principal = !EN_RED && window.desktop && /^\/escritorio/.test(location.pathname) && !/modo=letras/.test(location.search);
  if (principal) {
    setTimeout(function anotar() {
      if (!Timer.state || Timer.state.paginas === PAGINAS) return;
      if (Timer.actions.setPaginas) Timer.actions.setPaginas(PAGINAS);
    }, 3000);
    return;
  }
  if (!EN_RED) return;
  const revisar = () => {
    const p = Timer.state && Timer.state.paginas;
    if (!p || p === PAGINAS) return;
    // Un video que está pasando (que no sea un fondo que se repite) no se corta: se espera.
    if ([...document.querySelectorAll('video')].some((v) => !v.paused && !v.loop && !v.ended)) return;
    const k = 'medios-recarga-' + p;
    const veces = Number(sessionStorage.getItem(k)) || 0;
    if (veces >= 2) return; // si aun así no cambia, no se insiste
    sessionStorage.setItem(k, String(veces + 1));
    location.reload();
  };
  Timer.onChange(revisar);
  setInterval(revisar, 5000);
})();
