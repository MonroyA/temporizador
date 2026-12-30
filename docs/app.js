// Listas de alabanza: app instalable (iPhone y Android) para planear los cantos de cada servicio.
// Moderador: crea las fechas, ordena, aprueba y marca «Listo» (el Temporizador la descarga).
// Colaboradores: agregan cantos a las listas, sugieren cantos nuevos, comentan y suben charts.
// Los datos viven en Firebase (nube). Sin configurar Firebase, funciona en modo demostración.
import * as CONFIG from './config.js';
const { FIREBASE_CONFIG } = CONFIG;
const VAPID_KEY = CONFIG.VAPID_KEY || '';
const PUSH_URL = CONFIG.PUSH_URL || '';

const $ = (id) => document.getElementById(id);
// Buscar sin importar tildes ni mayúsculas: «senor» encuentra «Señor», «cancion» encuentra «Canción».
const sinTildes = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid8 = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
// Demostración: sin Firebase configurado, o con «?demo» abriendo la app en esta computadora o desde
// la red de la casa (el servidor de prueba, para probar en un teléfono real sin tocar la nube).
// En la app publicada (https://…github.io) nunca aplica.
const RED_LOCAL = /^(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(location.hostname);
const DEMO = !FIREBASE_CONFIG.apiKey || (new URLSearchParams(location.search).has('demo') && RED_LOCAL);
// Reporte de pruebas: en la demostración desde la red de la casa, los errores y los pasos
// importantes se mandan al servidor de prueba de la PC (así se ve qué pasa en el teléfono).
const REPORTE = DEMO && RED_LOCAL && location.protocol === 'http:';
function rlog(...partes) {
  if (!REPORTE) return;
  const texto = partes.map((p) => (typeof p === 'string' ? p : (() => { try { return JSON.stringify(p); } catch { return String(p); } })())).join(' ').slice(0, 2000);
  try { navigator.sendBeacon('/reporte', new Blob([JSON.stringify({ t: Date.now(), texto, ua: navigator.userAgent.slice(0, 120) })], { type: 'text/plain' })); } catch { /* sin reporte */ }
}
if (REPORTE) {
  addEventListener('error', (e) => rlog('ERROR', e.message, (e.filename || '').split('/').pop() + ':' + e.lineno));
  addEventListener('unhandledrejection', (e) => rlog('PROMESA', (e.reason && (e.reason.stack || e.reason.message)) || String(e.reason)));
  rlog('abrió la app', innerWidth + 'x' + innerHeight, 'dpr ' + devicePixelRatio);
}

// ---- Íconos de línea (minimalistas, mismo trazo en toda la app) ----
// ic('nombre') devuelve el SVG; toma el color del texto donde va.
const ICON_PATHS = {
  chevron: '<path d="M6 9l6 6 6-6"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  wifiOff: '<path d="M2 2l20 20"/><path d="M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-2.3-1.7M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 11.1 5"/><path d="M12 20h.01"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.2A6.5 6.5 0 0 1 21.5 20"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  pencil: '<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5"/><path d="M5 3h14"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  play: '<path d="M7 4.5v15l12-7.5Z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  mic: '<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/>',
  file: '<path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8Z"/><path d="M14 2.5V8h5.5M8.5 13h7M8.5 17h5"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  camera: '<path d="M14.5 4h-5L7.5 6.5H4.5a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2V8.5a2 2 0 0 0-2-2h-3Z"/><circle cx="12" cy="13" r="3.5"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clipboard: '<rect x="6" y="4" width="12" height="17" rx="2.5"/><path d="M9 4.5V3.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/><path d="M9 10h6M9 14h6M9 18h3"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevUp: '<path d="m6 15 6-6 6 6"/>',
  chevDown: '<path d="m6 9 6 6 6-6"/>',
  chevRight: '<path d="m9 6 6 6-6 6"/>',
  note: '<path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5Z"/><path d="M15 3v6h6"/>',
  hourglass: '<path d="M6 2h12M6 22h12M7 2v4a5 5 0 0 0 10 0V2M7 22v-4a5 5 0 0 1 10 0v4"/>',
  bulb: '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2Z"/>',
  feather: '<path d="M20.2 12.2A6 6 0 0 0 11.8 3.8L5 10.5V19h8.5Z"/><path d="M16 8 2 22M17.5 15H9"/>',
  sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/><path d="M19 3v4M17 5h4M5 17v4M3 19h4"/>',
  score: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path d="M9 10l10-2"/>',
  type: '<path d="M4 7V5h16v2M9 19h6M12 5v14"/>',
  heading: '<path d="M4 6h16M4 12h10M4 18h7"/>',
  puzzle: '<path d="M10 3h4v2.5a1.5 1.5 0 1 0 3 0V3h3v6h-2.5a1.5 1.5 0 1 0 0 3H20v6h-6v-2.5a1.5 1.5 0 1 0-3 0V18H4v-6h2.5a1.5 1.5 0 1 0 0-3H4V3h6Z"/>',
  piano: '<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M8 4v9M12 4v16M16 4v9M6.5 13H9.5M14.5 13H17.5"/>',
  guitar: '<path d="m20 4-6.5 6.5"/><path d="m18 2 4 4"/><path d="M12.5 9.5a4 4 0 0 0-5.3.5c-1 1-1 2.4-.6 3.6L3 17.2A2.5 2.5 0 0 0 6.8 21l3.6-3.6c1.2.4 2.6.4 3.6-.6a4 4 0 0 0 .5-5.3"/><circle cx="10" cy="14" r="1"/>',
  drum: '<ellipse cx="12" cy="9" rx="8" ry="3.5"/><path d="M4 9v7c0 1.9 3.6 3.5 8 3.5s8-1.6 8-3.5V9"/><path d="m8 2 3 5M16 2l-3 5"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4"/>',
  hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  pointer: '<path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10m0-1a1.5 1.5 0 0 1 3 0v2m0-1a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6h-1a6 6 0 0 1-4.6-2.2L4 15.7a1.6 1.6 0 0 1 2.4-2.2L9 16"/>',
  updown: '<path d="m8 4-4 4 4 4M4 8h16M16 20l4-4-4-4M20 16H4"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8a2.8 2.8 0 0 1-4-4l8-8Z" transform="rotate(0)"/><path d="M14.7 6.3 17 4"/>',
  mapPin: '<path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/>',
  flag: '<path d="M5 22V4M5 4h11l-2 4 2 4H5"/>',
};
const ic = (name, cls = '') => `<svg class="i${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;

// Aviso corto abajo. Si empieza con ✓ o ↩, ese símbolo se cambia por su ícono de línea.
function toast(t) {
  const el = $('toast');
  const s = String(t == null ? '' : t);
  const lead = { '✓': 'check', '↩': 'undo' }[s.charAt(0)];
  el.innerHTML = lead ? ic(lead) + ' ' + esc(s.slice(1).trim()) : esc(s);
  el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600);
}
// Renglón de «qué cambió»: el texto lleva un emoji al inicio (sirve en los avisos del teléfono);
// en la app ese emoji se muestra como su ícono de línea.
const CHG_IC = { '➕': 'plus', '➖': 'minus', '✏️': 'pencil', '↕️': 'updown', '📝': 'note', '🎤': 'mic', '🗒': 'note' };
function chgLine(t) {
  const k = Object.keys(CHG_IC).find((e) => String(t).startsWith(e));
  return k ? `<span class="chg-i">${ic(CHG_IC[k])}</span>${esc(String(t).slice(k.length).trim())}` : esc(t);
}
// Aviso con un ícono propio (ya en HTML) y un texto.
function toastIc(icon, text) { toast(''); $('toast').innerHTML = icon + ' ' + esc(text); }

// ---- Fechas ----
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const niceDate = (k) => { const d = parseKey(k); return `${DAYS[d.getDay()][0].toUpperCase()}${DAYS[d.getDay()].slice(1)} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const nextSunday = () => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return keyOf(d); };
const today = () => keyOf(new Date());
// Una lista está «en preparación» hasta que quien la hizo la envía; entonces les llega a los
// moderadores. (Los estados antiguos «revision» y «listo» cuentan como enviada.)
const sent = (s) => !!s && ['enviada', 'revision', 'listo'].includes(s.status);
const statusPill = (s) => (sent(s) ? `<span class="status enviada">${ic('check')} Enviada</span>` : '<span class="status prep">En preparación</span>');

// ---- YouTube ----
function ytId(url) {
  const m = /(?:youtu\.be\/|v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/.exec(String(url || ''));
  return m ? m[1] : '';
}
const ytThumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

// ---- Tonalidades ----
const KEYS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'A♭', 'A', 'B♭', 'B'];

// ---- Mosaico geométrico de la cabecera (como la referencia), dibujado una vez en SVG ----
(function mosaic() {
  const colors = ['#0b2a6b', '#12204a', '#1f6fd1', '#2a8fe0', '#36d1e6', '#ffffff', '#1b3c8f'];
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const t = 44, n = 4;
  let s = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = x * t, Y = y * t;
    const bg = colors[Math.floor(rnd() * 4)];
    const fg = colors[2 + Math.floor(rnd() * 5)];
    s += `<rect x="${X}" y="${Y}" width="${t}" height="${t}" fill="${bg}"/>`;
    const k = Math.floor(rnd() * 6);
    if (k === 0) s += `<path d="M${X} ${Y}h${t}a${t} ${t} 0 0 1-${t} ${t}z" fill="${fg}"/>`;
    else if (k === 1) s += `<circle cx="${X + t / 2}" cy="${Y + t / 2}" r="${t / 2.6}" fill="${fg}"/>`;
    else if (k === 2) s += `<path d="M${X} ${Y + t}a${t / 2} ${t / 2} 0 0 1 ${t} 0z" fill="${fg}"/>`;
    else if (k === 3) s += `<path d="M${X + t / 2} ${Y}L${X + t} ${Y + t / 2}L${X + t / 2} ${Y + t}L${X} ${Y + t / 2}z" fill="${fg}"/>`;
    else if (k === 4) s += `<rect x="${X + 8}" y="${Y + 8}" width="${t - 16}" height="${t - 16}" rx="6" fill="${fg}"/><circle cx="${X + t / 2}" cy="${Y + t / 2}" r="6" fill="${bg}"/>`;
    else s += `<path d="M${X + t} ${Y + t}V${Y}A${t} ${t} 0 0 0 ${X} ${Y + t}z" fill="${fg}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${t * n}" height="${t * n}" viewBox="0 0 ${t * n} ${t * n}">${s}</svg>`;
  document.documentElement.style.setProperty('--mosaic', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
})();

// ======================================================================================
// Almacén de datos: Firebase (nube) o demostración (este teléfono). Misma interfaz.
// ======================================================================================
function demoBackend() {
  const KEY = 'listas-demo-v1';
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { db = null; }
  if (!db) {
    const sun = nextSunday();
    db = {
      role: 'moderador',
      members: { demo: { name: 'Tú (demo)', email: 'demo@ejemplo.com', role: 'moderador' }, m2: { name: 'María', email: 'maria@ejemplo.com', role: 'colaborador' }, m3: { name: 'Pedro', email: 'pedro@ejemplo.com', role: 'participante' } },
      songs: {
        s1: { title: 'Grande eres Jehová', author: 'Ministerios Ebenezer', key: 'G', youtube: '', text: '[Coro]\nGrande eres Jehová\nsobre toda la tierra', chart: '[Coro]\nG          D\nGrande eres Jehová\nEm        C\nsobre toda la tierra', status: 'agregado', by: 'demo', byName: 'Tú (demo)', at: Date.now(), seed: true },
        s2: { title: 'A ti', author: 'Marcos Witt', key: 'D', youtube: '', text: '', chart: '', status: 'agregado', by: 'demo', byName: 'Tú (demo)', at: Date.now(), seed: true },
        s3: { title: 'Cuán grande es Él', author: 'Tradicional', key: 'B♭', youtube: '', text: '', chart: '', status: 'sugerido', by: 'm2', byName: 'María', at: Date.now() },
      },
      services: { [sun]: { date: sun, title: 'Culto general', note: 'Entrar con el coro después de la oración.', status: 'revision', by: 'demo', byName: 'Tú (demo)', leader: 'm2', leaderName: 'María' } },
      items: { [sun]: {
        i1: { songId: 's1', order: 1, key: 'G', notes: 'Bienvenida, empieza solo piano.', by: 'demo', byName: 'Tú (demo)', at: Date.now() },
        i2: { songId: 's2', order: 2, key: 'D', notes: '', by: 'm2', byName: 'María', at: Date.now() },
      } },
      comments: { [`${sun}/i1`]: { c1: { text: 'La batería entra en el segundo coro.', by: 'm2', byName: 'María', at: Date.now() - 3600e3 } } },
      files: {},
    };
  }
  db.notifs = db.notifs || {};
  // Un canto completo de ejemplo (todo lo que puede tener una alabanza), para ver cómo se ve.
  // La letra es de ejemplo (no es la del canto real).
  if (db.seedFull !== 2) {
    const sun = Object.keys(db.items).sort().find((d) => d >= today()) || Object.keys(db.items)[0];
    db.songs.s1 = { ...(db.songs.s1 || {}), title: 'Grande eres Jehová', author: 'Ministerios Ebenezer', key: 'G', category: 'alabanza',
      youtube: 'https://www.youtube.com/watch?v=zkgZyRDI5aU', status: 'agregado', by: 'demo', byName: 'Tú (demo)', at: Date.now(), seed: true,
      text: '[Intro]\n(Piano solo, 4 compases)\n\n[Verso 1]\nTexto de ejemplo del primer verso\ncon una segunda línea\n\n[Pre-coro]\nAquí sube la intensidad\nantes de llegar al coro\n\n[Coro]\nGrande eres Jehová\nsobre toda la tierra\n\n[Verso 2]\nOtro verso de ejemplo\npara ver cómo se ven las partes\n\n[Puente]\nUna parte que se repite\ny cambia la dinámica\n\n[Final]\nSe termina suave, solo voz',
      chart: '[Intro]\n| G  | D  | Em | C  |\n\n[Verso 1]\nG          D\nTexto de ejemplo del primer verso\nEm        C\ncon una segunda línea\n\n[Coro]\nG          D\nGrande eres Jehová\nEm        C\nsobre toda la tierra\n\n[Puente]\nC   D   Em   G/B\nC   D   G' };
    if (sun && db.items[sun]) {
      const it = Object.entries(db.items[sun]).find(([, x]) => x.songId === 's1');
      if (it) Object.assign(db.items[sun][it[0]], { key: 'A', youtube: '', refType: 'youtube', notes: 'Empieza solo el piano 4 compases.\nLa batería entra en el segundo coro.\nEl puente se repite 2 veces y bajamos para el final.' });
      if (it) db.comments[`${sun}/${it[0]}`] = {
        c1: { text: 'La batería entra en el segundo coro.', by: 'm2', byName: 'María', at: Date.now() - 3 * 3600e3 },
        c2: { text: '¿Lo subimos a A? Así le queda mejor a la voz.', by: 'm3', byName: 'Pedro', at: Date.now() - 2 * 3600e3 },
        c3: { text: 'Sí, queda en A. Ya cambié el tono de la lista.', by: 'demo', byName: 'Tú (demo)', at: Date.now() - 3600e3 },
      };
    }
    db.seedFull = 2;
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* sin espacio */ }
    // Chart en PDF y audio de referencia del equipo (se agregan aparte: tardan un poco en prepararse).
    setTimeout(async () => {
      db.files.s1 = db.files.s1 || {};
      try {
        const r = await fetch('prueba-c1.pdf');
        if (r.ok) {
          const b = new Uint8Array(await r.arrayBuffer());
          let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
          db.files.s1.f1 = { name: 'Grande eres Jehová (chart).pdf', type: 'application/pdf', size: btoa(s).length, by: 'demo', byName: 'Tú (demo)', data: btoa(s), at: Date.now() - 5000 };
        }
      } catch { /* sin PDF de prueba */ }
      // 4 s de un acorde suave (G) como «audio nuestro» de ejemplo.
      const rate = 8000, n = rate * 4, buf = new DataView(new ArrayBuffer(44 + n * 2));
      const w = (o, t) => [...t].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); buf.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
      buf.setUint32(24, rate, true); buf.setUint32(28, rate * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true); w(36, 'data'); buf.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) { const t = i / rate; const env = Math.min(1, t * 4) * Math.max(0, 1 - t / 4); buf.setInt16(44 + i * 2, Math.round(9000 * env * (Math.sin(2 * Math.PI * 196 * t) + Math.sin(2 * Math.PI * 246.9 * t) + Math.sin(2 * Math.PI * 293.7 * t)) / 3), true); }
      const bytes = new Uint8Array(buf.buffer);
      let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      db.files.s1.a1 = { name: 'Ensayo del jueves.wav', type: 'audio/wav', size: btoa(s).length, by: 'm2', byName: 'María', kind: 'audio', data: btoa(s), at: Date.now() };
      const sun2 = Object.keys(db.items).sort().find((d) => d >= today()) || Object.keys(db.items)[0];
      const it2 = sun2 && Object.entries(db.items[sun2] || {}).find(([, x]) => x.songId === 's1');
      if (it2) db.items[sun2][it2[0]].audioId = 'a1';
      save();
    }, 300);
  }
  // «?demo&real»: la demostración usa una COPIA del repertorio real (se lee una vez de la nube,
  // solo lectura; nada se escribe allá). Sirve para probar «Pegar lista» con los cantos de verdad.
  if (new URLSearchParams(location.search).has('real') && !db.realCargado && FIREBASE_CONFIG.projectId) {
    db.realCargado = 'cargando';
    (async () => {
      const v = (x) => (x == null ? '' : x.stringValue ?? '');
      let page = '', n = 0;
      do {
        const r = await fetch(`https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/songs?pageSize=300${page ? '&pageToken=' + page : ''}`);
        const j = await r.json();
        for (const d of j.documents || []) {
          const f = d.fields || {};
          if (v(f.status) === 'borrado') continue;
          db.songs['r' + d.name.split('/').pop()] = { title: v(f.title), author: v(f.author), key: v(f.key), text: v(f.text), chart: v(f.chart), category: v(f.category), youtube: v(f.youtube), status: 'agregado', seed: false, by: 'demo', at: Date.now() };
          n++;
        }
        page = j.nextPageToken || '';
      } while (page);
      db.realCargado = n;
      save();
      toast(`Repertorio real cargado en la demostración: ${n} cantos`);
      rlog('repertorio real cargado:', n);
    })().catch((e) => { db.realCargado = false; rlog('ERROR al cargar el repertorio real:', String(e && e.message)); });
  }
  // Más fechas enviadas (para cambiar entre listas en la demostración).
  if (!db.seedDates) {
    const base = parseKey(Object.keys(db.services).sort().find((d) => d >= today()) || nextSunday());
    const plus = (n) => { const d = new Date(base); d.setDate(d.getDate() + n); return keyOf(d); };
    const d3 = plus(3), d7 = plus(7);
    db.songs.s4 = db.songs.s4 || { title: 'Santo, Santo, Santo', author: 'Tradicional', key: 'D', category: 'adoracion', youtube: '', text: '[Verso 1]\nTexto de ejemplo para adoración\nlento y suave\n\n[Coro]\nSanto, santo, santo', chart: '[Verso 1]\nD        G\nTexto de ejemplo para adoración\nA        D\nlento y suave', status: 'agregado', by: 'demo', byName: 'Tú (demo)', at: Date.now(), seed: true };
    db.services[d3] = { date: d3, title: 'Culto de oración', note: 'Solo piano y voz, todo tranquilo.', status: 'enviada', by: 'm2', byName: 'María', leader: 'm2', leaderName: 'María' };
    db.items[d3] = {
      j1: { songId: 's4', order: 1, key: 'D', notes: 'Muy suave, sin batería.', by: 'm2', byName: 'María', at: Date.now() },
      j2: { songId: 's2', order: 2, key: 'C', notes: '', by: 'm2', byName: 'María', at: Date.now() },
    };
    db.services[d7] = { date: d7, title: 'Santa Cena', note: 'Al final, mientras se reparte el pan, «Santo, Santo, Santo».', status: 'enviada', by: 'demo', byName: 'Tú (demo)', leader: 'demo', leaderName: 'Pedro' };
    db.items[d7] = {
      k1: { songId: 's2', order: 1, key: 'D', notes: 'Entrada con todo el equipo.', by: 'demo', byName: 'Tú (demo)', at: Date.now() },
      k2: { songId: 's1', order: 2, key: 'G', notes: 'Una sola vez el puente.', by: 'demo', byName: 'Tú (demo)', at: Date.now() },
      k3: { songId: 's4', order: 3, key: 'E', notes: 'Mientras se reparte el pan.', by: 'demo', byName: 'Tú (demo)', at: Date.now() },
    };
    db.comments[`${d7}/k3`] = { c1: { text: 'Lo subí a E para el coro de damas.', by: 'm2', byName: 'María', at: Date.now() - 1800e3 } };
    db.seedDates = true;
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* sin espacio */ }
  }
  const subs = new Set();
  // Un oyente de una pantalla vieja que falle no debe frenar a los demás.
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { toast('El teléfono no tiene espacio para guardar más en la demostración'); } subs.forEach((f) => { try { f(); } catch (e) { console.warn(e); } }); };
  const watch = (fn) => { const f = () => fn(); subs.add(f); f(); return () => subs.delete(f); };
  const list = (obj) => Object.entries(obj || {}).map(([id, v]) => ({ id, ...v }));
  let authCb = null;
  // ---- Enlace con el Temporizador ----
  // 'buscando' al empezar; 'ok' si respondió; 'off' si el puente existe pero el Temporizador está
  // cerrado; 'none' si la app no se abrió desde servidor-prueba.js (no hay puente).
  let tempo = null;
  let tempoState = 'buscando';
  let pulling = false;
  const emit = () => subs.forEach((f) => { try { f(); } catch (e) { console.warn(e); } });
  async function pullTempo() {
    if (pulling || tempoState === 'none') return;
    pulling = true;
    try {
      const r = await fetch('puente/cantos', { cache: 'no-store' });
      if (r.status === 404) tempoState = 'none';
      else if (!r.ok) tempoState = 'off';
      else { const b = await r.json(); if (b.cargada !== false) { tempo = b.songs; tempoState = 'ok'; } }
    } catch { tempoState = 'off'; }
    pulling = false;
    emit();
  }
  setInterval(() => { if (!document.hidden) pullTempo(); }, 15000);
  addEventListener('visibilitychange', () => { if (!document.hidden) pullTempo(); });
  async function pushTempo(id, song, isNew) {
    let r;
    try {
      r = await fetch('puente/canto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, title: song.title, author: song.author || '', text: song.text || '' }) });
    } catch { throw new Error('No se pudo llegar a la PC del Temporizador'); }
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || 'El Temporizador no guardó el canto');
    if (tempo) {
      const t = { id: b.id || id, title: song.title, author: song.author || '', text: song.text || '' };
      const i = tempo.findIndex((x) => x.id === t.id);
      if (i >= 0) tempo[i] = t; else tempo.push(t);
    }
    setTimeout(pullTempo, 800);
    return isNew ? b.id || id : id;
  }
  // Los del Temporizador (con lo propio del teléfono encima) + los sugeridos y los propios del
  // teléfono. Con el Temporizador conectado se ocultan los cantos de ejemplo.
  function mergedSongs() {
    const out = [];
    const seen = new Set();
    for (const t of tempo || []) {
      out.push({ ...(db.songs[t.id] || {}), ...t, status: 'agregado', shared: true, by: (db.songs[t.id] || {}).by || '' });
      seen.add(t.id);
    }
    for (const [id, s] of Object.entries(db.songs)) {
      if (seen.has(id)) continue;
      if (tempo && (s.seed || (s.shared && s.status === 'agregado'))) continue; // borrado en el Temporizador o de ejemplo
      out.push({ id, ...s });
    }
    return out.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  }

  // Marca la lista como cambiada (para ofrecer «Enviar cambios» si ya se había enviado).
  const touch = (date) => { if (db.services[date]) Object.assign(db.services[date], { changedAt: Date.now(), changedBy: 'demo' }); };
  return {
    demo: true,
    // ?demo&login: abre en la pantalla de entrar (para probar y diseñar el login).
    onAuth(cb) { authCb = cb; setTimeout(() => cb(new URLSearchParams(location.search).has('login') ? null : { uid: 'demo', email: 'demo@ejemplo.com' }), 0); },
    // En la demostración, «Entrar» entra con la cuenta de prueba (para ver la transición).
    async signIn() { if (authCb) setTimeout(() => authCb({ uid: 'demo', email: 'demo@ejemplo.com' }), 300); }, async signUp() {}, async reset() {}, async signOut() { toast('En la demostración no se cierra sesión'); },
    setDemoRole(role) { db.members.demo = { ...db.members.demo, role }; save(); },
    // Copia: así se nota cuando cambia el rol (comparando antes y después).
    watchMember(id, cb) { return watch(() => cb(db.members[id] ? { ...db.members[id] } : null)); },
    async createMember(id, data) { db.members[id] = { ...data, role: 'moderador' }; save(); },
    async hasOwner() { return true; },
    async createUser(email, pass, data) { const id = uid8(); db.members[id] = { ...data, email }; save(); return id; },
    async changePassword() { toast('En la demostración no hay contraseñas'); },
    async updateMember(id, patch) { db.members[id] = { ...db.members[id], ...patch }; save(); },
    async removeMember(id) { delete db.members[id]; save(); },
    watchMembers(cb) { return watch(() => cb(list(db.members))); },
    watchServices(cb) { return watch(() => cb(list(db.services).map((s) => ({ ...s, count: Object.keys(db.items[s.date] || {}).length })).sort((a, b) => a.date.localeCompare(b.date)))); },
    async saveService(date, data) { db.services[date] = { ...(db.services[date] || {}), ...data, date }; save(); },
    async deleteService(date) { delete db.services[date]; delete db.items[date]; save(); },
    watchItems(date, cb) { return watch(() => cb(list(db.items[date]).sort((a, b) => a.order - b.order))); },
    async addItem(date, item) { const id = uid8(); db.items[date] = { ...(db.items[date] || {}), [id]: { ...item, at: Date.now() } }; touch(date); save(); return id; },
    async updateItem(date, id, patch) { db.items[date][id] = { ...db.items[date][id], ...patch }; touch(date); save(); },
    async deleteItem(date, id) { delete db.items[date][id]; touch(date); save(); },
    watchNotifications(cb) { return watch(() => cb(list(db.notifs).sort((a, b) => b.at - a.at).slice(0, 60))); },
    async refresh() { await pullTempo(); emit(); },
    async addNotification(n) { db.notifs[uid8()] = { ...n, at: Date.now() }; save(); },
    watchComments(date, item, cb) { return watch(() => cb(list(db.comments[`${date}/${item}`]).sort((a, b) => a.at - b.at))); },
    async addComment(date, item, c) { const k = `${date}/${item}`; const id = uid8(); db.comments[k] = { ...(db.comments[k] || {}), [id]: { ...c, at: Date.now() } }; save(); return id; },
    async deleteNotification(id) { delete db.notifs[id]; save(); },
    async deleteComment(date, item, id) { delete db.comments[`${date}/${item}`][id]; save(); },
    // Cantos agregados = biblioteca de Letras del Temporizador (por el puente de servidor-prueba.js).
    // Lo propio del teléfono (tono, YouTube, chart) se guarda aquí, encima del canto del Temporizador.
    watchSongs(cb) { pullTempo(); return watch(() => cb(mergedSongs())); },
    tempoStatus: () => tempoState,
    async addSong(song) {
      let id = uid8();
      // Con el Temporizador cerrado, el canto se guarda igual en la demostración (solo se avisa).
      if (song.status === 'agregado' && tempoState === 'ok') id = await pushTempo(id, song, true);
      else if (song.status === 'agregado' && tempoState === 'off') toast('El Temporizador no está abierto: el canto queda solo en esta demostración');
      db.songs[id] = { ...song, at: Date.now(), shared: song.status === 'agregado' && tempoState === 'ok' };
      save(); return id;
    },
    async updateSong(id, patch) {
      const cur = mergedSongs().find((s) => s.id === id) || {};
      const next = { ...cur, ...patch };
      // Si es (o pasa a ser) un canto agregado, la letra también se guarda en el Temporizador.
      if (next.status === 'agregado' && tempoState === 'ok' && ['title', 'author', 'text', 'status'].some((k) => k in patch)) await pushTempo(id, next, false);
      db.songs[id] = { ...(db.songs[id] || cur), ...patch, shared: next.status === 'agregado' && (cur.shared || tempoState === 'ok') };
      save();
    },
    async deleteSong(id) { delete db.songs[id]; delete db.files[id]; save(); },
    watchFiles(song, cb) { return watch(() => cb(list(db.files[song]).map(({ data, ...meta }) => meta))); },
    async listFiles(song) { return list(db.files[song]).map(({ data, ...meta }) => meta); },
    async addFile(song, meta, base64) {
      if (base64.length > 1.5e6) throw new Error('En la demostración los archivos deben pesar menos de 1 MB');
      const id = uid8();
      db.files[song] = { ...(db.files[song] || {}), [id]: { ...meta, data: base64, at: Date.now() } }; save();
      return id;
    },
    async getFile(song, id) { return db.files[song][id].data; },
    async deleteFile(song, id) { delete db.files[song][id]; save(); },
  };
}

async function firebaseBackend() {
  const v = '10.12.2';
  const [{ initializeApp, deleteApp }, A, F] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-firestore.js`),
  ]);
  const app = initializeApp(FIREBASE_CONFIG);
  const auth = A.getAuth(app);
  // Copia local en el teléfono: al abrir, las listas y cantos salen al instante desde ella y
  // luego se ponen al día con la nube (y funciona sin señal).
  let db;
  try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); } catch { db = F.getFirestore(app); }
  const D = (...p) => F.doc(db, ...p);
  const C = (...p) => F.collection(db, ...p);
  const snapList = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const CHUNK = 700000; // los archivos se guardan en trozos (Firestore admite 1 MB por documento)
  // srvAt (hora del servidor): las computadoras con el Temporizador bajan solo las listas que cambiaron.
  // changedBy: quién la cambió (para avisar a los demás con la ventana «Cambió la lista»).
  const touch = (date) => F.updateDoc(D('services', date), { changedAt: Date.now(), changedBy: (auth.currentUser && auth.currentUser.uid) || '', srvAt: F.serverTimestamp() }).catch(() => {});
  return {
    demo: false,
    onAuth(cb) { A.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email } : null)); },
    signIn: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    signUp: (e, p) => A.createUserWithEmailAndPassword(auth, e, p),
    reset: (e) => A.sendPasswordResetEmail(auth, e),
    signOut: () => A.signOut(auth),
    watchMember: (id, cb) => F.onSnapshot(D('members', id), (s) => cb(s.exists() ? s.data() : null), () => cb(null)),
    // Solo la primera cuenta se crea desde la pantalla de entrada: queda como moderador (dueño).
    // Todas las demás las crea un moderador desde «Equipo».
    async createMember(id, data) {
      const owner = await F.getDoc(D('config', 'owner'));
      if (owner.exists()) throw new Error('Las cuentas las crea un moderador');
      const batch = F.writeBatch(db);
      batch.set(D('config', 'owner'), { uid: id });
      batch.set(D('members', id), { ...data, role: 'moderador' });
      await batch.commit();
    },
    hasOwner: async () => { try { return (await F.getDoc(D('config', 'owner'))).exists(); } catch { return true; } },
    // El moderador crea la cuenta de otra persona con una segunda conexión, para no cerrar su
    // propia sesión; luego guarda su nombre y su rol.
    async createUser(email, pass, data) {
      const sec = initializeApp(FIREBASE_CONFIG, 'alta-' + Date.now());
      try {
        // Sesión solo en memoria, sin preparar el almacenamiento del navegador (más rápido).
        const sa = A.initializeAuth(sec, { persistence: A.inMemoryPersistence });
        const cred = await A.createUserWithEmailAndPassword(sa, email, pass);
        await F.setDoc(D('members', cred.user.uid), { ...data, email });
        await A.signOut(sa);
        return cred.user.uid;
      } finally { deleteApp(sec).catch(() => {}); }
    },
    changePassword: (p) => A.updatePassword(auth.currentUser, p),
    // Avisos con la app cerrada: este teléfono pide su «dirección de avisos» a Firebase y la guarda
    // en su ficha; la función de la nube manda ahí cada aviso nuevo.
    async enablePush() {
      if (!VAPID_KEY || !auth.currentUser) return false;
      const M = await import(`https://www.gstatic.com/firebasejs/${v}/firebase-messaging.js`);
      if (!(await M.isSupported())) return false;
      const reg = await navigator.serviceWorker.ready;
      const token = await M.getToken(M.getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
      if (!token) return false;
      let saved = '';
      try { saved = localStorage.getItem('listas-push') || ''; } catch { /* sin almacenamiento */ }
      if (saved !== auth.currentUser.uid + '|' + token) {
        await F.updateDoc(D('members', auth.currentUser.uid), { pushTokens: F.arrayUnion(token) });
        try { localStorage.setItem('listas-push', auth.currentUser.uid + '|' + token); } catch { /* sin almacenamiento */ }
      }
      return true;
    },
    updateMember: (id, patch) => F.updateDoc(D('members', id), patch),
    removeMember: (id) => F.deleteDoc(D('members', id)),
    watchMembers: (cb) => F.onSnapshot(C('members'), (s) => cb(snapList(s))),
    watchServices(cb, onErr) {
      const since = keyOf(new Date(Date.now() - 14 * 864e5));
      return F.onSnapshot(F.query(C('services'), F.where('date', '>=', since), F.orderBy('date')), (s) => cb(snapList(s)), (e) => { console.warn(e); if (onErr) onErr(e); });
    },
    saveService: (date, data) => F.setDoc(D('services', date), { ...data, date, updatedAt: Date.now(), srvAt: F.serverTimestamp() }, { merge: true }),
    async deleteService(date) {
      const items = await F.getDocs(C('services', date, 'items'));
      await Promise.all(items.docs.map((d) => F.deleteDoc(d.ref)));
      await F.deleteDoc(D('services', date));
    },
    watchItems: (date, cb, onErr) => F.onSnapshot(F.query(C('services', date, 'items'), F.orderBy('order')), (s) => cb(snapList(s)), (e) => { console.warn(e); if (onErr) onErr(e); }),
    addItem: async (date, item) => { const r = await F.addDoc(C('services', date, 'items'), { ...item, at: Date.now() }); touch(date); return r.id; },
    updateItem: async (date, id, patch) => { await F.updateDoc(D('services', date, 'items', id), patch); touch(date); },
    deleteItem: async (date, id) => { await F.deleteDoc(D('services', date, 'items', id)); touch(date); },
    // Deslizar para actualizar: se reconecta con la nube para traer lo último. Lo que se guardó
    // sin señal se envía primero (no se pierde nada).
    async refresh() {
      await Promise.race([F.waitForPendingWrites(db), wait(4000)]);
      await F.disableNetwork(db);
      await F.enableNetwork(db);
    },
    // Solo los avisos para mí (a mi nombre, a todo el equipo o, si soy moderador, a los
    // moderadores). Antes se pedían los últimos 60 de todo el equipo y los míos se quedaban fuera.
    watchNotifications: (cb, to = []) => F.onSnapshot(
      to.length ? F.query(C('notifications'), F.where('to', 'in', to.slice(0, 10))) : F.query(C('notifications'), F.orderBy('at', 'desc'), F.limit(60)),
      (s) => cb(snapList(s).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 80)), () => cb([])),
    // Después de guardar el aviso, se le pide al servicio de avisos que lo mande a los teléfonos
    // (con la app cerrada). Si falla, el aviso igual queda en la app (🔔).
    async addNotification(n) {
      const ref = await F.addDoc(C('notifications'), { ...n, at: Date.now() });
      if (PUSH_URL && auth.currentUser) {
        auth.currentUser.getIdToken().then((t) => fetch(PUSH_URL, {
          method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: ref.id }), keepalive: true,
        })).catch(() => {});
      }
      return ref;
    },
    watchComments: (date, item, cb) => F.onSnapshot(F.query(C('services', date, 'items', item, 'comments'), F.orderBy('at')), (s) => cb(snapList(s))),
    addComment: async (date, item, c) => (await F.addDoc(C('services', date, 'items', item, 'comments'), { ...c, at: Date.now() })).id,
    deleteNotification: (id) => F.deleteDoc(D('notifications', id)),
    deleteComment: (date, item, id) => F.deleteDoc(D('services', date, 'items', item, 'comments', id)),
    // srvAt (hora del servidor) le dice al Temporizador qué cantos cambiaron. Un canto borrado
    // queda como «borrado» para que también se borre en todas las computadoras.
    watchSongs: (cb, onErr) => F.onSnapshot(F.query(C('songs'), F.orderBy('title')), (s) => cb(snapList(s).filter((x) => x.status !== 'borrado')), (e) => { console.warn(e); if (onErr) onErr(e); }),
    addSong: async (song) => (await F.addDoc(C('songs'), { ...song, at: Date.now(), updatedAt: Date.now(), srvAt: F.serverTimestamp() })).id,
    updateSong: (id, patch) => F.updateDoc(D('songs', id), { ...patch, updatedAt: Date.now(), srvAt: F.serverTimestamp() }),
    deleteSong: (id) => F.updateDoc(D('songs', id), { status: 'borrado', updatedAt: Date.now(), srvAt: F.serverTimestamp() }),
    watchFiles: (song, cb) => F.onSnapshot(C('songs', song, 'files'), (s) => cb(snapList(s))),
    listFiles: async (song) => snapList(await F.getDocs(C('songs', song, 'files'))),
    // Primero se suben todos los trozos y AL FINAL la ficha del archivo: así ningún teléfono lo
    // ve (ni lo precarga) hasta que está completo.
    async addFile(song, meta, base64) {
      const ref = F.doc(C('songs', song, 'files')); // id nuevo, todavía sin guardar
      const n = Math.ceil(base64.length / CHUNK);
      for (let i = 0; i < n; i++) await F.setDoc(D('songs', song, 'files', ref.id, 'chunks', String(i)), { data: base64.slice(i * CHUNK, (i + 1) * CHUNK) });
      await F.setDoc(ref, { ...meta, chunks: n, size: base64.length, at: Date.now() });
      return ref.id;
    },
    // Se comprueba que llegaron todos los trozos y el tamaño exacto; si no, es un error (y no se
    // guarda una copia rota en el teléfono).
    async getFile(song, id, f = {}) {
      const snap = await F.getDocs(C('songs', song, 'files', id, 'chunks'));
      const docs = snap.docs.sort((a, b) => Number(a.id) - Number(b.id));
      const data = docs.map((d) => d.data().data || '').join('');
      if (!docs.length || !data || (f.chunks && docs.length < f.chunks) || (f.size && data.length !== f.size)) {
        const e = new Error('El archivo está incompleto'); e.code = 'incompleto'; throw e;
      }
      return data;
    },
    async deleteFile(song, id) {
      const snap = await F.getDocs(C('songs', song, 'files', id, 'chunks'));
      await Promise.all(snap.docs.map((d) => F.deleteDoc(d.ref)));
      await F.deleteDoc(D('songs', song, 'files', id));
    },
  };
}

// ======================================================================================
// Estado y navegación
// ======================================================================================
let api = null;
let user = null; // { uid, email }
let me = null;   // { name, role }
let services = [];
let servicesLoaded = false;
let allMembers = {}; // id → ficha (para fotos y nombres)
let songs = [];
let viewSubs = [];
// Roles: moderador (acceso total), colaborador (hace sus listas y sugiere cantos) y
// participante (solo ve las listas y comenta). «pendiente» espera aprobación.
const ROLES = { moderador: 'Moderador', colaborador: 'Colaborador', participante: 'Participante', pendiente: 'Pendiente' };
const isMod = () => me && me.role === 'moderador';
// Un moderador puede ver la app como colaborador o participante (solo en este teléfono) y volver.
const VIEW_KEY = 'listas-ver-como';
let rawMe = null; // la ficha tal como viene de la nube (con el rol verdadero)
const viewAsRole = () => { try { return localStorage.getItem(VIEW_KEY) || ''; } catch { return ''; } };
const viewAs = (m) => {
  if (!m || m.role !== 'moderador') return m;
  const r = viewAsRole();
  return r === 'colaborador' || r === 'participante' ? { ...m, role: r, realRole: 'moderador' } : m;
};
const realMod = () => !!me && (me.realRole || me.role) === 'moderador';
function setViewAs(role) {
  try { if (role && role !== 'moderador') localStorage.setItem(VIEW_KEY, role); else localStorage.removeItem(VIEW_KEY); } catch { /* sin almacenamiento */ }
  me = viewAs(keepHidden(rawMe ? { ...rawMe, notifHidden: me && me.notifHidden, notifCleared: me && me.notifCleared } : me));
  toast(role && role !== 'moderador' ? 'Viendo la app como ' + ROLES[role].toLowerCase() : 'De vuelta como moderador');
  route();
}
function renderViewAsBar() {
  const r = me && me.realRole && me.role;
  let bar = $('viewAsBar');
  if (!r) { if (bar) bar.remove(); return; }
  if (!bar) { bar = Object.assign(document.createElement('div'), { id: 'viewAsBar' }); document.body.appendChild(bar); }
  bar.innerHTML = `<span>${ic('eye')} Como <b>${esc(ROLES[r].toLowerCase())}</b></span><button type="button" id="viewAsBack">Volver a moderador</button>`;
  $('viewAsBack').onclick = () => { haptic(); setViewAs('moderador'); };
}
// «Seguir editando / Seguir viendo»: la última lista que abriste, a un toque desde otras pantallas.
const LAST_KEY = 'listas-ultima';
const lastList = () => { try { return sessionStorage.getItem(LAST_KEY) || ''; } catch { return ''; } };
function resumeChip() {
  const d = lastList();
  if (!d || !user || !me || !isMember()) return '';
  if (location.hash.startsWith('#/s/' + d)) return '';
  const s = services.find((x) => x.date === d);
  if (!s) return '';
  const word = canEditList(s) ? 'editando' : 'viendo';
  return `<button class="resume-chip" data-go="#/s/${d}" aria-label="Seguir ${word} la lista del ${esc(niceDate(d))}"><i>‹</i><span>Seguir<b>${word}</b></span></button>`;
}
// «ALABANZA» del encabezado: las letras aparecen una a una (solo la primera vez) y cada tanto
// se funden y se vuelven a formar. El ciclo sigue el reloj, así no se reinicia al cambiar de pantalla.
let wordShown = false;
function brandWord() {
  const first = !wordShown;
  wordShown = true;
  const phase = Date.now() % 9000;
  return `<span class="al-word${first ? ' reveal' : ''}" style="--ph:-${phase}ms">${[...'ALABANZA'].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('')}</span>`;
}
const canCreate = () => me && (me.role === 'moderador' || me.role === 'colaborador');
const isMember = () => me && (me.role === 'moderador' || me.role === 'colaborador' || me.role === 'participante');
const songById = (id) => songs.find((s) => s.id === id);
// Foto de perfil (si la puso) o sus iniciales.
const face = (m) => (m && m.photo ? `<img src="${esc(m.photo)}" alt="">` : esc(initials(m && m.name)));
const initials = (n) => String(n || '?').replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';
const clearView = () => { viewSubs.forEach((u) => { try { u(); } catch { /* ya cerrado */ } }); viewSubs = []; };
const go = (hash) => { if (location.hash !== hash) location.hash = hash; else { tabNav = false; backNav = false; route(); } };
addEventListener('hashchange', () => { trackNav(); route(); });

// Cabecera: «‹» vuelve a la pantalla anterior (siempre a una pantalla concreta, no al historial
// del navegador). La navegación está en la barra de abajo.
// compact (dentro de una lista): la tarjeta sube y tapa el fondo; «ALABANZA» y el logo se van y
// la fecha sube a su lugar. Al salir, la cabecera baja de nuevo con su fondo y logo.
let heroWasCompact = false;
function hero({ title = '', back = '', tall = false, compact = false } = {}) {
  const chip = compact ? '' : resumeChip();
  const grow = !compact && heroWasCompact; // venimos de una lista: la cabecera baja
  const shrink = compact && !heroWasCompact; // entramos a una lista: la cabecera sube
  heroWasCompact = compact;
  const cls = 'hero' + (tall ? ' tall' : '') + (compact ? ' compact' : '') + (shrink ? ' shrink' : '') + (grow ? ' grow' : '');
  return `<div class="${cls}"><div class="hero-logo" aria-hidden="true"><div class="hl-art"><img class="s" src="medios-sol.png" alt=""><img class="a" src="medios-aguila.png" alt=""></div></div><div class="tools">` +
    (chip || (back ? `<button class="round" data-go="${back}" aria-label="Atrás">‹</button>` : '<span class="round ghost"></span>')) +
    (compact
      ? `<span class="brand-col"><span class="ctitle">${esc(title)}</span></span>`
      : `<span class="brand-col"><button class="pill-logo al" data-go="#/" aria-label="Alabanza · inicio">${brandWord()}</button>${!navigator.onLine && (location.hash.replace(/^#/, '') || '/') === '/' ? '<span class="off-tag">' + ic('wifiOff') + ' OFFLINE</span>' : ''}</span>`) +
    (user && me && isMember() ? `<button class="round bell${unread() ? ' has' : ''}" data-go="#/avisos" aria-label="Avisos">${bellInner()}</button>` : '<span class="round ghost"></span>') + '</div>' +
    (title && !compact ? `<h1>${esc(title)}</h1>` : '') + '</div>';
}

// ---- Avisos: cuando envían una lista, comentan tu lista, sugieren un canto o alguien pide entrar ----
let notifs = [];
let notifsReady = false;
const SEEN_KEY = 'listas-avisos-visto';
const seenAt = () => { try { return Number(localStorage.getItem(SEEN_KEY) || 0); } catch { return 0; } };
// Los avisos que cada quien borra se guardan en su ficha (notifCleared = «borrar todo» hasta esa
// hora; notifHidden = borrados uno por uno): así quedan borrados en todos sus teléfonos y no se
// le borran a los demás.
const notifHidden = (n) => !!me && ((me.notifCleared && n.at <= me.notifCleared) || (Array.isArray(me.notifHidden) && me.notifHidden.includes(n.id)));
const forMe = (n) => (n.to === user.uid || n.to === 'todos' || (n.to === 'moderadores' && isMod())) && (api.demo || n.from !== user.uid) && !notifHidden(n);
const myNotifs = () => (user ? notifs.filter(forMe) : []);
const unread = () => myNotifs().filter((n) => n.at > seenAt()).length;
const bellBadge = () => { const n = unread(); return n ? `<b>${n > 9 ? '9+' : n}</b>` : ''; };
const bellInner = () => `<span class="bi">${ic('bell')}</span>${bellBadge()}`;
// La campana se mece mientras haya avisos sin ver; con uno nuevo, suena fuerte y lanza una onda.
let bellLast = -1;
function updateBell(ring) {
  const n = unread();
  document.querySelectorAll('.bell').forEach((b) => {
    if (n !== bellLast || !b.querySelector('.bi')) b.innerHTML = bellInner();
    b.classList.toggle('has', n > 0);
    if (ring && !reducedMotion()) { b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); }
  });
  bellLast = n;
}
const NOTIF_IC = { lista: ic('list'), comentario: ic('message'), canto: ic('music'), equipo: ic('user') };
function notify(to, data) {
  return Promise.resolve(api.addNotification({ to, ...data, from: user.uid, fromName: (me && me.name) || '' })).catch(() => {});
}
function onNotifs(list) {
  const before = new Set(notifs.map((n) => n.id));
  notifs = list;
  const fresh = notifsReady ? list.filter((n) => !before.has(n.id) && forMe(n) && n.at > seenAt()) : [];
  notifsReady = true;
  if (location.hash === '#/avisos') { renderNotifs(); try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch { /* sin almacenamiento */ } }
  updateBell(fresh.length > 0);
  if (fresh.length) haptic([20, 60, 20]);
  fresh.slice(0, 3).forEach((n) => {
    toastIc(NOTIF_IC[n.kind] || ic('bell'), n.text);
    systemNotify(n);
  });
}
// ---- Ventana «Cambió la lista»: cuando otra persona cambia una lista ya enviada, aparece una
// ventana con la fecha, quién la cambió y un botón para verla. Los cambios llegan seguidos (varios
// cantos a la vez): se espera a que terminen y se muestra una sola. ----
const CHG_KEY = 'listas-cambios-visto';
let chgTimer = null;
let chgPending = new Map();
function checkListChanges(list) {
  if (!user) return;
  let seen = null;
  try { seen = JSON.parse(localStorage.getItem(CHG_KEY) || 'null'); } catch { /* sin almacenamiento */ }
  const first = !seen;
  seen = seen || {};
  for (const s of list) {
    if (!sent(s)) continue;
    const at = Math.max(s.changedAt || 0, s.sentAt || 0);
    if (!at) continue;
    if (first || seen[s.date] == null) { seen[s.date] = at; continue; }
    if (at <= seen[s.date]) continue;
    seen[s.date] = at;
    const by = (s.changedAt || 0) >= (s.sentAt || 0) ? s.changedBy : (s.sentBy || s.by);
    if (by && by !== user.uid) chgPending.set(s.date, { date: s.date, by });
  }
  try { localStorage.setItem(CHG_KEY, JSON.stringify(seen)); } catch { /* sin almacenamiento */ }
  if (!chgPending.size) return;
  clearTimeout(chgTimer);
  chgTimer = setTimeout(async () => {
    const all = [...chgPending.values()];
    chgPending = new Map();
    // Qué cambió exactamente en la lista principal (comparando con lo que este teléfono vio).
    const main = all[all.length - 1];
    let lines = [];
    try {
      const items = await itemsOnce(main.date);
      const s = services.find((x) => x.date === main.date) || {};
      const prev = seenItems(main.date) || (s.sentSnap ? { items: (s.sentSnap.items || []).map(({ _id, ...x }) => ({ ...x, id: _id })), svc: s.sentSnap.svc || {} } : null);
      if (prev) lines = diffList(prev.items, items, prev.svc, s);
      saveSeenItems(main.date, items, s);
    } catch { /* sin detalle: se avisa igual */ }
    showChangePopup(all, lines);
  }, 2500);
}
// ---- Lo que este teléfono vio de cada lista (para decir qué cambió) ----
const SEEN_ITEMS_KEY = 'listas-items-visto';
const ITEM_KEYS = ['songId', 'key', 'notes', 'youtube', 'refType', 'audioId', 'title', 'order'];
function seenItems(date) {
  try { return (JSON.parse(localStorage.getItem(SEEN_ITEMS_KEY) || '{}') || {})[date] || null; } catch { return null; }
}
function saveSeenItems(date, items, s) {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN_ITEMS_KEY) || '{}') || {};
    all[date] = {
      at: Date.now(),
      items: items.map((it) => Object.fromEntries([['id', it.id], ...ITEM_KEYS.filter((k) => it[k] != null && it[k] !== '').map((k) => [k, it[k]])])),
      svc: { title: s.title || '', note: s.note || '', leaderName: s.leaderName || '' },
    };
    // Solo las listas que no pasaron (no crece para siempre).
    for (const d of Object.keys(all)) if (d < today()) delete all[d];
    localStorage.setItem(SEEN_ITEMS_KEY, JSON.stringify(all));
  } catch { /* sin almacenamiento */ }
}
// Los cantos de una lista, una sola vez.
function itemsOnce(date) {
  return new Promise((res, rej) => {
    let off = null, done = false;
    const t = setTimeout(() => { if (!done) { done = true; if (off) off(); rej(new Error('tarde')); } }, 6000);
    off = api.watchItems(date, (l) => { if (done) return; done = true; clearTimeout(t); res(l); setTimeout(() => off && off(), 0); });
    if (done && off) off();
  });
}
// Compara dos versiones de una lista y dice qué cambió, en palabras.
function diffList(prev, cur, prevSvc = {}, curSvc = {}) {
  const title = (it) => (it.title || (songById(it.songId) || {}).title || 'un canto');
  const nth = (n) => `${n}.º`;
  const P = new Map(prev.map((x) => [x.id, x]));
  const C = new Map(cur.map((x) => [x.id, x]));
  const lines = [];
  cur.forEach((it, i) => { if (!P.has(it.id)) lines.push(`➕ Agregaron «${title(it)}» (${nth(i + 1)} canto)`); });
  prev.forEach((it) => { if (!C.has(it.id)) lines.push(`➖ Quitaron «${title(it)}»`); });
  cur.forEach((it, i) => {
    const old = P.get(it.id);
    if (!old) return;
    const what = [];
    if ((old.songId || '') !== (it.songId || '')) what.push(`cambiaron el canto (antes «${title(old)}»)`);
    if ((old.key || '') !== (it.key || '')) what.push(`tono ${old.key || '—'} → ${it.key || '—'}`);
    if ((old.notes || '') !== (it.notes || '')) what.push(it.notes ? `indicaciones: “${String(it.notes).slice(0, 60)}${String(it.notes).length > 60 ? '…' : ''}”` : 'quitaron las indicaciones');
    if ((old.youtube || '') !== (it.youtube || '')) what.push(it.youtube ? 'nuevo video de referencia' : 'quitaron el video de referencia');
    if ((old.audioId || '') !== (it.audioId || '')) what.push(it.audioId ? 'nuevo audio de referencia' : 'quitaron el audio');
    else if ((old.refType || 'youtube') !== (it.refType || 'youtube')) what.push(it.refType === 'audio' ? 'la referencia ahora es el audio' : 'la referencia ahora es el video');
    if (what.length) lines.push(`✏️ ${nth(i + 1)} canto «${title(it)}»: ${what.join(' · ')}`);
  });
  // Orden: los que siguen en la lista, ¿cambiaron de lugar?
  const before = prev.filter((x) => C.has(x.id)).map((x) => x.id);
  const after = cur.filter((x) => P.has(x.id)).map((x) => x.id);
  if (before.join() !== after.join()) {
    const moved = after.filter((id, k) => before[k] !== id).slice(0, 3).map((id) => `«${title(C.get(id))}» al ${nth(cur.findIndex((x) => x.id === id) + 1)} lugar`);
    lines.push(`↕️ Cambiaron el orden: ${moved.join(', ')}`);
  }
  if ((prevSvc.title || '') !== (curSvc.title || '') && curSvc.title) lines.push(`📝 Nuevo nombre: «${curSvc.title}»`);
  if ((prevSvc.leaderName || '') !== (curSvc.leaderName || '')) lines.push(`🎤 Ministra: ${curSvc.leaderName || 'nadie'}${prevSvc.leaderName ? ` (antes ${prevSvc.leaderName})` : ''}`);
  if ((prevSvc.note || '') !== (curSvc.note || '')) lines.push(curSvc.note ? `🗒 Nota de la lista: “${String(curSvc.note).slice(0, 60)}${String(curSvc.note).length > 60 ? '…' : ''}”` : '🗒 Quitaron la nota de la lista');
  return lines;
}
function showChangePopup(list, lines = []) {
  const old = $('chgModal');
  if (old) old.remove();
  const main = list[list.length - 1];
  const s = services.find((x) => x.date === main.date) || {};
  const who = (allMembers[main.by] && allMembers[main.by].name) || 'Alguien del equipo';
  const here = location.hash.startsWith('#/s/' + main.date);
  const shown = lines.slice(0, 6);
  const el = Object.assign(document.createElement('div'), { id: 'chgModal', className: 'chg-modal' });
  el.innerHTML = `<div class="chg-card" role="dialog" aria-modal="true" aria-labelledby="chgT">
      <div class="chg-ic">${ic('pencil')}</div>
      <h3 id="chgT">Cambió la lista</h3>
      <p><b>${esc(niceDate(main.date))}</b>${s.title ? ' · ' + esc(s.title) : ''}<br><span class="muted">La cambió ${esc(who)}${s.count != null ? ` · ${s.count} canto${s.count === 1 ? '' : 's'}` : ''}</span></p>
      ${shown.length ? `<ul class="chg-list">${shown.map((t, k) => `<li style="--i:${k}">${chgLine(t)}</li>`).join('')}${lines.length > shown.length ? `<li class="more" style="--i:${shown.length}">y ${lines.length - shown.length} cambio${lines.length - shown.length === 1 ? '' : 's'} más</li>` : ''}</ul>` : '<p class="small muted">Abre la lista para ver los cambios.</p>'}
      ${list.length > 1 ? `<p class="small muted">También cambiaron: ${list.slice(0, -1).map((x) => esc(niceDate(x.date))).join(', ')}</p>` : ''}
      <div class="chg-acts">${here ? '' : '<button class="btn" data-chgsee>Ver la lista</button>'}<button class="btn ghost" data-chgok>Entendido</button></div>
    </div>`;
  document.body.appendChild(el);
  haptic([15, 50, 15]);
  requestAnimationFrame(() => el.classList.add('open'));
  const close = () => { el.classList.remove('open'); el.classList.add('closing'); setTimeout(() => el.remove(), 320); };
  el.onclick = (e) => {
    if (e.target.closest('[data-chgsee]')) { close(); go('#/s/' + main.date); return; }
    if (e.target.closest('[data-chgok]') || e.target === el) close();
  };
}
// Avisos con la app cerrada: si el teléfono ya dio permiso, se registra (una vez por sesión).
let pushOk = null;
let pushErr = '';
async function setupPush(force) {
  if (!api || !api.enablePush || !('Notification' in window) || Notification.permission !== 'granted') return false;
  if (pushOk != null && !force) return pushOk;
  try {
    pushOk = await api.enablePush();
    pushErr = pushOk ? '' : 'Este navegador no permite avisos con la app cerrada.';
  } catch (e) { console.warn('push', e); pushOk = false; pushErr = (e && (e.code ? e.code + ': ' : '') + (e.message || e)) || 'error desconocido'; }
  return pushOk;
}
// Aviso del sistema (la barra de notificaciones del teléfono) mientras la app está abierta.
async function systemNotify(n) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body: n.text, icon: 'icon-192.png', tag: n.id, data: { link: n.link || '#/avisos' } };
  try {
    const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration();
    if (reg) { reg.showNotification('Listas de alabanza', opts); return; }
    new Notification('Listas de alabanza', opts);
  } catch { /* este navegador no deja mostrar avisos aquí */ }
}
function viewNotifs() {
  $('view').innerHTML = `${hero({ title: 'Avisos', back: '#/' })}<div class="sheetbody">
    <div id="ntPerm"></div><div id="ntList"></div></div>`;
  // Lo nuevo se resalta mientras estás aquí, pero el número de la 🔔 se borra al entrar.
  shownSeen = seenAt();
  renderNotifs();
  clearSystemNotifs(); // al ver los avisos, se quitan también de la barra del teléfono
  try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch { /* sin almacenamiento */ }
  updateBell();
  const perm = () => {
    const box = $('ntPerm');
    if (!box) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (!('Notification' in window)) {
      box.innerHTML = `<div class="hint" style="margin-bottom:12px">${ios && !standalone ? 'Para recibir avisos en el iPhone, primero <b>instala la app</b> (Compartir › «Agregar a inicio») y ábrela desde su ícono.' : 'Este navegador no muestra avisos del sistema; los verás aquí y en la campana.'}</div>`;
    } else if (Notification.permission === 'default') {
      box.innerHTML = '<button class="btn" id="ntAsk" style="margin-bottom:12px">' + ic('bell') + ' Activar avisos en este teléfono</button>';
      $('ntAsk').onclick = async () => {
        await Notification.requestPermission();
        if (Notification.permission === 'granted') { await setupPush(true); toast('✓ Avisos activados'); }
        perm();
      };
    } else if (Notification.permission === 'denied') {
      box.innerHTML = '<div class="hint" style="margin-bottom:12px">Los avisos están bloqueados para esta app. Actívalos en los ajustes del navegador.</div>';
    } else if (!api.enablePush || !VAPID_KEY) {
      box.innerHTML = '';
    } else {
      // Permiso dado: se registra el teléfono y se muestra si quedó listo (o por qué no).
      box.innerHTML = '<div class="push-st">' + ic('hourglass') + ' Activando los avisos con la app cerrada…</div>';
      setupPush(true).then((ok) => {
        if (!$('ntPerm')) return;
        $('ntPerm').innerHTML = ok
          ? '<div class="push-st ok">' + ic('check') + ' Este teléfono recibe avisos aunque la app esté cerrada</div>'
          : `<div class="push-st bad"><b>No se pudieron activar los avisos con la app cerrada.</b><br>${ios && !standalone ? 'En iPhone: instala la app (Compartir › «Agregar a inicio») y ábrela desde su ícono.' : esc(pushErr || 'Error desconocido')}<button class="btn ghost" id="ntRetry" style="margin-top:8px">Intentar otra vez</button></div>`;
        if ($('ntRetry')) $('ntRetry').onclick = () => perm();
      });
    }
  };
  perm();
  // Al salir de la pantalla, todo lo que se vio queda como leído.
  viewSubs.push(() => { try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch { /* sin almacenamiento */ } updateBell(); });
}
let shownSeen = 0;
function renderNotifs() {
  const box = $('ntList');
  if (!box) return;
  const seen = shownSeen;
  const list = myNotifs();
  box.innerHTML = (list.length ? `<div class="sec" style="margin-top:0"><h3>${list.length} aviso${list.length === 1 ? '' : 's'}</h3><button class="link" id="ntClear">${ic('trash')} Borrar todo</button></div>` : '')
    + list.map((n) => `<div class="notif${n.at > seen ? ' new' : ''}" role="button" tabindex="0" data-go="${esc(n.link || '#/avisos')}" data-nid="${esc(n.id)}"><span class="ic">${NOTIF_IC[n.kind] || ic('bell')}</span><span class="t"><b>${esc(n.text)}</b><small>${new Date(n.at).toLocaleString('es', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span><button class="nt-del" data-delnotif="${esc(n.id)}" aria-label="Borrar este aviso">${ic('x')}</button></div>`).join('')
    || `<div class="empty">Sin avisos.<br>${isMod() ? 'Aquí te llegará cuando alguien envíe su lista.' : 'Aquí verás cuando comenten tu lista.'}</div>`;
}
// Borrar avisos: el ✕ de cada uno (se va deslizando) o «Borrar todo».
async function hideNotifs(patch) {
  me = { ...me, ...patch }; // al instante en pantalla; la nube lo confirma después
  pendingHide = { ...pendingHide, ...patch };
  renderNotifs();
  updateBell();
  clearSystemNotifs();
  try { await api.updateMember(user.uid, patch); } catch (err) {
    toast(err && err.code === 'permission-denied' ? 'La nube no dejó guardar: vuelve a pegar las reglas en Firebase' : 'No se pudo guardar: revisa la conexión');
  }
}
// Mientras la nube confirma, la ficha que llega no debe «devolver» los avisos borrados.
let pendingHide = {};
function keepHidden(m) {
  if (!m || !Object.keys(pendingHide).length) return m;
  const done = (!pendingHide.notifCleared || m.notifCleared >= pendingHide.notifCleared)
    && (!pendingHide.notifHidden || pendingHide.notifHidden.every((id) => (m.notifHidden || []).includes(id)));
  if (done) { pendingHide = {}; return m; }
  return { ...m, notifCleared: Math.max(m.notifCleared || 0, pendingHide.notifCleared || 0), notifHidden: [...new Set([...(m.notifHidden || []), ...(pendingHide.notifHidden || [])])] };
}
// Quita también los avisos que quedaron en la barra de notificaciones del teléfono.
async function clearSystemNotifs(tag) {
  try {
    const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    (await reg.getNotifications(tag ? { tag } : {})).forEach((n) => n.close());
  } catch { /* este navegador no lo permite */ }
}
// Al borrar un comentario: su aviso se quita (para todos si se puede; si no, al menos para ti).
function removeNotifFor(cid) {
  if (!cid) return;
  for (const n of notifs.filter((x) => x.cid === cid)) {
    Promise.resolve(api.deleteNotification(n.id)).catch(() => {});
    clearSystemNotifs(n.id);
  }
  notifs = notifs.filter((x) => x.cid !== cid);
  renderNotifs();
  updateBell();
}
document.addEventListener('click', async (e) => {
  const del = e.target.closest('[data-delnotif]');
  if (del) {
    e.stopPropagation();
    const row = del.closest('.notif');
    if (row) { row.classList.add('leaving'); await wait(220); }
    const hidden = (Array.isArray(me.notifHidden) ? me.notifHidden : []).filter((id) => notifs.some((n) => n.id === id));
    hideNotifs({ notifHidden: [...hidden, del.dataset.delnotif].slice(-200) });
    haptic(8);
    return;
  }
  if (e.target.closest('#ntClear')) {
    e.stopPropagation();
    if (!confirm('¿Borrar todos los avisos? (Solo se borran para ti.)')) return;
    document.querySelectorAll('#ntList .notif').forEach((r, i) => { r.style.transitionDelay = `${i * 30}ms`; r.classList.add('leaving'); });
    await wait(260);
    // Hasta el aviso más nuevo que se ve (no la hora de este teléfono: otro teléfono con la hora
    // adelantada dejaba avisos sin borrar).
    const newest = Math.max(Date.now(), ...myNotifs().map((n) => n.at || 0));
    hideNotifs({ notifCleared: newest + 1, notifHidden: [] });
    toast('Avisos borrados');
  }
}, true);
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (!g) return;
  if (g.matches('.hero .round[data-go]')) backNav = true;
  closeSheet();
  go(g.dataset.go);
});

// ---- Barra de abajo: Nueva lista, Cantos, Equipo y Más ----
function renderTabbar() {
  const show = !!(user && me && isMember());
  $('tabbar').hidden = !show;
  if (!show) return;
  const h = location.hash.replace(/^#/, '') || '/';
  // Primera pestaña: Inicio (las fechas; desde ahí se crea o se continúa la lista).
  const on = h === '/' || h === '/nueva' || h.startsWith('/s/') ? 'inicio' : h === '/cantos' ? 'cantos' : h === '/equipo' ? 'equipo' : h === '/aprende' ? 'aprende' : '';
  const btns = [...$('tabbar').querySelectorAll('[data-tab]')];
  btns.forEach((b) => b.classList.toggle('on', b.dataset.tab === on));
  // La píldora clara se desliza hasta la opción abierta (en Mi cuenta no se marca ninguna).
  const i = btns.findIndex((b) => b.dataset.tab === on);
  const inner = $('tabbar').querySelector('.in');
  inner.classList.toggle('has-on', i >= 0);
  if (i >= 0) inner.style.setProperty('--ti', i);
}
// La lista que estoy armando (la más próxima que aún no envío).
const myDraft = () => (user && canCreate() ? services.find((s) => s.by === user.uid && !sent(s) && s.date >= today()) : null);
$('tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  closeSheet();
  haptic(6);
  const ic = b.querySelector('svg');
  ic.classList.remove('bounce'); void b.offsetWidth; ic.classList.add('bounce');
  tabNav = true;
  if (b.dataset.tab === 'inicio') go('#/');
  if (b.dataset.tab === 'cantos') go('#/cantos');
  if (b.dataset.tab === 'equipo') go('#/equipo');
  if (b.dataset.tab === 'aprende') go('#/aprende');
});
// («Más» con el tema oscuro se quitó: el tema está en Mi cuenta.)

// ---- Tema claro / oscuro ----
const theme = () => { try { return localStorage.getItem('listas-tema') || 'auto'; } catch { return 'auto'; } };
const isDark = () => document.documentElement.dataset.theme === 'dark';
function applyTheme() {
  const t = theme();
  const dark = t === 'oscuro' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').setAttribute('content', dark ? '#060a16' : '#0b2a6b');
}
// Cambio de tema con animación: un círculo que se abre desde el botón tocado.
function setTheme(t, ev) {
  try { localStorage.setItem('listas-tema', t); } catch { /* sin almacenamiento */ }
  const root = document.documentElement;
  if (ev && ev.clientX != null) { root.style.setProperty('--tx', ev.clientX + 'px'); root.style.setProperty('--ty', ev.clientY + 'px'); }
  const wasDark = isDark();
  const willDark = t === 'oscuro' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (wasDark === willDark) { applyTheme(); return; }
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) { document.startViewTransition(applyTheme); return; }
  root.classList.add('theming');
  applyTheme();
  setTimeout(() => root.classList.remove('theming'), 1000);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
applyTheme();

// ---- Modo ligero: para teléfonos con menos fuerza. Sin difuminados de cristal ni animaciones
// que se repiten, y transiciones más cortas. Se activa solo si la app va lenta (se mide al abrir)
// o a mano en Mi cuenta. ----
const LITE_KEY = 'listas-ligero'; // '1' activado, '0' desactivado, 'auto1' detectado, sin valor: medir
const liteSetting = () => { try { return localStorage.getItem(LITE_KEY) || ''; } catch { return ''; } };
const isLite = () => document.documentElement.classList.contains('lite');
function applyLite() {
  const v = liteSetting();
  const weak = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.connection && navigator.connection.saveData);
  document.documentElement.classList.toggle('lite', v === '1' || v === 'auto1' || (v === '' && !!weak));
}
applyLite();
// Mide los primeros segundos (mientras se ve la bienvenida y la primera pantalla): si muchos
// cuadros tardan, pasa a modo ligero y lo recuerda.
(function measureLite() {
  if (liteSetting() !== '' || isLite()) return;
  let n = 0, slow = 0, last = 0;
  const t0 = performance.now();
  const step = (t) => {
    if (document.hidden) return; // en segundo plano no cuenta
    if (last) { n++; if (t - last > 34) slow++; }
    last = t;
    if (t - t0 < 3500) { requestAnimationFrame(step); return; }
    if (n > 30 && slow / n > 0.3) {
      try { localStorage.setItem(LITE_KEY, 'auto1'); } catch { /* sin almacenamiento */ }
      applyLite();
    }
  };
  requestAnimationFrame(step);
})();

// ---- Entrada a la app en cascada ----
// La primera pantalla (al abrir con sesión, o justo después de entrar) aparece por partes, de
// arriba abajo y suave: la cabecera, la hoja, cada bloque y al final la barra de abajo.
let enterPending = true;  // falta la entrada en cascada (al abrir la app o al volver a entrar)
let enterOnSplash = false; // se hará cuando la bienvenida empiece a irse
function cascadeIn() {
  if (reducedMotion()) return;
  const v = $('view');
  const parts = [];
  const hero = v.querySelector(':scope > .hero');
  if (hero) parts.push(hero);
  const body = v.querySelector(':scope > .sheetbody');
  if (body) parts.push(body, ...[...body.children].slice(0, 12));
  if (!parts.length) parts.push(...[...v.children].slice(0, 12));
  parts.forEach((el, i) => { el.style.setProperty('--ci', i); el.classList.add('cas'); });
  const bar = $('tabbar');
  if (!bar.hidden) bar.classList.add('cas-bar');
  clearTimeout(cascadeIn.t);
  cascadeIn.t = setTimeout(() => { parts.forEach((el) => el.classList.remove('cas')); bar.classList.remove('cas-bar'); }, 1900);
}
function route() {
  // Recién entró (desde la pantalla de entrar): el login se desvanece y luego entra la app.
  if (user && $('lgWrap') && !route.leaving && !$('lgWrap').classList.contains('lg-out') && !reducedMotion()) {
    route.leaving = true;
    $('lgWrap').classList.add('lg-out');
    setTimeout(() => { route.leaving = false; route(); }, 480);
    return;
  }
  if (route.leaving) return; // mientras se desvanece el login, nada más se dibuja
  if (!user) enterPending = true;
  clearView();
  closeSheet();
  closeChartReader(true);
  $('view').onclick = null;
  $('view').onchange = null;
  $('view').onkeydown = null;
  renderTabbar();
  renderViewAsBar();
  scrollTo(0, 0);
  renderRoute();
  // La app abrió de verdad (la pantalla de rescate ya no hace falta).
  if (!user || (me && (!isMember() || servicesLoaded))) window.__appOk = true;
  animateView();
  // Primera pantalla de la app: entra en cascada. Si todavía se ve la bienvenida, la cascada
  // empieza justo cuando la bienvenida se desvanece (así no se pierde debajo de ella).
  if (enterPending && user && me && isMember()) {
    enterPending = false;
    const sp = $('splash');
    if (sp && !sp.classList.contains('out')) {
      enterOnSplash = true;
      // Mientras tanto la pantalla queda lista pero invisible (no se ve cortada por detrás).
      $('view').classList.add('cas-wait');
      $('tabbar').classList.add('cas-wait');
    } else cascadeIn();
  }
  // La bienvenida se va cuando ya hay algo que mostrar (en Inicio, cuando llegaron las listas).
  if (!user || !me || !isMember() || servicesLoaded) hideSplash();
}
function renderRoute() {
  if (!user) return viewLogin();
  if (!me) return viewName();
  if (!isMember()) return viewPending();
  const h = location.hash.replace(/^#/, '') || '/';
  const pk = /^\/s\/(\d{4}-\d{2}-\d{2})\/cantos$/.exec(h);
  if (pk) return viewPicker(pk[1]);
  const m = /^\/s\/(\d{4}-\d{2}-\d{2})(?:\/(\w+))?$/.exec(h);
  if (m) return viewService(m[1], m[2]);
  if (h === '/nueva') return canCreate() ? viewNew() : viewHome();
  if (h === '/avisos') return viewNotifs();
  if (h === '/cantos') return viewSongs();
  if (h === '/equipo') return viewTeam();
  if (h === '/cuenta') return viewAccount();
  if (h === '/aprende') return viewLearn();
  return viewHome();
}
// Quién puede cambiar la lista de una fecha: el moderador, o quien la creó mientras no esté cerrada.
const canEditList = (s) => isMod() || (!!s && canCreate() && s.by === user.uid);

// ======================================================================================
// Hojas (paneles que suben desde abajo)
// ======================================================================================
let sheetSubs = [];
let sheetToken = 0;
const runSheetSubs = () => { sheetSubs.forEach((f) => { try { f(); } catch { /* ya cerrado */ } }); sheetSubs = []; };
function openSheet(html, onReady) {
  sheetToken++;
  runSheetSubs();
  const bg = $('sheetBg'), sh = $('sheet');
  bg.classList.remove('closing');
  sh.style.transform = ''; sh.style.transition = ''; bg.style.opacity = '';
  sh.className = 'sheet';
  sh.innerHTML = '<div class="grab"></div>' + html;
  sh.scrollTop = 0;
  document.documentElement.classList.add('hoja');
  bg.classList.add('open');
  if (onReady) onReady(sh);
}
// Se cierra deslizándose hacia abajo (o al instante, si se pide).
function closeSheet(instant) {
  const bg = $('sheetBg'), sh = $('sheet');
  runSheetSubs();
  if (!bg.classList.contains('open')) return;
  const tk = ++sheetToken;
  const done = () => { if (tk !== sheetToken) return; document.documentElement.classList.remove('hoja'); bg.classList.remove('open', 'closing'); sh.innerHTML = ''; sh.style.transform = ''; sh.style.transition = ''; bg.style.opacity = ''; };
  if (instant === true || reducedMotion()) { done(); return; }
  bg.classList.add('closing');
  setTimeout(done, 280);
}
$('sheetBg').addEventListener('click', (e) => { if (e.target === $('sheetBg')) closeSheet(); });
// En el iPhone, deslizar sobre una parte de la hoja que no se desplaza movía la pantalla de atrás.
// Solo se deja desplazar lo que de verdad puede moverse en esa dirección (la lista, el cuadro de texto).
(function sinMoverAtras() {
  const bg = $('sheetBg');
  let y0 = 0;
  const puede = (el, dy) => {
    for (; el && el !== bg; el = el.parentElement) {
      const o = getComputedStyle(el).overflowY;
      if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
        if (dy > 0 && el.scrollTop > 0) return true; // hacia arriba, y aún hay arriba
        if (dy < 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true; // hacia abajo
        if (dy === 0) return true;
      }
    }
    return false;
  };
  bg.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  bg.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 1 || !e.cancelable) return;
    if (!puede(e.target, e.touches[0].clientY - y0)) e.preventDefault();
  }, { passive: false });
}());

// ======================================================================================
// Movimiento: carga, transiciones, gestos y microinteracciones
// ======================================================================================
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const haptic = (ms = 8) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* sin vibración */ } };
// Botón «cargando»: muestra un círculo girando mientras termina la tarea.
function busy(btn, promise) {
  if (btn) { btn.classList.add('loading'); btn.disabled = true; }
  return Promise.resolve(promise).finally(() => { if (btn) { btn.classList.remove('loading'); btn.disabled = false; } });
}
// Sacudida (por ejemplo, contraseña incorrecta o campo vacío).
function shake(el) {
  if (!el) return;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  haptic(30);
}
// Onda al tocar los botones principales.
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.btn, .get, .send button, .date-row, .notif, .ticket .bottom button, .pick, .member.tap');
  if (!b || b.disabled || reducedMotion()) return;
  const r = b.getBoundingClientRect();
  const d = Math.max(r.width, r.height) * 2;
  const s = document.createElement('span');
  s.className = 'ripple';
  s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  b.appendChild(s);
  setTimeout(() => s.remove(), 650);
}, { passive: true });

// Pestañas (Automático/Claro/Oscuro, Agregados/Sugeridos…): una píldora que se desliza a la elegida.
function placeTabs(tabs, animate = true) {
  let ind = tabs.querySelector(':scope > .ind');
  if (!ind) { ind = document.createElement('i'); ind.className = 'ind'; tabs.prepend(ind); tabs.classList.add('has-ind'); animate = false; }
  const on = tabs.querySelector(':scope > button.on');
  if (!on) { ind.style.opacity = '0'; return; }
  ind.style.transition = animate ? '' : 'none';
  ind.style.opacity = '1';
  ind.style.width = on.offsetWidth + 'px';
  ind.style.transform = `translateX(${on.offsetLeft - 4}px)`;
  if (!animate) { void ind.offsetWidth; ind.style.transition = ''; }
}
new MutationObserver((muts) => {
  const seen = new Set();
  muts.forEach((m) => {
    const el = m.target.nodeType === 1 ? m.target : null;
    if (!el) return;
    if (m.type === 'attributes') { const t = el.parentElement && el.parentElement.closest('.tabs'); if (t) seen.add(t); return; }
    el.querySelectorAll('.tabs').forEach((t) => seen.add(t));
    if (el.classList.contains('tabs')) seen.add(el);
  });
  seen.forEach((t) => requestAnimationFrame(() => placeTabs(t)));
}).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
addEventListener('resize', () => document.querySelectorAll('.tabs.has-ind').forEach((t) => placeTabs(t, false)));

// ---- Transiciones de navegación ----
// Adelante: la pantalla entra desde la derecha; atrás: desde la izquierda; pestañas: sube suave.
let navStack = [location.hash || '#/'];
let pendingNav = null;
let tabNav = false;
function trackNav() {
  const h = location.hash || '#/';
  if (tabNav) { pendingNav = 'tab'; navStack = [h]; tabNav = false; return; }
  if (navStack.length > 1 && navStack[navStack.length - 2] === h) { navStack.pop(); pendingNav = 'back'; }
  else if (backNav) { pendingNav = 'back'; navStack.pop(); navStack[navStack.length - 1] = h; }
  else { navStack.push(h); if (navStack.length > 30) navStack.shift(); pendingNav = 'fwd'; }
  backNav = false;
}
let backNav = false;
function animateView() {
  const v = $('view');
  const kind = pendingNav;
  pendingNav = null;
  v.classList.remove('nav-fwd', 'nav-back', 'nav-tab');
  if (!kind || reducedMotion()) return;
  void v.offsetWidth;
  v.classList.add('nav-' + kind);
  clearTimeout(animateView.t);
  animateView.t = setTimeout(() => v.classList.remove('nav-' + kind), 900);
}

// ---- Gesto: deslizar desde el borde izquierdo para volver ----
(function edgeSwipe() {
  let sx = 0, sy = 0, dx = 0, on = false, decided = false, target = '', t0 = 0;
  const parts = () => [...$('view').children];
  const hint = document.createElement('div');
  hint.className = 'edge-hint';
  hint.textContent = '‹';
  document.body.appendChild(hint);
  addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || $('sheetBg').classList.contains('open')) return;
    const t = e.touches[0];
    if (t.clientX > 28) return;
    const back = $('view').querySelector('.hero .tools .round[data-go]');
    if (!back) return;
    target = back.dataset.go; sx = t.clientX; sy = t.clientY; dx = 0; on = true; decided = false; t0 = Date.now();
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!on) return;
    const t = e.touches[0];
    dx = Math.max(0, t.clientX - sx);
    if (!decided) {
      if (Math.abs(t.clientY - sy) > 14 && Math.abs(t.clientY - sy) > dx) { on = false; return; }
      if (dx < 8) return;
      decided = true;
    }
    e.preventDefault();
    const k = Math.min(1, dx / innerWidth);
    parts().forEach((p) => { p.style.transition = 'none'; p.style.transform = `translateX(${dx}px)`; });
    $('view').style.setProperty('--edge', k);
    hint.style.opacity = Math.min(1, dx / 90);
    hint.style.transform = `translate(${Math.min(dx, 90) - 50}px, -50%) scale(${0.6 + Math.min(1, dx / 120) * 0.4})`;
  }, { passive: false });
  addEventListener('touchend', () => {
    if (!on) return;
    on = false;
    const fast = dx > 40 && dx / Math.max(1, Date.now() - t0) > 0.5;
    const ok = decided && (dx > innerWidth * 0.33 || fast);
    hint.style.opacity = 0; hint.style.transform = '';
    parts().forEach((p) => { p.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1)'; p.style.transform = ok ? `translateX(${innerWidth}px)` : ''; });
    if (ok) { haptic(); setTimeout(() => { backNav = true; go(target); }, 200); }
    else setTimeout(() => parts().forEach((p) => { p.style.transition = ''; }), 300);
  });
}());

// ---- Gesto: arrastrar una hoja hacia abajo para cerrarla ----
(function sheetDrag() {
  const sh = $('sheet'), bg = $('sheetBg');
  let sy = 0, dy = 0, on = false, t0 = 0, dragging = false;
  sh.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const fromGrab = e.target.closest('.grab');
    // Dentro de una parte que se desplaza sola (la lista de «Pegar lista») el dedo es para desplazar,
    // nunca para cerrar: se cierra desde la barrita o el título.
    if (!fromGrab && e.target.closest('.sheet-scroll')) return;
    if (!fromGrab && sh.scrollTop > 0) return;
    if (e.target.closest('input, textarea, select, .keys, .chart, .video')) return;
    sy = e.touches[0].clientY; dy = 0; on = true; dragging = false; t0 = Date.now();
  }, { passive: true });
  sh.addEventListener('touchmove', (e) => {
    if (!on) return;
    dy = e.touches[0].clientY - sy;
    if (dy <= 0 && !dragging) { on = false; return; }
    dragging = true;
    e.preventDefault();
    const d = Math.max(0, dy);
    sh.style.transition = 'none';
    sh.style.transform = `translateY(${d}px)`;
    bg.style.opacity = String(Math.max(0.3, 1 - d / 500));
  }, { passive: false });
  sh.addEventListener('touchend', () => {
    if (!on) return;
    on = false;
    if (!dragging) return;
    const fast = dy > 30 && dy / Math.max(1, Date.now() - t0) > 0.6;
    sh.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1)';
    bg.style.transition = 'opacity .28s';
    if (dy > 120 || fast) {
      sh.style.transform = 'translateY(105%)'; bg.style.opacity = '0';
      haptic();
      setTimeout(() => { closeSheet(true); bg.style.transition = ''; }, 260);
    } else { sh.style.transform = ''; bg.style.opacity = ''; setTimeout(() => { bg.style.transition = ''; }, 300); }
  });
}());

// ---- Gesto: deslizar hacia abajo (arriba de todo) para actualizar ----
// Pide a la nube lo último de todo (listas, cantos, avisos) y busca si hay versión nueva de la app.
// No vuelve a dibujar la pantalla: lo que estés escribiendo (notas, comentarios, un canto) se queda.
(function pullToRefresh() {
  const ind = document.createElement('div');
  ind.className = 'ptr';
  ind.innerHTML = '<i>↓</i>';
  document.body.appendChild(ind);
  let sy = 0, sx = 0, dy = 0, on = false, pulling = false, busyRefresh = false;
  const LIMIT = 70;
  addEventListener('touchstart', (e) => {
    if (busyRefresh || e.touches.length !== 1 || scrollY > 2 || $('sheetBg').classList.contains('open')) return;
    if (e.target.closest('input, textarea, select, .hscroll, .tabbar, .keys, iframe, .video')) return;
    sy = e.touches[0].clientY; sx = e.touches[0].clientX; dy = 0; on = true; pulling = false;
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!on) return;
    const t = e.touches[0];
    dy = t.clientY - sy;
    if (!pulling) {
      if (dy < 6 || Math.abs(t.clientX - sx) > Math.abs(dy)) { if (dy < 0 || Math.abs(t.clientX - sx) > 12) on = false; return; }
      if (scrollY > 2) { on = false; return; }
      pulling = true;
    }
    e.preventDefault();
    const d = Math.min(110, dy * 0.5);
    ind.style.transition = 'none';
    ind.style.opacity = String(Math.min(1, d / 40));
    ind.style.transform = `translate(-50%, ${d}px) rotate(${Math.min(180, (d / LIMIT) * 180)}deg)`;
    ind.classList.toggle('ready', d >= LIMIT);
  }, { passive: false });
  addEventListener('touchend', async () => {
    if (!on) return;
    on = false;
    if (!pulling) return;
    const go = Math.min(110, dy * 0.5) >= LIMIT;
    ind.style.transition = '';
    if (!go) { ind.style.opacity = '0'; ind.style.transform = 'translate(-50%, 0)'; ind.classList.remove('ready'); return; }
    busyRefresh = true;
    haptic(12);
    ind.classList.add('spin');
    ind.style.transform = 'translate(-50%, 56px)';
    const t0 = Date.now();
    try {
      await Promise.all([
        api && api.refresh ? api.refresh() : null,
        navigator.serviceWorker && navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {}),
      ]);
      await wait(Math.max(0, 600 - (Date.now() - t0))); // que se alcance a ver que actualizó
      toast('✓ Actualizado');
    } catch { toast('Sin conexión: se muestra lo último guardado'); }
    ind.classList.remove('spin', 'ready');
    ind.style.opacity = '0';
    ind.style.transform = 'translate(-50%, 0)';
    busyRefresh = false;
  });
}());

// ---- Celebración: palomita que se dibuja y confeti (al enviar una lista o crear un usuario) ----
function celebrate(text) {
  haptic([12, 40, 18]);
  if (reducedMotion()) { toast('✓ ' + text); return; }
  const el = document.createElement('div');
  el.className = 'celebrate';
  const colors = ['#36d1e6', '#1f6fd1', '#17b26a', '#f0b400', '#7a5cff', '#ffffff'];
  const bits = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2, r = 90 + Math.random() * 60;
    return `<i style="--x:${Math.cos(a) * r}px;--y:${Math.sin(a) * r}px;--c:${colors[i % colors.length]};--d:${Math.random() * 0.12}s"></i>`;
  }).join('');
  el.innerHTML = `<div class="cel-in"><div class="cel-burst">${bits}</div><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34"/><path d="M24 41l11 11 22-24"/></svg><b>${esc(text)}</b></div>`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 1250);
  setTimeout(() => el.remove(), 1700);
}

// ---- Pantalla de bienvenida (splash) ----
const splashT0 = Date.now();
function hideSplash() {
  const sp = $('splash');
  if (!sp || sp.classList.contains('out')) return;
  const left = Math.max(0, 600 - (Date.now() - splashT0));
  setTimeout(() => {
    sp.classList.add('out');
    // La app entra en cascada mientras la bienvenida se desvanece.
    if (enterOnSplash) {
      enterOnSplash = false;
      $('view').classList.remove('cas-wait');
      $('tabbar').classList.remove('cas-wait');
      cascadeIn();
    }
    setTimeout(() => sp.remove(), 700);
  }, left);
}
// Si la red tarda, la bienvenida (con su animación) se queda hasta que haya algo que mostrar:
// antes se quitaba a los 7 s y quedaba la pantalla vacía en negro o blanco. A los 7 s avisa que
// está tardando; el rescate (index.html) ofrece reparar a los 10 s si nada abrió.
setTimeout(function waitView() {
  const sp = $('splash');
  if (!sp || sp.classList.contains('out')) return;
  if ($('view') && $('view').children.length) { hideSplash(); return; }
  sp.classList.add('slow');
  setTimeout(waitView, 1000);
}, 7000);

// ======================================================================================
// Entrar
// ======================================================================================
// Pantalla de entrar: sigue a la bienvenida (mismo fondo y mismo logo del sol y el águila), con una
// tarjeta de vidrio abajo. Recuerda el último correo usado en este teléfono.
const LAST_EMAIL_KEY = 'listas-ultimo-correo';
const LG_ICONS = {
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.6A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.2 3.9M6.2 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.1-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/></svg>',
};
const LOGIN_MODE_KEY = 'listas-modo-entrar';

// ======================================================================================
// Participantes: sin cuenta. En la pantalla de entrar, «Participante» amplía la tarjeta y ahí
// mismo se ve la lista: cada canto con su chart, letra, indicaciones, referencia y comentarios.
// ======================================================================================
let guestOff = [];
let guestError = false;
function guestWatch() {
  if (guestOff.length) return;
  guestError = false;
  const tell = () => serviceListeners.forEach((f) => { try { f(); } catch (e) { console.warn(e); } });
  guestOff.push(api.watchServices((list) => { services = list; servicesLoaded = true; tell(); }, () => { servicesLoaded = true; guestError = true; tell(); }));
  guestOff.push(api.watchSongs((list) => { songs = list; songListeners.forEach((f) => f()); }, () => {}));
}
function stopGuest() {
  guestOff.forEach((f) => { try { f(); } catch { /* ya cerrado */ } });
  guestOff = [];
  if (!user) { services = []; songs = []; servicesLoaded = false; }
}
// Abre y cierra un bloque deslizándolo (la altura crece o se encoge con suavidad).
// Sutil: la altura crece pareja (sin rebote) y el contenido aparece con un fundido que va un poco
// detrás, así no se ve «aparecer de golpe».
function gpSlide(el, open, done) {
  if (reducedMotion() || !el.animate) { if (done) done(); return; }
  const h = el.scrollHeight;
  el.style.overflow = 'hidden';
  const ms = open ? 460 : 340;
  const ease = open ? 'cubic-bezier(.33,.0,.2,1)' : 'cubic-bezier(.4,0,.6,1)';
  const a = el.animate(open ? [{ height: '0px' }, { height: h + 'px' }] : [{ height: h + 'px' }, { height: '0px' }], { duration: ms, easing: ease });
  el.animate(open ? [{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], { duration: ms, easing: 'linear' });
  let ended = false;
  const end = () => { if (ended) return; ended = true; el.style.overflow = ''; a.cancel(); if (done) done(); };
  a.onfinish = end;
  setTimeout(end, ms + 250);
}
function guestPanelIn(form) {
  let on = false;
  let date = '';
  let items = null;
  let sel = null;
  let itemsOff = null;
  let commentsOff = null;
  let comments = [];
  const subs = [];
  // Solo las listas enviadas de hoy en adelante (nunca las que ya pasaron). Sin internet, solo las
  // que se descargaron en este teléfono.
  const visible = () => services.filter((s) => sent(s) && s.date >= today() && (navigator.onLine || offPack(s.date)));
  const pickDefault = () => (visible()[0] || {}).date || '';
  const itemSong = (it) => (it.songId && songById(it.songId)) || {};
  const val = (it, k) => it[k] || itemSong(it)[k] || '';
  const refTypeOf = (it) => it.refType || (it.audioId ? 'audio' : 'youtube');

  function renderDates() {
    const box = $('gpDates');
    if (!box) return;
    if (!servicesLoaded) { box.innerHTML = '<span class="gp-date skel"></span>'.repeat(3); return; }
    if (guestError) { box.innerHTML = ''; return; }
    const list = visible();
    box.innerHTML = list.map((s) => {
      const d = parseKey(s.date);
      return `<button type="button" class="gp-date${s.date === date ? ' on' : ''}" data-gpdate="${s.date}"><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small><i>${DAYS[d.getDay()].slice(0, 3)}</i></button>`;
    }).join('');
  }
  function renderSvc() {
    const box = $('gpSvc');
    if (!box) return;
    if (guestError) { box.innerHTML = '<div class="gp-empty">Por ahora no se pueden ver las listas sin cuenta.<br>Pídele a un moderador que lo active.</div>'; return; }
    if (servicesLoaded && !date) {
      box.innerHTML = `<div class="gp-empty">${navigator.onLine ? 'Todavía no hay listas enviadas para hoy ni para las próximas fechas.' : 'Sin internet y sin listas descargadas.<br>Con internet, abre una lista y toca «Descargar».'}</div>`;
      return;
    }
    const s = services.find((x) => x.date === date);
    if (!s) { box.innerHTML = ''; return; }
    // «Descargar»: la lista completa queda en el teléfono (charts, PDF, audios, letra y comentarios)
    // para verla sin internet. Se borra sola cuando pasa la fecha.
    const job = offJobs.get(date);
    const got = !!offPack(date);
    const dl = `<button type="button" class="gp-dl${got ? ' on' : ''}${job ? ' busy' : ''}" data-gpdl aria-label="${got ? 'Descargada: tocar para quitarla' : 'Descargar para ver sin internet'}">${got ? ic('check') : ic('download')}<span>${job ? (job.total ? Math.round((job.done / job.total) * 100) + '%' : 'Bajando…') : got ? 'Descargada' : 'Descargar'}</span></button>`;
    box.innerHTML = `<div class="gp-svc"><div class="gp-svc-t"><b>${esc(s.title || 'Servicio')}</b><small>${esc(niceDate(s.date))}${s.leaderName ? ' · ministra ' + esc(s.leaderName) : ''}</small></div>
      ${items && items.length ? `<div class="gp-modes"><button type="button" data-gpread="chart">${ic('score')} Chart</button><button type="button" data-gpread="letra">${ic('type')} Letra</button>${dl}</div>` : ''}</div>
      ${s.note ? `<div class="gp-note">${ic('message')}<span><b>Indicaciones${s.leaderName || s.byName ? ` <small>de ${esc(s.leaderName || s.byName)}</small>` : ''}</b>${indTexto(s.note)}</span></div>` : ''}`;
  }
  function renderList() {
    const box = $('gpList');
    if (!box) return;
    if (!date || guestError) { box.innerHTML = ''; return; }
    if (!items) { box.innerHTML = '<div class="gp-item skel"><span></span></div>'.repeat(4); return; }
    if (!items.length) { box.innerHTML = '<div class="gp-empty">Esta lista todavía no tiene cantos.</div>'; return; }
    box.innerHTML = items.map((it, i) => {
      const yt = ytId(val(it, 'youtube'));
      const hasRef = (refTypeOf(it) === 'audio' && it.audioId) || yt;
      return `<div class="gp-item${it.id === sel ? ' open' : ''}" data-gpitem="${it.id}" style="--i:${i}">
        <button type="button" class="gp-head" data-gpsel="${it.id}"><span class="gp-num">${i + 1}</span><span class="gp-t"><b>${esc(val(it, 'title') || 'Canto')}</b><small>${esc(val(it, 'author') || '')}${hasRef ? ' · ' + ic('play') + ' referencia' : ''}</small></span><span class="gp-key">${esc(val(it, 'key') || '—')}</span><span class="gp-chev">›</span></button>
      </div>`;
    }).join('');
    if (sel) { const row = box.querySelector(`[data-gpitem="${sel}"]`); if (row) { row.appendChild(detail(items.find((x) => x.id === sel))); } else sel = null; }
  }
  // Lo de cada canto: chart y letra (lector a pantalla completa), indicaciones, referencia y comentarios.
  // Todo lo de una alabanza: tipo y tono, chart y letra (lector a pantalla completa), indicaciones,
  // la letra por partes, los charts y archivos, la referencia (video y/o audio) y los comentarios.
  function detail(it) {
    const el = Object.assign(document.createElement('div'), { className: 'gp-body', id: 'gpDetail' });
    const song = itemSong(it);
    const k = val(it, 'key');
    const orig = song.key && song.key !== k ? song.key : '';
    const yt = ytId(val(it, 'youtube'));
    const audio = !!it.audioId;
    const first = refTypeOf(it) === 'audio' && audio ? 'audio' : yt ? 'youtube' : audio ? 'audio' : '';
    const ytCard = !yt ? '' : navigator.onLine
      ? `<button type="button" class="gp-yt" data-gpyt="${yt}" aria-label="Ver el video"><img src="https://i.ytimg.com/vi/${yt}/hqdefault.jpg" alt="" loading="lazy"><span class="gp-play">${ic('play')}</span><span class="gp-yt-l">YouTube</span></button>`
      : '<div class="small muted">El video necesita internet.</div>';
    el.innerHTML = `
      <div class="gp-meta">
        <span class="gp-chip">${catOf(song) === 'adoracion' ? ic('feather') + ' Adoración' : ic('sparkles') + ' Alabanza'}</span>
        <span class="gp-chip key">Tono <b>${esc(k || '—')}</b>${orig ? `<small>original ${esc(orig)}</small>` : ''}</span>
        ${it.byName ? `<span class="gp-chip soft">Lo agregó ${esc(it.byName)}</span>` : ''}
      </div>
      <div class="gp-open"><button type="button" data-gpread="chart" data-gpfrom="${it.id}">${ic('score')} Chart</button><button type="button" data-gpread="letra" data-gpfrom="${it.id}">${ic('type')} Letra</button></div>
      <div class="gp-sec"><div class="lab">${ic('score')} Charts y partituras</div><div class="gp-files" id="gpFiles">${song.chart ? `<button type="button" class="gp-file" data-gpread="chart" data-gpfrom="${it.id}">${ic('music')}<span>Chart con acordes</span></button>` : ''}<span class="small muted" id="gpFilesWait">Buscando archivos…</span></div></div>
      <div class="gp-sec"><div class="lab">${ic('play')} Referencia</div>
        ${yt && audio ? `<div class="gp-tabs" data-on="${first}"><button type="button" data-gpref="youtube" class="${first === 'youtube' ? 'on' : ''}">${ic('play')} Video</button><button type="button" data-gpref="audio" class="${first === 'audio' ? 'on' : ''}">${ic('mic')} Audio nuestro</button></div>` : ''}
        ${yt ? `<div class="gp-ref" data-ref="youtube"${first === 'youtube' ? '' : ' hidden'}>${ytCard}</div>` : ''}
        ${audio ? `<div class="gp-ref" data-ref="audio"${first === 'audio' ? '' : ' hidden'}><div class="small muted">Cargando el audio…</div></div>` : ''}
        ${!yt && !audio ? '<span class="small muted">Sin referencia.</span>' : ''}</div>`;
    // (Se escribe en ESTE bloque, no por id: si la lista se redibuja, el bloque nuevo hace lo suyo.)
    const q = (s) => el.querySelector(s);
    songFiles(it.songId).then((files) => {
      const charts = files.filter((f) => !isAudio(f));
      const box = q('.gp-files');
      if (q('#gpFilesWait')) q('#gpFilesWait').remove();
      box.insertAdjacentHTML('beforeend', charts.map((f) => `<button type="button" class="gp-file" data-gpread="chart" data-gpfrom="${it.id}">${f.type === 'application/pdf' ? ic('file') : ic('image')}<span>${esc(f.name || 'Archivo')}</span></button>`).join(''));
      if (!box.children.length) box.innerHTML = '<span class="small muted">Sin charts todavía.</span>';
      if (!audio) return;
      const f = files.find((x) => x.id === it.audioId);
      const au = q('[data-ref="audio"]');
      if (!f) { au.innerHTML = '<div class="small muted">Este audio ya no está.</div>'; return; }
      return fileData(it.songId, f).then((d) => { au.innerHTML = `<audio controls preload="metadata" src="${d.url}"></audio><div class="small muted">${esc(f.name || 'Audio')}${f.byName ? ' · ' + esc(f.byName) : ''}</div>`; });
    }).catch(() => { if (q('#gpFilesWait')) q('#gpFilesWait').textContent = 'No se pudieron cargar los archivos.'; });
    // (Ya no hay comentarios por canto: las indicaciones generales van arriba de la lista.)
    return el;
  }
  // Mostrar una parte (video o audio, la letra completa) con un fundido suave.
  const fadeIn = (x) => { if (x && x.animate && !reducedMotion()) x.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.22,1,.36,1)' }); };
  function renderComments() {
    const box = $('gpComments');
    if (!box) return;
    box.innerHTML = comments.map((c) => `<div class="comment"><span class="c-av">${face({ name: c.byName })}</span><b>${esc(c.byName || '')}</b> <small>${new Date(c.at).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small><p>${esc(c.text)}</p></div>`).join('') || '<div class="small muted">Sin comentarios.</div>';
  }
  function select(id) {
    const prev = sel;
    sel = sel === id ? null : id;
    if (commentsOff) { commentsOff(); commentsOff = null; }
    haptic(6);
    const box = $('gpList');
    const old = $('gpDetail');
    if (old) { old.removeAttribute('id'); old.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id')); gpSlide(old, false, () => old.remove()); }
    const oldRow = prev && box.querySelector(`[data-gpitem="${prev}"]`);
    if (oldRow) oldRow.classList.remove('open');
    const row = sel && box.querySelector(`[data-gpitem="${sel}"]`);
    if (!row) return;
    row.classList.add('open');
    const body = detail(items.find((x) => x.id === sel));
    row.appendChild(body);
    gpSlide(body, true);
    // Si el canto quedó muy abajo, la pantalla lo acompaña suave cuando termina de abrir.
    setTimeout(() => {
      if (!row.isConnected) return;
      const r = row.getBoundingClientRect();
      if (r.top < 70 || r.top > innerHeight * 0.55) row.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
    }, old ? 380 : 480);
  }
  // La tarjeta se adapta a cada lista: pasa de su alto de antes al nuevo con suavidad (más o
  // menos cantos, con o sin nota), en vez de saltar.
  function morph(fn) {
    if (reducedMotion() || !form.animate) { fn(); return; }
    const h0 = form.getBoundingClientRect().height;
    form.getAnimations().forEach((a) => { if (a.effect && a.effect.getKeyframes().some((k) => k.height)) a.cancel(); });
    fn();
    const h1 = form.getBoundingClientRect().height;
    if (Math.abs(h1 - h0) > 2) form.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 520, easing: 'cubic-bezier(.33,0,.2,1)' });
  }
  let swapping = false;
  function setDate(d) {
    if (d === date && itemsOff) return;
    // Cambio de fecha: lo de antes se queda (un poco atenuado) hasta que llega la lista nueva, y
    // entonces la tarjeta cambia de alto una sola vez y lo nuevo entra suave.
    swapping = !!date && d !== date;
    date = d;
    sel = null;
    if (itemsOff) { itemsOff(); itemsOff = null; }
    if (commentsOff) { commentsOff(); commentsOff = null; }
    renderDates();
    if (swapping) { ['gpSvc', 'gpList'].forEach((id) => $(id) && $(id).classList.add('gp-wait')); }
    else { items = null; renderSvc(); renderList(); }
    if (!date) { swapping = false; items = null; morph(() => { renderSvc(); renderList(); }); return; }
    itemsOff = api.watchItems(date, (list) => {
      // Si la lista llegó igual que antes, no se redibuja (así no se corta un video que se está viendo).
      if (!swapping && items && JSON.stringify(list) === JSON.stringify(items)) return;
      const first = items === null || swapping;
      const wasSwap = swapping;
      swapping = false;
      items = list;
      // Al cambiar algo en la lista no se cierra el canto abierto (solo se redibuja la lista).
      const keepOpen = sel && list.some((x) => x.id === sel);
      if (!keepOpen) sel = null;
      const draw = () => {
        ['gpSvc', 'gpList'].forEach((id) => $(id) && $(id).classList.remove('gp-wait'));
        renderSvc();
        renderList();
      };
      if (first) morph(draw); else draw();
      if (first && !reducedMotion()) {
        if (wasSwap && $('gpSvc').animate) $('gpSvc').animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.25,.8,.25,1)' });
        $('gpList').querySelectorAll('.gp-item').forEach((x) => x.classList.add('enter'));
      }
      prefetchSongs(list.map((it) => it.songId));
    }, () => { swapping = false; items = []; morph(() => { ['gpSvc', 'gpList'].forEach((id) => $(id) && $(id).classList.remove('gp-wait')); renderSvc(); renderList(); }); });
  }
  const refresh = () => {
    if (!on) return;
    if (!date || !visible().some((s) => s.date === date)) { const d = pickDefault(); if (d !== date || !itemsOff) { setDate(d); return; } }
    renderDates(); renderSvc();
  };
  form.addEventListener('click', (e) => {
    if (!on) return;
    const d = e.target.closest('[data-gpdate]');
    if (d) { haptic(5); setDate(d.dataset.gpdate); return; }
    const s = e.target.closest('[data-gpsel]');
    if (s) { select(s.dataset.gpsel); return; }
    if (e.target.closest('[data-gpdl]')) { haptic(6); const d = date; offToggleDate(d, () => { if (on && date === d) renderSvc(); }); return; }
    // Video de YouTube: primero su imagen; al tocarla se carga y empieza.
    const y = e.target.closest('[data-gpyt]');
    if (y) {
      haptic(5);
      const v = Object.assign(document.createElement('div'), { className: 'video' });
      v.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${y.dataset.gpyt}?rel=0&playsinline=1&autoplay=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
      y.replaceWith(v);
      fadeIn(v);
      return;
    }
    const t = e.target.closest('[data-gpref]');
    if (t) {
      const box = t.closest('.gp-sec');
      haptic(5);
      box.querySelector('.gp-tabs').dataset.on = t.dataset.gpref;
      box.querySelectorAll('[data-gpref]').forEach((b) => b.classList.toggle('on', b === t));
      box.querySelectorAll('.gp-ref').forEach((p) => { const show = p.dataset.ref === t.dataset.gpref; if (show && p.hidden) { p.hidden = false; fadeIn(p); } else if (!show) p.hidden = true; });
      return;
    }
    const r = e.target.closest('[data-gpread]');
    if (r && items && items.length) {
      haptic(6);
      const keys = Object.fromEntries(items.map((it) => [it.songId, val(it, 'key')]));
      const start = Math.max(0, items.findIndex((it) => it.id === (r.dataset.gpfrom || sel)));
      openChartReader({ songIds: items.map((it) => it.songId), start, keys, mode: r.dataset.gpread, date });
    }
  });
  return {
    start() {
      if (on) return;
      on = true;
      guestWatch();
      // Los cantos se actualizan cada tanto: solo se redibuja si cambió algo de los cantos de ESTA
      // lista (si no, se cortaría el video que se está viendo).
      let songSig = '';
      subs.push(onServices(refresh), onSongs(() => {
        if (!on || !items) return;
        const sig = JSON.stringify(items.map((it) => { const s = songById(it.songId) || {}; return [s.title, s.author, s.key, s.youtube, s.category, (s.chart || '').length]; }));
        if (sig === songSig) return;
        songSig = sig;
        renderList();
      }));
      // Sin internet / de vuelta: cambian las listas que se pueden ver (solo las descargadas).
      const net = () => { if (on) { refresh(); renderDates(); renderSvc(); } };
      addEventListener('online', net); addEventListener('offline', net);
      subs.push(() => { removeEventListener('online', net); removeEventListener('offline', net); });
      refresh();
      renderDates(); renderSvc(); renderList();
    },
    stop() {
      if (!on) return;
      on = false;
      subs.splice(0).forEach((f) => f());
      if (itemsOff) { itemsOff(); itemsOff = null; }
      if (commentsOff) { commentsOff(); commentsOff = null; }
      date = ''; items = null; sel = null;
      closeChartReader(true);
      stopGuest();
    },
  };
}
function viewLogin() {
  let last = '';
  try { last = localStorage.getItem(LAST_EMAIL_KEY) || ''; } catch { /* sin almacenamiento */ }
  $('view').innerHTML = `<div class="lg" id="lgWrap">
    <div class="lg-sky" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="lg-mark" aria-hidden="true"><img class="s" src="medios-sol.png" alt=""><img class="a" src="medios-aguila.png" alt=""></div>
    <form class="lg-card" id="lgForm" novalidate>
      <div class="lg-head"><span class="lg-brand">LIS<span>T</span>AS</span><span class="lg-tag">Listas de alabanza</span></div>
      <div class="lg-seg" role="tablist" aria-label="Cómo entras">
        <button type="button" role="tab" data-lgmode="cuenta">Moderador o colaborador</button>
        <button type="button" role="tab" data-lgmode="part">Participante</button>
      </div>
      <h2 id="lgTitle">${last ? 'Qué bueno verte' : 'Bienvenido'}</h2>
      <p class="lg-sub" id="lgSub"></p>
      <div class="lg-part" id="gpPanel">
        <div class="gp-dates" id="gpDates"></div>
        <div id="gpSvc"></div>
        <div id="gpList"></div>
      </div>
      <label class="lg-field lg-acc">
        <span class="lg-ic">${LG_ICONS.mail}</span>
        <input id="lgEmail" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" placeholder=" " value="${esc(last)}">
        <span class="lg-label">Correo</span>
      </label>
      <label class="lg-field lg-acc">
        <span class="lg-ic">${LG_ICONS.lock}</span>
        <input id="lgPass" type="password" autocomplete="current-password" placeholder=" ">
        <span class="lg-label">Contraseña</span>
        <button type="button" class="lg-eye" id="lgEye" aria-label="Mostrar la contraseña">${LG_ICONS.eye}</button>
      </label>
      <div class="lg-err lg-acc" id="lgErr" role="alert"></div>
      <button class="lg-go lg-acc" id="lgIn" type="submit"><span>Entrar</span><i>${LG_ICONS.arrow}</i></button>
      <button type="button" class="lg-forgot lg-acc" id="lgReset">¿Olvidaste tu contraseña?</button>
      <div id="lgFirst" class="lg-acc"></div>
      <p class="lg-note lg-acc">${LG_ICONS.lock}<span>Las cuentas las crea un <b>moderador</b>. Al entrar, este teléfono recuerda tu sesión.</span></p>
    </form>
  </div>`;
  const form = $('lgForm');
  // Dos formas de entrar: con cuenta (moderador o colaborador) o como participante (solo ver las listas).
  const setMode = (m) => {
    const part = m === 'part';
    const was = form.classList.contains('part');
    const animate = was !== part && form.classList.contains('ready') && !reducedMotion() && !!form.animate;
    // La tarjeta cambia de tamaño con calma (de su tamaño de antes al nuevo, sin saltos) y lo nuevo
    // entra poco a poco, de arriba abajo.
    const from = form.getBoundingClientRect();
    form.classList.toggle('part', part);
    $('lgWrap').classList.toggle('part', part);
    form.querySelector('.lg-seg').dataset.on = part ? 'part' : 'cuenta';
    if (part) guestPanel.start(); else guestPanel.stop();
    if (animate) {
      const to = form.getBoundingClientRect();
      // Curva pareja (empieza y termina despacio): se ve cómo crece, no salta.
      const ease = 'cubic-bezier(.45,0,.2,1)';
      form.getAnimations().forEach((a) => { if (a.effect && a.effect.getKeyframes().some((k) => k.height)) a.cancel(); });
      form.animate([{ width: from.width + 'px', height: from.height + 'px' }, { width: to.width + 'px', height: to.height + 'px' }], { duration: 720, easing: ease });
      const parts = part ? [...$('gpPanel').children] : [...form.querySelectorAll(':scope > .lg-acc')];
      [$('lgTitle'), $('lgSub'), ...parts].forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: 140 + i * 70, easing: 'cubic-bezier(.25,.8,.25,1)', fill: 'backwards' }));
    }
    form.querySelectorAll('[data-lgmode]').forEach((b) => { const on = b.dataset.lgmode === m; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    $('lgTitle').textContent = part ? 'Participante' : last ? 'Qué bueno verte' : 'Bienvenido';
    $('lgSub').textContent = part ? 'Las listas del servicio, sin cuenta.' : last ? 'Entra para ver y armar las listas del servicio.' : 'Entra con el correo que te dio tu moderador.';
    try { localStorage.setItem(LOGIN_MODE_KEY, m); } catch { /* sin almacenamiento */ }
  };
  let mode0 = 'cuenta';
  try { mode0 = localStorage.getItem(LOGIN_MODE_KEY) === 'part' ? 'part' : 'cuenta'; } catch { /* sin almacenamiento */ }
  const guestPanel = guestPanelIn(form);
  viewSubs.push(() => guestPanel.stop());
  setMode(mode0);
  setTimeout(() => form.classList.add('ready'), reducedMotion() ? 0 : 2300);
  form.querySelectorAll('[data-lgmode]').forEach((b) => { b.onclick = () => { haptic(6); form.classList.add('ready'); setMode(b.dataset.lgmode); $('lgWrap').scrollLeft = 0; }; });
  // El teclado no tapa lo que escribes: se mide cuánto ocupa (visualViewport) y la tarjeta sube
  // para quedar centrada en lo que queda visible; el campo elegido se asegura a la vista.
  const wrap = $('lgWrap');
  const vv = window.visualViewport;
  const onKb = () => {
    if (!wrap.isConnected) { if (vv) vv.removeEventListener('resize', onKb); return; }
    const kb = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
    wrap.style.setProperty('--kb', kb + 'px');
    wrap.classList.toggle('typing', kb > 80);
  };
  if (vv) vv.addEventListener('resize', onKb);
  form.addEventListener('focusin', (e) => {
    if (!e.target.matches('input')) return;
    wrap.classList.add('typing');
    setTimeout(() => { onKb(); e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 320);
  });
  form.addEventListener('focusout', () => setTimeout(() => { if (!form.contains(document.activeElement)) { onKb(); if (!vv || innerHeight - vv.height < 80) wrap.classList.remove('typing'); } }, 120));
  const setErr = (t) => { $('lgErr').textContent = t || ''; form.classList.toggle('has-err', !!t); };
  const err = (e) => { shake(form); setErr(authError(e)); };
  const vals = () => [$('lgEmail').value.trim(), $('lgPass').value];
  ['lgEmail', 'lgPass'].forEach((id) => $(id).addEventListener('input', () => setErr('')));
  // Ver u ocultar la contraseña (sin perder el lugar donde estabas escribiendo).
  $('lgEye').onclick = () => {
    const p = $('lgPass');
    const show = p.type === 'password';
    p.type = show ? 'text' : 'password';
    $('lgEye').innerHTML = show ? LG_ICONS.eyeOff : LG_ICONS.eye;
    $('lgEye').setAttribute('aria-label', show ? 'Ocultar la contraseña' : 'Mostrar la contraseña');
    p.focus();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const [email, pass] = vals();
    if (!email) { shake(form); setErr('Escribe tu correo'); $('lgEmail').focus(); return; }
    if (!pass) { shake(form); setErr('Escribe tu contraseña'); $('lgPass').focus(); return; }
    busy($('lgIn'), api.signIn(email, pass)).then(() => {
      try { localStorage.setItem(LAST_EMAIL_KEY, email); } catch { /* sin almacenamiento */ }
      // Entró: el botón se vuelve una palomita mientras abre la app.
      $('lgIn') && $('lgIn').classList.add('ok');
      if ($('lgIn')) $('lgIn').innerHTML = `<span>Listo</span><i>${LG_ICONS.check}</i>`;
    }).catch(err);
  };
  // Si ya hay correo guardado, el cursor va directo a la contraseña.
  setTimeout(() => { const f = last ? $('lgPass') : $('lgEmail'); if (f && !matchMedia('(hover: none)').matches) f.focus(); }, 700);
  // Solo la primera vez (nube vacía): crear la cuenta del moderador principal.
  api.hasOwner().then((has) => {
    if (has || !$('lgFirst')) return;
    $('lgFirst').innerHTML = '<div class="lg-first"><b>Primera vez</b>: escribe arriba tu correo y una contraseña para crear la cuenta del <b>moderador principal</b>.<button type="button" class="lg-alt" id="lgUp">Crear cuenta de moderador</button></div>';
    $('lgUp').onclick = () => busy($('lgUp'), api.signUp(...vals())).catch(err);
  });
  $('lgReset').onclick = () => {
    const e = $('lgEmail').value.trim();
    if (!e) { shake(form); setErr('Escribe tu correo arriba y vuelve a tocar aquí'); $('lgEmail').focus(); return; }
    api.reset(e).then(() => { setErr(''); toast('Te enviamos un correo para cambiar la contraseña'); }).catch(err);
  };
}
const AUTH_ERR = { 'auth/invalid-credential': 'Correo o contraseña incorrectos', 'auth/wrong-password': 'Correo o contraseña incorrectos', 'auth/user-not-found': 'Correo o contraseña incorrectos', 'auth/email-already-in-use': 'Ese correo ya tiene una cuenta', 'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres', 'auth/invalid-email': 'Ese correo no es válido', 'auth/too-many-requests': 'Demasiados intentos: espera un momento', 'auth/requires-recent-login': 'Por seguridad, sal y vuelve a entrar para cambiar la contraseña', 'auth/network-request-failed': 'Sin conexión a internet', 'auth/operation-not-allowed': 'Falta activar «Correo electrónico/contraseña» en Firebase › Authentication', 'auth/unauthorized-domain': 'Esta dirección no está autorizada en Firebase › Authentication › Dominios autorizados', 'permission-denied': 'La nube no dejó guardar: revisa que las reglas estén publicadas' };
const authError = (e) => AUTH_ERR[e && e.code] || (e && e.message) || 'Algo salió mal';

// Con sesión iniciada pero sin ficha en el equipo: o es la primera cuenta (moderador principal)
// o es una cuenta a la que un moderador le quitó el acceso.
function viewName() {
  $('view').innerHTML = `<div class="login-wrap">${hero({ title: 'Un momento', tall: true })}<div class="sheetbody"><div class="spinner big-spin"></div></div></div>`;
  api.hasOwner().then((has) => {
    if (me || !user) return;
    if (has) {
      $('view').innerHTML = `<div class="login-wrap">${hero({ title: 'Sin acceso', tall: true })}<div class="sheetbody">
        <h2 class="big">Esta cuenta no tiene acceso</h2><p class="muted">${esc(user.email || '')}<br>Pide a un moderador que te cree una cuenta o que te devuelva el acceso.</p>
        <button class="btn ghost" id="nmOut">Salir</button></div></div>`;
      $('nmOut').onclick = () => api.signOut();
      return;
    }
    $('view').innerHTML = `<div class="login-wrap">${hero({ title: 'Moderador principal', tall: true })}<div class="sheetbody">
      <h2 class="big">¿Cómo te llamas?</h2><p class="muted">Serás el <b>moderador principal</b>. Después creas las cuentas del equipo desde «Equipo».</p>
      <input id="nmName" maxlength="40" placeholder="Tu nombre">
      <input id="nmRole" maxlength="40" placeholder="Qué haces (ej. guitarra, voz, batería)">
      <button class="btn" id="nmOk">Continuar</button></div></div>`;
    $('nmOk').onclick = async () => {
      const name = $('nmName').value.trim();
      if (!name) { shake($('nmName')); toast('Escribe tu nombre'); return; }
      await busy($('nmOk'), api.createMember(user.uid, { name, instrument: $('nmRole').value.trim(), email: user.email || '' })).catch((e) => toast(authError(e)));
    };
  });
}
function viewPending() {
  $('view').innerHTML = `<div class="login-wrap">${hero({ title: 'Esperando aprobación', tall: true })}<div class="sheetbody">
    <h2 class="big">Hola, ${esc(me.name)}</h2>
    <p class="muted">El moderador tiene que aprobar tu cuenta. Cuando lo haga, esta pantalla cambia sola.</p>
    <button class="btn ghost" id="pdOut">Salir</button></div></div>`;
  $('pdOut').onclick = () => api.signOut();
}

// ======================================================================================
// Pantalla 1: inicio con las fechas de las listas
// ======================================================================================
function viewHome() {
  let q = '';
  let entered = false;
  const render = () => {
    // Mientras llegan las listas: tarjetas «fantasma» que brillan.
    if (!servicesLoaded) {
      $('dates').innerHTML = '<div class="date-card skel"><div class="img"></div><i></i><i class="s"></i></div>'.repeat(3);
      $('past').innerHTML = '<div class="date-row skel"><span class="d"></span><span class="t"><i></i><i class="s"></i></span></div>'.repeat(2);
      return;
    }
    // Las tarjetas entran en cascada solo la primera vez.
    const enter = !entered && !reducedMotion();
    entered = true;
    // Si dejaste una lista a medias, aquí la continúas.
    const d = myDraft();
    $('hmDraft').innerHTML = d ? `<button class="draft-card" data-open="${d.date}"><span class="ic">${ic('pencil')}</span><span class="t"><b>Continuar mi lista</b><small>${esc(niceDate(d.date))} · ${esc(d.title || 'Servicio')} · aún no la envías</small></span><span class="go">›</span></button>` : '';
    // Sin internet: solo las listas descargadas (modo offline). Con internet, todas.
    const off = !navigator.onLine;
    const up = services.filter((s) => s.date >= today() && (!off || offPack(s.date)));
    // Las que ya pasaron se quedan abajo solo una semana.
    const weekAgo = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return keyOf(d); })();
    const past = off ? [] : services.filter((s) => s.date < today() && s.date >= weekAgo).reverse();
    const filt = (s) => !q || sinTildes(niceDate(s.date) + ' ' + (s.title || '') + ' ' + (s.leaderName || '')).includes(q);
    $('dates').innerHTML = up.filter(filt).map((s, i) => {
      const d = parseKey(s.date);
      const job = offJobs.get(s.date);
      const on = !!offPack(s.date);
      // Interruptor «Offline»: encendido = la lista está descargada en el teléfono.
      const sw = `<span class="off-sw${on ? ' on' : ''}${job ? ' busy' : ''}" data-offsw="${s.date}" role="switch" aria-checked="${on}" aria-label="Offline"><span class="track"><i></i></span><small>${job ? (job.total ? Math.round((job.done / job.total) * 100) + '%' : '…') : 'Offline'}</small></span>`;
      return `<button class="date-card${enter ? ' enter' : ''}" style="--i:${i}" data-open="${s.date}">${canEditList(s) ? `<span class="edit" data-edit="${s.date}" role="button" aria-label="Editar">${ic('pencil')}</span>` : ''}
        <div class="img"><b>${d.getDate()}</b><span>${MONTHS[d.getMonth()]}</span></div>
        <h4>${esc(s.title || niceDate(s.date))}</h4><small>${s.leaderName ? ic('mic') + ' ' + esc(s.leaderName) + '<br>' : ''}${DAYS[d.getDay()]} · ${s.count != null ? s.count + ' cantos · ' : ''}${statusPill(s)}</small>${sw}</button>`;
    }).join('') || (off ? '<div class="empty" style="flex:1">Sin internet y sin listas descargadas.<br>Con internet, abre una lista y toca «Modo offline».</div>'
      : '<div class="empty" style="flex:1">Aún no hay fechas. Crea la primera con «Nueva lista».</div>');
    $('past').innerHTML = off ? '<div class="empty">Las listas anteriores se ven con internet.</div>' : past.filter(filt).slice(0, 8).map((s) => {
      const d = parseKey(s.date);
      return `<button class="date-row" data-open="${s.date}"><span class="d">${d.getDate()}<small>${MONTHS[d.getMonth()].toUpperCase()}</small></span><span class="t"><b>${esc(s.title || niceDate(s.date))}</b><small>${niceDate(s.date)}</small></span>${statusPill(s)}</button>`;
    }).join('') || '<div class="empty">Sin listas anteriores</div>';
  };
  $('view').innerHTML = `${hero()}<div class="sheetbody">
    <button class="avatar-float" data-go="#/cuenta">${face(me)}</button>
    <div class="hello">Hola, ${esc(me.name.split(' ')[0])}</div>
    <h2 class="big">Listas de alabanza</h2>
    <div class="search"><span>${ic('search')}</span><input id="hmSearch" placeholder="Buscar fecha, servicio o quién ministra…"></div>
    <div id="hmDraft"></div>
    <div class="sec"><h3>Próximas fechas</h3>${canCreate() ? '<button class="new-pill" data-go="#/nueva">' + ic('plus') + ' Nueva lista</button>' : ''}</div>
    <div class="hscroll" id="dates"></div>
    <div class="sec"><h3>Anteriores</h3></div>
    <div id="past"></div>
  </div>`;
  $('hmSearch').oninput = (e) => { q = sinTildes(e.target.value.trim()); render(); };
  $('view').onclick = (e) => {
    const osw = e.target.closest('[data-offsw]');
    if (osw) { e.stopPropagation(); haptic(6); offToggleDate(osw.dataset.offsw, () => { if ($('dates')) render(); }); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed) { e.stopPropagation(); editService(ed.dataset.edit); return; }
    const op = e.target.closest('[data-open]');
    if (op) { go('#/s/' + op.dataset.open); }
  };
  render();
  viewSubs.push(onServices(render));
}
// Lista de servicios compartida por las pantallas (se escucha una sola vez).
const serviceListeners = new Set();
const onServices = (fn) => { serviceListeners.add(fn); return () => serviceListeners.delete(fn); };

// Miembros aprobados (para elegir quién ministra). Se cargan al usarlos.
let membersCache = [];
let membersOff = null;
function loadMembers(cb) {
  if (!membersOff) membersOff = api.watchMembers((list) => { membersCache = list.filter((m) => m.role === 'moderador' || m.role === 'colaborador'); if (cb) cb(); });
  else if (cb) cb();
}
const leaderOptions = (sel) => {
  const list = membersCache.length ? membersCache : [{ id: user.uid, name: me.name }];
  if (!list.some((m) => m.id === user.uid)) list.unshift({ id: user.uid, name: me.name });
  return list.map((m) => `<option value="${esc(m.id)}"${m.id === sel ? ' selected' : ''}>${esc(m.name)}${m.instrument ? ' · ' + esc(m.instrument) : ''}</option>`).join('');
};

// Editar los datos de una lista ya creada (moderador o quien la creó).
// Eliminar una lista: se confirma en una hoja (con el nombre y la fecha) antes de borrarla.
function confirmDeleteList(date) {
  const s = services.find((x) => x.date === date) || { date };
  openSheet(`<div class="del-ic">${ic('trash')}</div><h2 style="text-align:center">¿Eliminar esta lista?</h2>
    <p class="muted center" style="margin:0">${esc(s.title || 'Servicio')} · ${esc(niceDate(date))}${s.leaderName ? ' · ministra ' + esc(s.leaderName) : ''}<br>Se borran también sus cantos y comentarios. No se puede deshacer.</p>
    <button class="btn red" id="dlOk" style="background:var(--red);color:#fff">Sí, eliminar</button>
    <button class="btn ghost" id="dlNo">Cancelar</button>`, () => {
    $('dlNo').onclick = () => closeSheet();
    $('dlOk').onclick = async () => {
      await busy($('dlOk'), api.deleteService(date));
      closeSheet(); toast('Lista eliminada'); haptic(20);
      if (location.hash.startsWith('#/s/' + date)) { backNav = true; go('#/'); }
    };
  });
}
// Texto de las indicaciones: los enlaces se pueden tocar y los de YouTube se ven como video
// (al tocar la miniatura se reproduce ahí mismo).
function indTexto(note) {
  const vids = [];
  const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)»”'])/gi;
  const partes = String(note || '').split(URL_RE);
  const txt = partes.map((p, i) => {
    if (i % 2 === 0) return esc(p);
    const href = /^https?:/i.test(p) ? p : 'https://' + p;
    const yt = ytId(p);
    if (yt) { if (!vids.includes(yt)) vids.push(yt); return `<a href="${esc(href)}" target="_blank" rel="noopener" class="ind-ytl">${ic('play')} Video de YouTube</a>`; }
    return `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(p.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 40))}${p.length > 48 ? '…' : ''}</a>`;
  }).join('');
  const videos = vids.map((id) => `<button type="button" class="ind-yt" data-indyt="${id}" aria-label="Ver el video"><img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" loading="lazy"><span class="ind-play">${ic('play')}</span></button>`).join('');
  return `<p>${txt}</p>${videos ? `<div class="ind-vids">${videos}</div>` : ''}`;
}
// Tocar la miniatura: el video se abre ahí mismo (sin internet, se avisa).
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-indyt]');
  if (!b) return;
  if (!navigator.onLine) { toast('El video necesita internet'); return; }
  const v = document.createElement('div');
  v.className = 'video ind-video';
  v.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${b.dataset.indyt}?rel=0&playsinline=1&autoplay=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
  b.replaceWith(v);
  if (v.animate && !reducedMotion()) v.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
  haptic(5);
});
// Caja de indicaciones de la lista (la nota del director o de quien la armó).
function indicacionesHtml(s, puede) {
  const quien = s.leaderName || s.byName || '';
  if (s.note) return `<div class="ind-box"><div class="ind-h">${ic('message')}<span><b>Indicaciones</b>${quien ? `<small>de ${esc(quien)}</small>` : ''}</span>${puede ? `<button type="button" class="ind-ed" data-editnote>${ic('pencil')} Editar</button>` : ''}</div>${indTexto(s.note)}</div>`;
  return puede ? `<button type="button" class="ind-add" data-editnote>${ic('message')}<span>Agregar indicaciones para el equipo</span>${ic('plus')}</button>` : '';
}
function editIndicaciones(date) {
  const s = services.find((x) => x.date === date);
  if (!s) return;
  openSheet(`<h2>${ic('message')} Indicaciones</h2>
    <p class="muted small" style="margin:0">Las verá todo el equipo hasta arriba de la lista: cómo empezar, el ambiente, quién dirige cada parte…</p>
    <textarea id="inText" maxlength="400" rows="6" placeholder="Ej.: Entrar con el coro después de la oración. Todo tranquilo en la adoración.">${esc(s.note || '')}</textarea>
    <div class="small muted" id="inCount" style="text-align:right;margin-top:-4px"></div>
    <button class="btn" id="inSave">Guardar</button>
    <button class="btn ghost" id="inCancel">Cancelar</button>`, () => {
    const cuenta = () => { $('inCount').textContent = `${$('inText').value.length}/400`; };
    cuenta();
    $('inText').oninput = cuenta;
    $('inCancel').onclick = closeSheet;
    $('inSave').onclick = async () => {
      try {
        await busy($('inSave'), api.saveService(date, { note: $('inText').value.trim() }));
        closeSheet(); haptic(8); toast('Indicaciones guardadas');
      } catch (e) { toast(e && e.code === 'permission-denied' ? 'No tienes permiso para cambiar esta lista' : 'No se pudo guardar: revisa la conexión'); }
    };
  });
}
function editService(date) {
  const s = services.find((x) => x.date === date);
  if (!s) return;
  openSheet(`<h2>Editar lista · ${esc(niceDate(date))}</h2>
    <label class="l">Quién ministra</label><select id="esLeader">${leaderOptions(s.leader || s.by)}</select>
    <label class="l">Nombre del servicio</label><input id="esTitle" maxlength="60" value="${esc(s.title || '')}" placeholder="Culto general, Santa Cena…">
    <label class="l">Indicaciones para el equipo</label><textarea id="esNote" maxlength="400" placeholder="Indicaciones generales">${esc(s.note || '')}</textarea>
    <button class="btn" id="esSave">Guardar</button>
    <button class="btn ghost" id="esSongs">${ic('pencil')} Editar cantos y orden</button>
    <button class="btn red" id="esDel">Borrar esta lista</button>
    <button class="btn ghost" id="esCancel">Cancelar</button>`, () => {
    loadMembers(() => { if ($('esLeader')) $('esLeader').innerHTML = leaderOptions(s.leader || s.by); });
    $('esCancel').onclick = closeSheet;
    $('esSongs').onclick = () => { closeSheet(); go(`#/s/${date}/cantos`); };
    $('esSave').onclick = async () => {
      const lid = $('esLeader').value;
      const leader = membersCache.find((m) => m.id === lid) || { id: user.uid, name: me.name };
      await api.saveService(date, { title: $('esTitle').value.trim(), note: $('esNote').value.trim(), leader: leader.id, leaderName: leader.name });
      closeSheet();
      toast('Lista guardada');
    };
    $('esDel').onclick = () => confirmDeleteList(date);
  });
}

// ---- Crear una lista en pasos ----
// Paso 1: quién ministra y qué fecha. Paso 2: elegir y ordenar los cantos. Paso 3: detalles.
const stepsBar = (n) => `<div class="steps">${[1, 2, 3].map((i) => `<span class="${i <= n ? 'on' : ''}"></span>`).join('')}</div>`;
function viewNew() {
  $('view').innerHTML = `${hero({ title: 'Nueva lista', back: '#/' })}<div class="sheetbody">
    ${stepsBar(1)}
    <div class="hello">Paso 1 de 3</div>
    <h2 class="big">¿Quién ministra y cuándo?</h2>
    <label class="l">Quién ministra</label><select id="nwLeader">${leaderOptions(user.uid)}</select>
    <label class="l" style="margin-top:12px">Fecha</label><input type="date" id="nwDate" value="${nextSunday()}">
    <label class="l" style="margin-top:12px">Servicio</label><input id="nwTitle" maxlength="60" value="Culto general" placeholder="Culto general, Santa Cena…">
    <div style="height:18px"></div>
    <button class="btn" id="nwNext">Siguiente: elegir cantos ${ic('arrowRight')}</button>
  </div>`;
  loadMembers(() => { if ($('nwLeader')) $('nwLeader').innerHTML = leaderOptions($('nwLeader').value || user.uid); });
  $('nwNext').onclick = async () => {
    const date = $('nwDate').value;
    if (!date) { toast('Elige la fecha'); return; }
    const exists = services.find((s) => s.date === date);
    if (exists) {
      if (canEditList(exists)) { go(`#/s/${date}/cantos`); return; }
      toast(`Ya hay una lista para el ${niceDate(date)}${exists.leaderName ? ' (ministra ' + exists.leaderName + ')' : ''}. Ábrela desde Inicio.`);
      return;
    }
    const lid = $('nwLeader').value;
    const leader = membersCache.find((m) => m.id === lid) || { id: user.uid, name: me.name };
    try {
      await api.saveService(date, { title: $('nwTitle').value.trim() || 'Culto general', note: '', status: 'borrador', by: user.uid, byName: me.name, leader: leader.id, leaderName: leader.name });
    } catch (e) { toast('No se pudo crear la lista: ' + (e.message || e)); return; }
    go(`#/s/${date}/cantos`);
  };
}

// Paso 2: buscador con + y −, y «Tu lista» con el orden (↑ ↓).
function viewPicker(date) {
  let items = [];
  let q = '';
  const s = () => services.find((x) => x.date === date) || { date };
  $('view').innerHTML = `${hero({ title: niceDate(date), back: '#/s/' + date, compact: true })}<div class="sheetbody" style="padding-bottom:calc(var(--nav-h) + 90px)">
    ${stepsBar(2)}
    <div class="hello">Paso 2 de 3</div>
    <h2 class="big">Elige los cantos</h2>
    <div class="sec" style="margin-top:4px"><h3>Tu lista <span class="muted small" id="pkCount"></span></h3><button class="link" id="pkPaste">${ic('clipboard')} Pegar lista</button></div>
    <div id="pkMine"></div>
    <div class="sec"><h3>Agregar</h3><button class="link" id="pkNew">${ic('plus')} Canto nuevo</button></div>
    <div class="search" style="margin-bottom:12px"><span>${ic('search')}</span><input id="pkQ" placeholder="Buscar canto o autor…"></div>
    <div id="pkAll"></div>
  </div>
  <div class="next-bar"><button class="btn" id="pkNext">Siguiente: detalles ${ic('arrowRight')}</button></div>`;
  // Lo último que tocaste se anima al volver a dibujarse (aparece, sube/baja o cambia ＋ por −).
  let fxKey = '', fxUntil = 0;
  const fx = (k) => { fxKey = k; fxUntil = Date.now() + 700; };
  const fxOn = (k) => k === fxKey && Date.now() < fxUntil;
  const render = () => {
    if (!canEditList(s())) { $('pkMine').innerHTML = '<div class="empty">Esta lista es de otra persona: solo puedes agregar cantos desde su pantalla.</div>'; }
    const inList = new Map(items.map((it) => [it.songId, it]));
    $('pkCount').textContent = items.length ? `· ${items.length} canto${items.length === 1 ? '' : 's'}` : '';
    if (canEditList(s())) {
      $('pkMine').innerHTML = items.map((it, i) => {
        const song = songById(it.songId) || {};
        return `<div class="pick${fxOn('in:' + it.songId) ? ' llega' : fxOn(it.songId) || fxOn(it.id) ? ' pop' : ''}"><span class="mine-num">${i + 1}</span><span class="t"><b>${esc(song.title || it.title || 'Canto')}</b><small>${esc(it.key || song.key || '—')}${song.author ? ' · ' + esc(song.author) : ''}</small></span>
          <span class="order-btns"><button data-up="${it.id}" aria-label="Subir">${ic('chevUp')}</button><button data-down="${it.id}" aria-label="Bajar">${ic('chevDown')}</button></span>
          <button class="pm rem" data-rem="${it.id}" aria-label="Quitar">${ic('minus')}</button></div>`;
      }).join('') || '<div class="empty">Aún no elegiste cantos. Búscalos abajo y toca <b>+</b>.</div>';
    }
    $('pkAll').innerHTML = songs.filter((x) => !q || sinTildes(x.title + ' ' + (x.author || '')).includes(q)).map((x) => {
      const it = inList.get(x.id);
      return `<div class="pick${fxOn('in:' + x.id) ? ' vuelve' : ''}"><span class="t"><b>${esc(x.title)}</b><small>${esc(x.key || '—')}${x.author ? ' · ' + esc(x.author) : ''}${x.status === 'sugerido' ? ' · sugerido' : ''}</small></span>
        ${it ? `<button class="pm rem${fxOn(x.id) ? ' morph' : ''}" data-rem="${it.id}" aria-label="Quitar">${ic('minus')}</button>` : `<button class="pm add${fxOn('out:' + x.id) ? ' morph' : ''}" data-add="${x.id}" aria-label="Agregar">${ic('plus')}</button>`}</div>`;
    }).join('') || '<div class="empty">Sin resultados. Créalo con «Canto nuevo».</div>';
    // La llegada se anima una sola vez: si se vuelve a dibujar enseguida, no se repite (sin cortes).
    if (fxKey.startsWith('in:') && inList.has(fxKey.slice(3))) fxKey = '';
  };
  const move = async (id, dir) => {
    const i = items.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= items.length) return;
    const a = items[i], b = items[j];
    await Promise.all([api.updateItem(date, a.id, { order: b.order }), api.updateItem(date, b.id, { order: a.order })]);
  };
  $('view').onclick = async (e) => {
    const t = e.target;
    const add = t.closest('[data-add]');
    if (add) {
      const song = songById(add.dataset.add);
      haptic();
      // El renglón se va a la izquierda desenfocándose; luego el canto llega a «Tu lista» desde la
      // izquierda, enfocándose poco a poco (y el renglón vuelve a su lugar ya con el −).
      const row = add.closest('.pick');
      if (row && row.animate && !reducedMotion()) {
        row.style.pointerEvents = 'none';
        const a = row.animate([
          { transform: 'none', filter: 'blur(0)', opacity: 1 },
          { transform: 'translateX(-46px)', filter: 'blur(6px)', opacity: 0 },
        ], { duration: 230, easing: 'cubic-bezier(.4,0,.7,.2)', fill: 'forwards' });
        await Promise.race([a.finished.catch(() => {}), wait(320)]);
      }
      fx('in:' + song.id);
      await addToList(date, items, song.id, song, true);
      return;
    }
    const rem = t.closest('[data-rem]');
    if (rem) {
      const it = items.find((x) => x.id === rem.dataset.rem);
      if (it) fx('out:' + it.songId);
      // El renglón se desliza y se desvanece, y luego se cierra el hueco con suavidad (los de abajo
      // suben sin saltar). Recién entonces se quita de la lista.
      const btn = $('pkMine').querySelector(`[data-rem="${rem.dataset.rem}"]`);
      const row = btn && btn.closest('.pick');
      if (row && row.animate && !reducedMotion()) {
        const cs = getComputedStyle(row);
        const alto = row.offsetHeight + 'px';
        row.style.overflow = 'hidden';
        row.style.pointerEvents = 'none';
        const a = row.animate([
          { opacity: 1, transform: 'none', height: alto, marginBottom: cs.marginBottom, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom },
          { opacity: 0, transform: 'translateX(28px) scale(.97)', height: alto, marginBottom: cs.marginBottom, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, offset: 0.5 },
          { opacity: 0, transform: 'translateX(28px) scale(.97)', height: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' },
        ], { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
        await Promise.race([a.finished.catch(() => {}), wait(700)]);
      }
      await api.deleteItem(date, rem.dataset.rem); return;
    }
    const up = t.closest('[data-up]');
    if (up) { fx(up.dataset.up); await move(up.dataset.up, -1); return; }
    const dn = t.closest('[data-down]');
    if (dn) { fx(dn.dataset.down); await move(dn.dataset.down, 1); return; }
    if (t.closest('#pkNew')) { editSong(null, { title: $('pkQ').value.trim(), addTo: { date, items, stay: true } }); return; }
    if (t.closest('#pkPaste')) { if (canEditList(s())) pasteList(date, items); return; }
    if (t.closest('#pkNext')) go(`#/s/${date}`);
  };
  $('pkQ').oninput = (e) => { q = sinTildes(e.target.value.trim()); render(); };
  viewSubs.push(api.watchItems(date, (list) => { items = list; render(); }));
  viewSubs.push(onSongs(render));
  viewSubs.push(onServices(render));
}

// ======================================================================================
// Charts: los archivos (fotos y PDF) se guardan en el teléfono la primera vez que se abren o se
// precargan, así después abren al instante (y sin señal). Un archivo nunca cambia (si se sube
// otro, tiene otro id), por eso la copia guardada siempre sirve.
// ======================================================================================
const FILE_CACHE = 'listas-archivos';
const fileMem = new Map(); // id de archivo -> Promise<{ url, type, blob }>
const filesOf = new Map(); // id de canto -> Promise<[datos de sus archivos]>
const b64ToBlob = async (b64, type) => (await fetch(`data:${type};base64,${b64}`)).blob();
const isAudio = (f) => /^audio\//.test((f && f.type) || '') || (f && f.kind === 'audio');
function songFiles(songId) {
  if (filesOf.has(songId)) return filesOf.get(songId);
  const p = Promise.resolve(api.listFiles(songId)).then((l) => (l || []).sort((a, b) => (a.at || 0) - (b.at || 0)));
  filesOf.set(songId, p);
  p.catch(() => filesOf.delete(songId));
  return p;
}
// Tamaño real esperado de un archivo según su tamaño en texto (base64): sirve para saber si una
// copia guardada en el teléfono está completa.
const expectedBytes = (f) => (f && f.size ? Math.floor((f.size * 3) / 4) : 0);
const sizeOk = (blob, f) => !expectedBytes(f) || Math.abs(blob.size - expectedBytes(f)) <= 3;
const fileKey = (songId, fid) => new URL(`__archivo/${songId}/${fid}`, location.href).href;
// Deja el archivo guardado en el teléfono sin tenerlo en memoria (precarga y modo offline:
// en teléfonos con poca memoria, tener todos los charts abiertos a la vez los ponía lentos).
async function cacheFile(songId, f) {
  if (fileMem.has(f.id)) { await fileMem.get(f.id); return; }
  let cache = null;
  try {
    cache = await caches.open(FILE_CACHE);
    const hit = await cache.match(fileKey(songId, f.id));
    if (hit) { const b = await hit.blob(); if (b.size && sizeOk(b, f)) return; }
  } catch { cache = null; }
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      const b = await b64ToBlob(await api.getFile(songId, f.id, f), f.type);
      if (!b.size || !sizeOk(b, f)) { const e = new Error('El archivo está incompleto'); e.code = 'incompleto'; throw e; }
      if (cache) await cache.put(fileKey(songId, f.id), new Response(b, { headers: { 'Content-Type': f.type } }));
      return;
    } catch (e) { lastErr = e; if (i < 2) await wait(i ? 2500 : 900); }
  }
  throw lastErr || new Error('No se pudo bajar');
}
function fileData(songId, f) {
  if (fileMem.has(f.id)) return fileMem.get(f.id);
  const p = (async () => {
    const key = fileKey(songId, f.id);
    let blob = null, cache = null;
    try {
      cache = await caches.open(FILE_CACHE);
      const hit = await cache.match(key);
      if (hit) blob = await hit.blob();
      // Una copia rota (de antes de esta corrección) se descarta y se baja de nuevo.
      if (blob && (!blob.size || !sizeOk(blob, f))) { cache.delete(key).catch(() => {}); blob = null; }
    } catch { cache = null; }
    if (!blob) {
      // Hasta 3 intentos (la señal puede fallar un momento o el archivo terminar de subirse).
      let lastErr = null;
      for (let i = 0; i < 3 && !blob; i++) {
        try {
          const b = await b64ToBlob(await api.getFile(songId, f.id, f), f.type);
          if (!b.size || !sizeOk(b, f)) { const e = new Error('El archivo está incompleto'); e.code = 'incompleto'; throw e; }
          blob = b;
        } catch (e) { lastErr = e; if (i < 2) await wait(i ? 2500 : 900); }
      }
      if (!blob) throw lastErr || new Error('No se pudo bajar');
      if (cache) cache.put(key, new Response(blob, { headers: { 'Content-Type': f.type } })).catch(() => {});
    }
    return { url: URL.createObjectURL(blob), type: f.type, blob };
  })();
  fileMem.set(f.id, p);
  p.catch(() => fileMem.delete(f.id));
  return p;
}
// Precarga de uno en uno, en segundo plano, sin frenar la app (no se hace con «ahorro de datos»).
let prefetchQ = Promise.resolve();
const prefetched = new Set();
function prefetchSongs(ids) {
  if (navigator.connection && navigator.connection.saveData) return;
  for (const id of ids) {
    if (!id || prefetched.has(id)) continue;
    prefetched.add(id);
    prefetchQ = prefetchQ.then(async () => {
      const files = (await songFiles(id).catch(() => [])).filter((f) => !isAudio(f));
      for (const f of files) await cacheFile(id, f).catch(() => {});
      if (files.some((f) => f.type === 'application/pdf')) loadPdfJs().catch(() => {});
    });
  }
}
// Al abrir la app: los charts de la próxima lista quedan listos sin que nadie los abra.
let upcomingDone = false;
function prefetchUpcoming() {
  if (upcomingDone || !api) return;
  const next = services.filter((s) => s.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next) return;
  upcomingDone = true;
  let off = null, done = false;
  off = api.watchItems(next.date, (list) => {
    if (done) return;
    done = true;
    prefetchSongs(list.map((it) => it.songId));
    setTimeout(() => { if (off) off(); }, 0);
  });
  if (done && off) off();
}

// ---- Modo offline: una lista se descarga completa (letra, charts, PDF y audios) para usarla
// sin internet. Es temporal: cuando pasa la fecha de la lista (o al tocar «Quitar») se borra. ----
// La letra, los cantos y la lista quedan en la copia de la nube que guarda la app; los archivos,
// en «listas-archivos». Aquí se anota qué se bajó para cada fecha.
const OFF_KEY = 'listas-offline';
const offAll = () => { try { return JSON.parse(localStorage.getItem(OFF_KEY) || '{}') || {}; } catch { return {}; } };
const offSave = (all) => { try { localStorage.setItem(OFF_KEY, JSON.stringify(all)); } catch { /* sin espacio */ } };
const offPack = (date) => offAll()[date] || null;
// Quita una descarga: borra sus archivos del teléfono (menos los que use otra lista descargada).
async function offRemove(date) {
  const all = offAll();
  const pack = all[date];
  delete all[date];
  offSave(all);
  if (!pack) return;
  const keep = new Set(Object.values(all).flatMap((p) => p.files || []));
  try {
    const c = await caches.open(FILE_CACHE);
    for (const k of pack.files || []) if (!keep.has(k)) { const [sid, fid] = k.split('/'); await c.delete(fileKey(sid, fid)); fileMem.delete(fid); }
  } catch { /* sin almacenamiento */ }
}
// Al abrir la app: las descargas de listas que ya pasaron se borran solas.
function offCleanup() {
  const t = today();
  for (const [date] of Object.entries(offAll())) if (date < t) offRemove(date);
}
// Descarga todo lo de la lista. onStep(hechos, total) para mostrar el avance.
async function offDownload(date, items, onStep) {
  const ids = [...new Set(items.map((it) => it.songId).filter(Boolean))];
  const jobs = [];
  for (const id of ids) {
    filesOf.delete(id); // la lista de archivos más reciente
    const files = await songFiles(id).catch(() => []);
    files.forEach((f) => jobs.push([id, f]));
  }
  let done = 0;
  const fail = [];
  onStep(0, jobs.length);
  if (jobs.some(([, f]) => f.type === 'application/pdf')) await loadPdfJs().catch(() => {});
  for (const [id, f] of jobs) {
    try { await cacheFile(id, f); } catch { fail.push(f.name || 'archivo'); }
    onStep(++done, jobs.length);
  }
  // Los comentarios también quedan en la copia (se leen una vez).
  await Promise.all(items.map((it) => new Promise((res) => {
    let off = null;
    const t = setTimeout(() => { if (off) off(); res(); }, 4000);
    off = api.watchComments(date, it.id, () => { clearTimeout(t); setTimeout(() => off && off(), 0); res(); });
  })));
  const all = offAll();
  all[date] = { date, at: Date.now(), songs: ids, files: jobs.filter(([, f]) => !fail.includes(f.name || 'archivo')).map(([id, f]) => `${id}/${f.id}`) };
  offSave(all);
  return { total: jobs.length, fail };
}
// Interruptor «Offline» de las fechas en Inicio: enciende (descarga) o apaga (quita) esa lista.
const offJobs = new Map(); // fecha -> { done, total } mientras se descarga
async function offToggleDate(date, onChange) {
  if (offJobs.has(date)) return;
  if (offPack(date)) {
    if (!confirm('¿Quitar la descarga de esta lista del teléfono?')) return;
    await offRemove(date);
    onChange();
    toast('Descarga quitada');
    return;
  }
  if (!navigator.onLine) { toast('Necesitas internet para descargarla'); return; }
  offJobs.set(date, { done: 0, total: 0 });
  onChange();
  try {
    const items = await new Promise((res) => {
      let off = null, done = false;
      off = api.watchItems(date, (l) => { if (done) return; done = true; res(l); setTimeout(() => off && off(), 0); });
      if (done && off) off();
    });
    if (!items.length) toast('Esta lista aún no tiene cantos');
    else {
      const r = await offDownload(date, items, (d, t) => { offJobs.set(date, { done: d, total: t }); onChange(); });
      toast(r.fail.length ? 'Descargada, pero faltaron archivos' : '✓ Descargada');
      haptic(10);
    }
  } catch { toast('No se pudo descargar: revisa la conexión'); }
  offJobs.delete(date);
  onChange();
}
// Sin internet: en Inicio aparece «OFFLINE» bajo «ALABANZA» y solo las listas descargadas.
// Al volver el internet, todo normal (Inicio se redibuja).
let netWas = navigator.onLine;
function renderNetBanner() {
  if (navigator.onLine === netWas) return;
  netWas = navigator.onLine;
  const h = location.hash.replace(/^#/, '') || '/';
  if (h === '/' && user && me && isMember()) route();
}
addEventListener('online', renderNetBanner);
addEventListener('offline', renderNetBanner);

// ---- Transponer charts (acordes del PDF, armadura del pentagrama y charts de texto) ----
// semi: semitonos a subir (0–11). Los nombres nuevos se escriben con ♯ o ♭ según el tono destino.
const Transponer = (() => {
  const SH = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FL = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  // En C (sin ♯ ni ♭) lo más común en los charts: B♭, E♭, A♭ y C♯, F♯.
  const MIX = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const alt = (a) => (a === '♯' || a === '#' ? 1 : a === '♭' || a === 'b' ? -1 : 0);
  // Mayores que se escriben con bemoles (F, B♭, E♭, A♭, D♭, G♭).
  const FLAT_MAJ = new Set([5, 10, 3, 8, 1, 6]);
  // Armadura de cada mayor: + sostenidos, − bemoles.
  const SIG = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: -6, 5: -1, 10: -2, 3: -3, 8: -4, 1: -5 };
  const SIG_INV = Object.fromEntries(Object.entries(SIG).map(([pc, n]) => [n, Number(pc)]));
  SIG_INV[6] = 6; SIG_INV[7] = 1; SIG_INV[-7] = 11; SIG_INV[-6] = 6;

  // «E», «F#», «B♭», «Am», «C#m» → { pc, minor, major }
  function tono(k) {
    const m = /^\s*([A-G])(♯|#|♭|b)?\s*(m(?!aj))?/i.exec(String(k || ''));
    if (!m) return null;
    const pc = (BASE[m[1].toUpperCase()] + alt(m[2]) + 12) % 12;
    const minor = !!m[3];
    return { pc, minor, major: minor ? (pc + 3) % 12 : pc };
  }
  // Semitonos de «desde» a «hacia» (0 si falta alguno).
  function intervalo(desde, hacia) {
    const a = tono(desde), b = tono(hacia);
    if (!a || !b) return 0;
    return (b.pc - a.pc + 12) % 12;
  }
  const nombresPara = (hacia) => { const b = tono(hacia); return !b ? SH : b.major === 0 ? MIX : FLAT_MAJ.has(b.major) ? FL : SH; };
  const nota = (n, a, semi, names) => names[(BASE[n] + alt(a) + semi + 24) % 12];
  const RAIZ = /^([A-G])(♯|#|♭|b)?/;
  // Un acorde de texto: cambia la letra del principio y la del bajo («/X»).
  function acorde(s, semi, names) {
    return s.replace(RAIZ, (_, n, a) => nota(n, a, semi, names)).replace(/\/([A-G])(♯|#|♭|b)?/, (_, n, a) => '/' + nota(n, a, semi, names));
  }
  // ¿Es un acorde? (A, Am7, C#m7b5, Gmaj7, D/F#, Bsus4, Eadd9, F#ø, B°, Asus2/C#…)
  const ES_ACORDE = /^[A-G](♯|#|♭|b)?([Mm]aj|m|M|min|dim|aug|sus|add|°|ø|Δ|\+|-)?[0-9]*(\([^)]*\))?([#b♯♭+-]?[0-9]+|sus[24]?|add[0-9]+|[Mm]aj[0-9]*|m)*(\([^)]*\))?(\/[A-G](♯|#|♭|b)?)?$/;
  // Chart de texto: solo se tocan los renglones que son de acordes; si un acorde crece, usa los
  // espacios que le siguen para que lo demás no se corra.
  function chartTexto(txt, semi, names) {
    if (!semi) return txt;
    return String(txt).split('\n').map((line) => {
      const toks = line.trim().split(/\s+/).filter(Boolean);
      if (!toks.length) return line;
      const acordes = toks.filter((t) => ES_ACORDE.test(t.replace(/[|()]/g, '')) || /^[|:%.x/-]+$/.test(t));
      if (acordes.length / toks.length < 0.8) return line; // es letra
      let out = '';
      let debe = 0; // caracteres de más que hay que compensar
      for (const part of line.split(/(\s+)/)) {
        if (/^\s+$/.test(part)) { const keep = Math.max(1, part.length - debe); debe -= part.length - keep; out += ' '.repeat(keep); continue; }
        const neu = ES_ACORDE.test(part) ? acorde(part, semi, names) : part;
        debe += neu.length - part.length;
        out += neu;
      }
      return out;
    }).join('\n');
  }

  // ---------- PDF ----------
  // Dibuja ♯ o ♭ (vectores: se ve igual en cualquier teléfono). (x, y) = centro de la nota.
  function sost(ctx, x, y, sp) {
    const w = sp * 0.82, h = sp * 2.9;
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(1, sp * 0.11);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.18, y - h / 2 + sp * 0.12); ctx.lineTo(x - w * 0.18, y + h / 2);
    ctx.moveTo(x + w * 0.18, y - h / 2); ctx.lineTo(x + w * 0.18, y + h / 2 - sp * 0.12);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.5, sp * 0.3);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y - sp * 0.32 + sp * 0.12); ctx.lineTo(x + w / 2, y - sp * 0.32 - sp * 0.12);
    ctx.moveTo(x - w / 2, y + sp * 0.42 + sp * 0.12); ctx.lineTo(x + w / 2, y + sp * 0.42 - sp * 0.12);
    ctx.stroke();
    ctx.restore();
  }
  function bemol(ctx, x, y, sp) {
    sp *= 1.18; // del tamaño de los bemoles de los charts
    ctx.save();
    ctx.lineWidth = Math.max(1, sp * 0.12);
    ctx.beginPath();
    ctx.moveTo(x - sp * 0.3, y - sp * 1.9); ctx.lineTo(x - sp * 0.3, y + sp * 0.5);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.2, sp * 0.2);
    ctx.beginPath();
    ctx.moveTo(x - sp * 0.3, y - sp * 0.05);
    ctx.bezierCurveTo(x + sp * 0.15, y - sp * 0.55, x + sp * 0.75, y - sp * 0.3, x + sp * 0.35, y + sp * 0.1);
    ctx.lineTo(x - sp * 0.3, y + sp * 0.5);
    ctx.stroke();
    ctx.restore();
  }
  // ♯ y ♭ de los acordes (cuando la letra del PDF no los trae). x = borde izquierdo, cy = centro,
  // S = tamaño de la letra.
  function sostAcorde(ctx, x, cy, S) {
    const w = S * 0.36, h = S * 0.6;
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(1, S * 0.05);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.36, cy - h / 2 + S * 0.03); ctx.lineTo(x + w * 0.36, cy + h / 2);
    ctx.moveTo(x + w * 0.64, cy - h / 2); ctx.lineTo(x + w * 0.64, cy + h / 2 - S * 0.03);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.2, S * 0.085);
    ctx.beginPath();
    ctx.moveTo(x, cy - S * 0.1 + S * 0.035); ctx.lineTo(x + w, cy - S * 0.1 - S * 0.035);
    ctx.moveTo(x, cy + S * 0.12 + S * 0.035); ctx.lineTo(x + w, cy + S * 0.12 - S * 0.035);
    ctx.stroke();
    ctx.restore();
  }
  function bemolAcorde(ctx, x, cy, S) {
    const xs = x + S * 0.04, top = cy - S * 0.42, bot = cy + S * 0.2;
    ctx.save();
    ctx.lineWidth = Math.max(1, S * 0.055);
    ctx.beginPath(); ctx.moveTo(xs, top); ctx.lineTo(xs, bot); ctx.stroke();
    ctx.lineWidth = Math.max(1.2, S * 0.075);
    ctx.beginPath();
    ctx.moveTo(xs, cy - S * 0.02);
    ctx.bezierCurveTo(xs + S * 0.1, cy - S * 0.14, xs + S * 0.3, cy - S * 0.1, xs + S * 0.2, cy + S * 0.04);
    ctx.lineTo(xs, bot);
    ctx.stroke();
    ctx.restore();
  }
  // ¿La letra del PDF trae este signo? Con otra letra de respaldo el ancho cambiaría.
  const glifos = new Map();
  function tieneGlifo(font, ch) {
    font = String(font).split(',')[0];
    const k = font + '|' + ch;
    if (glifos.has(k)) return glifos.get(k);
    const c = document.createElement('canvas').getContext('2d');
    c.font = `40px ${font}, monospace`; const a = c.measureText(ch).width;
    c.font = `40px ${font}, serif`; const b = c.measureText(ch).width;
    c.font = `40px ${font}, sans-serif`; const s = c.measureText(ch).width;
    const ok = Math.abs(a - b) < 0.05 && Math.abs(a - s) < 0.05;
    glifos.set(k, ok);
    return ok;
  }
  // Posición de cada ♯ y ♭ de la armadura en clave de sol (pasos desde la 1.ª línea, de abajo).
  const POS_SOST = [8, 5, 9, 6, 3, 7, 4];
  const POS_BEM = [4, 7, 3, 6, 2, 5, 1];

  // Renglones del pentagrama: 5 líneas largas y parejas. Devuelve [{ ys:[5], sp, t, x0, x1 }].
  function pentagramas(img, W, H) {
    const d = img.data;
    const dark = (x, y) => { const i = (y * W + x) * 4; return d[i] + d[i + 1] + d[i + 2] < 480 && d[i + 3] > 100; };
    // Filas casi negras a lo largo (una línea del pentagrama cruza la página).
    const filas = [];
    const xs = [];
    for (let k = 0; k < 24; k++) xs.push(Math.round(W * (0.1 + 0.8 * (k / 23))));
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (const x of xs) if (dark(x, y) || (x + 1 < W && dark(x + 1, y)) || (x > 0 && dark(x - 1, y))) n++;
      if (n >= 18) filas.push(y);
    }
    const lineas = [];
    for (const y of filas) {
      const last = lineas[lineas.length - 1];
      if (last && y - last.b <= 1) last.b = y; else lineas.push({ a: y, b: y });
    }
    const cs = lineas.map((l) => ({ y: (l.a + l.b) / 2, t: l.b - l.a + 1 }));
    const out = [];
    for (let i = 0; i + 4 < cs.length; i++) {
      const g = cs.slice(i, i + 5);
      const gaps = g.slice(1).map((c, k) => c.y - g[k].y);
      const sp = gaps.reduce((a, b) => a + b, 0) / 4;
      if (sp < 4 || gaps.some((x) => Math.abs(x - sp) > sp * 0.18)) continue;
      // Bordes: donde empieza y termina la línea del medio.
      const ym = Math.round(g[2].y);
      let x0 = 0; while (x0 < W && !dark(x0, ym)) x0++;
      let x1 = W - 1; while (x1 > 0 && !dark(x1, ym)) x1--;
      out.push({ ys: g.map((c) => c.y), sp, t: Math.max(1, Math.round(g.reduce((a, c) => a + c.t, 0) / 5)), x0, x1 });
      i += 4;
    }
    return out;
  }
  // Manchas de tinta (sin las líneas del pentagrama) entre xA y xB: columnas con tinta agrupadas.
  function manchas(img, W, st, xA, xB) {
    const d = img.data;
    const top = Math.max(0, Math.round(st.ys[0] - st.sp * 2.2));
    const bot = Math.round(st.ys[4] + st.sp * 1.6);
    const enLinea = (y) => st.ys.some((ly) => Math.abs(y - ly) <= st.t / 2 + 0.6);
    // Cada figura por separado (piezas de tinta conectadas), aunque dos figuras se toquen en vertical
    // (un ♭ junto al compás, una caja de «Coro» encima). Las filas de las líneas no cuentan como
    // tinta, pero una figura que las cruza sigue siendo una sola.
    const X0 = Math.max(0, xA), X1 = Math.min(W - 1, xB), w = X1 - X0 + 1;
    const filas = [];
    for (let y = top; y <= bot; y++) if (!enLinea(y)) filas.push(y);
    const R = filas.length;
    if (w <= 0 || !R) return [];
    const par = new Int32Array(w * R).fill(-1);
    const raiz = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const une = (a, b) => { a = raiz(a); b = raiz(b); if (a !== b) par[a < b ? b : a] = a < b ? a : b; };
    for (let r = 0; r < R; r++) {
      const y = filas[r];
      const pega = r > 0 && y - filas[r - 1] <= st.t + 3;
      const fila = y * W;
      for (let c = 0; c < w; c++) {
        const i = (fila + X0 + c) * 4;
        if (!(d[i] + d[i + 1] + d[i + 2] < 360 && d[i + 3] > 100)) continue;
        const id = r * w + c;
        par[id] = id;
        if (c > 0 && par[id - 1] >= 0) une(id, id - 1);
        if (pega) {
          const up = id - w;
          if (par[up] >= 0) une(id, up);
          if (c > 0 && par[up - 1] >= 0) une(id, up - 1);
          if (c + 1 < w && par[up + 1] >= 0) une(id, up + 1);
        }
      }
    }
    const comp = new Map();
    for (let r = 0; r < R; r++) for (let c = 0; c < w; c++) {
      const id = r * w + c;
      if (par[id] < 0) continue;
      const k = raiz(id);
      const x = X0 + c, y = filas[r];
      const m = comp.get(k);
      if (!m) comp.set(k, { x0: x, x1: x, a: y, b: y, n: 1 });
      else { if (x < m.x0) m.x0 = x; if (x > m.x1) m.x1 = x; if (y > m.b) m.b = y; m.n++; }
    }
    // Lo que queda del todo arriba o abajo del pentagrama (números de compás, letras, cajas de
    // sección) no es armadura ni barra.
    const res = [...comp.values()]
      .filter((m) => m.n >= 3 && m.b >= st.ys[0] - st.sp * 0.6 && m.a <= st.ys[4] + st.sp * 0.6)
      .sort((p, q) => p.x0 - q.x0);
    // Piezas sueltas de un mismo signo (la panza de un ♭ separada de su palo por un trazo muy fino):
    // una mancha baja, pegada y dentro de la altura de la anterior es parte de ella.
    const out = [];
    for (const m of res) {
      const p = out[out.length - 1];
      if (p && m.x0 - p.x1 <= Math.max(2, st.sp * 0.65) && m.b - m.a < st.sp * 1.2 && m.a >= p.a - 1 && m.b <= p.b + Math.max(2, st.sp * 0.4) && p.b - p.a >= st.sp * 1.5 && p.x1 - p.x0 < st.sp * 0.6) {
        p.x1 = m.x1; p.n += m.n;
      } else out.push(m);
    }
    return out;
  }
  // Busca una armadura (♯ o ♭ en su posición) empezando en la mancha «i». Devuelve { n, tipo, ms }.
  function armaduraDesde(ms, i, st) {
    const y1 = st.ys[4];
    const paso = (s) => y1 - s * (st.sp / 2);
    for (const tipo of ['s', 'b']) {
      const pos = tipo === 's' ? POS_SOST : POS_BEM;
      const ok = [];
      for (let k = 0; k < 7 && i + k < ms.length; k++) {
        const m = ms[i + k];
        const w = m.x1 - m.x0 + 1, h = m.b - m.a + 1;
        if (w < st.sp * 0.35 || w > st.sp * 1.4 || h < st.sp * 1.9 || h > st.sp * 4.3) break;
        if (k && m.x0 - ok[k - 1].x1 > st.sp * 1.1) break;
        const cy = tipo === 's' ? (m.a + m.b) / 2 : m.b - st.sp * 0.5;
        if (Math.abs(cy - paso(pos[k])) > st.sp * 0.55) break;
        ok.push(m);
      }
      if (ok.length) return { n: ok.length, tipo, ms: ok };
    }
    return null;
  }
  // Transpone las armaduras de una página ya dibujada en «ctx».
  function armaduras(ctx, semi, names) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    const img = ctx.getImageData(0, 0, W, H);
    const sts = pentagramas(img, W, H);
    const hechos = [];
    const mapas = [];
    // Hace lugar para una armadura más larga: lo que sigue en el renglón (compás, notas, acordes,
    // letra) se recorre a la derecha y se angosta un poco, hasta el final del pentagrama.
    const hacerLugar = (st, si, xS, xE, falta, xA, papel, xMin) => {
      // La franja empieza y termina en una fila sin tinta (así no se parte un título o una letra):
      // se busca desde el borde (mitad entre renglones) hacia el pentagrama.
      // (Solo cuenta la tinta oscura: una marca de agua gris clara no corta nada.)
      const vacia = (y) => { for (let x = xS; x < xE; x++) { const i = (y * W + x) * 4; if (img.data[i] + img.data[i + 1] + img.data[i + 2] < 420) return false; } return true; };
      // Los acordes de arriba son de este renglón y la letra de abajo también: la franja empieza
      // debajo de la letra del renglón anterior y termina antes de los acordes del siguiente.
      let top = Math.max(0, Math.round(si > 0 ? Math.min(sts[si - 1].ys[4] + st.sp * 3, (sts[si - 1].ys[4] + st.ys[0]) / 2) : st.ys[0] - st.sp * 7));
      while (top < st.ys[0] - st.sp * 1.5 && !vacia(top)) top++;
      let bot = Math.min(H - 1, Math.round(si < sts.length - 1 ? Math.max(sts[si + 1].ys[0] - st.sp * 3, (st.ys[4] + sts[si + 1].ys[0]) / 2) : st.ys[4] + st.sp * 7));
      while (bot > st.ys[4] + st.sp * 1.5 && !vacia(bot)) bot--;
      // Sin un borde limpio se partiría algo: mejor no recorrer (la armadura se aprieta).
      if (!vacia(top) || !vacia(bot)) return false;
      // El corte va en una columna sin tinta (fuera de las líneas), así no se parte un recuadro
      // como «Melodía» que pase por ahí. Si no hay, la franja se achica para dejarlo afuera.
      const linea = (y) => st.ys.some((ly) => Math.abs(y - ly) <= st.t / 2 + 1);
      const tinta = (x, y) => { const i = (y * W + x) * 4; return img.data[i] + img.data[i + 1] + img.data[i + 2] < 420; };
      const colLibre = (x) => { for (let y = top; y <= bot; y++) if (!linea(y) && tinta(x, y)) return false; return true; };
      let x = xS;
      while (x > xMin && !colLibre(x)) x--;
      if (colLibre(x)) xS = x;
      else {
        for (let y = top; y < st.ys[0] - st.t; y++) if (tinta(xS, y)) top = y + 1;
        for (let y = bot; y > st.ys[4] + st.t; y--) if (tinta(xS, y)) bot = y - 1;
      }
      const w = xE - xS, h = bot - top;
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      tmp.getContext('2d').drawImage(ctx.canvas, xS, top, w, h, 0, 0, w, h);
      ctx.save();
      ctx.fillStyle = papel;
      ctx.fillRect(xS, top, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tmp, 0, 0, w, h, xS + falta, top, w - falta, h);
      // Las líneas del pentagrama en el hueco nuevo (con su color limpio de antes de la armadura).
      for (const ly of st.ys) {
        for (let y = Math.floor(ly - st.t / 2 - 0.75); y <= Math.ceil(ly + st.t / 2 + 0.75); y++) {
          const s = (y * W + Math.max(0, xA - 4)) * 4;
          ctx.fillStyle = `rgb(${img.data[s]},${img.data[s + 1]},${img.data[s + 2]})`;
          ctx.fillRect(xS, y, falta + 1, 1);
        }
      }
      ctx.restore();
      mapas.push({ top, bot, xS, d: falta, f: (w - falta) / w });
      return true;
    };
    for (let si = 0; si < sts.length; si++) {
      const st = sts[si];
      const ms = manchas(img, W, st, st.x0, st.x1);
      // 1) Al inicio del renglón: la clave es la primera mancha; la armadura viene después.
      const lugares = [];
      // (Antes de la clave puede haber una llave o marquitas del sistema: la clave es la primera
      // mancha muy alta.)
      const clave = ms.slice(0, 5).findIndex((m) => m.b - m.a >= st.sp * 4.5);
      if (ms.length > 1) {
        // Piezas de la misma clave (en tamaño chico se parte) no cuentan.
        let i = clave >= 0 ? clave + 1 : 1;
        if (clave >= 0) while (ms[i] && ms[i].x0 < ms[clave].x1 - 1) i++;
        lugares.push({ i });
      }
      // 2) Después de una doble barra (cambio de tono a la mitad o al final del renglón).
      ms.forEach((m, i) => {
        const w = m.x1 - m.x0 + 1, h = m.b - m.a + 1;
        const barra = w <= Math.max(3, st.sp * 0.45) && h >= st.sp * 3.6;
        const sig = ms[i + 1];
        if (barra && sig && sig.x0 - m.x1 < st.sp * 1.1 && (sig.x1 - sig.x0) <= Math.max(3, st.sp * 0.45) && sig.b - sig.a >= st.sp * 3.6) lugares.push({ i: i + 2 });
      });
      // De derecha a izquierda: si hay que hacer lugar, no cambia la posición de los que faltan.
      lugares.sort((a, b) => b.i - a.i);
      for (const l of lugares) {
        // Los becuadros que cancelan la armadura anterior se dejan como están.
        let i = l.i;
        let arm = armaduraDesde(ms, i, st);
        if (!arm) continue;
        const n0 = arm.tipo === 's' ? arm.n : -arm.n;
        const mayor = SIG_INV[n0];
        if (mayor == null) continue;
        // F♯ o G♭ (6): como escriba el tono principal (con ♯ o con ♭).
        const pcN = (mayor + semi) % 12;
        const n1 = pcN === 6 ? (names === SH ? 6 : -6) : SIG[pcN];
        // Espacio: desde la 1.ª ♯/♭ hasta la siguiente tinta, o hasta el final del renglón.
        const ultima = arm.ms[arm.n - 1];
        const sigM = ms[ms.indexOf(ultima) + 1];
        const alFinal = !sigM;
        const xA = arm.ms[0].x0;
        const pasoStd = arm.n > 1 ? (ultima.x0 - arm.ms[0].x0) / (arm.n - 1) : st.sp * 1.15;
        const cuantos = Math.abs(n1);
        const necesita = cuantos ? (cuantos - 1) * pasoStd + st.sp * 0.95 : 0;
        let xFin = sigM ? sigM.x0 - st.sp * 0.5 : st.x1 - st.sp * 0.15;
        // Al final del renglón (aviso del cambio de tono): si no cabe, el pentagrama se alarga un poco.
        let extender = 0;
        if (alFinal && xA + necesita > xFin) { extender = Math.min(W - 4 - st.x1, Math.ceil(xA + necesita - xFin + st.sp * 0.3)); xFin += extender; }
        const pi = (Math.round(st.ys[0] - st.sp * 0.5) * W + Math.max(0, xA - 3)) * 4;
        const pr = img.data[pi], pg = img.data[pi + 1], pb = img.data[pi + 2];
        // A la mitad o al inicio del renglón: si no cabe, se hace lugar recorriendo lo que sigue.
        if (!alFinal && cuantos && xA + necesita > xFin) {
          const falta = Math.ceil(xA + necesita - xFin + st.sp * 0.25);
          const xS = Math.max(ultima.x1 + 1, Math.round(sigM.x0 - st.sp * 0.3));
          const xE = Math.min(W - 1, st.x1 + 2);
          if (xE - xS > falta * 5 && hacerLugar(st, si, xS, xE, falta, xA, `rgb(${pr},${pg},${pb})`, ultima.x1 + 2)) xFin += falta;
        }
        const disp = xFin - xA;
        let paso = pasoStd, k = 1;
        if (cuantos > 1 && necesita > disp) {
          paso = Math.max(st.sp * 0.58, (disp - st.sp * 0.85) / (cuantos - 1));
          k = Math.max(0.6, Math.min(1, paso / pasoStd + 0.1));
        }
        // Borra la armadura vieja con el color del papel (un poco más ancho para no dejar restos),
        // sin tocar las líneas del pentagrama.
        const xB = Math.round(Math.max(ultima.x1 + 3, Math.min(xFin, xA + st.sp * 0.4 + (cuantos - 1) * paso + st.sp * 0.6)));
        const yA = Math.min(...arm.ms.map((m) => m.a)) - 5, yB = Math.max(...arm.ms.map((m) => m.b)) + 4;
        const rx = Math.max(0, xA - 3), rw = Math.min(W - rx, xB - rx + 1), ry = Math.max(0, yA), rh = Math.min(H - ry, yB - ry);
        const part = ctx.getImageData(rx, ry, rw, rh);
        const enLinea = (y) => st.ys.some((ly) => Math.abs(y - ly) <= st.t / 2 + 0.75);
        for (let yy = 0; yy < rh; yy++) {
          if (enLinea(ry + yy)) {
            // En las filas de cada línea: el color limpio de esa misma línea (tomado justo antes de la
            // armadura), así se borran los trazos de los ♯/♭ que la cruzaban y donde el pentagrama
            // se alarga queda igual.
            const src = ((ry + yy) * W + Math.max(0, xA - 4)) * 4;
            for (let xx = 0; xx < rw; xx++) { const o = (yy * rw + xx) * 4; part.data[o] = img.data[src]; part.data[o + 1] = img.data[src + 1]; part.data[o + 2] = img.data[src + 2]; part.data[o + 3] = 255; }
            continue;
          }
          for (let xx = 0; xx < rw; xx++) { const o = (yy * rw + xx) * 4; part.data[o] = pr; part.data[o + 1] = pg; part.data[o + 2] = pb; part.data[o + 3] = 255; }
        }
        ctx.putImageData(part, rx, ry);
        // La armadura nueva.
        if (cuantos) {
          ctx.strokeStyle = '#000';
          const pos = n1 > 0 ? POS_SOST : POS_BEM;
          for (let j = 0; j < cuantos; j++) {
            const x = xA + st.sp * 0.4 * k + j * paso;
            const y = st.ys[4] - pos[j] * (st.sp / 2);
            if (n1 > 0) sost(ctx, x, y, st.sp * k); else bemol(ctx, x, y, st.sp * k);
          }
        }
        hechos.push({ desde: n0, hacia: n1, y: Math.round(st.ys[0]), x: xA, top: st.ys[0], bot: st.ys[4] });
      }
    }
    hechos.sts = sts; // los renglones, para saber qué texto está encima de un pentagrama
    hechos.mapas = mapas; // dónde se recorrió el renglón (los acordes se mueven igual)
    return hechos;
  }

  // Un texto del PDF partido en acordes: «Cm7 B♭» → Cm7, B♭; «B♭/DE♭» (dos acordes pegados) →
  // B♭/D, E♭. Si alguna parte no es acorde («Có», «Génesis», «CHORUS») → null: es letra o título.
  const PIEZA = /[A-G](?:♯|#|♭|b)?[^\sA-G/]*(?:\/[A-G](?:♯|#|♭|b)?)?/g;
  const sufijoOk = (s) => /^[mM0-9()+\-−°øΔ#b♯♭,.\u00B0\u2070-\u209F\uE000-\uF8FF]*$/.test(s.replace(/maj|min|dim|aug|sus|add|alt|omit|no/gi, ''));
  function piezasAcorde(str) {
    const out = [];
    const re = /\S+/g;
    let t;
    while ((t = re.exec(str))) {
      const tok = t[0];
      const ps = [...tok.matchAll(PIEZA)];
      if (!ps.length || ps.map((p) => p[0]).join('') !== tok) return null;
      for (const p of ps) {
        const raiz = RAIZ.exec(p[0])[0];
        if (!sufijoOk(p[0].slice(raiz.length).split('/')[0])) return null;
        out.push({ i: t.index + p.index, txt: p[0] });
      }
    }
    return out.length ? out : null;
  }
  const TONALIDAD = /^(\s*(?:Tonalidad|Tono|Key)\s*:?\s*)([A-G](?:♯|#|♭|b)?)(m?)\s*$/i;

  // Según el programa (y la versión de pdf.js), «E♭m7» puede llegar partido en «E», «♭», «m7»:
  // se juntan los pedazos seguidos del mismo renglón.
  function unirPedazos(items) {
    const out = [];
    for (let k = 0; k < items.length; k++) {
      let it = items[k];
      while (it.str && it.str.trim() && k + 1 < items.length) {
        const nx = items[k + 1];
        if (!nx.str || !nx.str.trim() || /^\s/.test(nx.str) || /\s$/.test(it.str)) break;
        const h = it.height || 1;
        const gap = nx.transform[4] - (it.transform[4] + it.width);
        if (Math.abs(nx.transform[5] - it.transform[5]) > h * 0.25 || gap < -h * 0.1 || gap > h * 0.12 || Math.abs((nx.height || h) - h) > h * 0.3) break;
        it = { ...it, str: it.str + nx.str, width: nx.transform[4] + nx.width - it.transform[4] };
        k++;
      }
      out.push(it);
    }
    return out;
  }

  // Acordes del PDF: solo la letra (con su ♯/♭) y el bajo; lo pegado (m, 7, 9, Δ…) queda igual.
  function acordesPdf(ctx, tc, vp, semi, names, Util, arms = []) {
    tc = { ...tc, items: unirPedazos(tc.items) };
    // ♯ o ♭ según la armadura (ya transpuesta) del renglón donde está el acorde.
    const nombresEn = (x, y) => {
      const delRenglon = arms.filter((a) => y < a.top + 2 && y > a.top - (a.bot - a.top) * 1.8);
      if (!delRenglon.length) return names;
      const a = delRenglon.filter((r) => r.x <= x + 2).sort((p, q) => q.x - p.x)[0] || delRenglon.sort((p, q) => p.x - q.x)[0];
      return a.hacia < 0 ? FL : a.hacia > 0 ? SH : MIX;
    };
    // El tamaño de los acordes: el texto más común que empieza con A–G (los títulos y cuadros de
    // sección tienen otro tamaño).
    const cuenta = {};
    for (const it of tc.items) if (RAIZ.test(it.str) && it.str.length <= 12) { const h = it.height.toFixed(1); cuenta[h] = (cuenta[h] || 0) + 1; }
    const hAc = Number(Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0]?.[0] || 0);
    let n = 0;
    let nm = names;
    // Solo el texto que está encima de un pentagrama (la letra va debajo y los títulos lejos).
    const sts = arms.sts || [];
    const enZona = (y) => !sts.length || sts.some((st) => y > st.ys[0] - st.sp * 5.5 && y < st.ys[0] + st.sp * 0.5);
    // ra: ancho real del texto en el PDF ÷ ancho con la letra que tiene el teléfono (si el PDF no
    // trae todas las letras, el teléfono usa otra parecida y así se mantiene el tamaño).
    // Ancho de una nota nueva («C♯»): la letra y el ♯/♭ chico (de la letra del PDF o dibujado).
    const anchoNota = (neu, size, font) => {
      ctx.font = `${size}px ${font}`;
      const wL = ctx.measureText(neu[0]).width;
      const signo = neu.slice(1);
      if (!signo) return wL;
      if (!tieneGlifo(font, signo)) return wL + size * (signo === '♯' ? 0.42 : 0.34);
      ctx.font = `${size * 0.72}px ${font}`;
      return wL + ctx.measureText(signo).width;
    };
    // Color del papel junto a una letra: la primera muestra alrededor que no sea tinta (una sola
    // podría caer sobre la «/» del bajo; y sobre una marca de agua gris se respeta su gris).
    const papel = (x, y, size) => {
      let best = null, lum = -1;
      for (const [dx, dy] of [[-3, -0.4], [-3, 0.25], [size * 0.3, -1.05], [size * 0.3, 0.3], [-size * 0.5, -0.4]]) {
        const px = ctx.getImageData(Math.max(0, Math.round(x + dx)), Math.max(0, Math.round(y + dy * size)), 1, 1).data;
        const l = px[0] + px[1] + px[2];
        if (l > 480) return `rgb(${px[0]},${px[1]},${px[2]})`;
        if (l > lum) { lum = l; best = px; }
      }
      return `rgb(${best[0]},${best[1]},${best[2]})`;
    };
    // Cambia una nota (la del acorde o la del bajo) en su lugar. «extra»: espacio de más que se
    // hizo a la derecha (lo que seguía se corrió).
    const pintar = (x0, y, size, font, pre, viejo, ra = 1, extra = 0) => {
      ctx.font = `${size}px ${font}`;
      const x = x0 + (pre ? ctx.measureText(pre).width * ra : 0);
      const wOld = ctx.measureText(viejo).width * ra;
      const neu = acorde(viejo, semi, nm);
      ctx.fillStyle = papel(x, y, size);
      // Hasta un poco debajo de la línea de las letras: el ♯ viejo baja más que la letra.
      ctx.fillRect(x - 1, y - size * 0.82, wOld + 1.5, viejo.length > 1 ? size * 1.1 : size * 0.97);
      const hueco = wOld + extra;
      // La letra igual; el ♯ o ♭ un poco más chico y arriba (como en los charts), así cabe mejor.
      ctx.fillStyle = '#000';
      const letra = neu[0], signo = neu.slice(1);
      ctx.font = `${size}px ${font}`;
      const wL = ctx.measureText(letra).width;
      // Si la letra del PDF no trae el ♯ o el ♭ (los PDF solo guardan las letras que usan), se dibuja.
      const vector = signo && !tieneGlifo(font, signo);
      const wNew = anchoNota(neu, size, font) * ra;
      ctx.save();
      // Más angosto: se pega a lo que sigue (m, 7, Δ…). Más ancho: se angosta un poco para caber.
      ctx.translate(wNew < hueco ? x + (hueco - wNew) : x, y);
      ctx.scale(wNew > hueco + size * 0.08 ? ra * (hueco + size * 0.08) / wNew : ra, 1);
      ctx.font = `${size}px ${font}`;
      ctx.fillText(letra, 0, 0);
      if (signo && vector) { ctx.strokeStyle = '#000'; (signo === '♯' ? sostAcorde : bemolAcorde)(ctx, wL + size * 0.04, -size * 0.47, size); }
      else if (signo) { ctx.font = `${size * 0.72}px ${font}`; ctx.fillText(signo, wL, -size * 0.28); }
      ctx.restore();
    };
    // Dónde empieza el siguiente texto en el mismo renglón (para saber cuánto puede crecer un acorde).
    // Si un renglón se recorrió para hacer lugar a la armadura, los textos se mueven igual.
    const mapas = arms.mapas || [];
    // (Se mira el centro de la letra, no su base: la base puede caer justo en el borde de la franja.)
    const mapear = (x, y) => {
      let f = 1;
      for (const mp of mapas) if (y >= mp.top && y <= mp.bot && x >= mp.xS - 1) { x = mp.xS + mp.d + (x - mp.xS) * mp.f; f *= mp.f; }
      return [x, f];
    };
    const lugar = (it) => { const m = Util.transform(vp.transform, it.transform); const [x, f] = mapear(m[4], m[5] - Math.hypot(m[2], m[3]) * 0.35); m[4] = x; return [m, f]; };
    const pos = tc.items.map((it) => { const [m, f] = lugar(it); return { x: m[4], y: m[5], w: (it.width || 0) * vp.scale * f, vacio: !it.str || !it.str.trim(), acorde: Math.abs(it.height - hAc) <= 0.6 && RAIZ.test(it.str || '') && !!piezasAcorde(it.str) }; });
    // El siguiente texto en el renglón («soloAcordes»: el siguiente acorde; lo de en medio, como el
    // «m» o el «⁷» sueltos, es parte de este).
    const siguienteX = (k, x, y, size, soloAcordes) => {
      let best = Infinity;
      for (let j = 0; j < pos.length; j++) { const q = pos[j]; if (j !== k && !q.vacio && (!soloAcordes || q.acorde) && Math.abs(q.y - y) < size * 0.9 && q.x > x + 1 && q.x < best) best = q.x; }
      return best;
    };
    // Dónde termina de verdad lo dibujado del acorde (aunque el «m», el «⁷» o el «¹¹» sean otros
    // textos del PDF): se sigue la tinta hacia la derecha hasta un hueco.
    const finTinta = (x0, y, size, tope) => {
      const W = ctx.canvas.width;
      const y0 = Math.max(0, Math.round(y - size * 1.1)), y1 = Math.round(y + size * 0.08);
      const xa = Math.max(0, Math.round(x0)), xb = Math.min(W - 1, Math.round(Math.min(tope, x0 + size * 3)));
      if (xb <= xa) return x0;
      const d = ctx.getImageData(xa, y0, xb - xa + 1, y1 - y0 + 1).data, w = xb - xa + 1;
      let ult = -1, hueco = 0;
      for (let c = 0; c < w; c++) {
        let tinta = false;
        for (let r = 0; r <= y1 - y0 && !tinta; r++) { const i = (r * w + c) * 4; if (d[i] + d[i + 1] + d[i + 2] < 420) tinta = true; }
        if (tinta) { ult = c; hueco = 0; } else if (++hueco > size * 0.28) break;
      }
      return Math.max(x0, xa + ult + 1);
    };
    // Cambia una pieza («Cm7», «B♭/D»). Si la nota crece (C → C♯) y a la derecha hay lugar, lo que
    // sigue (m7, Δ, /bajo…) se corre tal cual está dibujado; si no, la nota se angosta un poco.
    const pieza = (k, m, size, font, str, p, ra, finX) => {
      const pre = str.slice(0, p.i);
      ctx.font = `${size}px ${font}`;
      const x = m[4] + (pre ? ctx.measureText(pre).width * ra : 0);
      const wOld = ctx.measureText(p.txt).width * ra;
      const raiz = RAIZ.exec(p.txt)[0];
      const wRaiz = ctx.measureText(raiz).width * ra;
      nm = nombresEn(x, m[5]);
      const crece = anchoNota(acorde(raiz, semi, nm), size, font) * ra - wRaiz;
      let extra = 0, aire = 0;
      if (crece > size * 0.06) {
        // Un poquito de aire entre el ♯/♭ nuevo y lo que sigue (el «11» no se pega al signo).
        aire = Math.round(size * 0.06);
        // Fin de lo que se corre: el resto de la pieza, o si la pieza es solo la nota, lo pegado.
        // Hasta dónde puede llegar: el siguiente acorde (en el mismo texto o en otro).
        const tope = Math.min(finX, siguienteX(k, x + wOld - 1, m[5], size, true));
        const fin = finTinta(x + wOld - 1, m[5], size, tope - size * 0.15);
        const libre = Math.min(tope, siguienteX(k, fin - 1, m[5], size)) - x - size * 0.3;
        extra = Math.max(0, Math.min(crece + aire, libre - (fin - x)));
        if (extra >= 1 && fin - (x + wRaiz) > 1) {
          const xr = Math.round(x + wRaiz), xe = Math.ceil(fin + 1);
          const y0 = Math.max(0, Math.round(m[5] - size * 1.15)), h = Math.round(size * 1.5);
          const bloque = ctx.getImageData(xr, y0, xe - xr, h);
          ctx.fillStyle = papel(x, m[5], size);
          ctx.fillRect(xr, y0, Math.round(extra) + 1, h);
          ctx.putImageData(bloque, xr + Math.round(extra), y0);
          extra = Math.round(extra);
        }
      }
      pintar(m[4], m[5], size, font, pre, raiz, ra, Math.max(0, extra - Math.min(aire, extra / 3)));
      const b = /\/([A-G](?:♯|#|♭|b)?)/.exec(p.txt);
      if (b) pintar(m[4] + (wOld - wRaiz > 1 ? extra : 0), m[5], size, font, str.slice(0, p.i + b.index + 1), b[1], ra);
    };
    // Algunos programas (Finale) escriben el mismo texto dos veces encima para engrosarlo: se cambia
    // una sola vez.
    const vistos = new Set();
    for (let k = 0; k < tc.items.length; k++) {
      const it = tc.items[k];
      if (!it.str || !it.str.trim()) continue;
      const clave = it.str + '|' + Math.round(it.transform[4] * 2) + '|' + Math.round(it.transform[5] * 2);
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      const [m, fm] = lugar(it);
      // Si al PDF le falta una letra, la de respaldo es del mismo estilo (con o sin serifas).
      const fuente = `${it.fontName}, ${(tc.styles && tc.styles[it.fontName] && tc.styles[it.fontName].fontFamily) || 'sans-serif'}`;
      const size = Math.hypot(m[2], m[3]);
      if (!size) continue;
      ctx.font = `${size}px ${fuente}`;
      const wTodo = ctx.measureText(it.str).width;
      const ra = (wTodo > 0 && it.width > 0 ? Math.min(1.5, Math.max(0.67, (it.width * vp.scale) / wTodo)) : 1) * fm;
      // «Tonalidad Gm» del encabezado: también se cambia.
      const t = TONALIDAD.exec(it.str);
      if (t) { nm = names; pieza(k, m, size, fuente, it.str, { i: t[1].length, txt: t[2] + t[3] }, ra, Infinity); continue; }
      if (Math.abs(it.height - hAc) > 0.6 || !RAIZ.test(it.str) || !enZona(m[5])) continue;
      const ps = piezasAcorde(it.str);
      if (!ps) continue;
      for (let j = 0; j < ps.length; j++) {
        const p = ps[j];
        ctx.font = `${size}px ${fuente}`;
        const finX = ps[j + 1] ? m[4] + ctx.measureText(it.str.slice(0, ps[j + 1].i)).width * ra : Infinity;
        pieza(k, m, size, fuente, it.str, p, ra, finX);
        n++;
      }
    }
    return n;
  }
  // ¿En qué tono está el chart? (con su primera página ya dibujada en «ctx»)
  // 1) Si lo dice («Tonalidad Gm», «Tono: E», «Key: B♭»), eso.
  // 2) Si no, la armadura del primer renglón da la mayor o su menor relativa (1 ♯ = G o Em), y los
  //    acordes deciden cuál: cuántas veces aparece cada una, y más el primero y el último.
  // 3) Sin pentagrama (solo acordes), el acorde que más se repite (y el primero y el último).
  // Devuelve { pc, minor, por: 'texto' | 'armadura' | 'acordes', texto? } o null.
  function detectar(ctx, tc, vp, Util) {
    const items = unirPedazos(tc.items);
    for (const it of items) {
      const t = /^\s*(?:Tonalidad|Tono|Key)\s*:?\s*([A-G])(♯|#|♭|b)?\s*(m|min|menor|minor)?\s*$/i.exec(it.str || '');
      if (t) return { pc: (BASE[t[1].toUpperCase()] + alt(t[2]) + 12) % 12, minor: !!t[3], por: 'texto', texto: it.str.trim() };
    }
    const W = ctx.canvas.width, H = ctx.canvas.height;
    const img = ctx.getImageData(0, 0, W, H);
    const sts = pentagramas(img, W, H);
    let n0 = null;
    if (sts.length) {
      const st = sts[0];
      const ms = manchas(img, W, st, st.x0, st.x1);
      const clave = ms.slice(0, 5).findIndex((m) => m.b - m.a >= st.sp * 4.5);
      let i = clave >= 0 ? clave + 1 : 1;
      if (clave >= 0) while (ms[i] && ms[i].x0 < ms[clave].x1 - 1) i++;
      const arm = ms.length > 1 ? armaduraDesde(ms, i, st) : null;
      n0 = arm ? (arm.tipo === 's' ? arm.n : -arm.n) : 0;
    }
    // Los acordes en orden de lectura (renglón por renglón, de izquierda a derecha).
    const cuenta = {};
    for (const it of items) if (RAIZ.test(it.str) && it.str.length <= 12) { const h = it.height.toFixed(1); cuenta[h] = (cuenta[h] || 0) + 1; }
    const hAc = Number(Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0]?.[0] || 0);
    const enZona = (y) => !sts.length || sts.some((st) => y > st.ys[0] - st.sp * 5.5 && y < st.ys[0] + st.sp * 0.5);
    const ac = [];
    for (const it of items) {
      if (!it.str || Math.abs(it.height - hAc) > 0.6 || !RAIZ.test(it.str)) continue;
      const m = Util.transform(vp.transform, it.transform);
      if (!enZona(m[5])) continue;
      const ps = piezasAcorde(it.str);
      if (!ps) continue;
      for (const p of ps) {
        const r = RAIZ.exec(p.txt);
        const suf = p.txt.slice(r[0].length);
        ac.push({ pc: (BASE[r[1]] + alt(r[2]) + 12) % 12, minor: /^(m(?!aj)|min|-)/.test(suf), y: Math.round(m[5] / 8), x: m[4] });
      }
    }
    ac.sort((a, b) => a.y - b.y || a.x - b.x);
    const peso = (i) => (i === 0 || i === ac.length - 1 ? 3 : 1);
    if (n0 != null && SIG_INV[n0] != null) {
      const mayor = SIG_INV[n0], menor = (mayor + 9) % 12;
      let M = 0, mm = 0;
      ac.forEach((c, i) => { if (c.pc === mayor && !c.minor) M += peso(i); if (c.pc === menor && c.minor) mm += peso(i); });
      // (La mayor y su menor relativa tienen la misma armadura: las dos son posibles.)
      return { ...(mm > M ? { pc: menor, minor: true } : { pc: mayor, minor: false }), por: 'armadura', mayor, n: n0 };
    }
    if (!ac.length) return null;
    const puntos = new Map();
    ac.forEach((c, i) => { const k = c.pc + (c.minor ? 'm' : ''); puntos.set(k, (puntos.get(k) || 0) + peso(i)); });
    const [k] = [...puntos.entries()].sort((a, b) => b[1] - a[1])[0];
    return { pc: parseInt(k, 10), minor: /m$/.test(k), por: 'acordes' };
  }

  // ¿El tono que puso el moderador va con lo que se detectó en el PDF?
  // Por el texto: tiene que ser el mismo. Por la armadura: sirve la mayor o su menor relativa.
  // Solo por acordes (sin pentagrama) no se puede saber seguro: no se reclama.
  function coincide(key, d) {
    if (!d) return true;
    const k = tono(key);
    if (!k) return false;
    if (d.por === 'texto') return k.pc === d.pc && k.minor === d.minor;
    if (d.por === 'armadura') return k.major === d.mayor;
    return true;
  }

  // Una página: primero las armaduras (sobre la imagen limpia) y luego los acordes.
  async function pagina(ctx, page, vp, semi, hacia, Util) {
    if (!semi) return { acordes: 0, armaduras: [] };
    const names = nombresPara(hacia);
    const arms = armaduras(ctx, semi, names);
    const tc = await page.getTextContent();
    const n = acordesPdf(ctx, tc, vp, semi, names, Util, arms);
    // Notas de melodía escritas (cabezas de nota de los programas de partituras): esas no se mueven,
    // así que la app avisa.
    let notas = 0;
    for (const it of tc.items) for (const ch of it.str || '') if (ch >= '' && ch <= '') notas++;
    return { acordes: n, armaduras: arms, notas };
  }

  return { tono, intervalo, nombresPara, acorde, chartTexto, pagina, detectar, coincide };
})();

// ---- PDF: se dibuja dentro de la app con pdf.js (se carga solo la primera vez que hace falta) ----
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168';
let pdfjsP = null;
function loadPdfJs() {
  if (!pdfjsP) {
    pdfjsP = (async () => {
      const m = await import(`${PDFJS}/pdf.min.mjs`);
      // El «trabajador» se crea desde una copia local para que funcione desde esta dirección.
      const src = await (await fetch(`${PDFJS}/pdf.worker.min.mjs`)).text();
      m.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      return m;
    })();
    pdfjsP.catch(() => { pdfjsP = null; });
  }
  return pdfjsP;
}
// Cambiar de tono los charts en el lector (acordes y armadura del PDF, charts de texto). Apagado
// por decisión del equipo (2026-11-18): los charts se ven tal como se subieron. El motor sigue aquí
// porque la revisión del tono original (abajo) lo usa; con «true» se vuelve a activar todo.
const TRANSPONER = false;

// ¿En qué tono está un PDF? Se mira su primera página (lo que dice «Tonalidad…», la armadura y los
// acordes). Se recuerda por archivo para no repetirlo. null si no se puede saber.
const tonoPdfMem = new Map();
const tonoIgnorado = new Set(); // cantos donde el moderador dijo «Dejar así»
function tonoDelPdf(blob, fileId) {
  if (fileId && tonoPdfMem.has(fileId)) return tonoPdfMem.get(fileId);
  const p = (async () => {
    try {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 1224 / base.width });
      const cv = document.createElement('canvas');
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const d = Transponer.detectar(ctx, await page.getTextContent(), vp, lib.Util);
      doc.destroy();
      return d;
    } catch { return null; }
  })();
  if (fileId) tonoPdfMem.set(fileId, p);
  return p;
}
const tonoNombre = (pc, minor) => KEYS[pc] + (minor ? 'm' : '');
// Lo que se detectó, en palabras: el tono, y si fue por la armadura, también su relativo.
function tonoOpciones(d) {
  if (d.por !== 'armadura') return [tonoNombre(d.pc, d.minor)];
  const mayor = tonoNombre(d.mayor, false), menor = tonoNombre((d.mayor + 9) % 12, true);
  return d.minor ? [menor, mayor] : [mayor, menor];
}
const signosTxt = (n) => (!n ? 'sin ♯ ni ♭' : `${Math.abs(n)} ${n > 0 ? '♯' : '♭'}`);
// El primer PDF del canto y su tono (para revisar el tono original que puso el moderador).
async function tonoDelCanto(songId) {
  const f = (await songFiles(songId).catch(() => [])).find((x) => x.type === 'application/pdf');
  if (!f) return null;
  const d = await fileData(songId, f).catch(() => null);
  return d ? tonoDelPdf(d.blob, f.id) : null;
}

// tr = { semi, desde, hacia }: el PDF se ve en el tono de la lista (acordes y armadura).
async function renderPdf(box, blob, tr) {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  // Se dibuja con más detalle del necesario para que al hacer zoom se siga leyendo nítido.
  const w = Math.min(box.clientWidth || innerWidth, innerWidth);
  const dpr = Math.min(3, (devicePixelRatio || 1) * 1.5);
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    // Al transponer se dibuja con un mínimo de detalle: con figuras muy chicas no se reconocen bien
    // los ♯/♭ de la armadura (y además el chart se ve más nítido).
    const vp = page.getViewport({ scale: Math.min(4, Math.max((w * dpr) / base.width, tr && tr.semi ? 2 : 0)) });
    const cv = document.createElement('canvas');
    cv.width = Math.round(vp.width);
    cv.height = Math.round(vp.height);
    cv.className = 'cr-page';
    box.appendChild(cv);
    const ctx = cv.getContext('2d', tr && tr.semi ? { willReadFrequently: true } : undefined);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    if (tr && tr.semi) {
      try { const r = await Transponer.pagina(ctx, page, vp, tr.semi, tr.hacia, lib.Util); tr.acordes = (tr.acordes || 0) + r.acordes; tr.notas = (tr.notas || 0) + (r.notas || 0); }
      catch (e) { console.warn('No se pudo transponer la página', e); }
    }
  }
}

// Muestra un archivo (foto o PDF) en el lector. Si falla, explica por qué y da «Reintentar»
// (que lo vuelve a bajar de la nube, sin la copia guardada).
function showFile(fb, songId, f, tr) {
  fb.innerHTML = '<div class="cr-loading"><i></i></div>';
  const fail = (e) => {
    const incomplete = e && e.code === 'incompleto';
    const offline = !navigator.onLine;
    fb.innerHTML = `<div class="cr-msg"><b>${esc(f.name || 'Archivo')}</b><br>${offline ? 'Sin conexión: este archivo todavía no está guardado en el teléfono.'
      : incomplete ? 'Este archivo no terminó de subirse. Si al reintentar sigue igual, súbelo otra vez desde el canto (Chart › Subir foto o PDF).'
        : 'No se pudo mostrar este archivo.'}<br><button class="cr-retry" type="button">${ic('refresh')} Reintentar</button></div>`;
    fb.querySelector('.cr-retry').onclick = async () => {
      fileMem.delete(f.id);
      try { const c = await caches.open(FILE_CACHE); await c.delete(new URL(`__archivo/${songId}/${f.id}`, location.href).href); } catch { /* sin copia */ }
      showFile(fb, songId, f, tr);
    };
  };
  fileData(songId, f).then(async (d) => {
    if (d.type === 'application/pdf') {
      await renderPdf(fb, d.blob, tr);
      fb.querySelector('.cr-loading')?.remove();
      // Un PDF sin acordes que se puedan leer (escaneado o con notas): se avisa en qué tono está.
      if (tr && tr.semi && !tr.acordes) fb.insertAdjacentHTML('afterbegin', `<div class="cr-trnote">Este PDF no tiene acordes que se puedan cambiar: está en <b>${esc(tr.desde)}</b>.</div>`);
      // Las notas de una melodía escrita no se mueven (solo acordes y armadura): se avisa.
      else if (tr && tr.semi && tr.notas >= 12) fb.insertAdjacentHTML('afterbegin', `<div class="cr-trnote">Acordes y armadura en <b>${esc(tr.hacia)}</b>. Las notas de la melodía escrita siguen como en el original (<b>${esc(tr.desde)}</b>).</div>`);
      return;
    }
    // Una foto no se puede transponer sola: se avisa en qué tono está.
    if (tr && tr.semi) fb.insertAdjacentHTML('afterbegin', `<div class="cr-trnote">Esta foto está en <b>${esc(tr.desde)}</b> (la lista lo pide en ${esc(tr.hacia)}).</div>`);
    const img = new Image();
    img.className = 'cr-page';
    img.decoding = 'async';
    img.alt = f.name || 'Chart';
    img.onload = () => fb.querySelector('.cr-loading')?.remove();
    img.onerror = () => fail({ code: 'incompleto' });
    img.src = d.url;
    fb.appendChild(img);
  }).catch(fail);
}

// ---- Lector «Solo chart»: pantalla completa, un canto tras otro ----
// Cada canto se arma una sola vez y se queda listo (oculto) al cambiar: así pasar de uno a otro
// es instantáneo. Se preparan también el anterior y el siguiente. Deslizar ← → o tocar los
// números de abajo cambia de canto; «‹ Lista» vuelve.
let reader = null;
// ---- Marcas sobre el chart (dibujos y notas). Se guardan solo en este teléfono, por lista y
// canto, y se borran solas cuando pasa la fecha de la lista. ----
const INK_KEY = 'listas-marcas';
const inkAll = () => { try { return JSON.parse(localStorage.getItem(INK_KEY) || '{}') || {}; } catch { return {}; } };
function inkSaveAll(all) {
  try { localStorage.setItem(INK_KEY, JSON.stringify(all)); } catch { toast('El teléfono no tiene espacio para guardar más marcas'); }
}
(function inkCleanup() {
  const all = inkAll();
  const t = today();
  let changed = false;
  for (const k of Object.keys(all)) if (!all[k] || !all[k].date || all[k].date < t) { delete all[k]; changed = true; }
  if (changed) inkSaveAll(all);
})();
const INK_TOOLS = {
  rojo: { c: '#ff3b30', w: 4 },
  azul: { c: '#1e7fe0', w: 4 },
  resaltar: { c: '#ffd60a', w: 20, hl: true },
};
// mode: 'chart' (fotos, PDF y acordes) o 'letra' (solo la letra por partes, en grande).
const LYR_SIZE_KEY = 'listas-letra-tam';
// «Mi forma de ver»: cómo abre cada quien las listas enviadas en este teléfono.
const VER_KEY = 'listas-ver';
const VER_MODOS = [['chart', 'Solo chart', 'Acordes y partituras', 'score'], ['letra', 'Solo letra', 'La letra grande, por partes', 'type'], ['lista', 'Completa', 'La lista con todo: tonos, videos e indicaciones', 'list']];
function verPref() { try { const v = localStorage.getItem(VER_KEY); return VER_MODOS.some(([k]) => k === v) ? v : ''; } catch { return 'lista'; } }
function setVerPref(v) { try { localStorage.setItem(VER_KEY, v); } catch { /* sin almacenamiento */ } }
// Se pregunta una sola vez, al abrir la primera lista enviada. Si se cierra sin elegir, queda «Completa».
function askVer(done) {
  setVerPref('lista');
  openSheet(`<h2>¿Cómo quieres ver las listas?</h2><p class="muted small ver-sub">Así se abrirán en este teléfono. Puedes cambiarlo en Mi cuenta.</p>
    <div class="ver-ops">${VER_MODOS.map(([k, n, d, i], x) => `<button type="button" class="date-row ver-op enter" style="--i:${x}" data-ver="${k}"><span class="d">${ic(i)}</span><span class="t"><b>${n}</b><small>${d}</small></span></button>`).join('')}</div>`, (sh) => {
    sh.querySelector('.ver-ops').onclick = (e) => {
      const b = e.target.closest('[data-ver]');
      if (!b) return;
      setVerPref(b.dataset.ver);
      if ($('svView')) $('svView').querySelectorAll('button').forEach((x) => x.classList.toggle('pref', x.dataset.vm === b.dataset.ver));
      haptic();
      b.classList.add('sel');
      setTimeout(() => { closeSheet(); done(b.dataset.ver); }, 200);
    };
  });
}
function openChartReader({ songIds, start = 0, keys = {}, onClose, mode = 'chart', date = '' }) {
  const inkDate = date || today();
  closeChartReader(true);
  const ids = songIds.filter(Boolean);
  if (!ids.length) { toast('Esta lista aún no tiene cantos'); return; }
  const el = document.createElement('div');
  el.className = 'cr' + (mode === 'letra' ? ' cr-letra' : '');
  let lyrSize = 20;
  try { lyrSize = Number(localStorage.getItem(LYR_SIZE_KEY)) || 20; } catch { /* sin almacenamiento */ }
  el.style.setProperty('--lyr', lyrSize + 'px');
  const chart = mode !== 'letra';
  el.innerHTML = `<div class="cr-top"><button class="cr-back" data-crback>‹ Lista</button><button type="button" class="cr-title" data-crmenu aria-haspopup="true" aria-expanded="false"${ids.length > 1 ? '' : ' disabled'}><span class="cr-tl"><b></b>${ids.length > 1 ? ic('chevron') : ''}</span><small></small></button>${mode === 'letra' ? '<button class="cr-size" data-crsize="-2" aria-label="Letra más pequeña">A−</button><button class="cr-size" data-crsize="2" aria-label="Letra más grande">A+</button>' : '<button class="cr-inkbtn" data-crink aria-label="Marcar y escribir notas">' + ic('pencil') + '</button>'}<div class="cr-trseg" role="group" aria-label="Tono del chart" hidden><button data-crorig="1"></button><button data-crorig="0"></button></div><span class="cr-key"></span></div>
    <div class="cr-stage"><button class="cr-zoomreset" data-crzoom1 hidden>${ic('refresh')} 100%</button></div>
    ${chart ? `<div class="cr-tools" hidden>
      ${Object.entries(INK_TOOLS).map(([k, t], n) => `<button type="button" data-tool="${k}" class="${n ? '' : 'on'}" aria-label="${k}"><i style="background:${t.c}${t.hl ? ';opacity:.6;height:10px;border-radius:3px' : ''}"></i></button>`).join('')}
      <button type="button" data-tool="nota" aria-label="Escribir una nota"><b>T</b></button>
      <button type="button" data-tool="borrar" aria-label="Borrador">⌫</button>
      <button type="button" data-inkundo aria-label="Deshacer">${ic('undo')}</button>
      <button type="button" data-inkclear aria-label="Borrar todas las marcas de este canto">${ic('trash')}</button>
      <button type="button" class="done" data-crink aria-label="Terminar de marcar">${ic('check')}</button>
    </div>` : ''}
    <div class="cr-nav"><button data-crgo="-1" aria-label="Anterior">‹</button><div class="cr-strip">${ids.map((id, i) => `<button data-crto="${i}">${i + 1}</button>`).join('')}</div><button data-crgo="1" aria-label="Siguiente">›</button></div>`;
  document.body.appendChild(el);
  const stage = el.querySelector('.cr-stage');
  // Tocar el nombre del canto despliega el listado; al elegir uno, el lector pasa a ese canto.
  let menu = null;
  function cerrarMenu() {
    if (!menu) return;
    const m = menu;
    menu = null;
    m.classList.remove('open');
    el.querySelector('.cr-title').setAttribute('aria-expanded', 'false');
    setTimeout(() => m.remove(), 260);
  }
  function abrirMenu() {
    if (menu) { cerrarMenu(); return; }
    if (inking) setInking(false);
    menu = document.createElement('div');
    menu.className = 'cr-menu';
    menu.style.top = el.querySelector('.cr-top').offsetHeight + 'px';
    menu.innerHTML = `<div class="cr-mlist">${ids.map((id, i) => { const s = songById(id) || {}; const k = keys[id] || s.key || ''; return `<button type="button" class="${i === cur ? 'on' : ''}" data-crpick="${i}"${i === cur ? ' aria-current="true"' : ''}><i>${i + 1}</i><span><b>${esc(s.title || 'Canto')}</b>${s.author ? `<small>${esc(s.author)}</small>` : ''}</span>${k ? `<em>${esc(k)}</em>` : ''}</button>`; }).join('')}</div>`;
    menu.onclick = (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-crpick]');
      if (b) { const j = Number(b.dataset.crpick); show(j, j > cur ? 1 : -1); }
      haptic(6);
      cerrarMenu();
    };
    el.appendChild(menu);
    el.querySelector('.cr-title').setAttribute('aria-expanded', 'true');
    const act = menu.querySelector('.on');
    if (act) act.scrollIntoView({ block: 'nearest' });
    void menu.offsetWidth;
    menu.classList.add('open');
    haptic(6);
  }
  const built = new Map();
  let cur = -1;
  // false: cada chart se ve en el tono de la lista; true: tal como se subió.
  let original = false;
  const trDe = (id) => { if (!TRANSPONER) return null; const s = songById(id) || {}; const hacia = keys[id] || s.key || ''; const semi = original ? 0 : Transponer.intervalo(s.key, hacia); return semi ? { semi, desde: s.key, hacia } : null; };
  function build(i) {
    if (built.has(i) || i < 0 || i >= ids.length) return;
    const id = ids[i];
    const box = document.createElement('div');
    box.className = 'cr-song';
    box.innerHTML = '<div class="cr-loading"><i></i></div>';
    stage.appendChild(box);
    built.set(i, box);
    if (mode === 'letra') {
      // Solo la letra: cada parte con su color y cada diapositiva separada.
      const s = songById(id) || {};
      const secs = sectionsOf(s.text);
      // Cada parte es un bloque: su nombre en color y la letra limpia. El coro resalta; lo que va todo
      // entre paréntesis («Piano solo…») es una indicación y se ve más discreto.
      box.innerHTML = secs.map((x) => `<section class="ly k-${secKind(x.name)}${secKind(x.name) === 'coro' ? ' ly-coro' : ''}">${x.name ? `<h3>${esc(x.name)}</h3>` : ''}<div class="ly-b">${x.body.split(/\n\s*\n/).filter((t) => t.trim()).map((t) => `<p${/^\s*\([^()]*\)\s*$/.test(t) ? ' class="ly-ind"' : ''}>${esc(t.trim())}</p>`).join('')}</div></section>`).join('')
        || '<div class="cr-msg">Este canto aún no tiene letra.</div>';
      return;
    }
    songFiles(id).catch(() => []).then((all) => {
      const files = all.filter((f) => !isAudio(f)); // los audios de referencia no son charts
      const s = songById(id) || {};
      // .cr-zoom crece con el zoom (el teléfono deja recorrerlo con el dedo); encima van las marcas.
      box.innerHTML = '<div class="cr-zoom"><div class="cr-content"></div><svg class="cr-ink" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none"></svg><div class="cr-notes"></div></div>';
      const content = box.querySelector('.cr-content');
      for (const f of files) {
        const fb = document.createElement('div');
        fb.className = 'cr-file';
        content.appendChild(fb);
        showFile(fb, id, f, trDe(id));
      }
      const tx = trDe(id);
      if (s.chart) content.insertAdjacentHTML('beforeend', `<pre class="cr-chart">${esc(tx ? Transponer.chartTexto(s.chart, tx.semi, Transponer.nombresPara(tx.hacia)) : s.chart)}</pre>`);
      // En «Chart» solo van charts (la letra está en «Letra»): si este canto no tiene, solo se avisa.
      if (!files.length && !s.chart) content.innerHTML = `<div class="cr-msg"><b>${esc(s.title || 'Este canto')}</b><br>Todavía no tiene chart. Pasa al siguiente con ›</div>`;
      box.ink = inkLayer(box, id);
      if (built.get(cur) === box) syncInkUi();
    });
  }

  // ---- Marcas: cada canto guarda sus trazos y notas en coordenadas del documento (no de la
  // pantalla), así siguen en su lugar al hacer zoom. ----
  let inking = false;
  let tool = 'rojo';
  function inkLayer(box, songId) {
    const zoomEl = box.querySelector('.cr-zoom');
    const svg = box.querySelector('.cr-ink');
    const notesEl = box.querySelector('.cr-notes');
    const key = inkDate + '|' + songId;
    const d = inkAll()[key] || { date: inkDate, strokes: [], notes: [] };
    let vh = 1000;
    const save = () => {
      const all = inkAll();
      if (d.strokes.length || d.notes.length) all[key] = d; else delete all[key];
      inkSaveAll(all);
      syncInkUi();
    };
    const pathD = (p) => 'M' + p.reduce((a, v, i) => a + (i % 2 ? ',' : i ? ' L' : '') + v, '');
    const pathEl = (s) => `<path d="${pathD(s.p)}" stroke="${s.c}" stroke-width="${s.w}" fill="none" stroke-linecap="round" stroke-linejoin="round"${s.hl ? ' stroke-opacity=".42"' : ''}/>`;
    function draw() {
      const W = zoomEl.clientWidth || 1;
      const H = zoomEl.clientHeight || 1;
      vh = (1000 * H) / W;
      svg.setAttribute('viewBox', `0 0 1000 ${vh.toFixed(1)}`);
      svg.innerHTML = d.strokes.map(pathEl).join('');
      notesEl.innerHTML = d.notes.map((n, i) => `<div class="cr-note" data-note="${i}" style="left:${(n.x / 10).toFixed(2)}%;top:${((n.y / vh) * 100).toFixed(2)}%;--nc:${n.c || '#ff3b30'}">${esc(n.t)}</div>`).join('');
    }
    new ResizeObserver(draw).observe(zoomEl);
    // Punto del documento bajo el dedo (0–1000 a lo ancho; lo alto en la misma escala).
    const at = (e) => { const r = zoomEl.getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / r.width) * 10000) / 10, Math.round(((e.clientY - r.top) / r.width) * 10000) / 10]; };
    let live = null;
    let liveEl = null;
    function cancel() { if (liveEl) liveEl.remove(); live = null; liveEl = null; }
    svg.addEventListener('pointerdown', (e) => {
      if (!inking || pinching) return;
      e.preventDefault();
      const [x, y] = at(e);
      if (tool === 'nota') { addNote(x, y); return; }
      if (tool === 'borrar') { eraseAt(x, y); live = { erase: true }; svg.setPointerCapture(e.pointerId); return; }
      const t = INK_TOOLS[tool];
      live = { c: t.c, w: t.w, hl: !!t.hl, p: [x, y], at: Date.now() };
      svg.insertAdjacentHTML('beforeend', pathEl(live));
      liveEl = svg.lastElementChild;
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove', (e) => {
      if (!live || pinching) return;
      const [x, y] = at(e);
      if (live.erase) { eraseAt(x, y); return; }
      const n = live.p.length;
      if (Math.hypot(x - live.p[n - 2], y - live.p[n - 1]) < 2.5) return;
      live.p.push(x, y);
      liveEl.setAttribute('d', pathD(live.p));
    });
    const end = () => {
      if (!live) return;
      if (!live.erase && live.p.length >= 2) {
        // Un toque sin mover deja un punto.
        if (live.p.length === 2) live.p.push(live.p[0] + 0.1, live.p[1]);
        d.strokes.push(live);
        save();
      }
      live = null; liveEl = null;
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', () => { cancel(); });
    function eraseAt(x, y) {
      const before = d.strokes.length;
      for (let i = d.strokes.length - 1; i >= 0; i--) {
        const s = d.strokes[i];
        for (let j = 0; j < s.p.length; j += 2) if (Math.hypot(s.p[j] - x, s.p[j + 1] - y) < 14 + s.w / 2) { d.strokes.splice(i, 1); break; }
      }
      if (d.strokes.length !== before) { draw(); save(); haptic(4); }
    }
    function addNote(x, y, i) {
      const old = i != null ? d.notes[i] : null;
      const t = prompt(old ? 'Cambia la nota (déjala vacía para quitarla):' : 'Escribe la nota:', old ? old.t : '');
      if (t == null) return;
      if (old) { if (t.trim()) old.t = t.trim().slice(0, 200); else d.notes.splice(i, 1); }
      else if (t.trim()) d.notes.push({ x, y, t: t.trim().slice(0, 200), c: INK_TOOLS[Object.keys(INK_TOOLS).includes(lastColor) ? lastColor : 'rojo'].c, at: Date.now() });
      draw(); save();
    }
    notesEl.addEventListener('click', (e) => {
      const n = e.target.closest('[data-note]');
      if (n && inking) addNote(0, 0, Number(n.dataset.note));
    });
    return {
      draw, cancel,
      count: () => d.strokes.length + d.notes.length,
      undo() {
        const ls = d.strokes[d.strokes.length - 1], ln = d.notes[d.notes.length - 1];
        if (!ls && !ln) return false;
        if (ls && (!ln || (ls.at || 0) >= (ln.at || 0))) d.strokes.pop(); else d.notes.pop();
        draw(); save(); return true;
      },
      clear() { d.strokes = []; d.notes = []; draw(); save(); },
    };
  }
  let lastColor = 'rojo';
  const tools = el.querySelector('.cr-tools');
  function syncInkUi() {
    if (!chart) return;
    const b = built.get(cur);
    const n = b && b.ink ? b.ink.count() : 0;
    el.querySelector('.cr-inkbtn').classList.toggle('has', n > 0);
    el.classList.toggle('inking', inking);
    tools.hidden = !inking;
    tools.querySelectorAll('[data-tool]').forEach((x) => x.classList.toggle('on', x.dataset.tool === tool));
  }
  function setInking(on) {
    inking = on;
    built.forEach((b) => b.ink && b.ink.cancel());
    syncInkUi();
    haptic(6);
    if (on) {
      let seen = false;
      try { seen = !!localStorage.getItem('listas-marcas-visto'); localStorage.setItem('listas-marcas-visto', '1'); } catch { /* sin almacenamiento */ }
      if (!seen) toast('Dibuja con un dedo; con dos haces zoom y te mueves. Las marcas se borran solas cuando pasa la lista.');
    }
  }

  // ---- Zoom con dos dedos y doble toque; con zoom se recorre el documento arrastrando ----
  let pinching = false;
  const zoomOf = (b) => b.zoom || 1;
  function setZoom(b, z, cx, cy, px, py) {
    const zoomEl = b.querySelector('.cr-zoom');
    if (!zoomEl) return;
    z = Math.max(1, Math.min(4, z));
    if (z < 1.04) z = 1;
    b.zoom = z;
    zoomEl.style.transform = '';
    zoomEl.style.setProperty('--z', z);
    if (b.ink) b.ink.draw();
    const r = b.getBoundingClientRect();
    // El punto del documento que estaba bajo los dedos queda bajo los dedos.
    b.scrollLeft = px * z + zoomEl.offsetLeft - (cx - r.left);
    b.scrollTop = py * z + zoomEl.offsetTop - (cy - r.top);
    el.querySelector('[data-crzoom1]').hidden = z === 1;
    b.classList.toggle('zoomed', z > 1);
  }
  function zoomAround(b, z, cx, cy, animate) {
    const zoomEl = b.querySelector('.cr-zoom');
    if (!zoomEl) return;
    const zr = zoomEl.getBoundingClientRect();
    const z0 = zoomOf(b);
    const px = (cx - zr.left) / z0, py = (cy - zr.top) / z0;
    if (animate && !reducedMotion()) {
      zoomEl.style.transformOrigin = `${cx - zr.left}px ${cy - zr.top}px`;
      const a = zoomEl.animate([{ transform: 'scale(1)' }, { transform: `scale(${Math.max(1, Math.min(4, z)) / z0})` }], { duration: 260, easing: 'cubic-bezier(.25,.8,.25,1)' });
      const go = () => setZoom(b, z, cx, cy, px, py);
      let done = false;
      const fin = () => { if (!done) { done = true; a.cancel(); go(); } };
      a.onfinish = fin;
      setTimeout(fin, 320);
      return;
    }
    setZoom(b, z, cx, cy, px, py);
  }
  // Safari: que el gesto de pellizcar no agrande toda la página.
  for (const ev of ['gesturestart', 'gesturechange']) el.addEventListener(ev, (e) => e.preventDefault());

  let pz = null; // datos del pellizco en curso
  let lastTap = 0, lastTapX = 0, lastTapY = 0, tapStart = 0, moved = false;
  let sx = 0, sy = 0, dx = 0, horiz = null;
  const mid = (t) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  stage.addEventListener('touchstart', (e) => {
    const b = built.get(cur);
    if (e.touches.length === 2 && chart && b && b.querySelector('.cr-zoom')) {
      // Dos dedos: zoom y movimiento (también mientras se marca).
      if (b.ink) b.ink.cancel();
      pinching = true;
      horiz = false;
      const zoomEl = b.querySelector('.cr-zoom');
      const zr = zoomEl.getBoundingClientRect();
      const [cx, cy] = mid(e.touches);
      pz = { b, zoomEl, z0: zoomOf(b), d0: dist(e.touches), cx0: cx, cy0: cy, cx, cy, s: 1, ox: cx - zr.left, oy: cy - zr.top };
      zoomEl.style.transformOrigin = `${pz.ox}px ${pz.oy}px`;
      zoomEl.classList.add('pinch');
      return;
    }
    if (e.touches.length !== 1) { horiz = false; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; horiz = null; moved = false; tapStart = Date.now();
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (pz && e.touches.length === 2) {
      e.preventDefault();
      const [cx, cy] = mid(e.touches);
      const z = Math.max(0.85, Math.min(4.5, (pz.z0 * dist(e.touches)) / pz.d0));
      pz.s = z / pz.z0; pz.cx = cx; pz.cy = cy;
      pz.zoomEl.style.transform = `translate(${cx - pz.cx0}px, ${cy - pz.cy0}px) scale(${pz.s})`;
      return;
    }
    if (pinching || e.touches.length !== 1) return;
    dx = e.touches[0].clientX - sx;
    const dy = e.touches[0].clientY - sy;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) moved = true;
    // Con zoom o marcando, deslizar recorre/dibuja: no cambia de canto.
    const b = built.get(cur);
    if (inking || (b && zoomOf(b) > 1)) { horiz = false; return; }
    if (horiz === null && (Math.abs(dx) > 12 || Math.abs(dy) > 12)) horiz = Math.abs(dx) > Math.abs(dy) * 1.4;
    if (horiz) { e.preventDefault(); if (b) { b.style.transition = 'none'; b.style.transform = `translateX(${dx * 0.6}px)`; } }
  }, { passive: false });
  stage.addEventListener('touchend', (e) => {
    if (pz) {
      if (e.touches.length < 2) {
        const { b, z0, s, cx, cy, ox, oy, zoomEl } = pz;
        pz = null;
        zoomEl.classList.remove('pinch');
        setZoom(b, z0 * s, cx, cy, ox / z0, oy / z0);
        // Deja el dedo que queda sin efecto hasta levantarlo.
        setTimeout(() => { pinching = false; }, 60);
      }
      return;
    }
    if (pinching) return;
    const b = built.get(cur);
    if (b) { b.style.transition = ''; b.style.transform = ''; }
    if (horiz && Math.abs(dx) > 60) { const j = cur + (dx < 0 ? 1 : -1); if (j >= 0 && j < ids.length) { show(j, dx < 0 ? 1 : -1); haptic(6); } }
    horiz = null;
    // Doble toque: acerca donde tocaste (o vuelve al tamaño normal).
    const t = e.changedTouches[0];
    if (chart && !inking && !moved && Date.now() - tapStart < 260 && b) {
      if (Date.now() - lastTap < 320 && Math.hypot(t.clientX - lastTapX, t.clientY - lastTapY) < 30) {
        lastTap = 0;
        zoomAround(b, zoomOf(b) > 1 ? 1 : 2.5, t.clientX, t.clientY, true);
        haptic(5);
      } else { lastTap = Date.now(); lastTapX = t.clientX; lastTapY = t.clientY; }
    }
  });
  // Con el ratón (o trackpad): Ctrl + rueda hace zoom.
  stage.addEventListener('wheel', (e) => {
    const b = built.get(cur);
    if (!chart || !e.ctrlKey || !b) return;
    e.preventDefault();
    zoomAround(b, zoomOf(b) * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY, false);
  }, { passive: false });
  function show(i, dir = 0) {
    if (i < 0 || i >= ids.length || i === cur) return;
    build(i); build(i + 1); build(i - 1);
    const prev = built.get(cur);
    const next = built.get(i);
    if (prev) { prev.classList.remove('on', 'in-l', 'in-r'); }
    next.classList.remove('in-l', 'in-r');
    void next.offsetWidth;
    next.classList.add('on');
    if (dir && !reducedMotion()) next.classList.add(dir > 0 ? 'in-r' : 'in-l');
    cur = i;
    const s = songById(ids[i]) || {};
    el.querySelector('.cr-title b').textContent = s.title || 'Canto';
    el.querySelector('.cr-title small').textContent = `${i + 1} de ${ids.length}${s.author ? ' · ' + s.author : ''}`;
    const k = keys[ids[i]] || s.key || '';
    el.querySelector('.cr-key').textContent = original && s.key ? s.key : k;
    // Si la lista lo pide en otro tono: selector «Original G | Lista A» en lugar de la nota sola.
    const cambia = TRANSPONER && chart && s.key && k && Transponer.intervalo(s.key, k) !== 0;
    el.querySelector('.cr-key').hidden = !k || cambia;
    const seg = el.querySelector('.cr-trseg');
    seg.hidden = !cambia;
    if (cambia) {
      const [bo, bl] = seg.querySelectorAll('button');
      bo.innerHTML = `<small>Original</small>${esc(s.key)}`; bo.title = `Ver el chart como se subió (${s.key})`;
      bl.innerHTML = `<small>Lista</small>${esc(k)}`; bl.title = `Ver el chart en el tono que pidieron (${k})`;
      bo.classList.toggle('on', original); bl.classList.toggle('on', !original);
      bo.setAttribute('aria-pressed', String(original)); bl.setAttribute('aria-pressed', String(!original));
    }
    el.querySelectorAll('[data-crto]').forEach((b) => b.classList.toggle('on', Number(b.dataset.crto) === i));
    const chip = el.querySelector(`[data-crto="${i}"]`);
    if (chip) chip.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    el.querySelector('[data-crgo="-1"]').disabled = i === 0;
    el.querySelector('[data-crgo="1"]').disabled = i === ids.length - 1;
    el.querySelector('[data-crzoom1]').hidden = !next.zoom || next.zoom === 1;
    if (chart) built.forEach((b) => b.ink && b.ink.cancel());
    syncInkUi();
  }
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-crback]')) { closeChartReader(); return; }
    if (e.target.closest('[data-crmenu]')) { abrirMenu(); return; }
    cerrarMenu();
    if (e.target.closest('[data-crink]')) { setInking(!inking); return; }
    const ob = e.target.closest('[data-crorig]');
    if (ob) {
      const quiere = ob.dataset.crorig === '1';
      if (quiere === original) return;
      original = quiere;
      haptic(4);
      // Se vuelven a armar los cantos ya preparados, en el tono que toca.
      const c = cur;
      built.forEach((b) => b.remove());
      built.clear();
      cur = -1;
      show(c);
      toast(original ? 'Charts tal como se subieron' : 'Charts en el tono de la lista');
      return;
    }
    if (e.target.closest('[data-crzoom1]')) { const b = built.get(cur); if (b) { const r = stage.getBoundingClientRect(); zoomAround(b, 1, r.left + r.width / 2, r.top + r.height / 2, true); } return; }
    const tl = e.target.closest('[data-tool]');
    if (tl) { tool = tl.dataset.tool; if (INK_TOOLS[tool]) lastColor = tool; syncInkUi(); haptic(4); if (tool === 'nota') toast('Toca donde quieres poner la nota'); return; }
    if (e.target.closest('[data-inkundo]')) { const b = built.get(cur); if (!(b && b.ink && b.ink.undo())) toast('No hay nada que deshacer'); haptic(4); return; }
    if (e.target.closest('[data-inkclear]')) { const b = built.get(cur); if (b && b.ink && b.ink.count() && confirm('¿Borrar todas las marcas y notas de este canto?')) b.ink.clear(); return; }
    const sz = e.target.closest('[data-crsize]');
    if (sz) {
      lyrSize = Math.max(14, Math.min(40, lyrSize + Number(sz.dataset.crsize)));
      el.style.setProperty('--lyr', lyrSize + 'px');
      try { localStorage.setItem(LYR_SIZE_KEY, String(lyrSize)); } catch { /* sin almacenamiento */ }
      haptic(4);
      return;
    }
    const g = e.target.closest('[data-crgo]');
    if (g) { show(cur + Number(g.dataset.crgo), Number(g.dataset.crgo)); haptic(6); return; }
    const t = e.target.closest('[data-crto]');
    if (t) { const j = Number(t.dataset.crto); show(j, j > cur ? 1 : -1); haptic(6); }
  });
  // Pantalla completa (Android); en el iPhone instalada ya ocupa toda la pantalla.
  try { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch { /* sin pantalla completa */ }
  // El botón «atrás» del teléfono cierra el lector (no sale de la lista).
  history.pushState({ chart: true }, '');
  reader = { el, onClose };
  requestAnimationFrame(() => el.classList.add('open'));
  show(Math.max(0, Math.min(start, ids.length - 1)));
  if (mode !== 'letra') prefetchSongs(ids);
}
function closeChartReader(silent) {
  if (!reader) return;
  const { el, onClose } = reader;
  reader = null;
  el.classList.remove('open');
  setTimeout(() => el.remove(), 300);
  try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch { /* ya salió */ }
  if (!silent && history.state && history.state.chart) history.back();
  if (onClose) onClose();
}
addEventListener('popstate', () => { if (reader) closeChartReader(true); });

// ======================================================================================
// Pantalla 2: la fecha — carrusel de alabanzas abajo, el canto elegido arriba
// ======================================================================================
function viewService(date, selId) {
  let items = [];
  let comments = [];
  let commentsOff = null;
  let sel = selId || null;
  const svc = () => services.find((s) => s.date === date) || { date, status: 'borrador' };
  const itemSong = (it) => (it.songId && songById(it.songId)) || {};
  const val = (it, k) => it[k] || itemSong(it)[k] || '';
  // Moderadores: todo. Colaborador: solo SU lista; en las de otros (y los participantes) solo
  // ve y comenta.
  // «Programa»: la lista ya enviada se ve limpia, solo para usarla. Editar está en «···» (editing).
  let editing = false;
  let wasProg = null;
  const prog = () => servicesLoaded && sent(svc()) && !editing;
  const porEnviar = () => { const s = svc(); return canEditList(s) && sent(s) && !!s.changedAt && s.changedAt > (s.sentAt || 0); };
  const canEdit = () => canEditList(svc()) && !prog();
  const canAdd = canEdit;
  try { sessionStorage.setItem(LAST_KEY, date); } catch { /* sin almacenamiento */ }
  let seenSaved = false;
  // Al salir de la lista, queda anotado lo último que se vio.
  viewSubs.push(() => { if (seenSaved) saveSeenItems(date, items, svc()); });

  // Arriba: «Lista» (los cantos en cascada; al tocar uno se despliega todo lo suyo), «Chart» y
  // «Letra» (los dos últimos, a pantalla completa con los cantos en orden).
  $('view').innerHTML = `${hero({ title: niceDate(date), back: '#/', compact: true })}<div class="sheetbody" style="padding-bottom:calc(var(--nav-h) + 40px)">
    <button class="avatar-float" data-go="#/cuenta">${face(me)}</button>
    <div id="svHead"></div>
    <div class="tabs view-sel" id="svView"><button data-vm="lista" class="on">${ic('list')} Lista</button><button data-vm="chart">${ic('score')} Chart</button><button data-vm="letra">${ic('type')} Letra</button></div>
    <div id="svSteps"></div>
    <div class="modes" id="svModes"></div>
    <div id="svNote"></div>
    <div class="sec"><h3>Alabanzas <span class="muted small" id="svCount"></span></h3><span class="sec-acts"><span id="svOffline"></span><button class="link" id="svAddTop">${ic('plus')} Agregar</button></span></div>
    <div class="sv-list" id="svList"></div>
  </div>`;

  // Cómo está la lista ahora (cantos y datos), para poder volver a ella.
  const SNAP_SVC = ['title', 'note', 'leaderName', 'leader', 'time'];
  function listSnap(s) {
    const svcData = {};
    SNAP_SVC.forEach((k) => { if (s[k] !== undefined) svcData[k] = s[k]; });
    const clean = (o) => JSON.parse(JSON.stringify(o)); // sin valores vacíos que la nube no acepta
    return { at: Date.now(), svc: svcData, items: items.map(({ id, ...rest }) => clean({ ...rest, _id: id })) };
  }
  // «Cancelar cambios»: la lista vuelve a como estaba cuando se envió (cantos, orden, tonos,
  // notas y referencias) y ya no aparece como cambiada.
  async function cancelChanges(btn) {
    const s = svc();
    const snap = s.sentSnap;
    if (!snap || !Array.isArray(snap.items)) { toast('Esta lista no tiene una versión enviada guardada'); return; }
    if (!confirm('¿Cancelar los cambios? La lista vuelve a como estaba cuando se envió.')) return;
    const work = (async () => {
      const want = new Map(snap.items.map((x) => [x._id, x]));
      for (const it of items) if (!want.has(it.id)) await api.deleteItem(date, it.id);
      for (const [id, x] of want) {
        const { _id, ...data } = x;
        const cur = items.find((i) => i.id === id);
        if (!cur) { await api.addItem(date, data); continue; }
        const patch = {};
        for (const [k, v] of Object.entries(data)) if (JSON.stringify(cur[k]) !== JSON.stringify(v)) patch[k] = v;
        for (const k of Object.keys(cur)) if (k !== 'id' && !(k in data) && cur[k] !== '' && cur[k] != null) patch[k] = '';
        if (Object.keys(patch).length) await api.updateItem(date, id, patch);
      }
      // Que termine de anotarse cada cambio y luego se marca como «igual a lo enviado».
      await wait(900);
      await api.saveService(date, { ...snap.svc, sentAt: Date.now(), sentBy: user.uid });
    })();
    try {
      await busy(btn, work);
      haptic(10);
      toast('↩ Listo: la lista quedó como estaba');
    } catch (e) { toast(e && e.code === 'permission-denied' ? 'No tienes permiso para cambiar esta lista' : 'No se pudo deshacer: revisa la conexión'); }
  }

  // Pasa de «Programa» a edición (y al revés): cierra el canto abierto y lo nuevo aparece suave.
  function syncProg() {
    if (!servicesLoaded) return;
    if (wasProg === null) editing = porEnviar();
    const p = prog();
    if (p === wasProg) return;
    const cambio = wasProg !== null;
    wasProg = p;
    const body = $('svHead').parentElement;
    body.classList.toggle('sv-prog', p);
    $('view').querySelector('.hero').classList.toggle('sin-titulo', p);
    if (!p) placeTabs($('svView'), false);
    if (!cambio) return;
    if (sel) { sel = null; history.replaceState(null, '', `#/s/${date}`); }
    if ($('svDetail')) $('svDetail').remove();
    if (body.animate && !reducedMotion()) [...body.children].filter((x) => x.offsetHeight).forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: i * 40, fill: 'backwards', easing: 'cubic-bezier(.22,1,.36,1)' }));
  }
  function menuLista() {
    const op = (k, i, n, d, cls = '') => `<button type="button" class="date-row${cls}" data-mn="${k}"><span class="d">${ic(i)}</span><span class="t"><b>${n}</b><small>${d}</small></span></button>`;
    openSheet(`<h2>Editar la lista</h2><div class="ver-ops mn-ops">
      ${op('cantos', 'list', 'Cantos', 'Orden, tonos y referencias')}
      ${op('mas', 'plus', 'Agregar cantos', 'De la biblioteca o uno nuevo')}
      ${op('nota', 'message', 'Indicaciones', 'Lo que el equipo lee arriba')}
      ${op('datos', 'pencil', 'Servicio', 'Nombre y quién ministra')}
      ${op('borrar', 'trash', 'Eliminar la lista', 'Se quita para todo el equipo', ' mn-del')}</div>`, (sh) => {
      sh.querySelector('.mn-ops').onclick = (e) => {
        const b = e.target.closest('[data-mn]');
        if (!b) return;
        haptic(6);
        const k = b.dataset.mn;
        if (k === 'nota') { editIndicaciones(date); return; }
        if (k === 'datos') { editService(date); return; }
        closeSheet(k === 'borrar');
        if (k === 'cantos') { editing = true; renderHead(); renderList(); scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }); }
        if (k === 'mas') go(`#/s/${date}/cantos`);
        if (k === 'borrar') confirmDeleteList(date);
      };
    });
  }
  function renderProg(s) {
    const d = parseKey(date).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    $('svSteps').innerHTML = '';
    $('svModes').innerHTML = '';
    $('svHead').innerHTML = `<div class="pg-top"><div class="pg-t"><h2>${esc(d.charAt(0).toUpperCase() + d.slice(1))}</h2><p>${esc(s.title || 'Servicio')}${s.leaderName ? ` · ${ic('mic')} <b>${esc(s.leaderName)}</b>` : ''}</p></div>
      ${canEditList(s) ? `<button type="button" class="pg-more" data-progmenu aria-label="Editar la lista">${ic('dots')}</button>` : ''}</div>
      ${s.note ? `<div class="pg-ind">${indTexto(s.note)}</div>` : ''}`;
    $('svNote').innerHTML = porEnviar() ? `<div class="pg-send"><span>Tienes cambios sin enviar</span><div class="send-row"><button class="btn" data-sendlist>${ic('send')} Enviar cambios</button>${s.sentSnap ? `<button class="btn ghost" data-cancelchg>${ic('undo')} Cancelar cambios</button>` : ''}</div></div>` : '';
    const p = verPref();
    $('svView').querySelectorAll('button').forEach((b) => b.classList.toggle('pref', b.dataset.vm === p));
  }

  function renderHead() {
    const s = svc();
    syncProg();
    if (prog()) { renderProg(s); return; }
    $('svHead').innerHTML = '';
    const isOwner = s.by === user.uid;
    // Recién creada por quien la está armando: se ve que es el paso 3.
    $('svSteps').innerHTML = isOwner && canCreate() && !sent(s) ? stepsBar(3) + '<div class="hello" style="margin-bottom:8px">Paso 3 de 3 · toca cada alabanza para su tono y referencia</div>' : '';
    $('svModes').innerHTML = (sent(s) && canEditList(s) ? '<button class="mode plain pg-done" data-progdone>' + ic('check') + ' Listo</button>' : statusPill(s))
      + (s.sentAt && sent(s) && !canEditList(s) ? `<span class="small muted">${new Date(s.sentAt).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>` : '')
      + (canEditList(s) ? '<span style="margin-left:auto;display:flex;gap:6px">' + '<button class="mode plain" data-editsvc>' + ic('pencil') + ' Editar</button><button class="mode plain danger" data-delsvc>' + ic('trash') + ' Eliminar</button></span>' : '');
    // Quien arma la lista (o un moderador) la envía; llega como aviso a los moderadores.
    const canSend = (isOwner && canCreate()) || isMod();
    const changed = sent(s) && s.changedAt && s.changedAt > (s.sentAt || 0);
    const sendBtn = !canSend || !items.length ? ''
      : !sent(s) ? '<button class="btn green" style="margin-top:10px" data-sendlist>' + ic('send') + ' Enviar lista</button>'
      : changed ? `<div class="send-row"><button class="btn" data-sendlist>${ic('send')} Enviar cambios</button>${s.sentSnap ? '<button class="btn ghost" data-cancelchg>' + ic('undo') + ' Cancelar cambios</button>' : ''}</div>`
      : '<div class="small muted" style="margin-top:8px">' + ic('check') + ' Los moderadores ya la recibieron. Si cambias algo, aquí podrás enviar los cambios.</div>';
    // Hasta arriba: las indicaciones de quien dirige o armó la lista (las ve todo el equipo).
    $('svNote').innerHTML = indicacionesHtml(s, canEditList(s)) + `<div class="field"><div class="lab">${esc(s.title || 'Servicio')}${s.leaderName ? ` · ${ic('mic')} ministra <b style="color:var(--title)">${esc(s.leaderName)}</b>` : ''}</div>
      ${sendBtn}</div>`;
  }

  // Lista en cascada. La alabanza abierta guarda su contenido (lo que estés escribiendo en notas
  // o comentarios no se pierde aunque la lista se actualice).
  let opened = null; // id que tenía el detalle abierto la última vez que se dibujó
  function renderList() {
    $('svAddTop').style.display = canAdd() ? '' : 'none';
    $('svCount').textContent = items.length ? `· ${items.length}` : '';
    // Solo se tocan las filas que cambiaron y no se mueven las que siguen en su lugar: mover la
    // alabanza abierta recargaba su video (el «parpadeo»).
    const list = $('svList');
    if (!items.length) {
      list.innerHTML = `<div class="empty">Esta lista aún no tiene cantos.${canAdd() ? '<br>Toca «Agregar».' : ''}</div>`;
      opened = null;
      return;
    }
    list.querySelectorAll(':scope > .empty').forEach((x) => x.remove());
    const rows = new Map([...list.querySelectorAll(':scope > .sv-item')].map((r) => [r.dataset.item, r]));
    rows.forEach((r, id) => { if (!items.some((x) => x.id === id)) r.remove(); });
    let after = null;
    items.forEach((it, i) => {
      const k = val(it, 'key');
      const notes = ''; // (Las indicaciones ya no van por canto: van arriba, para toda la lista.)
      const head = `<span class="sv-num">${i + 1}</span><span class="sv-t"><b>${esc(val(it, 'title') || 'Sin título')}</b><small>${esc(val(it, 'author') || 'Canto')}${(it.refType || (it.audioId ? 'audio' : '')) === 'audio' && it.audioId ? ' · ' + ic('mic') + ' audio' : ytId(val(it, 'youtube')) ? ' · ' + ic('play') + ' video' : ''}</small>${notes}</span>
          <span class="sv-key">${esc(k || '—')}</span><span class="sv-chev">›</span>`;
      let r = rows.get(it.id);
      if (!r) {
        r = Object.assign(document.createElement('div'), { className: 'sv-item' });
        r.dataset.item = it.id;
        r.innerHTML = `<button class="sv-head" data-sel="${it.id}"></button>`;
      }
      const btn = r.querySelector(':scope > .sv-head');
      if (btn.dataset.h !== head) { btn.innerHTML = head; btn.dataset.h = head; }
      const want = after ? after.nextElementSibling : list.firstElementChild;
      if (want !== r) list.insertBefore(r, want);
      after = r;
      r.classList.toggle('open', it.id === sel);
    });
    // El detalle abierto se queda donde está; si cambió la alabanza abierta, se crea uno nuevo.
    let body = $('svDetail');
    if (body && (body.parentElement && body.parentElement.dataset.item) !== sel) { body.remove(); body = null; }
    const row = sel && list.querySelector(`[data-item="${sel}"]`);
    if (row && !body) row.appendChild(Object.assign(document.createElement('div'), { id: 'svDetail', className: 'sv-body' }));
    opened = row ? sel : null;
  }
  // Tocar una alabanza la abre (y cierra la que estaba abierta); tocarla otra vez la cierra.
  // Abrir y cerrar se deslizan (la altura crece o se encoge con suavidad), sin redibujar la lista.
  const SV_MS = 620;
  function slide(el, open, done) {
    const h = el.scrollHeight;
    if (reducedMotion() || !el.animate) { if (done) done(); return; }
    el.style.overflow = 'hidden';
    const shut = { height: '0px', paddingBottom: '0px', opacity: 0, transform: 'translateY(-8px)' };
    const full = { height: h + 'px', paddingBottom: '12px', opacity: 1, transform: 'none' };
    const ms = open ? SV_MS : SV_MS - 80;
    const a = el.animate(open ? [shut, full] : [full, shut], { duration: ms, easing: 'cubic-bezier(.45,.05,.25,1)' });
    let ended = false;
    const end = () => { if (ended) return; ended = true; el.style.overflow = ''; a.cancel(); if (done) done(); };
    a.onfinish = end;
    // Por si el teléfono pausa la animación (ahorro de batería): igual termina a tiempo.
    setTimeout(end, ms + 150);
  }
  function selectItem(id) {
    const prev = sel;
    sel = sel === id ? null : id;
    history.replaceState(null, '', sel ? `#/s/${date}/${sel}` : `#/s/${date}`);
    if (!sel && commentsOff) { commentsOff(); commentsOff = null; }
    haptic(6);
    // La que estaba abierta se cierra deslizándose (sin ids: la nueva usa los mismos).
    const old = $('svDetail');
    const oldRow = prev && $('svList').querySelector(`[data-item="${prev}"]`);
    if (oldRow) oldRow.classList.remove('open');
    if (old) {
      old.removeAttribute('id');
      old.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
      old.classList.add('closing');
      slide(old, false, () => old.remove());
    }
    opened = null;
    const row = sel && $('svList').querySelector(`[data-item="${sel}"]`);
    if (!row) return;
    row.classList.add('open');
    const body = Object.assign(document.createElement('div'), { id: 'svDetail', className: 'sv-body sliding' });
    row.appendChild(body);
    opened = sel;
    renderDetail();
    slide(body, true);
    // Cuando termina de abrir (y de cerrarse la de arriba), la deja a la vista.
    setTimeout(() => { if (row.isConnected) row.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }); }, old ? SV_MS : 140);
  }
  // ---- Referencia: video de YouTube o audio grabado por nosotros ----
  const refTypeOf = (it) => it.refType || (it.audioId ? 'audio' : 'youtube');
  let recorder = null;
  function renderAudioRef(it) {
    const box = $('dtRefAudio');
    if (!box) return;
    const edit = canEdit(it);
    box.innerHTML = `<div id="dtAudioPlay">${it.audioId ? '<div class="small muted">Cargando el audio…</div>' : '<div class="small muted">Aún no hay un audio nuestro para este canto.</div>'}</div>
      ${edit ? `<div class="audio-acts">
        <label class="btn ghost" style="flex:1">${ic('upload')} Subir audio<input type="file" id="dtAudioUp" accept="audio/*,.m4a,.mp3,.wav,.aac,.ogg,.opus" hidden></label>
        ${window.MediaRecorder ? '<button class="btn ghost" type="button" id="dtRec" style="flex:1">' + ic('mic') + ' Grabar</button>' : ''}
      </div>${it.audioId ? '<button class="link small" type="button" id="dtAudioDel" style="color:var(--red)">Quitar este audio</button>' : ''}` : ''}`;
    if (it.audioId) {
      songFiles(it.songId).then((files) => {
        const f = files.find((x) => x.id === it.audioId);
        if (!f) { $('dtAudioPlay').innerHTML = '<div class="small muted">Este audio ya no está.</div>'; return; }
        return fileData(it.songId, f).then((d) => {
          if (!$('dtAudioPlay')) return;
          $('dtAudioPlay').innerHTML = `<audio controls preload="metadata" src="${d.url}"></audio><div class="small muted">${esc(f.name || 'Audio')}${f.byName ? ' · ' + esc(f.byName) : ''}</div>`;
        });
      }).catch(() => { if ($('dtAudioPlay')) $('dtAudioPlay').innerHTML = '<div class="small muted">No se pudo cargar el audio. Revisa la conexión.</div>'; });
    }
    if (!edit) return;
    const save = async (blob, name) => {
      if (blob.size > 8e6) { toast('El audio debe pesar menos de 8 MB (unos 8 minutos)'); return; }
      toast('Subiendo el audio…');
      try {
        const base64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
        const type = blob.type || 'audio/mp4';
        const fid = await api.addFile(it.songId, { name, type, size: base64.length, by: user.uid, byName: me.name, kind: 'audio' }, base64);
        filesOf.delete(it.songId);
        await api.updateItem(date, it.id, { refType: 'audio', audioId: fid });
        toast('✓ Audio guardado: el equipo ya lo puede escuchar');
      } catch (e) { toast(e.message || 'No se pudo subir el audio'); }
    };
    $('dtAudioUp').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) save(f, f.name); };
    if ($('dtAudioDel')) $('dtAudioDel').onclick = async () => { if (confirm('¿Quitar este audio de la referencia?')) await api.updateItem(date, it.id, { audioId: '', refType: 'youtube' }); };
    if ($('dtRec')) $('dtRec').onclick = async () => {
      const btn = $('dtRec');
      if (recorder) { recorder.stop(); return; }
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { toast('Permite el micrófono para grabar'); return; }
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
      const chunks = [];
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const t0 = Date.now();
      const tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); if (btn.isConnected) btn.innerHTML = `${ic('stop')} Detener · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500);
      btn.classList.add('rec');
      btn.innerHTML = ic('stop') + ' Detener · 0:00';
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        clearInterval(tick);
        stream.getTracks().forEach((t) => t.stop());
        const type = (recorder.mimeType || mime || 'audio/webm').split(';')[0];
        recorder = null;
        if (btn.isConnected) { btn.classList.remove('rec'); btn.innerHTML = ic('mic') + ' Grabar'; }
        const blob = new Blob(chunks, { type });
        const when = new Date().toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        if (blob.size) save(blob, `Grabación de ${me.name} · ${when}.${type.includes('mp4') ? 'm4a' : 'webm'}`);
      };
      recorder.start(1000);
      haptic(10);
    };
  }
  viewSubs.push(() => { if (recorder) { try { recorder.stop(); } catch { /* ya detenido */ } } });

  function renderDetail() {
    const it = items.find((x) => x.id === sel);
    if (!it || !$('svDetail')) return;
    // Lo que estabas escribiendo (indicaciones, enlace, comentario) se conserva al redibujar.
    const typing = $('svDetail').dataset.item === it.id
      ? ['dtNotes', 'dtYt', 'dtComment'].map((k) => [k, $(k) && $(k).value, $(k) && document.activeElement === $(k)]).filter(([, v]) => v != null)
      : [];
    // Si lo único que cambió es cuál referencia está marcada (video o audio), no se rehace nada:
    // así el video no se recarga ni la pantalla parpadea.
    const sig = JSON.stringify([{ ...it, refType: undefined }, canEdit(it), prog(), itemSong(it).key, itemSong(it).youtube]);
    if ($('svDetail').dataset.item === it.id && $('svDetail').dataset.sig === sig && $('dtRefTabs')) {
      showRef(refTypeOf(it), false);
      return;
    }
    setTimeout(() => typing.forEach(([k, v, focused]) => { const el = $(k); if (el && v !== undefined) { el.value = v; if (focused) el.focus({ preventScroll: true }); } }), 0);
    $('svDetail').dataset.item = it.id;
    $('svDetail').dataset.sig = sig;
    const song = itemSong(it);
    const yt = ytId(val(it, 'youtube'));
    const k = val(it, 'key');
    const conAudio = !!it.audioId;
    if (prog()) {
      // En «Programa», solo lo que se usa: su chart, su letra y la referencia que tenga.
      $('svDetail').innerHTML = `<div class="pg-open"><button type="button" data-svread="chart">${ic('score')} Chart</button><button type="button" data-svread="letra">${ic('type')} Letra</button></div>
        ${song.key && song.key !== k ? `<div class="pg-orig">Tono original <b>${esc(song.key)}</b></div>` : ''}
        ${yt || conAudio ? `<div class="pg-ref"><div class="tabs ref-tabs" id="dtRefTabs"${yt && conAudio ? '' : ' style="display:none"'}><button type="button" data-ref="youtube" class="${refTypeOf(it) === 'youtube' ? 'on' : ''}">${ic('play')} Video</button><button type="button" data-ref="audio" class="${refTypeOf(it) === 'audio' ? 'on' : ''}">${ic('mic')} Audio nuestro</button></div>
        <div id="dtRefYt" hidden>${!yt ? '' : navigator.onLine ? `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${yt}?rel=0&playsinline=1" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>` : `<div class="small muted">${ic('wifiOff')} El video de YouTube necesita internet.</div>`}</div>
        <div id="dtRefAudio" hidden></div></div>` : '<div class="small muted pg-sin">Este canto no tiene referencia.</div>'}`;
      if (!yt && !conAudio) return;
      if (conAudio) renderAudioRef(it);
      $('dtRefTabs').onclick = (e) => { const b = e.target.closest('[data-ref]'); if (b && !b.classList.contains('on')) { showRef(b.dataset.ref, true); haptic(5); } };
      showRef(!yt ? 'audio' : !conAudio ? 'youtube' : refTypeOf(it), false);
      return;
    }
    $('svDetail').innerHTML = `
      ${it.byName ? `<div class="small muted" style="margin:0 2px 8px">Agregado por ${esc(it.byName)}</div>` : ''}
      <div class="field"><div class="lab">${ic('play')} Referencia</div>
        <div class="tabs ref-tabs" id="dtRefTabs">${[['youtube', ic('play') + ' Video de YouTube'], ['audio', ic('mic') + ' Audio nuestro']].map(([k, n]) => `<button type="button" data-ref="${k}" class="${refTypeOf(it) === k ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div id="dtRefYt"${refTypeOf(it) === 'youtube' ? '' : ' hidden'}>${yt && !navigator.onLine ? '<div class="small muted">' + ic('wifiOff') + ' El video de YouTube necesita internet.</div>' : yt ? `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${yt}?rel=0&playsinline=1" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>` : '<div class="small muted">Sin enlace de YouTube.</div>'}
          ${canEdit(it) ? `<div class="send"><input id="dtYt" placeholder="Pega el enlace de YouTube" value="${esc(it.youtube || '')}"><button data-saveyt>Guardar</button></div>` : ''}</div>
        <div id="dtRefAudio"${refTypeOf(it) === 'audio' ? '' : ' hidden'}></div></div>
      <div class="field"><div class="lab">♪ Tonalidad <b style="color:var(--blue);margin-left:auto;font-size:15px">${esc(k || '—')}</b></div>
        ${canEdit(it) ? `<div class="keys">${KEYS.map((x) => `<button data-key="${x}" class="${k.replace('m', '') === x ? 'on' : ''}">${x}</button>`).join('')}</div>
        <div class="keyline"><button class="mode${/m$/.test(k) ? ' on' : ''}" data-minor>Menor</button><span class="small muted">${song.key && song.key !== k ? 'Original: ' + esc(song.key) : ''}</span></div>` : ''}</div>
      ${it.songId ? `<div class="field"><div class="lab">${ic('file')} Charts, partituras y letra</div><button class="btn ghost" data-go="#/cantos" data-songopen="${it.songId}">Abrir el canto</button></div>` : ''}
      ${canEdit() ? `<div class="reorder"><button data-move="-1">↑ Subir</button><button data-move="1">↓ Bajar</button></div>` : ''}
      ${canEdit(it) ? '<button class="btn red" style="margin-top:12px" data-delitem>Quitar de esta lista</button>' : ''}`;
    renderAudioRef(it);
    // Video o audio: cualquiera puede mirar las dos; quien edita la lista elige cuál queda marcada.
    $('dtRefTabs').onclick = (e) => {
      const b = e.target.closest('[data-ref]');
      if (!b || b.classList.contains('on')) return;
      showRef(b.dataset.ref, true);
      haptic(5);
      const cur = items.find((x) => x.id === it.id) || it;
      if (canEdit(cur) && refTypeOf(cur) !== b.dataset.ref) api.updateItem(date, it.id, { refType: b.dataset.ref }).catch(() => {});
    };
  }
  // Cambia entre video y audio: la píldora se desliza y el contenido aparece con un fundido suave.
  // Los dos quedan cargados, así que el video no se recarga al volver.
  let refShown = '';
  function showRef(kind, animate) {
    const tabs = $('dtRefTabs');
    if (!tabs) return;
    tabs.dataset.on = kind;
    tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.ref === kind));
    const yt = $('dtRefYt'), au = $('dtRefAudio');
    const show = kind === 'audio' ? au : yt, hide = kind === 'audio' ? yt : au;
    if (!hide.hidden) hide.hidden = true;
    if (show.hidden) {
      show.hidden = false;
      if (animate && refShown !== kind && show.animate && !reducedMotion()) show.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.25,.8,.25,1)' });
    }
    refShown = kind;
  }
  function renderComments() {
    const box = $('dtComments');
    if (!box) return;
    box.innerHTML = comments.map((c) => `<div class="comment"><span class="c-av">${face(allMembers[c.by] || { name: c.byName })}</span><b>${esc(c.byName || '')}</b> <small>${new Date(c.at).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>${(isMod() || c.by === user.uid) ? ` <button class="link small" data-delc="${c.id}">borrar</button>` : ''}<p>${esc(c.text)}</p></div>`).join('') || '<div class="small muted">Sin comentarios todavía.</div>';
  }

  $('view').onclick = async (e) => {
    const t = e.target;
    const s = t.closest('[data-sel]');
    if (s) { selectItem(s.dataset.sel); return; }
    if (t.closest('[data-addsong]') || t.closest('#svAddTop')) {
      if (!canAdd()) return;
      if (canEditList(svc())) go(`#/s/${date}/cantos`); else pickSong(date, items);
      return;
    }
    if (t.closest('[data-progmenu]')) { haptic(6); menuLista(); return; }
    if (t.closest('[data-progdone]')) { haptic(8); editing = false; renderHead(); renderList(); scrollTo(0, 0); return; }
    const rd = t.closest('[data-svread]');
    if (rd) { haptic(6); abrirLector(rd.dataset.svread); return; }
    if (t.closest('[data-sendlist]')) {
      const s = svc();
      editing = false;
      const again = sent(s);
      // Se guarda cómo quedó la lista al enviarla: «Cancelar cambios» vuelve a esto.
      await busy(t.closest('[data-sendlist]'), api.saveService(date, { status: 'enviada', sentAt: Date.now(), sentBy: user.uid, sentSnap: listSnap(s) }));
      celebrate(again ? 'Cambios enviados' : '¡Lista enviada!');
      // La primera vez les llega a los moderadores; los cambios, a todo el equipo, diciendo qué cambió.
      let what = '';
      if (again && s.sentSnap && Array.isArray(s.sentSnap.items)) {
        const lines = diffList(s.sentSnap.items.map(({ _id, ...x }) => ({ ...x, id: _id })), items, s.sentSnap.svc || {}, s);
        if (lines.length) what = ': ' + lines.slice(0, 3).map((t) => t.replace(/^\S+\s/, '')).join('; ') + (lines.length > 3 ? '…' : '');
      }
      const head = `${me.name} ${again ? 'cambió' : 'envió'} la lista del ${niceDate(date)}`;
      await notify(again ? 'todos' : 'moderadores', {
        kind: 'lista', link: `#/s/${date}`,
        text: (again && what ? head + what : `${head}${s.leaderName ? ' (ministra ' + s.leaderName + ')' : ''} · ${items.length} canto${items.length === 1 ? '' : 's'}`).slice(0, 290),
      });
      toast(again ? '✓ Cambios enviados a todo el equipo' : '✓ Lista enviada: les llegó a los moderadores');
      return;
    }
    if (t.closest('[data-cancelchg]')) { cancelChanges(t.closest('[data-cancelchg]')); return; }
    if (t.closest('[data-editsvc]')) { editService(date); return; }
    if (t.closest('[data-editnote]')) { editIndicaciones(date); return; }
    if (t.closest('[data-delsvc]')) { confirmDeleteList(date); return; }
    const so = t.closest('[data-songopen]');
    if (so) { sessionStorage.setItem('abrirCanto', so.dataset.songopen); return; }
    const it = items.find((x) => x.id === sel);
    if (!it) return;
    const key = t.closest('[data-key]');
    if (key) { const minor = /m$/.test(val(it, 'key')); await api.updateItem(date, it.id, { key: key.dataset.key + (minor ? 'm' : '') }); return; }
    if (t.closest('[data-minor]')) { const k = val(it, 'key') || 'C'; await api.updateItem(date, it.id, { key: /m$/.test(k) ? k.slice(0, -1) : k + 'm' }); return; }
    if (t.closest('[data-saveyt]')) { const url = $('dtYt').value.trim(); if (url && !ytId(url)) { toast('Ese enlace no parece de YouTube'); return; } await api.updateItem(date, it.id, { youtube: url }); toast('Referencia guardada'); return; }
    if (t.closest('[data-savenotes]')) { await api.updateItem(date, it.id, { notes: $('dtNotes').value.trim() }); toast('Notas guardadas'); return; }
    if (t.closest('[data-comment]')) {
      const text = $('dtComment').value.trim();
      if (!text) return;
      const cid = await api.addComment(date, it.id, { text, by: user.uid, byName: me.name });
      $('dtComment').value = '';
      // Le avisa a quien hizo la lista (si no soy yo). El aviso guarda qué comentario es, para
      // quitarlo si el comentario se borra.
      const owner = svc().by;
      if (owner && owner !== user.uid) notify(owner, { kind: 'comentario', cid: cid || '', link: `#/s/${date}/${it.id}`, text: `${me.name} comentó «${val(it, 'title')}» (${niceDate(date)}): ${text.slice(0, 80)}` });
      return;
    }
    const dc = t.closest('[data-delc]');
    if (dc) {
      // Se quita al instante de la pantalla; si la nube no lo deja, vuelve y se explica por qué.
      const row = dc.closest('.comment');
      const cid = dc.dataset.delc;
      if (row) row.classList.add('leaving');
      try {
        await api.deleteComment(date, it.id, cid);
        comments = comments.filter((c) => c.id !== cid);
        renderComments();
        // Su aviso («X comentó…») también se va.
        removeNotifFor(cid);
        toast('Comentario borrado');
      } catch (err) {
        if (row) row.classList.remove('leaving');
        toast(err && err.code === 'permission-denied' ? 'No tienes permiso para borrar ese comentario' : 'No se pudo borrar: revisa la conexión');
      }
      return;
    }
    const mv = t.closest('[data-move]');
    if (mv) {
      const i = items.indexOf(it);
      const j = i + Number(mv.dataset.move);
      if (j < 0 || j >= items.length) return;
      const other = items[j];
      await Promise.all([api.updateItem(date, it.id, { order: other.order }), api.updateItem(date, other.id, { order: it.order })]);
      return;
    }
    if (t.closest('[data-delitem]')) { if (!confirm('¿Quitar este canto de la lista?')) return; await api.deleteItem(date, it.id); sel = null; toast('Quitado de la lista'); }
  };
  $('view').onkeydown = (e) => { if (e.key === 'Enter' && e.target.id === 'dtComment') { e.preventDefault(); $('view').querySelector('[data-comment]').click(); } };
  viewSubs.push(() => { if (commentsOff) commentsOff(); });

  // ---- Modo offline de esta lista ----
  let offBusy = null; // { done, total } mientras descarga
  let offLeft = false;
  viewSubs.push(() => { offLeft = true; });
  function renderOffline() {
    const box = $('svOffline');
    if (!box) return;
    const pack = offPack(date);
    const missing = pack ? items.some((it) => it.songId && !pack.songs.includes(it.songId)) : false;
    // Solo un botón de descarga: ⬇ (sin descargar), el avance mientras baja y ✓ cuando ya está.
    if (offBusy) {
      const pct = offBusy.total ? Math.round((offBusy.done / offBusy.total) * 100) : 0;
      box.innerHTML = `<button class="dl-btn busy" type="button" style="--p:${pct}%" aria-label="Descargando ${pct}%"><i></i>${pct}%</button>`;
      return;
    }
    box.innerHTML = pack
      ? `<button class="dl-btn on${missing ? ' new' : ''}" type="button" data-offdel aria-label="Descargada para usar sin internet">${ic('check')}</button>`
      : '<button class="dl-btn" type="button" data-offget aria-label="Descargar para usar sin internet">' + ic('download') + '</button>';
  }
  async function doOffline(silent) {
    if (offBusy || !items.length) { if (!items.length && !silent) toast('Esta lista aún no tiene cantos'); return; }
    if (!navigator.onLine) { if (!silent) toast('Necesitas internet para descargarla'); return; }
    offBusy = { done: 0, total: 0 };
    renderOffline();
    try {
      const r = await offDownload(date, items, (done, total) => { offBusy = { done, total }; if (!offLeft) renderOffline(); });
      offBusy = null;
      if (!offLeft) renderOffline();
      if (!silent) { if (r.fail.length) toast(`Descargada, pero faltó: ${r.fail.slice(0, 2).join(', ')}${r.fail.length > 2 ? '…' : ''}`); else { toast('✓ Descargada'); haptic(10); } }
    } catch (e) {
      offBusy = null;
      if (!offLeft) renderOffline();
      if (!silent) toast('No se pudo descargar: revisa la conexión');
    }
  }
  $('svOffline').onclick = async (e) => {
    if (e.target.closest('[data-offget]')) { doOffline(false); return; }
    if (e.target.closest('[data-offdel]')) {
      if (!confirm('Esta lista ya está descargada y funciona sin internet.\n¿Quitar la descarga del teléfono?')) return;
      await offRemove(date);
      renderOffline();
      toast('Descarga quitada');
    }
  };
  renderOffline();

  // «Mi forma de ver»: al entrar a una lista ya enviada se abre sola en Chart o Letra. Se queda
  // completa si aún se está armando, si le faltan cambios por enviar o si se entró a un canto.
  let verListo = !!selId;
  let itemsListos = false;
  function abrirEnMiForma() {
    if (verListo || !itemsListos || !servicesLoaded) return;
    verListo = true;
    if (!sent(svc()) || porEnviar() || !items.length || $('sheetBg').classList.contains('open')) return;
    const p = verPref();
    if (!p) askVer((v) => { if (v !== 'lista') abrirLector(v); });
    else if (p !== 'lista') abrirLector(p);
  }

  renderHead();
  viewSubs.push(onServices(() => { renderHead(); renderList(); abrirEnMiForma(); }));
  viewSubs.push(api.watchItems(date, (list) => {
    // Mantiene al día lo que se está escribiendo: solo se rehace el detalle si cambió algo de él.
    const before = JSON.stringify(items.find((x) => x.id === sel) || null);
    items = list;
    // Lo que este teléfono vio al entrar (para que «Cambió la lista» diga qué cambió después).
    if (!seenSaved) { seenSaved = true; saveSeenItems(date, items, svc()); }
    if (sel && !items.some((x) => x.id === sel)) sel = null;
    renderHead();
    renderList();
    const after = JSON.stringify(items.find((x) => x.id === sel) || null);
    if (sel && (before !== after || !$('svDetail') || !$('svDetail').innerHTML)) renderDetail();
    // Los charts de esta lista se van guardando en el teléfono desde ya.
    prefetchSongs(items.map((it) => it.songId));
    // Descargada para offline y llegaron cantos nuevos: se bajan solos (con internet).
    const pack = offPack(date);
    if (pack && navigator.onLine && items.some((it) => it.songId && !pack.songs.includes(it.songId))) doOffline(true);
    else renderOffline();
    itemsListos = true;
    abrirEnMiForma();
  }));
  viewSubs.push(() => { if (commentsOff) commentsOff(); });
  // «Chart» y «Letra»: el lector a pantalla completa con los cantos de esta lista en orden.
  function abrirLector(modo) {
    if (!$('svView')) return;
    $('svView').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.vm === modo));
    const keys = Object.fromEntries(items.map((it) => [it.songId, val(it, 'key')]));
    const start = Math.max(0, items.findIndex((it) => it.id === sel));
    setTimeout(() => openChartReader({
      songIds: items.map((it) => it.songId), start, keys, mode: modo, date,
      onClose: () => { if ($('svView')) $('svView').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.vm === 'lista')); },
    }), 120);
  }
  $('svView').onclick = (e) => {
    const b = e.target.closest('[data-vm]');
    if (b && b.dataset.vm !== 'lista') abrirLector(b.dataset.vm);
  };
  viewSubs.push(() => closeChartReader(true));
}

// Agregar un canto a una lista: de la biblioteca o uno nuevo.
function pickSong(date, items) {
  let q = '';
  openSheet(`<h2>Agregar canto</h2>
    <div class="search"><span>${ic('search')}</span><input id="pkQ" placeholder="Buscar en los cantos…"></div>
    <div id="pkList" style="max-height:46vh;overflow:auto"></div>
    <button class="btn dark" id="pkNew">${ic('plus')} Canto nuevo</button>
    <button class="btn ghost" id="pkCancel">Cancelar</button>`, () => {
    const render = () => {
      const inList = new Set(items.map((x) => x.songId));
      $('pkList').innerHTML = songs.filter((s) => !q || sinTildes(s.title + ' ' + (s.author || '')).includes(q)).map((s) =>
        `<button class="date-row" data-pick="${s.id}"><span class="d" style="background:${s.status === 'sugerido' ? 'var(--cyan)' : 'var(--blue)'}">${esc(s.key || '♪')}</span><span class="t"><b>${esc(s.title)}</b><small>${esc(s.author || '')}${s.status === 'sugerido' ? ' · sugerido' : ''}</small></span>${inList.has(s.id) ? '<span class="status listo">En la lista</span>' : ''}</button>`).join('') || '<div class="empty">Sin resultados: créalo con «Canto nuevo».</div>';
    };
    render();
    $('pkQ').oninput = (e) => { q = sinTildes(e.target.value.trim()); render(); };
    $('pkCancel').onclick = closeSheet;
    $('pkNew').onclick = () => editSong(null, { title: $('pkQ').value.trim(), addTo: { date, items } });
    $('pkList').onclick = async (e) => {
      const b = e.target.closest('[data-pick]');
      if (!b) return;
      const s = songById(b.dataset.pick);
      await addToList(date, items, s.id, s);
      closeSheet();
    };
  });
}
async function addToList(date, items, songId, song, stay) {
  const order = items.reduce((m, x) => Math.max(m, Number(x.order) || 0), 0) + 1;
  const id = await api.addItem(date, { songId, order, key: song.key || '', youtube: song.youtube || '', notes: '', by: user.uid, byName: me.name });
  toast(`«${song.title}» agregado a la lista`);
  if (!stay) go(`#/s/${date}/${id}`);
}

// ======================================================================================
// «Pegar lista»: se pega la lista tal como llega (p. ej. por WhatsApp: «Dm tu has sido fiel»,
// títulos de sección como «Adoración:»…) y se agregan los cantos en ese orden, con su tono.
// Cada línea se busca por el título y también por una frase de la letra. Los que no están en el
// repertorio se saltan y se muestran al final para agregarlos después.
// ======================================================================================
const ListaPegada = (() => {
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const STOP = new Set(['el', 'la', 'los', 'las', 'de', 'del', 'que', 'y', 'a', 'en', 'mi', 'tu', 'te', 'me', 'se', 'un', 'una', 'al', 'lo', 'por', 'con', 'es', 'o', 'oh']);
  const palabras = (t) => norm(t).split(' ').filter((w) => w && !STOP.has(w));
  // Títulos de sección y encabezados que no son cantos (se saltan en silencio).
  const SECCION = /^(alabanza|alabanzas|adoracion|adoraciones|dones|ofrenda|ofrendas|santa cena|cena|ministracion|bienvenida|despedida|coros|apertura|cierre|predica|oracion|bautismos|presentacion de ninos|especial|especiales|lista|cantos|servicio|culto( general)?|(domingo|lunes|martes|miercoles|jueves|viernes|sabado)( \d+)?( de \w+)?)$/;
  const BEMOL = { 'C#': 'D♭', 'D#': 'E♭', 'G#': 'A♭', 'A#': 'B♭', Db: 'D♭', Eb: 'E♭', Ab: 'A♭', Bb: 'B♭', Gb: 'F#', 'E#': 'F', 'B#': 'C', Cb: 'B', Fb: 'E' };
  // «Dm», «F#m», «Bb», «C#» → el tono como lo guarda la app (D♭, E♭, A♭, B♭, F#… y «m» si es menor).
  function tono(tok) {
    const m = /^([A-G])([#♯b♭]?)(m|min)?$/.exec(String(tok || '').trim());
    if (!m) return '';
    const raiz = m[1] + (m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2]);
    return (BEMOL[raiz] || raiz) + (m[3] ? 'm' : '');
  }
  // Distancia entre dos textos (errores de letra), con tope para ir rápido.
  function lev(a, b, max = 3) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  // Qué tan bien coincide lo escrito con un canto (0 a 100).
  function puntos(q, song) {
    const t = norm(q);
    if (t.length < 2) return 0;
    const tit = norm(song.title);
    if (!tit) return 0;
    if (t === tit) return 100;
    let p = 0;
    if (t.length >= 4 && (tit.startsWith(t) || t.startsWith(tit))) p = Math.max(p, 90);
    if (t.length >= 6 && tit.includes(t)) p = Math.max(p, 85);
    if (t.length >= 6 && lev(t, tit, 2) <= 2) p = Math.max(p, 88);
    const A = palabras(t), B = new Set(palabras(tit));
    if (A.length) {
      const comunes = A.filter((w) => B.has(w) || [...B].some((b) => w.length >= 5 && lev(w, b, 1) <= 1)).length;
      if (comunes === A.length && A.length >= 2) p = Math.max(p, 82);
      else p = Math.max(p, Math.round((comunes / Math.max(A.length, B.size)) * 75));
      // Todas las palabras del título están en lo escrito («que dulce es estar en tu presencia» →
      // «En tu presencia»): puede ser ese canto o no, así que solo se ofrece como opción.
      if (B.size && [...B].every((b) => A.includes(b))) p = Math.max(p, 55);
    }
    // Una frase de la letra («entonces la iglesia», «desierto en paraíso»).
    if (A.length >= 2 && t.length >= 8) {
      const letra = norm(song.text);
      const k = letra.indexOf(t);
      if (k >= 0) p = Math.max(p, k < 300 ? 80 : 74);
    }
    return p;
  }
  // Las formas posibles de leer una línea: tono al principio, tono al final o sin tono.
  function lecturas(linea) {
    const out = [{ key: '', q: linea }];
    let m = /^([A-G][#♯b♭]?m?)\s+(.+)$/.exec(linea);
    if (m && tono(m[1])) out.push({ key: tono(m[1]), q: m[2] });
    m = /^(.+?)\s*(?:\(\s*|[-–—]\s*|,?\s+(?:tono|en)\s+)([A-G][#♯b♭]?m?)\s*\)?$/i.exec(linea);
    if (m && tono(m[2])) out.push({ key: tono(m[2]), q: m[1] });
    m = /^(.+?)[,.]?\s+tono\s+([A-G][#♯b♭]?m?)\b/i.exec(linea);
    if (m && tono(m[2])) out.push({ key: tono(m[2]), q: m[1] });
    return out;
  }
  // Lee el texto pegado: una entrada por línea que parece canto, en orden.
  function leer(texto, cantos) {
    const res = [];
    for (const bruta of String(texto || '').replace(/\r/g, '').split('\n')) {
      const linea = bruta.replace(/[*_~`]/g, ' ').replace(/^\s*(?:[-•·▪►✓✔☑️]+|\d{1,2}\s*[.)\-:]+)\s*/u, '').replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, ' ').replace(/\s+/g, ' ').trim();
      if (!linea || !/[a-záéíóúñ]/i.test(linea)) continue;
      if (/:\s*$/.test(linea) || SECCION.test(norm(linea))) continue;
      let mejor = { key: '', q: linea, lista: [] };
      for (const l of lecturas(linea)) {
        const lista = cantos.map((s) => ({ s, p: puntos(l.q, s) })).filter((x) => x.p >= 45).sort((a, b) => b.p - a.p).slice(0, 4);
        const top = lista[0] ? lista[0].p : 0;
        const topMejor = mejor.lista[0] ? mejor.lista[0].p : 0;
        // A igualdad, gana la lectura con tono (es el formato de las listas).
        if (top > topMejor || (top === topMejor && top > 0 && l.key && !mejor.key)) mejor = { ...l, lista };
      }
      // Sin ningún canto parecido, igual se guarda el tono si la línea lo trae («D quiero más»).
      if (!mejor.lista.length) { const conKey = lecturas(linea).find((l) => l.key); if (conKey) mejor = { ...conKey, lista: [] }; }
      const [a, b] = mejor.lista;
      // Se elige solo cuando hay UN canto posible, o uno claramente mejor que los demás. Si hay
      // varios parecidos, no se elige ninguno: la persona escoge (viendo la letra y el video).
      const claro = a && (!b || (a.p >= 80 && b.p <= a.p - 8));
      const estado = !a ? 'no' : claro ? 'si' : 'duda';
      res.push({ linea, key: mejor.key, opciones: mejor.lista.map((x) => x.s), elegido: claro ? a.s.id : '', estado });
    }
    // Si la lista viene con tonos, las líneas sin tono que no son ningún canto son texto de más
    // (saludos, nombres, botones de WhatsApp que salen en una captura): no se muestran.
    const conTono = res.filter((r) => r.key).length;
    if (conTono >= 3 && conTono >= res.length * 0.5) return res.filter((r) => r.key || r.estado !== 'no');
    return res;
  }
  return { leer, tono, norm };
})();

// Leer el texto de una foto o captura de la lista (en el mismo teléfono, sin mandarla a ningún
// lado). Usa Tesseract.js con el español; la primera vez baja ~2 MB y luego queda guardado.
const OCR_JS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let ocrWorkerP = null;
function ocrWorker(onProg) {
  if (!ocrWorkerP) {
    ocrWorkerP = (async () => {
      if (!window.Tesseract) await new Promise((ok, mal) => { const s = document.createElement('script'); s.src = OCR_JS; s.onload = ok; s.onerror = () => mal(new Error('No se pudo bajar el lector de imágenes')); document.head.appendChild(s); });
      return window.Tesseract.createWorker('spa', 1, { logger: (m) => { if (ocrWorker.prog) ocrWorker.prog(m); } });
    })();
    ocrWorkerP.catch(() => { ocrWorkerP = null; });
  }
  ocrWorker.prog = onProg;
  return ocrWorkerP;
}
// Vista previa de la imagen con un marco para recortarla (opcional): se arrastran las esquinas o
// el marco entero. Devuelve el recorte en proporciones ({x,y,w,h} de 0 a 1), o null si se cancela.
function recortarImagen(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const ov = document.createElement('div');
    ov.className = 'crop-ov';
    ov.innerHTML = `<div class="crop-box">
      <h3>${ic('image')} Vista previa</h3>
      <p class="muted small">Arrastra las esquinas para dejar solo la lista (si hace falta).</p>
      <div class="crop-stage"><img alt="Imagen elegida"><div class="crop-rect"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>
      <div class="crop-acts"><button type="button" class="btn ghost" data-c="cancel">Cancelar</button><button type="button" class="btn ghost" data-c="todo">Toda</button><button type="button" class="btn" data-c="ok">${ic('check')} Leer</button></div>
    </div>`;
    document.body.appendChild(ov);
    requestAnimationFrame(() => ov.classList.add('on'));
    const img = ov.querySelector('img');
    const stage = ov.querySelector('.crop-stage');
    const rect = ov.querySelector('.crop-rect');
    let r = { x: 0, y: 0, w: 1, h: 1 };
    const MIN = 0.08;
    const pinta = () => { rect.style.left = r.x * 100 + '%'; rect.style.top = r.y * 100 + '%'; rect.style.width = r.w * 100 + '%'; rect.style.height = r.h * 100 + '%'; };
    img.onload = () => pinta();
    img.src = url;
    let drag = null;
    stage.addEventListener('pointerdown', (e) => {
      const h = e.target.closest('[data-h]');
      if (!h && !e.target.closest('.crop-rect')) return;
      e.preventDefault();
      const b = img.getBoundingClientRect();
      drag = { h: h ? h.dataset.h : 'move', x0: e.clientX, y0: e.clientY, r0: { ...r }, bw: b.width, bh: b.height };
      stage.setPointerCapture(e.pointerId);
      rect.classList.add('activo');
    });
    stage.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = (e.clientX - drag.x0) / drag.bw, dy = (e.clientY - drag.y0) / drag.bh;
      const o = drag.r0;
      let { x, y, w, h } = o;
      if (drag.h === 'move') { x = Math.min(Math.max(0, o.x + dx), 1 - o.w); y = Math.min(Math.max(0, o.y + dy), 1 - o.h); }
      else {
        if (drag.h.includes('w')) { x = Math.min(Math.max(0, o.x + dx), o.x + o.w - MIN); w = o.x + o.w - x; }
        if (drag.h.includes('e')) w = Math.min(Math.max(MIN, o.w + dx), 1 - o.x);
        if (drag.h.includes('n')) { y = Math.min(Math.max(0, o.y + dy), o.y + o.h - MIN); h = o.y + o.h - y; }
        if (drag.h.includes('s')) h = Math.min(Math.max(MIN, o.h + dy), 1 - o.y);
      }
      r = { x, y, w, h };
      pinta();
    });
    const suelta = () => { drag = null; rect.classList.remove('activo'); };
    stage.addEventListener('pointerup', suelta);
    stage.addEventListener('pointercancel', suelta);
    const cierra = (val) => {
      ov.classList.remove('on');
      setTimeout(() => { ov.remove(); URL.revokeObjectURL(url); }, 320);
      resolve(val);
    };
    ov.querySelector('.crop-acts').onclick = (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      haptic(5);
      if (b.dataset.c === 'cancel') cierra(null);
      else if (b.dataset.c === 'todo') { r = { x: 0, y: 0, w: 1, h: 1 }; rect.classList.add('anim'); pinta(); setTimeout(() => rect.classList.remove('anim'), 350); }
      else cierra(r.w > 0.98 && r.h > 0.98 ? { x: 0, y: 0, w: 1, h: 1 } : r);
    };
  });
}
// La imagen se prepara para leerla mejor: solo el recorte elegido, tamaño cómodo, en grises y, si
// es de fondo oscuro (capturas en modo oscuro), con los colores invertidos.
function ocrPreparar(file, recorte) {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => {
      const rc = recorte || { x: 0, y: 0, w: 1, h: 1 };
      const sx = Math.round(rc.x * img.width), sy = Math.round(rc.y * img.height);
      const sw = Math.max(1, Math.round(rc.w * img.width)), sh = Math.max(1, Math.round(rc.h * img.height));
      // Ancho de ~950 px basta para leer bien y es el doble de rápido en el teléfono que la imagen
      // completa (las capturas del iPhone miden 1290 px o más). Las imágenes chicas se agrandan.
      const k = sw > 950 ? 950 / sw : sw < 700 ? Math.min(2, 950 / sw) : 1;
      const c = document.createElement('canvas');
      c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height);
      const px = d.data;
      let suma = 0;
      for (let i = 0; i < px.length; i += 4) { const y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; px[i] = px[i + 1] = px[i + 2] = y; suma += y; }
      if (suma / (px.length / 4) < 110) for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 255 - px[i];
      g.putImageData(d, 0, 0);
      URL.revokeObjectURL(img.src);
      ok(c);
    };
    img.onerror = () => mal(new Error('No se pudo abrir la imagen'));
    img.src = URL.createObjectURL(file);
  });
}
async function leerImagen(file, onProg, recorte) {
  const w = await ocrWorker((m) => {
    if (m.status === 'recognizing text') onProg(`Leyendo la lista… ${Math.round((m.progress || 0) * 100)}%`);
    else if (/load/i.test(m.status || '')) onProg('Preparando el lector (solo la primera vez)…');
  });
  onProg('Leyendo la lista…');
  const { data } = await w.recognize(await ocrPreparar(file, recorte));
  // Solo las líneas con letras (se van rayas, puntos y restos de la captura).
  return String(data.text || '').split('\n').map((l) => l.replace(/[|_~=]+/g, ' ').replace(/\s+/g, ' ').trim()).filter((l) => /[a-záéíóúñ]{2}/i.test(l)).join('\n').trim();
}

function pasteList(date, items) {
  let filas = [];
  // Hoja de alto fijo: título arriba, la lista se desplaza en medio y los botones quedan fijos abajo.
  openSheet(`<h2 class="pl-head">${ic('clipboard')} Pegar lista</h2>
    <div class="pl-body sheet-scroll">
    <p class="muted small" style="margin:0 0 8px">Escribe o pega la lista, o súbela en una foto o captura. Un canto por línea; si trae el tono al inicio («Dm tu has sido fiel») se usa ese tono. Los títulos como «Adoración:» se saltan.</p>
    <div class="pl-in">
      <textarea id="plText" rows="9" placeholder="Escribe o pega la lista aquí…&#10;&#10;Dm tu has sido fiel&#10;Em yo haré una fiesta&#10;Adoración:&#10;D Dame de beber"></textarea>
      <label class="pl-foto" title="Subir una foto o captura de la lista">${ic('camera')}<span>Subir foto o captura</span><input type="file" id="plFoto" accept="image/*" hidden></label>
    </div>
    <div class="pl-ocr" id="plOcr" hidden></div>
    <div id="plPrev"></div>
    </div>
    <div class="pl-foot"><button class="btn ghost" id="plCancel">Cancelar</button><button class="btn" id="plOk" disabled>Revisar la lista</button></div>`, (sh) => {
    sh.classList.add('pl-sheet');
    const enLista = new Set(items.map((x) => x.songId));
    let abierta = -1; // la línea con sus opciones desplegadas
    // Las primeras líneas de la letra, para reconocer el canto de un vistazo.
    const probadita = (s) => {
      // (Un verso o coro: el «Intro» o el «Final» suelen ser indicaciones, no letra.)
      const secs = sectionsOf(s.text || '').filter((x) => x.body.trim());
      const sec = secs.find((x) => !['intro', 'final'].includes(secKind(x.name))) || secs[0];
      return sec ? sec.body.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' / ') : '';
    };
    // Cada canto posible: su letra (un poco y completa) y su video, para decidir antes de elegirlo.
    const opcionesHtml = (f, i) => `<div class="pl-opts">${f.opciones.map((s) => {
      const on = s.id === f.elegido;
      const yt = ytId(s.youtube || '');
      const p = probadita(s);
      return `<div class="pl-opt${on ? ' on' : ''}">
        <div class="pl-opt-h"><b>${esc(s.title)}</b><small>${esc(s.author || 'Autor sin indicar')} · tono ${esc(s.key || '—')}</small></div>
        ${p ? `<div class="pl-opt-lyr">«${esc(p)}…»</div>` : ''}
        <div class="pl-opt-acts">
          ${s.text ? `<button type="button" data-pllet="${s.id}">${ic('type')} Letra</button>` : ''}
          ${yt ? `<button type="button" data-plvid="${yt}">${ic('play')} Video</button>` : ''}
          <button type="button" class="pri" data-plpick="${i}|${s.id}">${on ? ic('check') + ' Elegido' : 'Elegir este'}</button>
        </div>
        <div class="pl-opt-x"></div>
      </div>`;
    }).join('')}<button type="button" class="pl-skip" data-plpick="${i}|">Ninguno · saltar esta línea</button></div>`;
    const render = () => {
      const box = $('plPrev');
      if (!filas.length) { box.innerHTML = ''; $('plOk').textContent = 'Revisar la lista'; $('plOk').disabled = !$('plText').value.trim(); return; }
      const n = filas.filter((f) => f.elegido).length;
      box.innerHTML = `<div class="pl-res">${filas.map((f, i) => {
        const song = f.elegido ? songById(f.elegido) : null;
        const repetido = song && enLista.has(song.id);
        const icono = f.estado === 'duda' && !f.elegido ? '<span class="pl-ic duda">?</span>' : !f.elegido ? '<span class="pl-ic no">✕</span>' : f.estado === 'duda' ? '<span class="pl-ic duda">?</span>' : '<span class="pl-ic si">✓</span>';
        const elegir = f.opciones.length
          ? `<button type="button" class="pl-pick${abierta === i ? ' open' : ''}" data-plopen="${i}"><b>${song ? esc(song.title) : 'Elegir…'}</b><span>${f.opciones.length > 1 ? f.opciones.length + ' opciones' : 'ver'} <i>›</i></span></button>`
          : '<span class="pl-no">No está en el repertorio · se salta</span>';
        const nota = f.ya && !f.elegido ? '<span class="pl-no">Ya está en la lista · se salta (tócalo para repetirlo)</span>'
          : f.estado === 'duda' && !f.elegido ? '<span class="pl-no">¿Es alguno de estos? Tócalo para ver letra y video.</span>'
          : repetido ? '<span class="pl-no">Ya está en la lista: se agregará otra vez</span>' : '';
        return `<div class="pl-row${!f.elegido ? ' off' : ''}${abierta === i ? ' abierta' : ''}" data-row="${i}">${icono}<div class="pl-t"><small>${esc(f.linea)}</small>${elegir}${nota}</div><span class="pl-key">${esc(f.key || (song && song.key) || '—')}</span>${abierta === i ? opcionesHtml(f, i) : ''}</div>`;
      }).join('')}</div>`;
      // Los que tienen varias opciones y aún no se eligieron (se pueden dejar sin elegir: se saltan).
      const faltan = filas.filter((f) => f.estado === 'duda' && !f.elegido && !f.ya).length;
      $('plOk').disabled = !n;
      $('plOk').textContent = (n ? `Agregar ${n} canto${n === 1 ? '' : 's'}` : 'Ningún canto para agregar') + (faltan ? ` · ${faltan} por elegir` : '');
    };
    // Desplegar / elegir / ver letra o video (sin redibujar todo, así el video no se corta).
    $('plPrev').onclick = (e) => {
      const ab = e.target.closest('[data-plopen]');
      if (ab) {
        const i = Number(ab.dataset.plopen);
        abierta = abierta === i ? -1 : i;
        haptic(5);
        render();
        const opts = $('plPrev').querySelector('.pl-row.abierta .pl-opts');
        if (opts) { gpSlide(opts, true); rlog('abrió opciones de', filas[i].linea, '→', filas[i].opciones.map((s) => s.title).join(' / ')); }
        return;
      }
      const pk = e.target.closest('[data-plpick]');
      if (pk) {
        const [i, id] = pk.dataset.plpick.split('|');
        const f = filas[Number(i)];
        f.elegido = id;
        if (id) f.estado = 'si';
        abierta = -1;
        haptic(8);
        rlog('eligió', f.linea, '→', id ? (songById(id) || {}).title : '(saltar)');
        render();
        return;
      }
      const lt = e.target.closest('[data-pllet]');
      if (lt) {
        const x = lt.closest('.pl-opt').querySelector('.pl-opt-x');
        if (x.dataset.k === 'letra') { x.innerHTML = ''; x.dataset.k = ''; return; }
        const s = songById(lt.dataset.pllet) || {};
        x.dataset.k = 'letra';
        x.innerHTML = `<div class="pl-letra">${sectionsOf(s.text || '').map((sec) => `<div>${sec.name ? secChip(sec.name) : ''}<p>${esc(sec.body)}</p></div>`).join('')}</div>`;
        gpSlide(x.firstElementChild, true);
        return;
      }
      const vd = e.target.closest('[data-plvid]');
      if (vd) {
        const x = vd.closest('.pl-opt').querySelector('.pl-opt-x');
        if (x.dataset.k === 'video') { x.innerHTML = ''; x.dataset.k = ''; return; }
        x.dataset.k = 'video';
        x.innerHTML = navigator.onLine
          ? `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${vd.dataset.plvid}?rel=0&playsinline=1&autoplay=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`
          : '<div class="small muted">El video necesita internet.</div>';
        gpSlide(x.firstElementChild, true);
      }
    };
    let t = null;
    // Lo que ya está en la lista se salta (se puede elegir igual si se quiere repetir).
    const leer = () => ListaPegada.leer($('plText').value, songs).map((f) => (f.elegido && enLista.has(f.elegido) ? { ...f, ya: true, elegido: '' } : f));
    rlog('abrió «Pegar lista»', { cantosEnRepertorio: songs.length, yaEnLista: items.length });
    let tLog = null;
    $('plText').oninput = () => {
      clearTimeout(t); t = setTimeout(() => { filas = leer(); render(); }, 250);
      clearTimeout(tLog); tLog = setTimeout(() => rlog('vista previa:', filas.map((f) => `${f.estado === 'si' ? '✓' : f.estado === 'duda' ? '?' : '✕'} ${f.linea} → ${(songById(f.elegido) || {}).title || '(salta)'} ${f.key || ''}`).join(' | ')), 1500);
    };
    // Foto o captura: se lee el texto y se pone en el cuadro (se puede corregir antes de agregar).
    $('plFoto').onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) { rlog('foto: no eligió ninguna'); return; }
      rlog('foto elegida', { nombre: file.name, tipo: file.type, kb: Math.round(file.size / 1024) });
      // Primero la vista previa, para recortar si hace falta.
      const recorte = await recortarImagen(file);
      if (!recorte) { rlog('canceló la vista previa'); return; }
      rlog('recorte', recorte.w > 0.98 && recorte.h > 0.98 ? 'toda la imagen' : recorte);
      const t0 = Date.now();
      const st = $('plOcr');
      let ultimo = '';
      const msg = (m) => { if (m.replace(/\d+%/, '') !== ultimo) { ultimo = m.replace(/\d+%/, ''); rlog('lector:', m); } if (st) { st.hidden = false; st.innerHTML = `<span class="spin-mini"></span>${esc(m)}`; } };
      $('plFoto').closest('.pl-foto').classList.add('busy');
      msg(navigator.onLine ? 'Preparando el lector…' : 'Sin internet: el lector necesita internet la primera vez.');
      try {
        const texto = await leerImagen(file, msg, recorte);
        rlog(`leyó en ${((Date.now() - t0) / 1000).toFixed(1)} s:`, texto);
        if (!$('plText')) return;
        if (!texto) { msg('No se encontró texto en la imagen. Prueba con una captura más clara.'); return; }
        const ta = $('plText');
        ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + texto;
        ta.dispatchEvent(new Event('input'));
        st.innerHTML = `${ic('check')} Listo: revisa abajo lo que encontró. Si algo se leyó mal, corrígelo en el cuadro.`;
        haptic(8);
      } catch (err) {
        rlog('ERROR al leer la imagen:', (err && (err.stack || err.message)) || String(err));
        msg((err && err.message) || 'No se pudo leer la imagen');
      } finally {
        const b = $('plFoto') && $('plFoto').closest('.pl-foto');
        if (b) b.classList.remove('busy');
      }
    };
    $('plCancel').onclick = closeSheet;
    $('plOk').onclick = async () => {
      if (!filas.length) { filas = leer(); render(); return; }
      const agregar = filas.filter((f) => f.elegido);
      // (Los que ya estaban en la lista no cuentan como «no está en el repertorio».)
      const saltados = filas.filter((f) => !f.elegido && !f.ya).map((f) => f.linea);
      let order = items.reduce((m, x) => Math.max(m, Number(x.order) || 0), 0);
      const work = (async () => {
        for (const f of agregar) {
          const song = songById(f.elegido) || {};
          await api.addItem(date, { songId: f.elegido, order: ++order, key: f.key || song.key || '', youtube: song.youtube || '', notes: '', by: user.uid, byName: me.name });
        }
      })();
      try { await busy($('plOk'), work); } catch (err) { rlog('ERROR al agregar:', String(err && err.message)); toast('No se pudo agregar: revisa la conexión'); return; }
      rlog('agregó', agregar.length, 'cantos; saltó', saltados.length);
      haptic(10);
      if (!saltados.length) { closeSheet(); toast(`✓ ${agregar.length} canto${agregar.length === 1 ? '' : 's'} agregados en orden`); return; }
      // Los que no estaban: para agregarlos después (crearlos o sugerirlos).
      const texto = saltados.join('\n');
      openSheet(`<h2>${ic('check')} ${agregar.length} agregados</h2>
        <p class="muted small" style="margin:0 0 8px">Estos no están en el repertorio y se saltaron. Agrégalos después con «Canto nuevo»:</p>
        <div class="hint" style="white-space:pre-line;user-select:text">${esc(texto)}</div>
        <button class="btn" id="plCopy">${ic('copy')} Copiar</button>
        <button class="btn ghost" id="plDone">Listo</button>`, () => {
        $('plCopy').onclick = async () => { try { await navigator.clipboard.writeText(texto); toast('✓ Copiado'); } catch { toast('Mantén presionado el texto para copiarlo'); } };
        $('plDone').onclick = closeSheet;
      });
    };
    render();
    setTimeout(() => { const ta = $('plText'); if (ta) ta.focus(); }, 300);
  });
}

// ======================================================================================
// Pantalla 3: cantos (sugeridos y agregados) con charts y partituras
// ======================================================================================
function viewSongs() {
  // Dos grupos: Alabanza y Adoración (se recuerda el último que viste). Las sugerencias salen en
  // su grupo, marcadas, con «Aprobar» para los moderadores.
  let tab = 'alabanza';
  try { tab = sessionStorage.getItem('cantos-grupo') || 'alabanza'; } catch { /* sin almacenamiento */ }
  let q = '';
  let animTab = ''; // los boletos entran en cascada al abrir y al cambiar de pestaña
  $('view').innerHTML = `${hero({ title: 'Cantos', back: '#/' })}<div class="sheetbody">
    <button class="avatar-float" data-go="#/cuenta">${face(me)}</button>
    <h2 class="big" style="text-align:center;font-size:21px">Repertorio del equipo</h2>
    <div class="tabs" id="sgTabs">${Object.entries(CATS).map(([k, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${n} <span class="tab-n" data-n="${k}"></span></button>`).join('')}</div>
    <div id="sgLink"></div>
    <div class="sg-searchwrap">
      <div class="search" style="margin-bottom:14px"><span>${ic('search')}</span><input id="sgQ" placeholder="Buscar canto o autor…"><button type="button" class="filt-btn" id="sgFilt" hidden aria-label="Filtrar por carpeta" aria-expanded="false"></button></div>
      <div class="carp-pop" id="sgCarp" hidden></div>
    </div>
    <div id="sgList"></div>
  </div>
  ${canCreate() ? `<button class="get" id="sgNew">${ic('plus')} ${isMod() ? 'Nuevo canto' : 'Sugerir canto'}</button>` : ''}`;
  // Filtro por carpeta: las carpetas que se arman en Letras del Temporizador (MeDios). Con una
  // elegida se ven y se buscan solo sus cantos.
  let carp = '';
  try { carp = sessionStorage.getItem('cantos-carpeta') || ''; } catch { /* sin almacenamiento */ }
  const isCatName = (n) => { const t = String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); return t === 'alabanza' || t === 'adoracion'; };
  // Las carpetas de Letras con cantos, sin Alabanza ni Adoración (esas ya son las pestañas).
  const carpetas = () => [...new Set(songs.map((s) => String(s.carpeta || '').trim()).filter((n) => n && !isCatName(n)))].sort((a, b) => a.localeCompare(b, 'es'));
  // El botón de filtro (a la derecha del buscador) abre la lista de carpetas.
  let carpSig = '';
  function renderCarp() {
    const list = carpetas();
    if (carp && !list.includes(carp)) carp = '';
    const sig = list.join('|') + '#' + carp + '#' + songs.length;
    if (sig === carpSig) return;
    carpSig = sig;
    // Sin filtro: el ícono de filtro. Con una carpeta elegida: «✕ Quitar» (al tocarlo, se quita).
    const fb = $('sgFilt');
    fb.hidden = !list.length && !carp; // solo aparece si hay carpetas con cantos
    fb.classList.toggle('on', !!carp);
    fb.innerHTML = carp
      ? '<span class="fx">' + ic('x') + '</span><span class="fl">Quitar</span>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3 6h18M3 12h18M3 18h18"/></g><g fill="currentColor"><circle cx="9" cy="6" r="2.9"/><circle cx="15.5" cy="12" r="2.9"/><circle cx="8" cy="18" r="2.9"/></g></svg>';
    fb.setAttribute('aria-label', carp ? `Quitar el filtro «${carp}»` : 'Filtrar por carpeta');
    const count = (n) => songs.filter((s) => (s.carpeta || '') === n).length;
    $('sgCarp').innerHTML = `<div class="carp-pop-h">Filtrar por carpeta</div>
      ${list.map((n) => `<button type="button" data-carp="${esc(n)}" class="${carp === n ? 'on' : ''}"><svg class="fold" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2h7.4a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg><span>${esc(n)}</span><small>${count(n)}</small><i>${carp === n ? ic('check') : ''}</i></button>`).join('')}
      <div class="carp-sep"></div>
      <button type="button" data-carp="" class="none${carp ? '' : ' on'}"><span>Sin filtro</span><i>${carp ? '' : ic('check')}</i></button>`;
    $('sgTabs').classList.toggle('dim', !!carp);
    $('sgQ').placeholder = carp ? `Buscar en «${carp}»…` : 'Buscar canto o autor…';
  }
  const setPop = (open) => {
    const pop = $('sgCarp');
    if (open === !pop.hidden) return;
    $('sgFilt').setAttribute('aria-expanded', String(open));
    if (open) { pop.hidden = false; pop.classList.remove('closing'); void pop.offsetWidth; pop.classList.add('open'); return; }
    pop.classList.remove('open'); pop.classList.add('closing');
    setTimeout(() => { if (pop.classList.contains('closing')) { pop.hidden = true; pop.classList.remove('closing'); } }, 220);
  };
  $('sgFilt').onclick = (e) => {
    e.stopPropagation();
    haptic(5);
    // Con filtro: el botón dice «✕ Quitar» y lo quita. Sin filtro: abre las carpetas.
    if (carp) {
      carp = '';
      try { sessionStorage.setItem('cantos-carpeta', ''); } catch { /* sin almacenamiento */ }
      setPop(false);
      animTab = '';
      render();
      return;
    }
    setPop($('sgCarp').hidden);
  };
  $('sgCarp').onclick = (e) => {
    const b = e.target.closest('[data-carp]');
    if (!b) return;
    carp = b.dataset.carp;
    try { sessionStorage.setItem('cantos-carpeta', carp); } catch { /* sin almacenamiento */ }
    haptic(5);
    animTab = '';
    setPop(false);
    render();
  };
  // Tocar fuera de la lista la cierra.
  const closePop = (e) => { if ($('sgCarp') && !e.target.closest('.sg-searchwrap')) setPop(false); };
  document.addEventListener('click', closePop);
  viewSubs.push(() => document.removeEventListener('click', closePop));
  const render = () => {
    renderCarp();
    // Los agregados son los mismos cantos de Letras en el Temporizador.
    const st = api.tempoStatus ? api.tempoStatus() : 'nube';
    $('sgLink').innerHTML = `<div class="link-note ${st}"><span class="dot"></span><span>${st === 'ok' ? 'Compartidos con el <b>Temporizador</b>: lo que agrega un moderador aparece en Letras.' : st === 'off' ? 'El <b>Temporizador</b> no está abierto en la PC: se muestran los últimos cantos que se recibieron.' : st === 'buscando' ? 'Conectando con el <b>Temporizador</b>…' : 'Compartidos con el <b>Temporizador</b> por la nube.'}</span></div>`;
    Object.keys(CATS).forEach((k) => { const n = songs.filter((s) => catOf(s) === k).length; const el = document.querySelector(`[data-n="${k}"]`); if (el) el.textContent = n ? `· ${n}` : ''; });
    // Las sugerencias primero (para que los moderadores las vean), después por título.
    // Con una carpeta elegida: solo sus cantos (de los dos grupos); si no, el grupo de la pestaña.
    const list = songs.filter((s) => (carp ? (s.carpeta || '') === carp : catOf(s) === tab))
      .filter((s) => !q || sinTildes(s.title + ' ' + (s.author || '')).includes(q))
      .sort((a, b) => (b.status === 'sugerido') - (a.status === 'sugerido') || (a.title || '').localeCompare(b.title || ''));
    const enter = animTab !== tab + carp;
    animTab = tab + carp;
    $('sgList').innerHTML = list.map((s, i) => `<div class="ticket${s.status === 'sugerido' ? ' sug' : ''}${catOf(s) === 'adoracion' ? ' ador' : ''}${enter && i < 12 ? ' enter' : ''}" style="--i:${i}">
      <div class="top"><span class="badge"><small>TONO</small><b>${esc(s.key || '—')}</b></span><span class="t"><b>${esc(s.title)}</b><small>${esc(s.author || 'Autor sin indicar')}</small></span>
        ${isMod() ? `<button class="tk-edit" data-editsong="${s.id}" aria-label="Editar canto">${ic('pencil')}</button>` : ''}</div>
      <div class="dash"></div>
      <div class="bottom"><span class="ico">${ytId(s.youtube) ? ic('play') : ic('music')}</span><span class="grow">${s.status === 'sugerido' ? ic('bulb') + ' Sugerido por ' + esc(s.byName || '—') : sectionsOf(s.text).filter((x) => x.name).length + ' partes' + (s.chart ? ' · con chart' : '')}</span>
      ${s.status === 'sugerido' && isMod() ? `<button data-approve="${s.id}">Aprobar</button>` : ''}
      <button class="ghost" data-chart="${s.id}">Chart</button><button data-letra="${s.id}">Letra</button></div></div>`).join('')
      || `<div class="empty">${q ? (carp ? `Sin resultados en «${esc(carp)}».` : 'Sin resultados.') : carp ? `La carpeta «${esc(carp)}» no tiene cantos.` : `Aún no hay cantos de ${CATS[tab].toLowerCase()}.`}</div>`;
  };
  $('sgTabs').onclick = (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    // Tocar Alabanza/Adoración vuelve a ver todo el grupo (quita el filtro de carpeta).
    carp = '';
    try { sessionStorage.setItem('cantos-grupo', tab); sessionStorage.setItem('cantos-carpeta', ''); } catch { /* sin almacenamiento */ }
    $('sgTabs').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    render();
  };
  $('sgQ').oninput = (e) => { q = sinTildes(e.target.value.trim()); render(); };
  if ($('sgNew')) $('sgNew').onclick = () => editSong(null, { category: tab });
  $('sgList').onclick = async (e) => {
    const a = e.target.closest('[data-approve]');
    if (a) { await busy(a, api.updateSong(a.dataset.approve, { status: 'agregado' })); celebrate('Canto aprobado'); return; }
    const ed = e.target.closest('[data-editsong]');
    if (ed) { editSong(ed.dataset.editsong); return; }
    const c = e.target.closest('[data-chart]');
    if (c) { openSong(c.dataset.chart, 'chart'); return; }
    const l = e.target.closest('[data-letra]');
    if (l) openSong(l.dataset.letra, 'letra');
  };
  render();
  viewSubs.push(onSongs(render));
  const want = sessionStorage.getItem('abrirCanto');
  if (want) { sessionStorage.removeItem('abrirCanto'); setTimeout(() => openSong(want), 50); }
}
const songListeners = new Set();
const onSongs = (fn) => { songListeners.add(fn); return () => songListeners.delete(fn); };

// ---- Grupos del repertorio ----
// Un canto sin grupo (p. ej. uno que vino del Temporizador) cuenta como Alabanza hasta que un
// moderador lo cambie al editarlo.
const CATS = { alabanza: 'Alabanza', adoracion: 'Adoración' };
const catOf = (s) => (s && s.category === 'adoracion' ? 'adoracion' : 'alabanza');

// ---- Partes de un canto (Intro, Verso, Pre-coro, Coro, Puente, Final) ----
// Se guardan en el mismo formato que Letras del Temporizador: «[Coro]» en una línea abre la parte,
// y una línea en blanco dentro de la parte separa diapositivas.
const SECTIONS = ['Intro', 'Verso', 'Pre-coro', 'Coro', 'Puente', 'Final'];
const secKind = (name) => (/^pre[\s-]?coro/i.test(name) ? 'precoro' : /^(coro|chorus|estribillo)/i.test(name) ? 'coro' : /^(verso|estrofa|verse)/i.test(name) ? 'verso'
  : /^(puente|bridge)/i.test(name) ? 'puente' : /^(intro)/i.test(name) ? 'intro' : /^(final|outro|tag)/i.test(name) ? 'final' : 'otro');
function sectionsOf(text) {
  const out = [];
  let cur = { name: '', body: [] };
  for (const line of String(text || '').replace(/\r/g, '').split('\n')) {
    const h = /^\s*\[(.+?)\]\s*$/.exec(line);
    if (h) { if (cur.name || cur.body.join('').trim()) out.push(cur); cur = { name: h[1].trim(), body: [] }; } else cur.body.push(line);
  }
  if (cur.name || cur.body.join('').trim()) out.push(cur);
  return out.map((s) => ({ name: s.name, body: s.body.join('\n').trim() }));
}
// Divide la letra de una parte en diapositivas de n líneas (como «Dividir» de Letras). Si ya tiene
// líneas en blanco (diapositivas hechas a mano) se respeta, salvo que se pida dividir de nuevo.
function splitSlides(body, n, force = false) {
  const text = String(body || '').replace(/\r/g, '').trim();
  if (!text || (!force && /\n\s*\n/.test(text))) return text;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!force && lines.length <= n) return text;
  const out = [];
  for (let i = 0; i < lines.length; i += n) out.push(lines.slice(i, i + n).join('\n'));
  return out.join('\n\n');
}
const splitN = () => { try { return Number(localStorage.getItem('listas-dividir')) || 2; } catch { return 2; } };
const textOf = (secs) => secs.filter((s) => s.name || s.body.trim()).map((s) => (s.name ? `[${s.name}]\n` : '') + s.body.trim()).join('\n\n');
const secChip = (name) => `<span class="sec-chip k-${secKind(name)}">${esc(name || 'Letra')}</span>`;

// Ver un canto: «Chart» (acordes, fotos y PDF de partituras) o «Letra» (por partes).
function openSong(id, mode = 'letra') {
  const s = songById(id);
  if (!s) return;
  const yt = ytId(s.youtube);
  let filesOff = null;
  const secs = sectionsOf(s.text);
  openSheet(`<div class="song-head"><span class="num">${esc(s.key || '♪')}</span><div class="grow"><b>${esc(s.title)}</b><small>${esc(s.author || '')}${s.status === 'sugerido' ? ' · sugerido' : ''}</small></div></div>
    <div id="soTonoBox"></div>
    <div class="tabs" id="soMode"><button data-m="letra" class="${mode === 'letra' ? 'on' : ''}">Letra</button><button data-m="chart" class="${mode === 'chart' ? 'on' : ''}">Chart</button></div>
    <div id="soLetra"${mode === 'letra' ? '' : ' hidden'}>
      ${secs.length ? secs.map((x, i) => `<div class="sec-block" style="--i:${i}">${x.name ? secChip(x.name) : ''}
        ${x.body.split(/\n\s*\n/).filter((t) => t.trim()).map((t) => `<div class="slide-card k-${secKind(x.name)}">${esc(t.trim())}</div>`).join('')}</div>`).join('') : '<div class="empty">Este canto aún no tiene letra.</div>'}
    </div>
    <div id="soChart"${mode === 'chart' ? '' : ' hidden'}>
      ${s.chart ? `<div class="field"><div class="lab">${ic('guitar')} Acordes</div><div class="chart">${esc(s.chart)}</div></div>` : ''}
      <div class="field"><div class="lab">${ic('file')} Fotos y PDF de partituras</div><div class="files" id="soFiles"><span class="small muted">Cargando…</span></div>
        ${canCreate() ? '<label class="btn ghost" style="text-align:center;margin-top:10px">' + ic('plus') + ' Subir foto o PDF<input type="file" id="soUp" accept="image/*,application/pdf" hidden></label>' : ''}</div>
    </div>
    ${yt ? `<div class="field"><div class="lab">${ic('play')} Referencia</div><div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${yt}?rel=0&playsinline=1" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div></div>` : ''}
    ${isMod() ? '<button class="btn" id="soEdit">' + ic('pencil') + ' Editar canto</button>' : ''}
    <button class="btn ghost" id="soClose">Cerrar</button>`, () => {
    sheetSubs.push(() => { if (filesOff) filesOff(); filesOff = null; });
    $('soClose').onclick = () => closeSheet();
    if ($('soEdit')) $('soEdit').onclick = () => editSong(id);
    $('soMode').onclick = (e) => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      $('soMode').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      const show = $(b.dataset.m === 'letra' ? 'soLetra' : 'soChart'), hide = $(b.dataset.m === 'letra' ? 'soChart' : 'soLetra');
      hide.hidden = true; show.hidden = false;
      show.classList.remove('swap'); void show.offsetWidth; show.classList.add('swap');
    };
    // Moderador: si el PDF del canto está en otro tono que el «tono original», se avisa y se
    // ofrece corregirlo (con un toque). «Dejar así» no vuelve a avisar en esta sesión.
    const revisarTono = async (recien) => {
      if (!isMod() || tonoIgnorado.has(id)) return;
      const d = await tonoDelCanto(id);
      const s2 = songById(id) || s;
      if (!d || !$('soTonoBox') || Transponer.coincide(s2.key, d)) { if ($('soTonoBox')) $('soTonoBox').innerHTML = ''; return; }
      const ops = tonoOpciones(d);
      // Por el texto se sabe el tono exacto; por la armadura, la mayor o su menor relativa.
      const que = d.por === 'texto' ? `El PDF está en <b>${esc(ops[0])}</b> (dice «${esc(d.texto)}»)`
        : d.por === 'armadura' ? `El PDF tiene armadura de ${signosTxt(d.n)}: está en <b>${esc(ops[0])}</b> o <b>${esc(ops[1])}</b>`
          : `El PDF parece estar en <b>${esc(ops[0])}</b>`;
      $('soTonoBox').innerHTML = `<div class="tono-aviso${recien ? ' pop' : ''}">${ic('file')}<div>${que}${s2.key ? `, pero el tono original dice <b>${esc(s2.key)}</b>.` : '. Falta poner el tono original.'}
        <div class="tono-btns">${ops.map((k) => `<button data-tono="${esc(k)}">${s2.key ? 'Cambiar a' : 'Poner'} ${esc(k)}</button>`).join('')}<button class="link" data-tono="">Dejar así</button></div></div></div>`;
      haptic(8);
    };
    $('soTonoBox').onclick = async (e) => {
      const b = e.target.closest('[data-tono]');
      if (!b) return;
      if (!b.dataset.tono) { tonoIgnorado.add(id); $('soTonoBox').innerHTML = ''; return; }
      try {
        await busy(b, api.updateSong(id, { key: b.dataset.tono }));
        $('soTonoBox').innerHTML = '';
        const num = document.querySelector('#sheet .song-head .num');
        if (num) num.textContent = b.dataset.tono;
        toast(`✓ Tono original: ${b.dataset.tono}`);
      } catch (err) { toast(err.message || 'No se pudo cambiar'); }
    };
    filesOff = api.watchFiles(id, (files) => {
      // La lista de archivos del lector se mantiene al día (al subir o borrar uno).
      filesOf.set(id, Promise.resolve(files.slice().sort((a, b) => (a.at || 0) - (b.at || 0))));
      prefetched.delete(id);
      prefetchSongs([id]);
      revisarTono(false);
      if (!$('soFiles')) return;
      $('soFiles').innerHTML = files.map((f) => `<button class="file" data-file="${f.id}" data-type="${esc(f.type)}">${isAudio(f) ? ic('mic') : f.type === 'application/pdf' ? ic('file') : ic('image')}<span>${esc(f.name)}</span>${(isMod() || f.by === user.uid) ? `<i data-delfile="${f.id}">${ic('x')}</i>` : ''}</button>`).join('') || '<span class="small muted">Aún no hay charts ni partituras.</span>';
    });
    $('soFiles').onclick = async (e) => {
      const del = e.target.closest('[data-delfile]');
      if (del) { e.stopPropagation(); if (confirm('¿Borrar este archivo?')) { await api.deleteFile(id, del.dataset.delfile); toast('Archivo borrado'); } return; }
      const f = e.target.closest('[data-file]');
      if (!f) return;
      // Un audio se escucha ahí mismo.
      if (/^audio\//.test(f.dataset.type)) {
        const meta = (await songFiles(id)).find((x) => x.id === f.dataset.file);
        if (!meta) return;
        const d = await fileData(id, meta).catch(() => null);
        if (!d) { toast('No se pudo cargar el audio'); return; }
        let pl = $('soAudio');
        if (!pl) { pl = document.createElement('audio'); pl.id = 'soAudio'; pl.controls = true; pl.style.cssText = 'width:100%;margin-top:8px'; $('soFiles').after(pl); }
        pl.src = d.url; pl.play().catch(() => {});
        return;
      }
      // Se abre en el lector de la app (pantalla completa), no en otra pestaña.
      closeSheet(true);
      openChartReader({ songIds: [id] });
    };
    if ($('soUp')) $('soUp').onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        toast('Subiendo…');
        const { base64, type, name } = await prepareFile(file);
        const fid = await api.addFile(id, { name, type, size: base64.length, by: user.uid, byName: me.name }, base64);
        toast('Archivo agregado');
        // Un PDF nuevo: se revisa si su tono va con el tono original del canto.
        if (type === 'application/pdf' && fid) { tonoPdfMem.set(fid, tonoDelPdf(file)); revisarTono(true); }
      } catch (err) { toast(err.message || 'No se pudo subir'); }
    };
  });
}
// Foto de perfil: cuadrado centrado, en JPEG pequeño (unos 15–25 KB).
function squarePhoto(file, size) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('Elige una foto')); return; }
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => reject(new Error('No se pudo leer la foto'));
    img.src = URL.createObjectURL(file);
  });
}
// Las fotos se achican (máx. 1800 px) para que pesen poco; los PDF hasta 6 MB.
function prepareFile(file) {
  return new Promise((resolve, reject) => {
    if (file.type === 'application/pdf') {
      if (file.size > 6e6) { reject(new Error('El PDF debe pesar menos de 6 MB')); return; }
      const r = new FileReader();
      r.onload = () => resolve({ base64: String(r.result).split(',')[1], type: 'application/pdf', name: file.name });
      r.onerror = () => reject(new Error('No se pudo leer el archivo'));
      r.readAsDataURL(file);
      return;
    }
    if (!file.type.startsWith('image/')) { reject(new Error('Sube una foto o un PDF')); return; }
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1800 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve({ base64: c.toDataURL('image/jpeg', 0.82).split(',')[1], type: 'image/jpeg', name: file.name.replace(/\.\w+$/, '') + '.jpg' });
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('No se pudo leer la foto'));
    img.src = URL.createObjectURL(file);
  });
}

// Crear o editar un canto.
// - Moderador: canto completo con la letra por partes (Intro, Verso, Pre-coro, Coro, Puente,
//   Final) y el chart. Se comparte con Letras del Temporizador.
// - Colaborador: solo sugiere (título, autor, referencia y tono); un moderador lo aprueba.
function editSong(id, opts = {}) {
  const s = (id && songById(id)) || { title: opts.title || '', author: '', key: '', youtube: '', text: '', chart: '' };
  const full = isMod();
  let secs = sectionsOf(s.text);
  let fresh = -1; // la parte recién agregada entra con animación
  openSheet(`<h2>${id ? 'Editar canto' : full ? 'Canto nuevo' : 'Sugerir canto'}</h2>
    <label class="l">¿Dónde va?</label>
    <div class="tabs cat-pick" id="edCat">${Object.entries(CATS).map(([k, n]) => `<button type="button" data-cat="${k}" class="${(id ? catOf(s) : opts.category || 'alabanza') === k ? 'on' : ''}">${k === 'adoracion' ? ic('feather') : ic('sparkles')} ${n}</button>`).join('')}</div>
    <label class="l">Título</label><input id="edTitle" maxlength="80" value="${esc(s.title)}" placeholder="Nombre del canto">
    <label class="l">Autor</label><input id="edAuthor" maxlength="80" value="${esc(s.author || '')}" placeholder="Opcional">
    <label class="l">Referencia de YouTube</label><input id="edYt" value="${esc(s.youtube || '')}" placeholder="https://youtube.com/watch?v=…">
    <label class="l">Tonalidad original</label><div class="keys" id="edKeys">${KEYS.map((x) => `<button data-key="${x}" class="${(s.key || '').replace('m', '') === x ? 'on' : ''}">${x}</button>`).join('')}</div>
    <div class="keyline"><button class="mode${/m$/.test(s.key || '') ? ' on' : ''}" id="edMinor">Menor</button></div>
    ${full ? `<label class="l">Letra por partes</label>
    <div id="edSecs"></div>
    <div class="sec-add" id="edAdd">${SECTIONS.map((n) => `<button data-add="${n}" class="k-${secKind(n)}">${ic('plus')} ${n}</button>`).join('')}</div>
    <div class="emo-bar" id="edEmojis"><span>Agregar a la letra:</span>${['🎺', '🎻', '🎸', '🎤', '🎵'].map((x) => `<button type="button" data-emo="${x}">${x}</button>`).join('')}</div>
    <div class="split-row"><span>Diapositivas de</span><select id="edSplitN">${[2, 3, 4].map((n) => `<option value="${n}"${n === splitN() ? ' selected' : ''}>${n} líneas</option>`).join('')}</select><button type="button" class="link" id="edSplit">Dividir de nuevo</button></div>
    <div class="small muted">Como en el Temporizador: pega la letra y se divide sola en diapositivas. Si pegas la canción con «[Coro]», «[Verso 1]»…, se separa sola en sus partes.</div>
    <label class="l">Chart (acordes sobre la letra)</label><textarea id="edChart" class="chart" placeholder="G          D&#10;Grande eres Jehová">${esc(s.chart || '')}</textarea>
    <div class="hint">${ic('link')} Al guardar, el canto también queda en <b>Letras</b> del Temporizador. Las fotos y PDF de partituras se suben desde «Chart».</div>`
    : '<div class="hint">Tu sugerencia les llega a los moderadores. Cuando la aprueben, ellos le agregan la letra por partes.</div>'}
    <div class="err" id="edErr"></div>
    <button class="btn" id="edSave">${id ? 'Guardar cambios' : full ? 'Agregar canto' : 'Enviar sugerencia'}</button>
    ${id && full && !s.shared ? '<button class="btn red" id="edDel">Borrar canto</button>' : ''}
    <button class="btn ghost" id="edCancel">Cancelar</button>`, () => {
    let key = s.key || '';
    let category = id ? catOf(s) : opts.category || 'alabanza';
    $('edCat').onclick = (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; category = b.dataset.cat; $('edCat').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); haptic(5); };
    const renderSecs = () => {
      if (!$('edSecs')) return;
      // Verso 1, Verso 2…: se numeran solos si hay más de uno.
      $('edSecs').innerHTML = secs.map((x, i) => `<div class="sec-edit k-${secKind(x.name)}${i === fresh ? ' pop' : ''}" data-i="${i}">
        <div class="sec-top">${secChip(x.name)}<span class="grow"></span>
          <button data-mv="-1" aria-label="Subir"${i === 0 ? ' disabled' : ''}>${ic('chevUp')}</button><button data-mv="1" aria-label="Bajar"${i === secs.length - 1 ? ' disabled' : ''}>${ic('chevDown')}</button><button data-del aria-label="Quitar parte">${ic('x')}</button></div>
        <textarea data-body rows="${Math.min(8, Math.max(3, x.body.split('\n').length + 1))}" placeholder="Escribe la letra de ${esc(x.name || 'esta parte')}…">${esc(x.body)}</textarea></div>`).join('')
        || '<div class="empty" style="padding:12px">Toca una parte de abajo para empezar: + Intro, + Verso, + Coro…</div>';
      fresh = -1;
    };
    const renumber = () => {
      const versos = secs.filter((x) => secKind(x.name) === 'verso');
      if (versos.length > 1) versos.forEach((x, i) => { x.name = `Verso ${i + 1}`; });
      else if (versos.length === 1 && /^Verso \d+$/.test(versos[0].name)) versos[0].name = 'Verso';
    };
    renderSecs();
    if ($('edSecs')) {
      $('edSecs').oninput = (e) => { const ta = e.target.closest('[data-body]'); if (ta) secs[Number(ta.closest('[data-i]').dataset.i)].body = ta.value; };
      // Al pegar: si trae partes («[Coro]»…), se separan solas; si no, se divide en diapositivas.
      $('edSecs').addEventListener('paste', (e) => {
        const ta = e.target.closest('[data-body]');
        if (!ta) return;
        const text = ((e.clipboardData && e.clipboardData.getData('text/plain')) || '').replace(/\r/g, '');
        const i = Number(ta.closest('[data-i]').dataset.i);
        if (/^\s*\[.+\]\s*$/m.test(text)) {
          e.preventDefault();
          const pasted = sectionsOf(text).map((x) => ({ name: x.name || secs[i].name, body: splitSlides(x.body, splitN()) }));
          // Si la parte estaba vacía se reemplaza; si ya tenía letra, las nuevas van después.
          if (secs[i].body.trim()) secs.splice(i + 1, 0, ...pasted); else secs.splice(i, 1, ...pasted);
          fresh = -1; renumber(); renderSecs();
          toast(`✓ ${pasted.length} parte${pasted.length === 1 ? '' : 's'} separada${pasted.length === 1 ? '' : 's'}`);
          return;
        }
        const lines = text.split('\n').filter((l) => l.trim());
        if (/\n\s*\n/.test(text.trim()) || lines.length <= splitN()) return;
        e.preventDefault();
        ta.setRangeText(splitSlides(text, splitN()), ta.selectionStart, ta.selectionEnd, 'end');
        secs[i].body = ta.value;
        toast(`Letra dividida en diapositivas de ${splitN()} líneas`);
      });
      // Íconos 🎺 🎻 🎸 🎤 🎵: van a la parte donde estabas escribiendo, en el lugar del cursor
      // (si no tocaste ninguna, al final de la última).
      let lastTa = null;
      $('edSecs').addEventListener('focusin', (e) => { if (e.target.matches('[data-body]')) lastTa = e.target; });
      $('edEmojis').addEventListener('pointerdown', (e) => { if (e.target.closest('[data-emo]')) e.preventDefault(); });
      $('edEmojis').onclick = (e) => {
        const b = e.target.closest('[data-emo]');
        if (!b) return;
        let ta = lastTa && lastTa.isConnected ? lastTa : $('edSecs').querySelector('[data-body]:last-of-type') || [...$('edSecs').querySelectorAll('[data-body]')].pop();
        if (!ta) { toast('Primero agrega una parte (+ Verso, + Coro…)'); return; }
        const at = ta.selectionStart ?? ta.value.length, end = ta.selectionEnd ?? ta.value.length;
        const before = ta.value.slice(0, at);
        ta.setRangeText((before && !/\s$/.test(before) ? ' ' : '') + b.dataset.emo + ' ', at, end, 'end');
        secs[Number(ta.closest('[data-i]').dataset.i)].body = ta.value;
        ta.focus({ preventScroll: true });
        haptic(5);
      };
      $('edSplitN').onchange = () => { try { localStorage.setItem('listas-dividir', $('edSplitN').value); } catch { /* sin almacenamiento */ } };
      $('edSplit').onclick = () => { secs.forEach((x) => { x.body = splitSlides(x.body, splitN(), true); }); renderSecs(); toast(`Dividido en diapositivas de ${splitN()} líneas`); };
      $('edSecs').onclick = async (e) => {
        const box = e.target.closest('[data-i]');
        if (!box) return;
        const i = Number(box.dataset.i);
        const mv = e.target.closest('[data-mv]');
        if (mv) { const j = i + Number(mv.dataset.mv); if (j < 0 || j >= secs.length) return; [secs[i], secs[j]] = [secs[j], secs[i]]; fresh = j; renumber(); renderSecs(); haptic(5); return; }
        if (e.target.closest('[data-del]')) {
          if (secs[i].body.trim() && !confirm(`¿Quitar «${secs[i].name}» y su letra?`)) return;
          box.classList.add('leaving'); await wait(200);
          secs.splice(i, 1); renumber(); renderSecs();
        }
      };
      $('edAdd').onclick = (e) => {
        const b = e.target.closest('[data-add]');
        if (!b) return;
        secs.push({ name: b.dataset.add, body: '' });
        fresh = secs.length - 1;
        renumber(); renderSecs(); haptic(6);
        const ta = $('edSecs').querySelector(`[data-i="${fresh === -1 ? secs.length - 1 : fresh}"] textarea`) || $('edSecs').lastElementChild.querySelector('textarea');
        if (ta) { ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => ta.focus({ preventScroll: true }), 250); }
      };
    }
    $('edKeys').onclick = (e) => { const b = e.target.closest('[data-key]'); if (!b) return; key = b.dataset.key + (/m$/.test(key) ? 'm' : ''); $('edKeys').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); };
    $('edMinor').onclick = () => { key = /m$/.test(key) ? key.slice(0, -1) : (key || 'C') + 'm'; $('edMinor').classList.toggle('on', /m$/.test(key)); };
    $('edCancel').onclick = () => closeSheet();
    $('edSave').onclick = async () => {
      const title = $('edTitle').value.trim();
      const youtube = $('edYt').value.trim();
      if (!title) { shake($('edTitle')); $('edErr').textContent = 'Escribe el título'; return; }
      if (youtube && !ytId(youtube)) { shake($('edYt')); $('edErr').textContent = 'El enlace de YouTube no es válido'; return; }
      const data = { title, author: $('edAuthor').value.trim(), youtube, key, category };
      // Una parte escrita sin líneas en blanco se divide en diapositivas (igual que en Letras).
      if (full) { data.text = textOf(secs.map((x) => ({ ...x, body: splitSlides(x.body, splitN()) }))); data.chart = $('edChart').value.replace(/\r/g, ''); }
      // Si se cambió el tono original y el canto ya tiene su PDF: que vayan de acuerdo.
      if (id && full && key && key !== (s.key || '')) {
        const d = await busy($('edSave'), tonoDelCanto(id));
        if (d && !Transponer.coincide(key, d)) {
          const ops = tonoOpciones(d);
          const que = d.por === 'armadura' ? `${ops[0]} o ${ops[1]} (su armadura tiene ${signosTxt(d.n)})` : ops[0];
          if (!confirm(`El PDF de este canto está en ${que}, pero elegiste ${key}.\n\nSi el tono original no es el del PDF, al cambiar de tono en las listas el chart sale mal.\n\n¿Guardar ${key} de todos modos?`)) { $('edErr').textContent = `El PDF está en ${ops.join(' o ')}: elige ese tono.`; return; }
        }
      }
      try {
        if (id) {
          await busy($('edSave'), api.updateSong(id, data));
          closeSheet(); toast('✓ Canto guardado'); setTimeout(() => openSong(id, 'letra'), 300); return;
        }
        const newId = await busy($('edSave'), api.addSong({ text: '', chart: '', ...data, status: full ? 'agregado' : 'sugerido', by: user.uid, byName: me.name }));
        closeSheet();
        if (!full) notify('moderadores', { kind: 'canto', link: '#/cantos', text: `${me.name} sugirió el canto «${title}» para ${CATS[category]}` });
        if (opts.addTo) await addToList(opts.addTo.date, opts.addTo.items, newId, data, opts.addTo.stay);
        else {
          celebrate(full ? `Agregado en ${CATS[category]}` : 'Sugerencia enviada');
          // Si estás en Cantos, se muestra el grupo donde quedó.
          try { sessionStorage.setItem('cantos-grupo', category); } catch { /* sin almacenamiento */ }
          if (location.hash === '#/cantos') setTimeout(route, 900);
        }
      } catch (e) { shake($('edSave')); if ($('edErr')) $('edErr').textContent = e.message || 'No se pudo guardar'; }
    };
    if ($('edDel')) $('edDel').onclick = async () => { if (!confirm('¿Borrar este canto del repertorio? También se borra de Letras en las computadoras con el Temporizador.')) return; await api.deleteSong(id); closeSheet(); toast('Canto borrado'); };
  });
}

// ======================================================================================
// Equipo (moderador) y cuenta
// ======================================================================================
function viewTeam() {
  let members = [];
  $('view').innerHTML = `${hero({ title: 'Equipo', back: '#/' })}<div class="sheetbody"><h2 class="big" style="font-size:21px">${isMod() ? 'Quién puede usar la app' : 'El equipo'}</h2>
    <p class="muted small">${isMod() ? '<b>Moderador</b>: acceso a todo (pueden ser varios). <b>Colaborador</b>: hace su lista, la envía, sugiere cantos y comenta. <b>Participante</b>: solo ve las listas y comenta. Toca a alguien para cambiar su rol.' : 'Las personas que planean los cantos. Los permisos los dan los moderadores.'}</p>
    ${isMod() ? '<button class="btn" id="tmNew" style="margin:6px 0 8px">' + ic('plus') + ' Crear usuario</button>' : ''}
    <div id="tmList"><div class="member skel"><span class="av"></span><span class="grow"><i></i><i class="s"></i></span></div><div class="member skel"><span class="av"></span><span class="grow"><i></i><i class="s"></i></span></div></div></div>`;
  const ORDER = { moderador: 0, colaborador: 1, participante: 2, pendiente: 3 };
  viewSubs.push(api.watchMembers((list) => {
    members = list;
    if (!isMod()) list = list.filter((m) => m.role !== 'pendiente');
    list.sort((a, b) => (ORDER[a.role] ?? 9) - (ORDER[b.role] ?? 9) || a.name.localeCompare(b.name));
    $('tmList').innerHTML = list.map((m, i) => `<div class="member${isMod() && m.id !== user.uid ? ' tap' : ''} enter" style="--i:${i}" data-member="${m.id}"><span class="av">${face(m)}</span><div class="grow"><b>${esc(m.name)}</b><div class="small muted">${esc(m.instrument || (isMod() ? m.email : '') || '')}</div></div>
      <span class="status role-${esc(m.role)}">${m.id === user.uid ? 'Tú · ' : ''}${esc(ROLES[m.role] || m.role)}</span>${isMod() && m.id !== user.uid ? '<span class="chev">›</span>' : ''}</div>`).join('');
  }));
  if ($('tmNew')) $('tmNew').onclick = () => newUser();
  $('view').onclick = (e) => {
    const r = e.target.closest('[data-member]');
    if (!r || !isMod() || r.dataset.member === user.uid) return;
    const m = members.find((x) => x.id === r.dataset.member);
    if (m) editMember(m);
  };
}
// Selector de rol con la píldora que se desliza.
// Las cuentas nuevas son solo de moderador o colaborador: los participantes entran sin cuenta.
// (Una cuenta de participante que ya existía todavía se puede editar.)
const roleTabs = (id, sel, roles = ['moderador', 'colaborador']) => `<div class="tabs" id="${id}">${roles.map((r) => `<button data-r="${r}" class="${sel === r ? 'on' : ''}">${ROLES[r]}</button>`).join('')}</div>`;
const ROLE_HELP = { moderador: 'Acceso a todo: listas, cantos, equipo y avisos.', colaborador: 'Hace su lista, la envía, sugiere cantos, sube charts y comenta.', participante: 'Solo ve las listas y comenta.' };
function bindRoleTabs(id, onPick) {
  $(id).onclick = (e) => { const b = e.target.closest('[data-r]'); if (!b) return; $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); haptic(5); onPick(b.dataset.r); };
}
const randomPass = () => { const c = 'abcdefghjkmnpqrstuvwxyz23456789'; let p = ''; const a = new Uint32Array(8); crypto.getRandomValues(a); a.forEach((n) => { p += c[n % c.length]; }); return p; };
// El moderador crea la cuenta (correo + contraseña inicial) y le da su rol.
function newUser() {
  let role = 'colaborador';
  openSheet(`<h2>Crear usuario</h2>
    <label class="l">Nombre</label><input id="nuName" maxlength="40" placeholder="Nombre de la persona">
    <label class="l">Qué hace</label><input id="nuInst" maxlength="40" placeholder="Opcional: voz, guitarra, batería…">
    <label class="l">Correo</label><input id="nuEmail" type="email" autocomplete="off" placeholder="correo@ejemplo.com">
    <label class="l">Contraseña inicial</label><div class="send" style="margin-top:0"><input id="nuPass" autocomplete="new-password" value="${randomPass()}"><button id="nuGen" type="button" aria-label="Otra contraseña">${ic('refresh')}</button></div>
    <label class="l">Rol</label>${roleTabs('nuRole', role)}
    <div class="small muted" id="nuHelp">${ROLE_HELP[role]}</div>
    <div class="err" id="nuErr"></div>
    <button class="btn" id="nuOk">Crear usuario</button>
    <button class="btn ghost" id="nuCancel">Cancelar</button>`, () => {
    bindRoleTabs('nuRole', (r) => { role = r; $('nuHelp').textContent = ROLE_HELP[r]; });
    $('nuGen').onclick = () => { $('nuPass').value = randomPass(); $('nuGen').classList.remove('spin'); void $('nuGen').offsetWidth; $('nuGen').classList.add('spin'); };
    $('nuCancel').onclick = () => closeSheet();
    $('nuOk').onclick = async () => {
      const name = $('nuName').value.trim(), email = $('nuEmail').value.trim().toLowerCase(), pass = $('nuPass').value;
      if (!name) { shake($('nuName')); return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { shake($('nuEmail')); $('nuErr').textContent = 'Escribe un correo válido'; return; }
      if (pass.length < 6) { shake($('nuPass')); $('nuErr').textContent = 'La contraseña debe tener al menos 6 caracteres'; return; }
      try {
        await busy($('nuOk'), api.createUser(email, pass, { name, instrument: $('nuInst').value.trim(), role, by: user.uid }));
      } catch (e) { shake($('nuOk')); $('nuErr').textContent = authError(e); return; }
      celebrate('Usuario creado');
      shareAccess(name, email, pass, role);
    };
  });
}
// Para pasarle a la persona sus datos de entrada.
function shareAccess(name, email, pass, role) {
  const link = location.origin + location.pathname;
  const msg = `Hola ${name}, ya tienes acceso a Listas de alabanza como ${ROLES[role].toLowerCase()}.\nEntra en: ${link}\nCorreo: ${email}\nContraseña: ${pass}\n(Puedes cambiarla en Más › Mi cuenta.)`;
  openSheet(`<h2>Listo: ${esc(name)}</h2>
    <p class="muted small" style="margin:0">Pásale estos datos. Al entrar, su teléfono recuerda la sesión.</p>
    <div class="hint" style="white-space:pre-line;user-select:text">${esc(msg)}</div>
    ${navigator.share ? '<button class="btn" id="saShare">Compartir…</button>' : ''}
    <button class="btn ${navigator.share ? 'ghost' : ''}" id="saCopy">Copiar</button>
    <button class="btn ghost" id="saClose">Cerrar</button>`, () => {
    if ($('saShare')) $('saShare').onclick = () => navigator.share({ text: msg }).catch(() => {});
    $('saCopy').onclick = async () => { try { await navigator.clipboard.writeText(msg); toast('✓ Copiado'); } catch { toast('Mantén presionado el texto para copiarlo'); } };
    $('saClose').onclick = () => closeSheet();
  });
}
function editMember(m) {
  let role = m.role;
  openSheet(`<div class="member" style="border:0;padding-top:0"><span class="av">${face(m)}</span><div class="grow"><b>${esc(m.name)}</b><div class="small muted">${esc(m.email || '')}</div></div></div>
    <label class="l">Rol</label>${roleTabs('emRole', ['moderador', 'colaborador', 'participante'].includes(role) ? role : '', role === 'participante' ? ['moderador', 'colaborador', 'participante'] : undefined)}
    <div class="small muted" id="emHelp">${ROLE_HELP[role] || 'Elige un rol para darle acceso.'}</div>
    <button class="btn" id="emSave">Guardar</button>
    ${api.demo || !m.email ? '' : '<button class="btn ghost" id="emReset">Enviarle un correo para cambiar su contraseña</button>'}
    <button class="btn red" id="emDel">Quitarle el acceso</button>
    <button class="btn ghost" id="emCancel">Cancelar</button>`, () => {
    bindRoleTabs('emRole', (r) => { role = r; $('emHelp').textContent = ROLE_HELP[r]; });
    $('emCancel').onclick = () => closeSheet();
    $('emSave').onclick = async () => {
      if (!ROLE_HELP[role]) { shake($('emRole')); return; }
      await busy($('emSave'), api.updateMember(m.id, { role }));
      closeSheet(); toast(`✓ ${m.name} ahora es ${ROLES[role].toLowerCase()}`);
    };
    if ($('emReset')) $('emReset').onclick = () => busy($('emReset'), api.reset(m.email)).then(() => toast('Correo enviado a ' + m.email)).catch((e) => toast(authError(e)));
    $('emDel').onclick = async () => {
      if (!confirm(`¿Quitarle el acceso a ${m.name}? Ya no podrá entrar a la app.`)) return;
      await busy($('emDel'), api.removeMember(m.id));
      closeSheet(); toast('Acceso quitado');
    };
  });
}
function viewAccount() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('view').innerHTML = `${hero({ title: 'Mi cuenta', back: '#/' })}<div class="sheetbody">
    <div class="profile">
      <label class="photo-pick" aria-label="Cambiar foto"><span class="av big" id="acFace">${face(me)}</span><span class="cam">${ic('camera')}</span><input type="file" id="acPhoto" accept="image/*" hidden></label>
      <b>${esc(me.name)}</b><div class="small muted">${esc(user.email || '')} · ${esc(ROLES[me.role] || me.role)}</div>
      <div class="row" style="justify-content:center;margin-top:6px"><label class="link" for="acPhoto">${me.photo ? 'Cambiar foto' : 'Poner una foto'}</label>${me.photo ? '<button class="link" id="acNoPhoto" style="color:var(--red)">Quitar</button>' : ''}</div>
    </div>
    ${realMod() ? `<label class="l" style="margin-top:4px">Ver la app como</label>
    <div class="tabs" id="acViewAs" style="margin-top:8px">${['moderador', 'colaborador', 'participante'].map((r) => `<button data-va="${r}" class="${me.role === r ? 'on' : ''}">${ROLES[r]}</button>`).join('')}</div>
    <p class="small muted" style="margin:6px 2px 14px">Para ver lo que ven ellos. Solo cambia en este teléfono; sigues siendo moderador y puedes volver cuando quieras.</p>` : ''}
    <label class="l small muted">Tu nombre</label><div class="send"><input id="acName" maxlength="40" value="${esc(me.name)}"><button id="acSave">Guardar</button></div>
    <label class="l" style="margin-top:14px">Mi forma de ver las listas</label>
    <div class="tabs" id="acVer" style="margin-top:8px">${VER_MODOS.map(([k, n]) => `<button data-ver="${k}" class="${(verPref() || 'lista') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <p class="small muted" style="margin:-8px 2px 0">Las listas enviadas se abren así en este teléfono. Las que estás armando se abren completas.</p>
    <label class="l" style="margin-top:14px">Apariencia</label>
    <div class="tabs" id="acTheme" style="margin-top:8px">${[['auto', 'Automático'], ['claro', 'Claro'], ['oscuro', 'Oscuro']].map(([k, n]) => `<button data-th="${k}" class="${theme() === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <button class="date-row" id="acLite" role="switch" aria-checked="${isLite()}" style="margin-top:12px"><span class="d">${ic('zap')}</span><span class="t"><b>Modo ligero</b><small>Más rápido en teléfonos antiguos (menos efectos)${liteSetting() === 'auto1' ? ' · se activó solo' : ''}</small></span><span class="switch${isLite() ? ' on' : ''}"><i></i></span></button>
    ${standalone ? '' : `<div class="hint" style="margin-top:14px"><b>Instálala en tu teléfono</b><br>${ios ? 'En Safari toca <b>Compartir</b> (□↑) y luego <b>«Agregar a inicio»</b>.' : 'En Chrome toca <b>⋮</b> y luego <b>«Instalar app»</b> o «Agregar a la pantalla principal».'}</div>
      <button class="btn" id="acInstall" style="margin-top:10px" hidden>Instalar app</button>`}
    ${api.demo ? '' : '<label class="l" style="margin-top:14px">Cambiar contraseña</label><div class="send"><input id="acPass" type="password" autocomplete="new-password" placeholder="Nueva contraseña (mínimo 6)"><button id="acPassOk">Cambiar</button></div>'}
    ${api.demo ? `<div class="hint" style="margin-top:14px"><b>Modo demostración</b>: ver la app como <div class="tabs" id="acDemo" style="margin:8px 0 0"><button data-r="moderador" class="${me.role === 'moderador' ? 'on' : ''}">Moderador</button><button data-r="colaborador" class="${me.role === 'colaborador' ? 'on' : ''}">Colaborador</button><button data-r="participante" class="${me.role === 'participante' ? 'on' : ''}">Participante</button></div></div>` : '<button class="btn red" style="margin-top:14px" id="acOut">Cerrar sesión</button>'}
  </div>`;
  $('acSave').onclick = async () => { const n = $('acName').value.trim(); if (!n) { shake($('acName')); return; } await busy($('acSave'), api.updateMember(user.uid, { name: n })); toast('✓ Nombre guardado'); };
  // Foto: se recorta al centro en un cuadrado de 256 px (pesa poco y se ve en todo el equipo).
  $('acPhoto').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const photo = await squarePhoto(file, 256);
      $('acFace').innerHTML = `<img src="${photo}" alt="">`;
      $('acFace').classList.remove('pop'); void $('acFace').offsetWidth; $('acFace').classList.add('pop');
      await api.updateMember(user.uid, { photo });
      toast('✓ Foto guardada'); haptic();
    } catch (err) { toast(err.message || 'No se pudo usar esa foto'); }
  };
  if ($('acNoPhoto')) $('acNoPhoto').onclick = async () => { await api.updateMember(user.uid, { photo: '' }); toast('Foto quitada'); route(); };
  if ($('acOut')) $('acOut').onclick = () => { if (confirm('¿Cerrar sesión en este teléfono?')) api.signOut(); };
  if ($('acPassOk')) $('acPassOk').onclick = async () => {
    const p = $('acPass').value;
    if (p.length < 6) { shake($('acPass')); toast('Mínimo 6 caracteres'); return; }
    try { await busy($('acPassOk'), api.changePassword(p)); $('acPass').value = ''; toast('✓ Contraseña cambiada'); } catch (e) { shake($('acPass')); toast(authError(e)); }
  };
  $('acVer').onclick = (e) => { const b = e.target.closest('[data-ver]'); if (!b) return; setVerPref(b.dataset.ver); haptic(); $('acVer').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); };
  $('acTheme').onclick = (e) => { const b = e.target.closest('[data-th]'); if (!b) return; setTheme(b.dataset.th, e); $('acTheme').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); };
  if ($('acDemo')) $('acDemo').onclick = (e) => {
    const b = e.target.closest('[data-r]');
    if (!b || b.classList.contains('on')) return;
    $('acDemo').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    haptic();
    // Deja ver la píldora deslizarse y luego rehace la app con el rol elegido.
    setTimeout(() => { api.setDemoRole(b.dataset.r); toast('Viendo como ' + b.textContent); }, 260);
  };
  $('acLite').onclick = () => {
    const on = !isLite();
    try { localStorage.setItem(LITE_KEY, on ? '1' : '0'); } catch { /* sin almacenamiento */ }
    applyLite();
    $('acLite').querySelector('.switch').classList.toggle('on', on);
    $('acLite').setAttribute('aria-checked', String(on));
    haptic();
    toast(on ? 'Modo ligero activado' : 'Modo ligero desactivado');
  };
  if ($('acViewAs')) $('acViewAs').onclick = (e) => {
    const b = e.target.closest('[data-va]');
    if (!b || b.classList.contains('on')) return;
    $('acViewAs').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    haptic();
    setTimeout(() => setViewAs(b.dataset.va), 260);
  };
  if (installEvent && $('acInstall')) { $('acInstall').hidden = false; $('acInstall').onclick = () => installEvent.prompt(); }
}
// ======================================================================================
// AprendeMe: cómo se lee un chart, paso a paso (lecciones que se van marcando como vistas)
// ======================================================================================
const LEARN_KEY = 'aprendeme-visto';
const chartBox = (txt) => `<pre class="lr-chart">${txt}</pre>`;
const symTable = (rows) => `<div class="lr-syms">${rows.map(([s, t]) => `<div class="lr-sym"><b>${s}</b><span>${t}</span></div>`).join('')}</div>`;
const LESSONS = [
  {
    t: '¿Qué es un chart?', ic: 'file',
    b: `<p>Un <b>chart</b> es la hoja que usa la banda para tocar un canto. No lleva notas en pentagrama: lleva los <b>acordes</b>, el <b>orden de las partes</b> y señales para que todos toquen igual.</p>
      <p>Se lee de <b>arriba hacia abajo</b> y de <b>izquierda a derecha</b>, como un libro. Cada parte del canto tiene su nombre y debajo sus acordes.</p>
      ${chartBox('<i>CORO</i>\n| G    | D    | Em   | C    |')}
      <p class="small muted">Aquí el coro tiene 4 compases: G, luego D, luego Em y luego C.</p>`,
  },
  {
    t: 'El encabezado', ic: 'heading',
    b: `<p>Arriba del chart está la información general. Léela <b>antes</b> de empezar:</p>
      ${symTable([['Título / Autor', 'El nombre del canto y quién lo compuso.'], ['Key: G (Tono)', 'La tonalidad: el acorde “casa” del canto. En la app es el tono que ves en cada canto.'], ['♩ = 72 (BPM)', 'El tempo: cuántos golpes por minuto. 72 es lento, 120 es rápido.'], ['4/4 · 6/8 · 3/4', 'El compás: cuántos golpes tiene cada compás. 4/4 = cuatro golpes (el más común).'], ['Capo 2', 'Para guitarra: pon el capotraste en el traste 2.']])}
      ${chartBox('Cantaré al Señor — Autor\nKey: G     ♩ = 72     4/4')}`,
  },
  {
    t: 'Las partes del canto', ic: 'puzzle',
    b: `<p>Cada canto se divide en partes. El chart las nombra (a veces con abreviaturas):</p>
      ${symTable([['Intro (I)', 'Entrada instrumental antes de cantar.'], ['Verso (V1, V2)', 'Cuenta la historia; cambia la letra cada vez.'], ['Pre-coro (PC)', 'Prepara y sube la energía antes del coro.'], ['Coro (C)', 'La parte principal; se repite igual.'], ['Puente (P / B)', 'Parte diferente, normalmente una vez, cerca del final.'], ['Instrumental (Inst)', 'Solo música, sin voz.'], ['Tag', 'Una frase que se repite al final.'], ['Final (F / Outro)', 'Cómo termina el canto.']])}
      <p><b>El orden</b> (roadmap) dice cómo se recorren las partes:</p>
      ${chartBox('I · V1 · PC · C · V2 · PC · C · P · C · C · F')}`,
  },
  {
    t: 'Los acordes: notas', ic: 'piano',
    b: `<p>Cada acorde empieza con una <b>letra</b> que es su nota. Es el cifrado americano:</p>
      ${symTable([['C', 'Do'], ['D', 'Re'], ['E', 'Mi'], ['F', 'Fa'], ['G', 'Sol'], ['A', 'La'], ['B', 'Si']])}
      <p><b>#</b> (sostenido) sube medio tono: <b>F#</b> = Fa sostenido. <b>b</b> (bemol) baja medio tono: <b>Bb</b> = Si bemol.</p>`,
  },
  {
    t: 'Tipos de acorde', ic: 'guitar',
    b: `<p>Lo que va <b>después</b> de la letra dice qué tipo de acorde es:</p>
      ${symTable([['G', 'Mayor (sonido alegre). Solo la letra.'], ['Em', '“m” = menor (sonido más triste).'], ['D7', 'Séptima: le da tensión, pide ir al siguiente acorde.'], ['Cmaj7 · CΔ', 'Séptima mayor: suave y abierto.'], ['Dsus4 · Dsus2', 'Suspendido: sin la tercera; suena “en el aire”.'], ['Cadd9 · Cadd2', 'Se le agrega una nota (la 9.ª / 2.ª) para darle color.'], ['B° · Bdim', 'Disminuido: muy tenso, de paso.'], ['C+ · Caug', 'Aumentado: tenso, poco común.'], ['G5', 'Solo raíz y quinta (power chord), sin mayor ni menor.'], ['G/B', 'Acorde con bajo: toca G pero el bajo toca B.']])}`,
  },
  {
    t: 'Compases y ritmo', ic: 'drum',
    b: `<p>Las <b>barras</b> separan los compases. En 4/4 cada compás tiene 4 golpes:</p>
      ${symTable([['|', 'Barra: separa un compás del otro.'], ['| G |', 'Un acorde todo el compás (4 golpes).'], ['| G  D |', 'Dos acordes: 2 golpes cada uno.'], ['/ / / /', 'Cada “/” es un golpe. G / / D = 3 golpes G y 1 de D.'], ['%', 'Repite el compás anterior.'], ['N.C.', 'Sin acorde: nadie toca (solo voz o silencio).'], ['◆ · Hit', 'Golpe: todos tocan juntos ese acorde y paran.'], ['> (acento)', 'Ese golpe va más fuerte.'], ['^ · Push', 'Anticipación: el acorde entra un poco antes del golpe.']])}
      ${chartBox('| G  / / / | D  / C  / | Em / / / | %        |')}`,
  },
  {
    t: 'Repeticiones y saltos', ic: 'repeat',
    b: `${symTable([['||:  :||', 'Repetir: toca lo que está entre los dos signos otra vez.'], ['x2 · x4', 'Cuántas veces se toca esa línea o parte.'], ['1.  2.', 'Casillas: la 1.ª vez toca la casilla 1; la 2.ª vez salta a la casilla 2.'], ['D.C.', 'Da Capo: vuelve al inicio.'], ['D.S. 𝄋', 'Dal Segno: vuelve al signo 𝄋.'], ['𝄌 Coda', 'Salta a la parte final marcada con 𝄌.'], ['Fine', 'Aquí termina el canto.']])}
      ${chartBox('<i>CORO</i>  x2\n||: G  | D  | Em | C  :||')}`,
  },
  {
    t: 'Dinámica y señales', ic: 'sliders',
    b: `<p>Dicen <b>cómo</b> tocar: más suave, más fuerte, quién toca.</p>
      ${symTable([['p · mf · f', 'Suave · medio · fuerte.'], ['< (crescendo)', 'Ir subiendo poco a poco.'], ['> (decrescendo)', 'Ir bajando poco a poco.'], ['Build', 'Construir: crecer en energía.'], ['Down · Suave', 'Bajar: tocar sencillo y suave.'], ['Solo voz · A capella', 'Solo cantan, sin instrumentos.'], ['Todos · Full band', 'Entra toda la banda.'], ['Pad', 'Solo un fondo suave (teclado).'], ['Fade', 'Ir desapareciendo hasta terminar.']])}`,
  },
  {
    t: 'Los números (Nashville)', ic: 'hash',
    b: `<p>Algunos charts usan <b>números</b> en vez de letras. Cada número es un acorde según el tono. Así el mismo chart sirve en cualquier tono.</p>
      ${symTable([['1', 'G (en tono de G)'], ['2m', 'Am'], ['3m', 'Bm'], ['4', 'C'], ['5', 'D'], ['6m', 'Em'], ['7°', 'F#°']])}
      ${chartBox('Key: G\n| 1  | 5  | 6m | 4  |   =   | G | D | Em | C |')}
      <p class="small muted">Si el tono cambia a A, el mismo 1 5 6m 4 sería A E F#m D.</p>`,
  },
  {
    t: 'Practica: lee este chart', ic: 'target', practice: true,
    b: `<p>Toca cada símbolo para ver qué significa. Léelo como lo haría la banda:</p>
      <pre class="lr-chart lr-try">${[
        ['Cantaré al Señor', 'El título del canto.'], '\n', ['Key: G', 'Tono: G (Sol). El acorde casa.'], '   ', ['♩=72', 'Tempo lento: 72 golpes por minuto.'], '   ', ['4/4', 'Cuatro golpes por compás.'], '\n\n',
        ['INTRO', 'Entrada instrumental.'], '  ', ['x2', 'La intro se toca dos veces.'], '\n', ['|', 'Barra: empieza un compás.'], ' ', ['G', 'Sol mayor, todo el compás.'], '    ', ['|', 'Barra.'], ' ', ['Dsus4', 'Re suspendido 4: suena en el aire.'], ' ', ['|', 'Barra.'], '\n\n',
        ['VERSO 1', 'Primera estrofa.'], '\n', ['|', 'Barra.'], ' ', ['G', 'Sol mayor.'], '  ', ['D/F#', 'Re con bajo en Fa#: el bajo baja de G a F#.'], ' ', ['|', 'Barra.'], ' ', ['Em', 'Mi menor.'], '   ', ['C', 'Do mayor.'], '  ', ['|', 'Barra.'], '\n\n',
        ['CORO', 'La parte principal.'], ' ', ['Build', 'Crecer en energía: entra toda la banda.'], '\n', ['||:', 'Inicio de repetición.'], ' ', ['C', 'Do.'], ' ', ['|', 'Barra.'], ' ', ['G', 'Sol.'], ' ', ['|', 'Barra.'], ' ', ['D', 'Re.'], ' ', ['|', 'Barra.'], ' ', ['Em', 'Mi menor.'], ' ', [':||', 'Fin de repetición: vuelve al ||: una vez.'], '\n\n',
        ['FINAL', 'Cómo termina.'], ' ', ['◆', 'Golpe: todos juntos y paran.'], ' ', ['G', 'Termina en Sol, el tono casa.'],
      ].map((x) => (typeof x === 'string' ? x : `<button type="button" class="tk" data-tip="${esc(x[1])}">${esc(x[0])}</button>`)).join('')}</pre>
      <div class="lr-tip" id="lrTip">${ic('pointer')} Toca un símbolo del chart</div>
      <p><b>Paso a paso:</b> 1) Mira el tono y el tempo. 2) Sigue el orden de las partes. 3) Cuenta los golpes de cada compás. 4) Fíjate en repeticiones y señales. 5) Escucha a quien dirige.</p>`,
  },
];
// Las lecciones van como un mapa: un camino de puntos unidos por una línea. Lo completado se
// llena (punto con palomita y la línea hasta el siguiente), la lección que sigue late suave y el
// camino termina en la «Meta». Arriba, un anillo con el avance.
function viewLearn() {
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(LEARN_KEY) || '[]') || []; } catch { /* sin almacenamiento */ }
  const N = LESSONS.length;
  const isDone = (i) => seen.includes(i);
  const current = () => LESSONS.findIndex((_, k) => !isDone(k));
  $('view').innerHTML = `${hero({ title: 'AprendeMe', back: '#/' })}<div class="sheetbody">
    <div class="lm-top">
      <div class="lm-ring"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="bg" cx="22" cy="22" r="19"/><circle class="fg" id="lmRing" cx="22" cy="22" r="19"/></svg><b id="lmNum"></b></div>
      <div class="lm-head"><b>Aprende a leer un chart</b><span id="lmTxt"></span></div>
    </div>
    <ol class="lm-path">${LESSONS.map((l, i) => `<li class="lm-step" data-li="${i}" style="--i:${i}">
        <button class="lm-node" type="button" data-lhead="${i}">
          <span class="lm-dot"><span class="lm-ic">${ic(l.ic)}</span><span class="lm-ok">${ic('check')}</span></span>
          <span class="lm-txt"><small>Lección ${i + 1}</small><b>${esc(l.t)}</b></span>
          <span class="lm-chev">${ic('chevRight')}</span>
        </button>
        <div class="lm-body" hidden>${l.b}<button class="lm-next" type="button" data-lnext="${i}">${i < N - 1 ? `Entendido ${ic('arrowRight')}` : `${ic('flag')} Terminé`}</button></div>
      </li>`).join('')}
      <li class="lm-end" style="--i:${N}"><span class="lm-dot">${ic('flag')}</span><span class="lm-txt"><small>Meta</small><b>Leer un chart completo</b></span></li>
    </ol>
  </div>`;
  const RING = 2 * Math.PI * 19;
  const paint = () => {
    const n = seen.filter((i) => i < N).length;
    const cur = current();
    $('view').querySelectorAll('.lm-step').forEach((li, i) => {
      li.classList.toggle('done', isDone(i));
      li.classList.toggle('current', i === cur);
    });
    $('view').querySelector('.lm-end').classList.toggle('done', n === N);
    $('lmRing').style.strokeDasharray = RING;
    $('lmRing').style.strokeDashoffset = RING * (1 - n / N);
    $('lmNum').textContent = `${n}/${N}`;
    $('lmTxt').textContent = n === N ? '¡Completaste el mapa! Puedes repasar cuando quieras.'
      : n ? `Vas en la lección ${cur + 1}. Sigue el camino.` : 'Sigue el camino, una lección a la vez.';
  };
  paint();
  const toggle = (i, open) => {
    const item = $('view').querySelector(`[data-li="${i}"]`);
    if (!item) return;
    const body = item.querySelector('.lm-body');
    const willOpen = open != null ? open : body.hidden;
    if (willOpen) {
      $('view').querySelectorAll('.lm-step.open').forEach((x) => { if (x !== item) { x.classList.remove('open'); x.querySelector('.lm-body').hidden = true; } });
      body.hidden = false; item.classList.add('open');
      if (body.animate && !reducedMotion()) body.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.22,.61,.36,1)' });
      setTimeout(() => item.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }), 80);
    } else { body.hidden = true; item.classList.remove('open'); }
  };
  $('view').onclick = (e) => {
    const h = e.target.closest('[data-lhead]');
    if (h) { toggle(Number(h.dataset.lhead)); haptic(5); return; }
    const nx = e.target.closest('[data-lnext]');
    if (nx) {
      const i = Number(nx.dataset.lnext);
      if (!seen.includes(i)) { seen.push(i); try { localStorage.setItem(LEARN_KEY, JSON.stringify(seen)); } catch { /* sin almacenamiento */ } }
      const item = $('view').querySelector(`[data-li="${i}"]`);
      // El punto se llena con una palomita y la línea avanza hasta la siguiente lección.
      item.classList.remove('just'); void item.offsetWidth; item.classList.add('just');
      paint();
      haptic(8);
      if (i < N - 1) setTimeout(() => toggle(i + 1, true), 420);
      else { toggle(i, false); celebrate('¡Ya sabes leer un chart!'); }
      return;
    }
    const tk = e.target.closest('.tk');
    if (tk) {
      $('view').querySelectorAll('.tk.on').forEach((x) => x.classList.remove('on'));
      tk.classList.add('on');
      const tip = $('lrTip');
      tip.innerHTML = `<b>${esc(tk.textContent)}</b> · ${esc(tk.dataset.tip)}`;
      if (tip.animate && !reducedMotion()) tip.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 220 });
      haptic(4);
    }
  };
}
let installEvent = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; });

// ======================================================================================
// Arranque
// ======================================================================================
(async function start() {
  // Actualización automática: al volver a la app (o cada 30 min) se busca una versión nueva; si
  // la hay, la app se recarga sola con ella (sin tener que cerrarla).
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      const check = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
      setInterval(check, 30 * 60 * 1000);
    }).catch(() => {});
    let hadCtrl = !!navigator.serviceWorker.controller;
    let reloading = false;
    // Nunca más de 2 recargas seguidas en 30 s (si algo fallara, no se queda recargando).
    const reloadNow = () => {
      if (reloading) return;
      let recent = [];
      try { recent = JSON.parse(sessionStorage.getItem('listas-recargas') || '[]').filter((t) => Date.now() - t < 30000); } catch { /* sin almacenamiento */ }
      if (recent.length >= 2) return;
      try { sessionStorage.setItem('listas-recargas', JSON.stringify([...recent, Date.now()])); } catch { /* sin almacenamiento */ }
      reloading = true;
      location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadCtrl) { hadCtrl = true; return; } // primera instalación: no hace falta
      // Si estás escribiendo algo, espera a que salgas de la app para no perderlo.
      const busy = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.value;
      if (!busy) reloadNow();
      else document.addEventListener('visibilitychange', () => { if (document.hidden) reloadNow(); });
    });
  }
  try { api = DEMO ? demoBackend() : await firebaseBackend(); } catch (e) {
    $('view').innerHTML = `<div class="empty" style="padding-top:40vh">No se pudo conectar con la nube.<br>Revisa tu internet.<br><br><button class="btn" onclick="location.reload()">Reintentar</button></div>`;
    return;
  }
  $('demo').hidden = !api.demo;
  // Solo en la demostración en esta PC: acceso para las pruebas automáticas (no existe en la app real).
  if (api.demo && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__prueba = { api, openChartReader, songById, Transponer, openSong, editSong };
  document.body.classList.toggle('demo', api.demo);
  offCleanup();
  renderNetBanner();
  let memberOff = null;
  let dataOff = [];
  api.onAuth((u) => {
    user = u;
    if (memberOff) { memberOff(); memberOff = null; }
    dataOff.forEach((f) => f()); dataOff = [];
    me = null;
    notifs = []; notifsReady = false; servicesLoaded = false; services = [];
    if (!u) { route(); return; }
    // Entró con cuenta: se dejan de mirar las listas como participante.
    if (guestOff.length) stopGuest();
    memberOff = api.watchMember(u.uid, (m) => {
      const wasMember = isMember();
      const wasRole = me && me.role;
      rawMe = m;
      me = viewAs(keepHidden(m));
      if (isMember() && !dataOff.length) {
        dataOff.push(api.watchServices((list) => {
          services = list; servicesLoaded = true; hideSplash(); window.__appOk = true;
          checkListChanges(list);
          serviceListeners.forEach((f) => { try { f(); } catch (e) { console.warn(e); } });
          setTimeout(prefetchUpcoming, 2500); // los charts de la próxima lista, en segundo plano
        }));
        dataOff.push(api.watchSongs((list) => { songs = list; songListeners.forEach((f) => f()); }));
        setTimeout(() => setupPush(), 3000);
        dataOff.push(api.watchNotifications(onNotifs,[u.uid, 'todos', ...(m && m.role === 'moderador' ? ['moderadores'] : [])]));
        dataOff.push(api.watchMembers((list) => { allMembers = Object.fromEntries(list.map((x) => [x.id, x])); }));
        dataOff.push(onServices(renderTabbar));
      }
      // Si cambió tu rol (por ejemplo, un moderador te dio otro permiso), la pantalla se rehace.
      if (!wasMember || !isMember() || !$('view').innerHTML || wasRole !== (me && me.role)) { pendingNav = wasMember && isMember() ? 'tab' : null; route(); }
      else { renderTabbar(); updateBell(); }
    });
  });
})();
